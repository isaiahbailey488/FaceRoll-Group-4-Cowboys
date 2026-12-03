# FaceRoll Test Results

This report records automated checks executed on **December 3, 2026**, against the local working tree. Historical manual outcomes from the team's ATP and UAT are listed separately with their source and date. They were not rerun on a phone or in an interactive browser during this execution.

## Test Environment

| Field | Value |
|---|---|
| Test date | December 3, 2026 (America/Chicago) |
| Execution | Automated local test run requested by Isaiah Bailey |
| Git revision | `0b98190` plus uncommitted working-tree changes |
| Operating system | Windows NT 10.0.26200.0 |
| Node.js | 24.19.0 |
| Python | 3.11.9, recognition virtual environment |
| Java | 21.0.12 |
| Firebase integration environment | Isolated `demo-faceroll-step2` project; Auth on localhost:9289 and Firestore on localhost:8289 |
| Mobile/device environment | Native boundaries simulated in automated screen tests; no physical phone |
| Browser environment | No interactive browser session; real Expo Metro HTTPS, Android bundle, and WebSocket transport exercised |
| Recognition environment | FaceNet512 contract, synthetic vectors, and mocked inference; real-camera recognition accuracy not measured |
| Production Firebase/deployment | Not exercised |

## Automated Results — Executed December 3, 2026

| Suite | Actual result |
|---|---|
| Mobile and shared contracts | **207 passed, 0 failed, 0 skipped** |
| Instructor dashboard | **144 passed, 0 failed, 0 skipped** |
| Recognition backend | **274 passed, 0 failed, 15 skipped** |
| Launcher and HTTPS transport | **22 passed, 0 failed, 0 skipped** |
| Firebase attendance integration — root rules | **14 passed, 0 failed** |
| Firebase attendance integration — dashboard rules | **14 passed, 0 failed** |
| TypeScript | **Passed; exit code 0, no compiler diagnostics** |

The Firebase rows are two runs of the same 14 test cases, one for each maintained rule file. They are not 28 different test cases.

### Commands Used

Run from the repository root in PowerShell after installing dependencies:

```powershell
node --test shared/*.test.js
node --test FaceRoll-System/Instructor-Dashboard/tests/*.test.js
& FaceRoll-System/recognition/.venv/Scripts/python.exe -m pytest FaceRoll-System/recognition/tests -q --tb=short
node --test scripts/*.test.js
node scripts/verify-step2.cjs
node node_modules/typescript/bin/tsc --noEmit
```

### Skips and Warnings

- The general Python run skipped the 14 emulator-only cases because it did not enable their isolated environment. Those cases subsequently passed against both rule files in the separate Firebase runs.
- One symbolic-link storage test was skipped on this Windows environment. It is not counted as passing.
- Python runs emitted non-failing warnings about future Python-version support in a Google dependency and positional Firestore query filters.
- The executed suites completed with no failed tests. This describes the exercised cases rather than every possible security or device scenario.

## Manual Outcomes Reported in ATP and UAT

These entries are attributed historical results, not new observations from the automated run above.

| Source | Document date/version | Result recorded in the source |
|---|---|---|
| [Acceptance Test Procedure](../Documentation/Testing/Acceptance-Test-Procedure.pdf) | November 15, 2026; version 1.1 | Page 13 reports **9 passed, 0 failed**, covering AT-001 through AT-009. |
| [User Acceptance Testing](../Documentation/Testing/User-Acceptance-Testing.pdf) | November 16, 2026; version 1.1 | Pages 2–4 mark **11 scenarios PASS**, covering UAT-01 through UAT-11. |

The reported scenarios cover account access, enrollment, QR course joining, attendance, manual corrections, reports, classroom settings, facial-recognition opt-out, and location checks. The UAT also reports navigation and performance outcomes. Reported timing and recognition-success claims were not independently measured in this execution.

The [manual test cases](Test-Cases.md) use a separate FR-TC numbering scheme. Their physical-phone, webcam, browser, and deployed-rules procedures were **not executed in this run**. Some procedures reflect an older enrollment/check-in flow; the current system uses three enrollment photographs and requires classroom location for both mobile check-in modes.

### Acceptance and Claims Requiring Follow-Up

- **Client acceptance:** ATP page 13 says review is pending. UAT page 7 selects Full Acceptance, while the extracted signature/date fields are blank. Confirm the actual sign-off and visually inspect those fields.
- **Administrator role assignment:** ATP defect D-001 is marked closed, but [user creation rules](../firestore.rules) do not restrict the initially assigned role. The passing integration cases do not demonstrate that this finding is resolved.
- **Nested biometric fields:** ATP defect D-005 is marked closed, but the rules' prohibited-field check examines top-level keys. Nested-field rejection needs its own fix and verification.
- **Photo spoofing/liveness:** UAT page 6 marks F-07 finished. The current [recognition engine](../FaceRoll-System/recognition/faceroll_recognition/engine.py) does not enable anti-spoofing or implement liveness checks. That closure claim remains unsupported.

These are document/source-review findings, not newly executed failing test cases. They remain open despite the passing automated suites.

## Physical Checks Still Needed

Before treating this report as full system acceptance, record the actual device, browser, tester, date, build, and outcome for:

1. Phone certificate trust, registration/login, and course joining.
2. Real three-photo enrollment, matching and nonmatching faces, and classroom-camera start/recognize/stop.
3. Face-plus-location and opted-out location-only attendance, including pending deletion.
4. Denied permissions, poor/uncertain/outside location, duplicate attempts, session closure, and camera/location lifecycle.
5. Manual corrections, report exports, and agreement between Recent Activity and the instructor dashboard.

Preserve failed or blocked outcomes when adding later runs. Keep raw face photographs, coordinates, credentials, tokens, and embedding vectors out of test evidence.

