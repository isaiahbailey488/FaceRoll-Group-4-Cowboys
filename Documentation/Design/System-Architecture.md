# FaceRoll System Architecture

## Overview

FaceRoll consists of an Expo SDK 58 student mobile application, a Firebase-hosted instructor dashboard, Firebase Authentication and Cloud Firestore, and Python services for mobile check-in and classroom recognition. Both recognition workflows use the shared `Facenet512` core in `FaceRoll-System/recognition/faceroll_recognition`.

```text
Student Mobile App --> Firebase Authentication
                   --> Cloud Firestore (authorized profile/course/session data)
                   --> Recognition API --> Encrypted local enrollment store
                                       --> Cloud Firestore (verified attendance)

Instructor Dashboard --> Firebase Authentication and Cloud Firestore
                     --> Windows Recognition Bridge --> Webcam capture
                                                    --> Docker recognition worker
```

## Student Workflow

1. The student registers or signs in through Firebase Authentication. Profile information and facial-recognition preferences are stored in `users`.
2. The student joins a course through a QR-code invitation. The authenticated backend validates the invitation and creates or reactivates the student's course membership in `enrollments`.
3. Students who enable facial recognition enroll using three guided photographs. The authenticated Flask API generates three validated FaceNet512 embeddings and saves the enrollment record encrypted on the recognition computer. The API processes the photographs in memory without saving the raw enrollment images.
4. The app reads the student's available sessions and obtains a fresh foreground location sample for check-in. Both mobile check-in modes require an enabled classroom zone.
5. The app sends one HTTPS request to `POST /attendance/check-in`, with a Firebase ID token, session information, location, and a photograph when facial recognition is enabled. Opted-out students send no photograph and need no face enrollment.
6. The backend verifies identity, active course membership, consent, session policy, and classroom location. For opted-in students, it also verifies their face against their own enrollment.
7. The backend atomically writes attendance and a private check-in receipt through the Firebase Admin SDK. Firestore rules deny direct student attendance writes. Repeated accepted check-ins return the original result when it is still valid, rather than creating another record or overwriting an instructor's decision.
8. The student reviews attendance activity from Firestore. Phone coordinates and raw photographs are not saved in Firestore.

## Instructor Workflow

1. The instructor signs in to the Firebase-hosted dashboard.
2. The instructor manages owned courses, classroom zones, student rosters, attendance policies, and attendance records. Firestore rules enforce role and course-ownership restrictions.
3. Starting a live session saves its attendance policy and classroom-zone snapshot, then contacts the local Windows recognition bridge. The dashboard tracks startup, active, closing, and failure states so interrupted sessions can be recovered.
4. The bridge starts webcam capture and a Docker recognition worker. The worker uses the shared FaceNet512 core and local encrypted enrollments, limited to the active course roster and current facial-recognition permissions.
5. The dashboard polls the bridge for recognition events and writes matching attendance records to Firestore. Rules recheck course ownership, membership, session policy, and facial-recognition permission.
6. The instructor can manually mark an unrecorded enrolled student Present or Late during an active session, correct existing attendance through the student profile, and filter or export reports. Manual attendance records identify the recording instructor and time.

## Shared Data

| Firestore collection | Responsibility |
|---|---|
| `users` | Student and instructor profiles, roles, and recognition preferences |
| `courses` | Course names, identifiers, instructor ownership, and classroom zones |
| `enrollments` | Student course memberships and membership status |
| `sessions` | Session lifecycle, attendance policies, and classroom-zone snapshots |
| `attendance` | Student attendance status, method, time, and instructor attribution where applicable |
| `attendanceCheckIns` | Private backend check-in receipts used to recognize duplicate phone requests |
| `courseInvitations` / `courseInvitationHeads` | Backend-managed course invitations |
| `instructorStudentAccess` | Membership or attendance evidence used to authorize instructor access to student profiles |
| `instructor_settings` | Instructor-specific attendance configuration |

## Recognition Services

The Flask recognition API and Windows recognition bridge are separate services:

- The API handles authenticated enrollment, facial verification, embedding deletion, and backend-verified mobile attendance.
- The Windows bridge controls webcam capture and the Docker worker, and exposes session status and recognition events to the dashboard. Windows is the current supported classroom setup.
- Both workflows use the same FaceNet512 implementation and encrypted enrollment format. Embeddings remain on the recognition computer rather than in Firestore.
- The API maintains consent and deletion state and refreshes the local permission file used by classroom recognition. It must run alongside the classroom worker so opted-out students are excluded from identification.
- Opt-out preserves attendance history and allows location-only mobile check-in. Opting back in requires confirmed deletion and fresh face enrollment.

