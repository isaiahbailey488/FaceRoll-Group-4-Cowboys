# FaceRoll Recognition Setup on Windows

The mobile API and classroom worker use the same FaceNet512 core and encrypted enrollment format. Students enroll through the mobile app using three guided photographs. Classroom recognition reads those enrollments through the shared core; separate `enroll_student.py` and `webcam_enroll.py` scripts are not part of the current setup.

Use this guide on the instructor's Windows computer with a complete clone of the source repository. The final-deliverables ZIP contains documents rather than the software needed to run FaceRoll.

## Prerequisites

- Node.js 22.13 or later within the 22.x series, or 24.3 or later within the 24.x series, with npm. These versions satisfy the installed Expo SDK 58 package's Node requirement.
- Python 3.10, recommended for the pinned recognition dependencies. The package supports Python 3.10 through 3.12.
- Java 21 and the Firebase CLI for local Firebase emulators.
- Docker Desktop with the WSL 2 backend and a working webcam for classroom recognition.
- mkcert, available through the [official Windows installation instructions](https://github.com/FiloSottile/mkcert#windows), and a local certificate authority trusted on the instructor computer and student phones.
- An Expo SDK 58-compatible Expo Go application on the student phone. The current launcher explicitly starts Expo in Go mode.

Keep the phone and instructor computer on the same Wi-Fi network with device-to-device access. Follow the [connection guide](../../scripts/DEMO.md) for certificate trust and firewall ports.

> **Note:** Tailscale is a VPN tool that creates a private, encrypted network between devices. We used it during campus testing and demonstrations to work around school Wi-Fi restrictions that blocked communication between the phone and instructor computer. It is optional for the standard same-Wi-Fi setup.

## Install Dependencies

From the repository root in PowerShell:

```powershell
npm.cmd ci
npm.cmd install --global firebase-tools
Set-Location FaceRoll-System/recognition
if (-not (Test-Path -LiteralPath .venv/Scripts/python.exe)) {
    py -3.10 -m venv .venv
}
& ./.venv/Scripts/python.exe -m pip install --upgrade pip setuptools wheel
& ./.venv/Scripts/python.exe -m pip install -e '.[api,test]'
Set-Location ../..
```

For an existing installation, reuse its configured virtual environment. The first embedding operation may download the FaceNet512 model weights. Start Docker Desktop and wait until `docker info` succeeds before running the launcher, including `demo:check`.

Verify that the tools are available in the same PowerShell window:

```powershell
node --version
npm.cmd --version
java -version
firebase.cmd --version
docker info
mkcert -version
```

If `java -version` reports an older Java installation, correct `JAVA_HOME` and `PATH` and reopen PowerShell before continuing. Install the local certificate authority once with `mkcert -install`, as described in the [connection guide](../../scripts/DEMO.md#https-lan-certificate-setup).

## Configure the Classroom Map

The instructor needs a HERE browser API key for the classroom map and address search. From the repository root:

```powershell
Set-Location FaceRoll-System/Instructor-Dashboard
if (-not (Test-Path -LiteralPath .env)) {
    Copy-Item -LiteralPath .env.example -Destination .env
}
Set-Location ../..
```

Edit `FaceRoll-System/Instructor-Dashboard/.env` and replace `your_here_api_key` with the authorized key. Its allowed origins must include the dashboard address printed by the launcher, normally `http://127.0.0.1:5001`; include `http://localhost:5001` if that address is used. If Hosting reports a different port, authorize that origin too.

The launcher generates `public/js/runtime-config.js` from this configuration. Restart the launcher after changing the key. A missing or rejected key prevents map/search setup, and both mobile attendance modes require a saved, enabled classroom zone.

## Start the Local System

From the repository root:

```powershell
npm.cmd run demo:check
npm.cmd run demo -- --local
```

The check validates the Python environment, CLI tools, running Docker engine, and TLS configuration. In LAN mode it can generate or refresh a server certificate using the existing mkcert authority. It does not start services, check occupied service ports, validate the HERE key, or prove phone connectivity. The actual launch checks occupied ports separately. Complete the certificate and network setup described in the [connection guide](../../scripts/DEMO.md) before testing on a phone. Local overrides are documented in the root `.env.demo.example` file.

The launcher starts the Firebase emulators, dashboard hosting, recognition API, Windows bridge, and Expo development server. Use the dashboard URL and secure mobile QR code printed by the launcher. Do not point the phone at the API's default loopback HTTP address.

The launcher uses local Firebase emulators. Accounts and course data on a fresh installation are separate from hosted Firebase accounts and from another instructor computer's demo data. Hosted deployment requires the separate [production configuration](../../README.md#production-configuration).

## Check Enrollment and Attendance

1. Open the printed dashboard URL on the instructor computer. Register an instructor account for a fresh local installation, or sign in to an existing local account. Create a course and save an enabled classroom zone.
2. Open the app using the launcher's HTTPS LAN QR code. Register or sign in on the phone and join the course using its invitation QR code. The app-launch QR and course-invitation QR serve different purposes.
3. With facial recognition enabled, complete three-photo enrollment.
4. Start an attendance session from the dashboard.
5. Submit a mobile face-plus-location check-in, or opt out and submit a location-only check-in. Both modes require a valid classroom location and active course membership.
6. Confirm that the phone's Recent Activity and the dashboard show the same attendance result.
7. For classroom-camera recognition, keep the API running alongside the bridge and Docker worker. The worker uses the active course roster and current consent permissions.

For mobile check-in, allow foreground location access and precise location where the phone offers it. The current classroom radius is 1–15 meters. The reported distance from the pin plus the location accuracy estimate must fit inside that radius; indoor GPS may be too imprecise even when a student is physically in the room. An instructor can use manual attendance when the phone cannot establish a valid location.

See the [API contract](Mobile-Recognition-API.md), [opt-out workflow](Facial-Recognition-Opt-Out.md), and [check-in validation checklist](../../README.md#check-in-validation) for detailed behavior and physical-device checks.

## Enrollment Storage

The demo launcher selects its enrollment directory and embedding-key file. To override its data locations, set `FACEROLL_ENROLLMENT_DIR`, `FACEROLL_EMBEDDING_KEY_FILE`, `FACEROLL_EMULATOR_DATA_DIR`, or `FACEROLL_DEEPFACE_HOME` in `.env.demo` or the terminal environment. For a separately started API, configure `FACEROLL_ENROLLMENT_DIR` and either `FACEROLL_EMBEDDING_KEY` or `FACEROLL_EMBEDDING_KEY_FILE`, along with the intended Firebase environment.

On Windows the launcher defaults to these locations:

| Data | Default location |
|---|---|
| Encrypted enrollment records and consent/deletion state | `%LOCALAPPDATA%\FaceRoll\enrollments` |
| Embedding encryption key | `%LOCALAPPDATA%\FaceRoll\embedding-storage.key` |
| Firebase emulator export | `%LOCALAPPDATA%\FaceRoll\firebase-emulator-data` |
| Recognition model cache | `%LOCALAPPDATA%\FaceRoll\model-cache` |
| Server certificates and keys | `%LOCALAPPDATA%\FaceRoll\tls` |

The launcher creates a missing embedding key and reuses an existing one. Preserve the matching key when moving or backing up enrollments, and preserve the privacy-state files in the enrollment directory. A new key cannot decrypt old records. Use the normal shutdown procedure so emulator accounts and attendance can be exported.

Enrollment records contain encrypted embeddings rather than raw enrollment photographs. Keep credentials, key files, enrollment records, and runtime captures out of source control. See the [embedding schema](Face-Embedding-Schema.md) for the format and [opt-out guide](Facial-Recognition-Opt-Out.md) for deletion and consent state.

## Automated Checks

From the repository root:

```powershell
npm.cmd run test:demo
npm.cmd run test:contracts
npm.cmd run test:course-join
& FaceRoll-System/recognition/.venv/Scripts/python.exe -m pytest FaceRoll-System/recognition/tests -q
npm.cmd --prefix FaceRoll-System/Instructor-Dashboard test
```

Tests that require Firebase emulators need their documented isolated environment. The [project validation guide](../../README.md#check-in-validation) lists the HTTPS and emulator checks. Automated results do not replace phone camera, location, and certificate-trust checks.

## Troubleshooting and Shutdown

- If a phone cannot connect, check certificate trust and device connectivity using the addresses printed by the launcher.
- If a service port is occupied, stop the earlier demo before starting another instance.
- If classroom recognition does not start, confirm Docker Desktop is running and Windows permits webcam access.
- If no student is recognized, confirm active course membership, a current enrollment, and permission to use facial recognition. Opted-out students are excluded from classroom identification.
- If mobile check-in is rejected, review the displayed location, session, membership, or face-verification message before retrying.

End the classroom session in the dashboard, then press `Ctrl+C` once in the launcher terminal. Wait for export and shutdown to finish before closing PowerShell. Check for export errors; a forced close, crash, or failed export can lose changes since the last successful save.
