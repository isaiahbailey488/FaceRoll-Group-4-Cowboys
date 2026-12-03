"""Authenticated mobile API for the shared FaceRoll recognition core."""

from __future__ import annotations

import logging
import os
import re
import time
from dataclasses import dataclass
from functools import wraps
from pathlib import Path
from typing import Any, Callable, Mapping, Protocol

from flask import Flask, Response, g, jsonify, request
from werkzeug.exceptions import RequestEntityTooLarge

from .config import SETTINGS
from .engine import decode_base64_image, generate_single_embedding, verify_embedding
from .errors import (
    DependencyUnavailableError,
    EnrollmentNotFoundError,
    InvalidImageError,
    MultipleFacesDetectedError,
    NoFaceDetectedError,
    RecognitionCoreError,
    StorageError,
)
from .schemas import ENROLLMENT_SAMPLE_COUNT, EnrollmentRecord
from .storage import MobileEnrollmentStore
from .face_privacy import FacePrivacyError, FacePrivacyService, FirebaseFaceProfiles, consent_revision
from .attendance import AttendanceError, check_in, firebase_attendance_boundary, now_ms
from .checkin_contract import CheckInContractError, validate_check_in_request


API_VERSION = "1.0.0"
DEFAULT_MAX_REQUEST_BYTES = 25_000_000
DEFAULT_MAX_IMAGE_CHARACTERS = 8_000_000
IDENTITY_BODY_FIELDS = frozenset({"uid", "student_uid", "studentUid", "userId"})
SAFE_FIREBASE_UID = re.compile(r"^[A-Za-z0-9_-]{1,128}$")
SEVEN_DIGIT_STUDENT_ID = re.compile(r"^\d{7}$")


class AuthenticationError(Exception):
    """The request does not contain a valid Firebase authentication token."""


class StudentAuthorizationError(Exception):
    """The authenticated account is not an authorized student."""


@dataclass(frozen=True)
class AuthenticatedStudent:
    """Student identity and optional metadata obtained from trusted Firebase data."""

    uid: str
    student_id: str | None = None
    display_name: str | None = None
    opted_out: bool = False
    consent_revision: int = 0
    deletion_pending: bool = False


def _firebase_project_id() -> str | None:
    for variable in ("GCLOUD_PROJECT", "GOOGLE_CLOUD_PROJECT", "FIREBASE_PROJECT_ID"):
        value = os.getenv(variable)
        if value and value.strip():
            return value.strip()
    return None


def _firebase_app_options() -> dict[str, str] | None:
    """Use an explicit project in emulator mode without requiring cloud credentials."""

    from .runtime_config import firebase_environment
    try:
        mode = firebase_environment()
    except ValueError as error:
        raise DependencyUnavailableError('Firebase environment configuration is inconsistent.') from error
    if mode == 'production':
        project_id = _firebase_project_id()
        return {"projectId": project_id} if project_id else None
    project_id = _firebase_project_id()
    if not project_id:
        raise DependencyUnavailableError(
            "A Firebase project ID is required when Firebase emulators are enabled."
        )
    return {"projectId": project_id}


class StudentTokenVerifier(Protocol):
    """Boundary used by the API to authenticate and authorize a student."""

    def verify(self, id_token: str) -> AuthenticatedStudent:
        """Return the student represented by a valid Firebase ID token."""


class FirebaseStudentTokenVerifier:
    """Verify Firebase ID tokens and require a student profile in Firestore."""

    def verify(self, id_token: str) -> AuthenticatedStudent:
        try:
            import firebase_admin
            from firebase_admin import auth, firestore
        except ImportError as error:
            raise DependencyUnavailableError(
                "Firebase Admin is required to authenticate mobile requests."
            ) from error

        try:
            try:
                firebase_admin.get_app()
            except ValueError:
                options = _firebase_app_options()
                if options is None:
                    firebase_admin.initialize_app()
                else:
                    firebase_admin.initialize_app(options=options)
        except Exception as error:
            raise DependencyUnavailableError(
                "Firebase Admin could not be initialized."
            ) from error

        try:
            decoded = auth.verify_id_token(id_token, check_revoked=True)
            uid = decoded.get("uid") or decoded.get("sub")
            if not isinstance(uid, str) or not SAFE_FIREBASE_UID.fullmatch(uid.strip()):
                raise AuthenticationError("Firebase token is missing its user identity.")
        except AuthenticationError:
            raise
        except Exception as error:
            raise AuthenticationError("Firebase ID token could not be verified.") from error

        try:
            client = _firestore_client(firestore)
            snapshot = client.collection("users").document(uid).get()
        except DependencyUnavailableError:
            raise
        except Exception as error:
            raise DependencyUnavailableError(
                "Firebase student profile service is unavailable."
            ) from error

        try:
            if not snapshot.exists:
                raise StudentAuthorizationError(
                    "Authenticated account does not have a student profile."
                )
            profile = snapshot.to_dict() or {}
            role = profile.get("role") or profile.get("userType")
            if role != "student":
                raise StudentAuthorizationError(
                    "Only authenticated student accounts may use this endpoint."
                )

            student_id = _optional_profile_string(profile.get("studentId"))
            if student_id is not None and not SEVEN_DIGIT_STUDENT_ID.fullmatch(student_id):
                raise StudentAuthorizationError(
                    "Student profile must contain a seven-digit student ID."
                )
            display_name = _optional_profile_string(
                profile.get("displayName") or profile.get("fullName") or profile.get("name")
            )
            if display_name is not None and (
                len(display_name) > 200
                or any(ord(character) < 32 for character in display_name)
            ):
                raise StudentAuthorizationError("Student profile display name is invalid.")
            return AuthenticatedStudent(
                uid=uid.strip(),
                student_id=student_id,
                display_name=display_name,
                opted_out=profile.get('optOutFlag', False) is not False,
                consent_revision=consent_revision(profile),
                deletion_pending=profile.get('faceDataDeletionStatus') == 'pending',
            )
        except (AuthenticationError, StudentAuthorizationError):
            raise
        except DependencyUnavailableError:
            raise
        except Exception as error:
            raise StudentAuthorizationError(
                "Authenticated student profile is invalid."
            ) from error


def _firestore_client(admin_firestore: Any) -> Any:
    """Create a production or explicitly emulator-only Firestore client."""
    _firebase_app_options()  # Also validate if another component initialized Admin.

    if not os.getenv("FIRESTORE_EMULATOR_HOST"):
        return admin_firestore.client()

    project_id = _firebase_project_id()
    if not project_id:
        raise DependencyUnavailableError(
            "A Firebase project ID is required with the Firestore emulator."
        )
    try:
        from google.auth.credentials import AnonymousCredentials
        from google.cloud import firestore as google_firestore
    except ImportError as error:
        raise DependencyUnavailableError(
            "Google Cloud Firestore dependencies are unavailable."
        ) from error
    return google_firestore.Client(
        project=project_id,
        credentials=AnonymousCredentials(),
    )


def _optional_profile_string(value: Any) -> str | None:
    if not isinstance(value, str) or not value.strip():
        return None
    return value.strip()


def _error_response(
    status: int,
    code: str,
    message: str,
    *,
    recognized: bool | None = None,
) -> tuple[Response, int]:
    payload: dict[str, Any] = {
        "success": False,
        "error": code,
        "message": message,
    }
    if recognized is not None:
        payload["recognized"] = recognized
    return jsonify(payload), status


def _face_image_error_code(error: InvalidImageError) -> str:
    """Return the specific mobile error code for a rejected face photograph."""

    if isinstance(error, NoFaceDetectedError):
        return "no_face_detected"
    if isinstance(error, MultipleFacesDetectedError):
        return "multiple_faces_detected"
    return "invalid_face_image"


def _bearer_token() -> str:
    header = request.headers.get("Authorization", "")
    scheme, separator, token = header.partition(" ")
    if separator != " " or scheme.lower() != "bearer" or not token.strip():
        raise AuthenticationError(
            "Authorization header must contain a Firebase Bearer token."
        )
    if " " in token.strip():
        raise AuthenticationError("Authorization Bearer token is malformed.")
    return token.strip()


def _json_object() -> Mapping[str, Any]:
    data = request.get_json(silent=True)
    if not isinstance(data, Mapping):
        raise ValueError("Request body must be a JSON object.")
    supplied_identity = IDENTITY_BODY_FIELDS.intersection(data)
    if supplied_identity:
        raise ValueError(
            "Student identity must come from the Firebase token, not the request body."
        )
    return data


def _image_string(value: Any, *, max_characters: int) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Image data must be a non-empty base64 string.")
    image = value.strip()
    if len(image) > max_characters:
        raise ValueError("One or more images exceed the per-image size limit.")
    return image


def create_mobile_app(
    *,
    enrollment_store: MobileEnrollmentStore | None = None,
    token_verifier: StudentTokenVerifier | None = None,
    image_decoder: Callable[[str], Any] = decode_base64_image,
    embedding_generator: Callable[[Any], Any] = generate_single_embedding,
    max_request_bytes: int = DEFAULT_MAX_REQUEST_BYTES,
    max_image_characters: int = DEFAULT_MAX_IMAGE_CHARACTERS,
    privacy_service: FacePrivacyService | None = None,
    attendance_boundary: Callable | None = None,
    checkin_clock: Callable[[], int] = now_ms,
) -> Flask:
    """Create the mobile API with replaceable boundaries for focused testing."""

    if enrollment_store is None:
        configured_directory = os.getenv("FACEROLL_ENROLLMENT_DIR")
        directory = (
            Path(configured_directory).expanduser()
            if configured_directory
            else Path.home() / ".local" / "share" / "faceroll" / "enrollments"
        )
        enrollment_store = MobileEnrollmentStore(directory)
    verifier = token_verifier or FirebaseStudentTokenVerifier()
    owns_privacy_service = privacy_service is None
    privacy = privacy_service or FacePrivacyService(enrollment_store, FirebaseFaceProfiles())
    attendance_database = attendance_boundary or firebase_attendance_boundary

    app = Flask(__name__)
    from .invitations import invitation_blueprint
    app.register_blueprint(invitation_blueprint())
    app.config["MAX_CONTENT_LENGTH"] = max_request_bytes
    app.extensions['face_privacy'] = privacy
    if owns_privacy_service:
        privacy.start()
    request_logging = os.getenv("FACEROLL_REQUEST_LOGGING", "").lower() in {
        "1",
        "true",
        "yes",
        "on",
    }
    location_diagnostics = (
        os.getenv('FACEROLL_LOCATION_DIAGNOSTICS') == '1'
        and os.getenv('FACEROLL_DEMO_MODE') == '1'
        and os.getenv('FACEROLL_FIREBASE_MODE') == 'emulator'
        and bool(os.getenv('FIRESTORE_EMULATOR_HOST'))
        and bool(os.getenv('FIREBASE_AUTH_EMULATOR_HOST'))
    )
    if request_logging or location_diagnostics:
        app.logger.setLevel(logging.INFO)

    def log_request_stage(stage: str, **fields: Any) -> None:
        if not request_logging:
            return
        details = " ".join(f"{key}={value}" for key, value in fields.items())
        app.logger.info("faceroll_stage=%s %s", stage, details)

    @app.before_request
    def log_request_started() -> None:
        g.faceroll_started_at = time.monotonic()
        if request.path == '/attendance/check-in':
            g.checkin_received_at_ms = checkin_clock()
        log_request_stage(
            "request_started",
            method=request.method,
            path=request.path,
            content_length=request.content_length or 0,
        )

    @app.after_request
    def log_request_completed(response: Response) -> Response:
        if request.path == '/attendance/check-in':
            response.headers['Cache-Control'] = 'no-store'
        started_at = getattr(g, "faceroll_started_at", None)
        elapsed_ms = (
            round((time.monotonic() - started_at) * 1000)
            if isinstance(started_at, float)
            else -1
        )
        log_request_stage(
            "request_completed",
            method=request.method,
            path=request.path,
            status=response.status_code,
            elapsed_ms=elapsed_ms,
        )
        return response

    def student_required(handler: Callable[..., Response | tuple[Response, int]]):
        @wraps(handler)
        def wrapped(*args: Any, **kwargs: Any):
            try:
                authentication_started_at = time.monotonic()
                log_request_stage("authentication_started", path=request.path)
                student = verifier.verify(_bearer_token())
                if request.path in ('/enroll', '/recognize'):
                    if student.opted_out:
                        raise FacePrivacyError()
                    if student.deletion_pending:
                        raise FacePrivacyError('face_deletion_pending')
                    privacy.check(student.uid, student.consent_revision)
                log_request_stage(
                    "authentication_completed",
                    path=request.path,
                    elapsed_ms=round(
                        (time.monotonic() - authentication_started_at) * 1000
                    ),
                )
            except AuthenticationError as error:
                return _error_response(401, "authentication_required", str(error))
            except StudentAuthorizationError as error:
                return _error_response(403, "student_required", str(error))
            except DependencyUnavailableError as error:
                return _error_response(503, "authentication_unavailable", str(error))
            except FacePrivacyError as error:
                return _error_response(403, error.code, 'Facial recognition is disabled or your preference changed.')
            except Exception:
                return _error_response(503, 'face_preference_unavailable', 'Face preferences could not be verified.')
            return handler(student, *args, **kwargs)

        return wrapped

    @app.errorhandler(RequestEntityTooLarge)
    def request_too_large(_error: RequestEntityTooLarge):
        return _error_response(
            413,
            "request_too_large",
            f"Request exceeds the {max_request_bytes}-byte limit.",
        )

    @app.get("/health")
    def health():
        return jsonify(
            {
                "status": "ok",
                "service": "FaceRoll Mobile Recognition API",
                "api_version": API_VERSION,
                "model": SETTINGS.model_name,
                "detector": SETTINGS.detector_backend,
                "distance_metric": SETTINGS.distance_metric,
                "threshold": SETTINGS.distance_threshold,
                "embedding_dimension": SETTINGS.embedding_dimension,
                "schema_version": SETTINGS.embedding_schema_version,
                "embedding_version": SETTINGS.embedding_version,
                "enrollment_samples": ENROLLMENT_SAMPLE_COUNT,
            }
        )

    @app.post("/enroll")
    @student_required
    def enroll(student: AuthenticatedStudent):
        try:
            data = _json_object()
            images = data.get("images")
            if not isinstance(images, list) or len(images) != ENROLLMENT_SAMPLE_COUNT:
                raise ValueError(
                    f"Enrollment requires exactly {ENROLLMENT_SAMPLE_COUNT} images."
                )

            vectors = []
            privacy.begin_enrollment(student.uid, student.consent_revision)
            log_request_stage("enrollment_payload_validated", sample_count=len(images))
            for sample_number, value in enumerate(images, start=1):
                privacy.check(student.uid, student.consent_revision)
                sample_started_at = time.monotonic()
                log_request_stage(
                    "embedding_started",
                    sample=sample_number,
                    sample_count=ENROLLMENT_SAMPLE_COUNT,
                )
                try:
                    encoded = _image_string(value, max_characters=max_image_characters)
                    decoded = image_decoder(encoded)
                    try:
                        generated = embedding_generator(decoded)
                        vectors.append(tuple(float(item) for item in generated))
                    finally:
                        del decoded
                except InvalidImageError as error:
                    # Keep the subclass so the response can report a specific code.
                    raise type(error)(
                        f"Enrollment photo {sample_number}: {error}"
                    ) from error
                log_request_stage(
                    "embedding_completed",
                    sample=sample_number,
                    sample_count=ENROLLMENT_SAMPLE_COUNT,
                    elapsed_ms=round((time.monotonic() - sample_started_at) * 1000),
                )

            record = EnrollmentRecord.create(
                student_uid=student.uid,
                student_id=student.student_id,
                display_name=student.display_name,
                vectors=vectors,
            )
            privacy.save_enrollment(record, student.consent_revision)
            log_request_stage(
                "enrollment_saved",
                sample_count=len(record.embeddings),
                model=record.model,
            )
            return jsonify(
                {
                    "success": True,
                    "uid": student.uid,
                    "sample_count": len(record.embeddings),
                    "model": record.model,
                    "message": "Face enrollment saved successfully.",
                }
            )
        except RequestEntityTooLarge:
            raise
        except FacePrivacyError as error:
            return _error_response(403, error.code, 'Facial recognition is disabled or your preference changed.')
        except ValueError as error:
            return _error_response(400, "invalid_request", str(error))
        except InvalidImageError as error:
            return _error_response(422, _face_image_error_code(error), str(error))
        except RecognitionCoreError as error:
            return _error_response(500, "enrollment_failed", str(error))
        except Exception:
            app.logger.exception("Unexpected mobile enrollment failure")
            return _error_response(
                500, "internal_error", "Enrollment could not be completed."
            )
        finally:
            # Request image strings and temporary vectors are request-scoped only.
            images = None
            vectors = None

    @app.post("/recognize")
    @student_required
    def recognize(student: AuthenticatedStudent):
        try:
            privacy.check(student.uid, student.consent_revision, existing=True)
            data = _json_object()
            encoded = _image_string(
                data.get("image"), max_characters=max_image_characters
            )
            record = enrollment_store.load(student.uid)
            decoded = image_decoder(encoded)
            try:
                query_vector = embedding_generator(decoded)
            finally:
                del decoded
            result = verify_embedding(query_vector, record.enrolled_vectors)
            privacy.check(student.uid, student.consent_revision, existing=True)
            return jsonify(
                {
                    "success": True,
                    "recognized": result.recognized,
                    "uid": student.uid if result.recognized else None,
                    "distance": result.distance,
                    "threshold": result.threshold,
                    "confidence": result.confidence,
                    "model": result.model,
                }
            )
        except RequestEntityTooLarge:
            raise
        except FacePrivacyError as error:
            return _error_response(403, error.code, 'Facial recognition is disabled or your preference changed.', recognized=False)
        except ValueError as error:
            return _error_response(400, "invalid_request", str(error), recognized=False)
        except EnrollmentNotFoundError as error:
            return _error_response(404, "not_enrolled", str(error), recognized=False)
        except InvalidImageError as error:
            return _error_response(
                422, _face_image_error_code(error), str(error), recognized=False
            )
        except RecognitionCoreError as error:
            return _error_response(500, "recognition_failed", str(error), recognized=False)
        except Exception:
            app.logger.exception("Unexpected mobile recognition failure")
            return _error_response(
                500,
                "internal_error",
                "Recognition could not be completed.",
                recognized=False,
            )
        finally:
            query_vector = None

    @app.delete("/enrollment")
    @student_required
    def delete_enrollment(student: AuthenticatedStudent):
        try:
            deleted, deletion_status = privacy.delete(student.uid)
            if not deleted and deletion_status not in ('pending', 'deleted') and not student.opted_out:
                return _error_response(
                    404,
                    "not_enrolled",
                    "No local enrollment exists for the authenticated student.",
                )
            return jsonify(
                {
                    "success": True,
                    "uid": student.uid,
                    "message": "Face enrollment deleted successfully.",
                    "deletionStatus": deletion_status,
                }
            )
        except StorageError as error:
            return _error_response(500, "deletion_failed", str(error))
        except Exception:
            app.logger.exception("Unexpected enrollment deletion failure")
            return _error_response(
                500, "internal_error", "Enrollment could not be deleted."
            )

    @app.post('/attendance/check-in')
    @student_required
    def attendance_check_in(student: AuthenticatedStudent):
        payload = None
        try:
            # A reverse proxy must supply trusted scheme information through
            # deployment middleware; arbitrary forwarded headers are not trusted.
            if not request.is_secure:
                raise AttendanceError(400, 'https_required')
            if request.args:
                raise CheckInContractError()
            payload = validate_check_in_request(request.get_json(silent=True))
            if payload['image'] is not None and len(payload['image']) > max_image_characters:
                raise CheckInContractError()

            def verify_request():
                recognized = True
                if not student.opted_out:
                    privacy.check(student.uid, student.consent_revision, existing=True)
                    record = enrollment_store.load(student.uid)
                    decoded = image_decoder(payload['image'])
                    try:
                        vector = embedding_generator(decoded)
                    finally:
                        del decoded
                    try:
                        recognized = verify_embedding(vector, record.enrolled_vectors).recognized
                    finally:
                        vector = None
                # Recheck revoked/disabled tokens and consent after slow inference.
                current = verifier.verify(_bearer_token())
                if current.uid != student.uid:
                    raise AuthenticationError('Firebase identity changed during check-in.')
                if (current.opted_out != student.opted_out or current.consent_revision != student.consent_revision
                        or (not student.opted_out and current.deletion_pending)):
                    raise FacePrivacyError('face_preference_changed')
                if not student.opted_out:
                    privacy.check(student.uid, student.consent_revision, existing=True)
                return recognized

            client, transact = attendance_database()
            result = check_in(student, payload, client, transact, verify_request,
                server_id=privacy.server_id, received_at_ms=g.checkin_received_at_ms, clock=checkin_clock)
            response = jsonify(result)
            response.headers['Cache-Control'] = 'no-store'
            return response
        except RequestEntityTooLarge:
            raise
        except CheckInContractError:
            return _error_response(400, 'invalid_check_in_request', 'Invalid check-in payload.')
        except AttendanceError as error:
            if error.code in ('location_outside_zone', 'location_uncertain', 'location_inaccurate'):
                if location_diagnostics and error.location_details is not None:
                    measurements = error.location_details
                    app.logger.info(
                        'faceroll_location_diagnostic reason=%s distance_m=%.1f gps_accuracy_m=%.1f '
                        'radius_m=%.1f outside_by_m=%.1f required_radius_m=%.1f zone_source=%s face_check=%s',
                        error.code, measurements['distance_m'], measurements['gps_accuracy_m'],
                        measurements['radius_m'], measurements['outside_by_m'], measurements['required_radius_m'],
                        measurements['zone_source'], 'not_used_opt_out' if student.opted_out else 'passed')
                return _error_response(403, 'location_unverified', 'Location could not be verified. Refresh and try again, or ask your instructor for help.')
            return _error_response(error.status, error.code, str(error))
        except AuthenticationError:
            return _error_response(401, 'authentication_required', 'Sign in again before checking in.')
        except StudentAuthorizationError:
            return _error_response(403, 'student_required', 'Only authenticated student accounts may check in.')
        except FacePrivacyError as error:
            return _error_response(403, error.code, 'Facial recognition is disabled or your preference changed.')
        except EnrollmentNotFoundError:
            return _error_response(404, 'not_enrolled', 'Fresh face enrollment is required.')
        except InvalidImageError as error:
            return _error_response(422, _face_image_error_code(error), 'Use a clear photo containing exactly one face.')
        except (DependencyUnavailableError, StorageError):
            return _error_response(503, 'check_in_unavailable', 'Check-in is temporarily unavailable. Try again.')
        except RecognitionCoreError:
            return _error_response(503, 'recognition_unavailable', 'Face verification is temporarily unavailable.')
        except Exception:
            # Do not log exception text or tracebacks: dependencies can include
            # image/position payloads in their exceptions.
            app.logger.error('Attendance check-in could not be completed.')
            return _error_response(503, 'check_in_unavailable', 'Check-in is temporarily unavailable. Try again.')
        finally:
            payload = None

    return app


def main() -> None:
    """Run a local development server; production deployment should use WSGI."""

    from .runtime_config import firebase_environment
    firebase_environment()
    host = os.getenv("FACEROLL_API_HOST", "127.0.0.1")
    port = int(os.getenv("FACEROLL_API_PORT", "5055"))
    tls_cert = os.getenv("FACEROLL_TLS_CERT")
    tls_key = os.getenv("FACEROLL_TLS_KEY")
    if bool(tls_cert) != bool(tls_key):
        raise RuntimeError("FACEROLL_TLS_CERT and FACEROLL_TLS_KEY must be configured together.")
    if not tls_cert and host not in ('127.0.0.1', 'localhost', '::1'):
        raise RuntimeError('A network-facing API requires TLS. Bind a reverse-proxy backend to loopback.')
    ssl_context = (tls_cert, tls_key) if tls_cert and tls_key else None
    create_mobile_app().run(host=host, port=port, debug=False, ssl_context=ssl_context)


if __name__ == "__main__":
    main()
