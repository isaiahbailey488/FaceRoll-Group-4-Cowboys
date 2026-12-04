# FaceRoll Team Contributions

## Isaiah Bailey:
- Developed and improved the instructor dashboard, including styling and interface updates
- Co-Developed Facial Recognition Capture w/ Gabriel Oniyitan
- Designed Database Structure 
- Updated Documentation
- Revised SRS & Project plan
- Unified mobile and classroom facial recognition around the shared FaceNet512 core
- Made sure raw enrollment photographs are not permanently stored
- Added security measures to mobile app requests, including Firebase ID-token verification
- Configured HTTPS/TLS connections and certificate trust for communication between phones and the recognition server, with HTTPS-only endpoint validation
- Removed duplicated recogntion model from instructor side
- Implemented QR-code course invitations and mobile course joining
- Implemented facial-recognition opt-out and related consent and enrollment-deletion workflows
- Improved Firebase loading performance, caching, live updates, and connection recovery
- Added mobile geolocation for attendance check-in with help from Cade Powell
- Added access-control policies for user roles and instructor course ownership
- Added attendance policies for check-in windows and attendance status
- Implemented AES-256-GCM encryption for locally stored facial embeddings and enrollment records
- Added authentication guards and login redirects for unauthorized or expired sessions on the mobile app and instructor dashboard
- Added automated tests for facial recognition, course enrollment, dashboard features, and mobile attendance
- Implemented attendance report exporting
- Improved live-session recovery and lifecycle handling


## Austin Woodruff

- Mobile application developer
- Mobile UI/UX designer
- Frontend mobile developer
- Full-stack mobile developer

## Cade Powell

- Developed Student Mobile App
- Co-Developed Facial Recognition Capture
- Mobile UI/UX designer
- Assisted in implementing geofencing
- Updated documentation and maintained Trello board
- Ensured privacy by not storing any raw images from mobile side
- Implemented opt-out option for mobile facial recognition
- Connected mobile data to Firestore DB
- Quality Assurance Tested/fixed unexpected bugs

## Gabriel Oniyitan

- Instructor dashboard developer
- Artificial intelligence and backend developer
- Facial recognition system development
- Researched and evaluated facial recognition technologies
- Developed facial recognition functionality using DeepFace and OpenCV
- Assisted with integrating facial recognition into the attendance system
- Tested facial recognition accuracy and functionality
- Assisted with backend troubleshooting and debugging
- Conducted quality assurance testing and identified application issues
- Contributed to system integration and functionality testing
- Developed troubleshooting procedures for the maintenance manual
- Assisted with technical documentation and project deliverables
- Contributed to final system testing and project preparation

## Moses Ojo

- Mobile application developer
- Mobile UI/UX designer
- Frontend mobile developer
- Full-stack mobile developer
- Built the in-app Help & FAQ screen with expandable answers on checking in, joining a course, face enrollment, and privacy, linked from Profile > Account Settings
- Designed and implemented the "Before you scan" tips card on the face enrollment and check-in screens (remove hats and sunglasses, face the light, keep only one person in frame)
- Replaced generic face-recognition errors with clear, specific hints for students (no face detected, multiple faces detected, face not matched, unclear photo, connection problems)
- Added distinct error codes to the recognition API for "no face detected" and "multiple faces detected," and updated the automated tests to cover them
- Added a repeated-failure recovery flow, so after several failed check-in attempts, students are offered options to re-enroll their face or have their instructor mark them present
- Created and revised the Data Flow Diagram, including the geofencing and attendance verification flow
- Wrote the User Manual's Getting Started, Features and Functions, Troubleshooting, Contact, and FAQ sections
- Completed the Maintenance Plan, including configuration, backup and restoration, security, monitoring, troubleshooting, and update/rollback procedures
- Tested the mobile app on iPhone after major updates and documented the configuration needed to run it
