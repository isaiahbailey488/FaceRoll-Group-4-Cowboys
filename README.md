# FaceRoll

FaceRoll is a classroom attendance system for students and instructors. It combines a student mobile app, an instructor web dashboard, and facial-recognition services running on the instructor's Windows computer. Instructors can manage courses, open attendance sessions, monitor check-ins, correct records, and export reports. Students can join courses and check in using facial recognition with classroom location, or location only when they opt out of facial recognition.

The project was developed by the Cowboys, Group 4, as a capstone project. The current documented setup uses local Firebase emulators and an Expo Go mobile client, with the instructor computer and student phones communicating over HTTPS on the same Wi-Fi network.

## First-Time Setup

> **At the current stage of the project, first-time system setup is recommended for IT personnel or someone who is technically comfortable.** Installation involves command-line tools, Python dependencies, Docker, Firebase emulators, a HERE map key, HTTPS certificates, phone certificate trust, and network configuration.

Follow these guides in order:

1. **[Instructor Computer and Recognition Setup](Documentation/Technical/Recognition-Setup-Windows.md)** — install the required tools, configure the classroom map, prepare recognition, start the system, and verify enrollment and attendance.
2. **[Phone-to-Computer Connection Guide](scripts/DEMO.md)** — configure same-Wi-Fi communication, certificates and phone trust, check firewall ports, and verify that the phone can reach the computer.

After completing setup, start Docker Desktop, open PowerShell in the repository root, and run:

```powershell
npm.cmd run demo -- --local
```

Use the dashboard address and secure app-launch QR code printed by the launcher. Keep the terminal open while FaceRoll is running. The course-invitation QR used to join a class is separate from the QR used to open the app.

> **Note:** Tailscale is a VPN tool that creates a private, encrypted network between devices. It was used during campus testing and demonstrations to work around school Wi-Fi restrictions that blocked communication between the phone and instructor computer. It is optional for the standard same-Wi-Fi setup.

## How FaceRoll Works

1. The instructor signs in, creates a course, and saves its classroom location and allowed attendance radius.
2. Students register or sign in on the mobile app and join the course using an invitation QR code.
3. Students choose whether to use facial recognition. Students who enable it complete three-photo enrollment; opted-out students do not need face enrollment.
4. The instructor starts a session with the desired attendance settings.
5. Students submit a face-plus-location or location-only check-in. The instructor can also use classroom-camera recognition or record attendance manually.
6. Accepted attendance appears in the student's Recent Activity and the instructor dashboard. Instructors can review, correct, and export the results.

## Student Features

- **Accounts and profiles:** register, sign in, view profile information, and manage facial-recognition preferences.
- **QR-code course joining:** scan an instructor's invitation, review the course information, and confirm membership.
- **Guided face enrollment:** capture Forward, Slightly Left, and Slightly Right photographs, review or retake individual captures, and submit the three-photo enrollment. Re-enrollment replaces the prior enrollment after confirmation.
- **Face-plus-location check-in:** verify a matching face and a fresh classroom location for an active course session.
- **Location-only check-in:** opt out of facial recognition and check in without face enrollment, a camera prompt, or an attendance photograph.
- **Attendance history:** review recent Present, Late, and Absent records and refresh activity after instructor corrections.
- **Privacy controls:** opt out, request deletion of stored facial embeddings, retry pending deletion, and enroll again after opting back in.
- **Help and scanning guidance:** access Help & FAQ, scanning tips, permission guidance, and messages for unavailable sessions, recognition errors, and location failures.
- **Camera controls:** review enrollment with the camera off, explicitly resume after backgrounding, and release the camera when the capture flow ends.
- **Password-reset requests:** request recovery where email delivery is configured. Reset emails are not delivered to inboxes in the local emulator demonstration.

## Instructor Features

### Courses and Student Rosters

- Create and delete owned courses.
- Generate and display course-invitation QR codes.
- Set invitation expiration, renew expired invitations, replace shared codes, or disable new joins.
- View course memberships, search students by name or ID, and manage student enrollments.
- View enrolled students even before they have attendance history.
- See facial-recognition opt-out indicators and individual student attendance history.

### Classroom Location

- Search for classroom addresses using HERE Maps suggestions.
- Place or drag the classroom map pin and view the attendance-radius circle.
- Choose a whole-meter radius from 1 to 15 meters and enable location verification.
- Save location settings separately for each course.
- Freeze the classroom zone when a session starts; later edits apply to subsequent sessions.
- Detect conflicting edits from another tab before saving over newer location settings.

### Sessions and Attendance

- Start, monitor, and end live attendance sessions.
- Configure grace periods, check-in windows, late-check-in permission, and the default status for unrecorded students. Settings are captured when a session starts.
- Restore session state after navigation or a page refresh and handle interrupted session startup.
- Use the instructor computer's webcam to recognize eligible enrolled students, including multiple usable faces in a classroom frame.
- Mark an unrecorded enrolled student Present or Late during an active session, with instructor/time attribution and an optional reason.
- Correct existing attendance through the student profile.
- Apply the configured default status at session end only to students without an existing record.
- Preserve existing attendance when a student repeats a phone check-in.

### Dashboard and Reports

- View attendance summaries and live session records.
- Filter by course, date, attendance status, and student search.
- Review attendance counts and historical attendance percentages.
- Export filtered attendance summaries as CSV files.
- Use cached reads, live updates, and connection recovery to reduce repeated loading.

## Verified Attendance Check-In

| Student preference | Mobile check-in requirements |
|---|---|
| Facial recognition enabled | Active course membership, an open attendance session, an enabled classroom zone, face enrollment, a matching photograph, and a fresh acceptable location. |
| Facial recognition opted out | The same membership, session, and classroom-location requirements, without face enrollment or a photograph. Location-only check-in remains available while embedding deletion is pending. |

The phone sends one authenticated HTTPS request to the recognition API. For opted-in students, the API verifies the submitted face against that student's enrollment before evaluating classroom-location admission. The backend rechecks membership, consent, and session policy before atomically saving attendance through the Firebase Admin SDK. Firestore rules deny direct student attendance writes.

Location collection is automatic and limited to an active foreground check-in flow. A still-fresh reading can be reused for a quick face retake; an expired or rejected reading is replaced on the next attempt. There is no continuous background tracking.

Attendance requires the distance from the classroom pin plus the phone's reported accuracy estimate to fit inside the configured radius. Indoor GPS can be too imprecise, and location verification cannot reliably distinguish adjacent classrooms or floors. Instructors can record or correct attendance manually when verification cannot be completed.

The canonical API format is documented in [checkin.schema.json](FaceRoll-System/recognition/faceroll_recognition/checkin.schema.json). See the [API guide](Documentation/Technical/Mobile-Recognition-API.md) for endpoint details.

## Recognition and Privacy

Mobile face verification and classroom-camera recognition use the same **FaceNet512** core. The API compares a check-in photograph with that student's own enrollment; the classroom worker identifies candidates from the active course roster and current facial-recognition permissions.

- Enrollment records contain three validated embeddings and are encrypted locally with AES-256-GCM.
- Raw enrollment photographs are processed temporarily rather than stored as enrollment records.
- Facial embeddings and precise phone coordinates are not saved in Firestore attendance records.
- Opt-out disables facial processing and requests deletion of stored enrollment on registered recognition computers.
- An offline recognition computer can leave deletion pending until it reconnects. Re-enabling facial recognition requires completed deletion and fresh enrollment.
- Existing attendance history is preserved when a student opts out.
- Shared classroom cameras can capture a frame containing an opted-out student; that student's enrollment is excluded from identification.
- Current face matching does **not** include face-liveness or photo-spoofing protection.

See the [opt-out and deletion guide](Documentation/Technical/Facial-Recognition-Opt-Out.md) and [embedding schema](Documentation/Technical/Face-Embedding-Schema.md) for details.

## System Components

| Component | Technology and role |
|---|---|
| Student mobile app | Expo SDK 58, React Native, TypeScript, and Expo Router; accounts, enrollment, course joining, and check-in. |
| Instructor dashboard | HTML, CSS, and JavaScript with Firebase Hosting; courses, rosters, sessions, manual attendance, and reports. |
| Firebase | Authentication and Firestore; accounts, profiles, memberships, session policies, and attendance metadata. The standard launcher uses local emulators. |
| Recognition API | Python and Flask; authenticated enrollment, consent/deletion handling, face verification, and mobile attendance validation. |
| Classroom recognition | Windows webcam capture with OpenCV, a local Python bridge, and a Docker worker using DeepFace and the shared FaceNet512 core. |
| Classroom mapping | HERE Maps and address search; course-specific classroom pins and attendance zones. |

Windows is the supported instructor-computer setup. The standard launcher targets an Expo SDK 58-compatible Expo Go client. Internet access is needed for dependencies, initial model downloads, mapping, and other external services.

## Repository Structure

| Location | Contents |
|---|---|
| `app/` | Student mobile screens and navigation. |
| `assets/`, `components/`, `hooks/`, `constants/` | Mobile branding, reusable UI, camera/location lifecycle, and styling. |
| `services/` and `shared/` | Client services, shared contracts, attendance policies, and mobile regression tests. |
| `FaceRoll-System/Instructor-Dashboard/` | Instructor website, Firebase configuration, and dashboard tests. |
| `FaceRoll-System/recognition/` | Shared recognition package, API, Windows bridge/worker, and Python tests. |
| `scripts/` | Launcher, HTTPS gateway, and integration/transport verification tools. |
| `Documentation/` | Project deliverables, manuals, architecture, and technical guides. |
| `Testing/` | Manual system test cases and result tracking. |
| `firestore.rules` | Root rules copy used by verification tools; maintained consistently with the dashboard rules. |
| `uI design/` | Standalone dashboard design preview. |

## Documentation

- **[Documentation Index](Documentation/README.md):** project plan, SRS, design documents, ATP, UAT, manuals, change requests, and final presentation.
- **[Instructor Computer Setup](Documentation/Technical/Recognition-Setup-Windows.md):** first-time Windows installation and recognition setup.
- **[Phone Connection Guide](scripts/DEMO.md):** HTTPS LAN certificates, phone trust, ports, and connection checks.
- **[User Manual](Documentation/Manuals/User-Manual/User-Manual.md):** student and instructor workflows with screenshots.
- **[Maintenance Manual](Documentation/Manuals/Maintenance-Manual.pdf):** maintenance documentation.
- **[System Architecture](Documentation/Design/System-Architecture.md):** component responsibilities and data flow.

## Check-In Validation

Run relevant checks from the repository root after installing dependencies:

| Check | Command |
|---|---|
| Launcher regression tests | `npm.cmd run test:demo` |
| Mobile regression tests | `node --test shared/*.test.js` |
| TypeScript | `npx.cmd tsc --noEmit` |
| Instructor dashboard tests | `npm.cmd --prefix FaceRoll-System/Instructor-Dashboard test` |
| Recognition backend tests | `& FaceRoll-System/recognition/.venv/Scripts/python.exe -m pytest FaceRoll-System/recognition/tests -q` |
| Isolated backend/Firebase integration | `npm.cmd run test:step2:emulator` |
| Auth/Firestore HTTPS transport | `npm.cmd run test:step1:https` |
| Real Expo Metro HTTPS, bundle, and WebSockets | `npm.cmd run test:lan:https` |
| Combined HTTPS/Firebase rehearsal | `npm.cmd run test:step6` |

The isolated Firebase checks require Java and the Firebase CLI and use disposable test data. Automated results do not establish that a particular phone trusts the certificates, that indoor GPS satisfies the zone, or that deployed Firebase rules match local files.

Physical checks should cover enrollment, correct and incorrect faces, location-only attendance, camera/location permissions, poor location accuracy, duplicate attempts, closed sessions, opt-out/deletion, manual attendance, report export, and cancellation when leaving or backgrounding the app. Check that the student's Recent Activity and instructor dashboard agree. Keep test evidence free of raw photos, coordinates, tokens, and embeddings.

Manual procedures and results are linked from [Testing/README.md](Testing/README.md). Record the tested environment and actual outcome; do not treat unexecuted checks as passing.

## Production Configuration

The standard setup is a local demonstration/development environment. A fresh computer's emulator accounts and records are separate from hosted Firebase and from another computer's saved demo data.

For a hosted deployment, use the [production environment example](.env.production.example), a trusted HTTPS API endpoint, and normal Firebase Admin credentials or workload identity. Set client `EXPO_PUBLIC_FIREBASE_MODE=production` and backend `FACEROLL_FIREBASE_MODE=production`. Remove emulator URLs, legacy emulator-host variables, `FIREBASE_AUTH_EMULATOR_HOST`, `FIRESTORE_EMULATOR_HOST`, and `FACEROLL_DEMO_MODE`. Keep Admin credentials, encryption keys, and TLS private keys out of public mobile build variables.

Review and deploy the intended project's Firestore rules and indexes through the dashboard's Firebase configuration, and keep both checked-in rules files consistent. Configure a trusted reverse proxy if TLS terminates before the API. Production rollout requires its own security review, deployment configuration, and physical-device validation; running the local demo does not perform those steps.

## Team

**Cowboys — Group 4**

- Gabriel Oniyitan — Team Lead
- Austin Woodruff
- Moses Ojo
- Cade Powell
- Isaiah Bailey

See [CONTRIBUTIONS.md](CONTRIBUTIONS.md) for individual contributions.
