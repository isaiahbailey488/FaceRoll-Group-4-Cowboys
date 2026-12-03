# FaceRoll – User Manual

**Version:** 1.0

**Team Name:** Cowboys

**Date:** October 8th, 2026

## 1. Introduction

FaceRoll is an attendance system that helps instructors manage class attendance and lets students join courses, enroll their faces, and check into classes. It uses facial recognition, which compares a camera image with a student's saved facial information to help confirm their identity. Students can review their recent attendance, while instructors can monitor class sessions, manually correct records, and download reports.

The manual describes the currently working prototype version of the project. The instructor’s computer and student phones communicate to each other through the same Wi-Fi network. The IT support will set up the computer before the program is used for class.

## 2. System Requirements

| User        | Requirements                                                                                                                                                                            |
|-------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Students    | Android phone or iPhone with a working camera; Expo GO using Expo SDK 57; connection to the same Wi-Fi as the instructor computer; camera and location permissions.                     |
| Instructors | A Windows computer running the FaceRoll system; a modern browser such as Google Chrome or Microsoft Edge; a classroom camera for recognition, and location permissions for geolocation. |
| IT support  | Installed and configured the project software, including [Node.js](http://node.js), Python, Java, Firebase CLI, Docker Desktop, and the local security certificate               |

Students need a FaceRoll account, a course invitation, and an active attendance session must be active to be able to check-in a session. Please use the camera in a well-lit area, and keep your entire face visible, and remove any hates before scanning.

Prototype limitations:

- Phone recognition requires the phone and the app to accept the local security certificate

- Local password recovery will require help from IT support

- Accounts and attendance records belong to the computer running this installation as currently this is only being run locally.

## 3. Installation Guide

This project is For campus use, due to this IT support must complete the initial installation before FaceRoll can be used. In its current state, the system requires device and network settings that instructors may not have permission to configure on campus. Detailed software, certificate, and network configuration instructions are available in the project's repository’s system setup and demonstration guides.

### **Starting a prepared system**

1.  Open Docker Desktop and make sure it is finished starting up.

2.  Connect the computer and participating phones to the same Wi-Fi network.

3.  Open PowerShell within the FaceRoll project folder then run this command:

> npm.cmd run demo -- --local

4.  Wait for PowerShell to return with “ FaceRoll Demo Ready” and it shows the Expo QR code

5.  Keep the PowerShell window open while using FaceRoll Closing this window will quit the program

![](images/image2.png)

*PowerShell window showing “FaceRoll Demo Ready”*

### **Instructor Access** 

Open the dashboard address that is printed within the PowerShell window, as shown in Figure \[number\] The usual address is [http://127.0.0.1:5001](http://127.0.0.1:5001), you can open the address within your browser by pressing the ctrl key on your keyboard while also left clicking on the link and this will automatically open the address inside your web browser. This link only works on the setup computer if you try to open the same link on a different computer than the one the project is running on the link will not work.

![](images/image6.png)

*Instructor Login page*

### **Student Access**

1.  Install Expo Go within the compatible phone

2.  Ask IT support to help install and trust the local recognition certificate.

3.  Connect to the same Wi-Fi as the instructor computer

4.  Scan the Expo app QR code provided within PowerShell to Open FaceRoll

5.  Allow camera access when requested.

Please remember that the Expo QR code only opens the app. The course invitation QR code still needs to be scanned so students can join a course after signing in.

![](images/image8.png)

*PowerShell window showing Expo QR code*

### **Stopping the system**

Before stopping the system, please make sure all active attendance sessions have ended first. Within the PowerShell windows responsible for running FaceRoll, press Ctrl+C once and wait for the shutdown to finish; this allows the system to save its records.

## 4. Getting Started

## 1. Launching the application

\- IT support or the instructor starts FaceRoll on the instructor computer as described in Section 3.

\- Instructors open the dashboard address in a web browser.

\- Students open Expo Go and scan the Expo QR code to open the FaceRoll app.

## 2. First steps for instructors

1\. On the dashboard sign-in page, select Register.

2\. Enter your full name, email, password, and confirm the password. Choose the Instructor account role.

3\. Read and accept the FaceRoll Terms of Use and Privacy Notice, then create the account.

4\. Sign in with your email and password. You will arrive at the Attendance Dashboard.

5\. Go to Courses, select Add Course, and enter the Course ID and Course Name.

![](images/image3.png)

*Attendance dashboard for instructors.*

## 3. First steps for students

1\. In the FaceRoll app, tap Register.

2\. Enter your first name, last name, email, and a password of at least 6 characters, then confirm the password.

3\. Sign in with your email and password.

4\. On the Home screen, tap Join a Course and scan the course invitation QR code from your instructor.

5\. Go to Profile and tap Enroll Face to set up facial recognition

> ![](images/image14.jpg).

## 5. Features and Functions

### 5.1 Student Face Enrollment

This feature is responsible for allowing students to enroll their face for facial recognition by taking three photos: forward, slightly left, and slightly right.

1.  Click the Profile Icon in the top right of the mobile app.

2.  Select Face Enrollment

3.  Position your face inside the oval. Make sure you are the only person in view and you are in a well-lit area

4.  Take the three requested photos: Forward, Slightly Left, Slightly Right. Keep eyes visible

5.  You can retake a photo if it fails by selecting one of the positions, or you can select Start Over to repeat all captures.

6.  Submit Three photos and wait for the message “Face enrolled successfully!”

7.  Confirm that your profile reads Enrolled – ready for check-in.

8.  If necessary the student can replace an existing enrollment, select Re-enroll Face → Continue and repeat these steps.

The screenshots below show the mobile app’s profile menu on the left and the facial enrollment screen is on the right. Please use these to follow the enrollment steps.![](images/image11.png)![](images/image4.png)

### 5.2 Creating Courses and Inviting Students

This feature allows Instructors to create courses within the dashboard and also allows them to invite students to the specific course.

1.  Open Courses → Create Course

2.  Enter the Course ID and Course Name, then select Add Course. The Course IDs may contain letters, numbers, underscores, or hyphens, but no spaces.

3.  Select Invite Students → Create QR Code for the course.

4.  Display the code for students to scan through their Join a Course button on the mobile app.

5.  Open Students and use the course filter to confirm their enrollment within the course.

> To display an invitation again, open Course → Create Course and select the course’s Invite Students button.
>
> Current Invitations expire after 24 hours, Replace QR code creates a new invitation and disables the previous one. Revoke invitation disables the current invitation. These settings may change in future versions of this project.
>
> ![](images/image1.png)
>
> *Course creation and invite student window*

### 5.3 Student Attendance Check-in

This feature allows students to check into attendance sessions that the instructors starts an attendance session at the beginning of class. They are able to check in using their phone camera, a classroom camera, or location verification.

1.  Join the course by selecting Join a Course on the mobile app screen and complete face enrollment

2.  Wait for your instructor to start an attendance session

3.  On Home, tap Check-In and select the correct course if prompted.

4.  Position your face inside the oval and tap Check In.

5.  Hold still and wait for Attendance Recorded!

6.  Review Home → Recent Activity. Pull down to refresh if needed.

> ![](images/image7.png)
>
> *Mobile app home screen*

### 5.4 Starting and Stopping Attendance

This feature allows instructors to start/stop attendance sessions; they are able to select the course and change the session date when needed. It also displays how long the session has been going, how many students have been recognized, and the number of late arrivals.

1.  Confirm that the project is running within PowerShell and that there is a classroom camera available.

2.  Open Live Session, select the course, and check the Session Date.

3.  Select Start Session and wait for the status to show Started.

4.  Have students check in through the phone app, or using classroom camera workflow

5.  Monitor the student table, recorded times, Students Recognized, and Late Arrivals.

6.  Select Stop Session when attendance is finished.

![](images/image10.png)

*Live Session screen, with course selector, Start Session, attendance table, and stop session*

### 5.5 Correcting Attendance and Exporting Reports

These features are available only to instructors and allows them to manually correct a student’s attendance status and export attendance reports.

**To correct attendance:**

1.  Open Students and select the student.

2.  Find the correct course and date within the attendance history.

3.  Select between the three choices: Present, Late, Absent.

4.  Select Save override and wait for confirmation that it was successful.

> ![](images/image9.png)

*Attendance Override Screen via Students page*

**To export a report:**

1.  Open Reports and wait for records to load.

2.  Set the Course, From Date, To Date, and Attendance Status filters.

3.  Review the results and Select Export CSV.

4.  Open the downloaded file in Excel to view the data.

![](images/image5.png)

*Attendance reports page*

### 5.6 Attendance Preferences and Opt-out

These features are available to both students and instructors, giving students the ability to opt out of facial recognition and instructors the ability to change the grace period and other attendance settings.

**Students:**

1.  Open Profile in the top right.

2.  Select the Opt Out of Facial Recognition switch and wait for it to save.

3.  Contact your instructor and arrange a means of manual attendance.

![](images/image16.jpg)

*Mobile (Students) Profile and Settings page*

**Instructors:**

1.  Open the Settings tab and navigate to the Grace Period section.

2.  Enter a number of minutes and click Save to apply the grace period.

3.  Other Preferences can be edited here as well.

![](images/image17.png)

*Grace Period via Setting page*

### 5.7 Removing or Restoring Enrollment

This feature allows instructors to remove and re-enroll students in courses.

**To remove students from courses:**

1.  Open the Students page and select the desired student.

2.  Find the course under the Course Enrollments section.

3.  Select Remove from Course, confirm, and wait for success.

4.  To re-enroll the student, click Restore Enrollment and confirm.

![](images/image15.png)

*Student page where students are displayed and can be removed/re-enrolled*

### 5.8 Classroom Location Settings

If IT support has configured HERE Maps:

1.  Open Courses and select the course under Course Settings.

2.  Enable Location Verification

3.  Search for the building or select Current Location within the search bar.

4.  Check the address and adjust the marker if needed

5.  Set the Allowed attendance radius from 1 to 15 meters

6.  Select Save Classroom Location.

![](images/image12.png)

*Classroom location settings via instructor dashboard*

### 5.9 Deleting a Course

Only the course owner is allowed to delete their courses

1.  Stop the course's active session if there is one and export any reports you may need.

2.  Open Courses → Create Course → Invite Students for the intended course.

3.  Select Delete Course

4.  Read the confirmation carefully and confirm the deletion.

![](images/image13.png)

*Course Deletion via instructor instructor dashboard*

**Please Note: Deletion permanently removes the course’s roster, sessions, attendance history, and invitations. There is no undoing this action after it has been placed**.

### 

## 6. Troubleshooting Examples

| **Problem**                                                        | **Cause**                                                           | **Solution**                                                                                                                                                    |
|--------------------------------------------------------------------|---------------------------------------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Expo QR code won’t open the app                                    | Phone isn’t on the same Wi-Fi as the instructor computer            | Connect both devices to the same Wi-Fi network and scan the QR code again.                                                                                      |
| <span class="mark">Expo Go says the project is incompatible</span> | <span class="mark">Expo Go is out of date</span>                    | <span class="mark">Update Expo Go from the App Store or Google Play.</span>                                                                                     |
| App will not launch                                                | Missing dependencies                                                | Run npm install before launching.                                                                                                                               |
| <span class="mark">Face not recognized</span>                      | <span class="mark">Hat, sunglasses, or poor lighting</span>         | <span class="mark">Remove hats and sunglasses, face the light, and try again. If it keeps failing, re-enroll or ask your instructor to mark you present.</span> |
| Login fails                                                        | Incorrect credentials                                               | Verify email spelling or click “Reset Password”.                                                                                                                |
| Course invitation fails                                            | Invalid QR code                                                     | Ask the instructor for a current QR code, The previous invitation may have expired or been replaced.                                                            |
| No active session                                                  | No session started                                                  | Confirm you are enrolled in a course. Ask the instructor to start a session, then tap Retry.                                                                    |
| Face Not Enrolled                                                  | Failed to complete Face Enrollment during the initial account setup | Complete Profile → Enroll Face and wait for success. Ask for help if your profile already shows enrollment.                                                     |
| Instructor session shows Start failed                              | Docker Desktop wasn't running                                       | Ask IT support to check the recognition service, and Docker Desktop                                                                                             |
| Course map does not load                                           | HERE maps configuration isn't configured properly                   | Ask the IT support to check the HERE Maps configuration                                                                                                         |

## 7. Contact Information

**Support Email:** For questions or issues, contact the FaceRoll development team:

([mosesojo1019@gmail.com](mailto:mosesojo1019@gmail.com))

([isaiahbailey488@gmail.com](mailto:isaiahbailey488@gmail.com))

([cadepowell1022@gmail.com](mailto:cadepowell1022@gmail.com))

([gabrielking227@gmail.com](mailto:gabrielking227@gmail.com) )

([austin.woodruff2003@gmail.com](mailto:austin.woodruff2003@gmail.com) )

**Website:** [http://127.0.0.1:5002](http://127.0.0.1:5002)

**Project Repository:** [https://github.com/isaiahbailey488/FaceRoll-Group-4-Cowboys](https://github.com/isaiahbailey488/FaceRoll-Group-4-Cowboys)

## 8. FAQ Optional Extra Credit

**Q**: Does FaceRoll store photos of my face?

**A**: No. Photos are used only to create encrypted facial data and are not kept.

**Q**: What if I don't want to use facial recognition?

**A**: Turn on Opt Out of Facial Recognition in your Profile. You still appear on the roster, and your instructor marks your attendance manually.

**Q**: Can I wear glasses when I scan?

**A**: Remove sunglasses, hats, and hoods. If you wear regular glasses, wear them the same way you did when you enrolled.

**Q**: Why does the app say "No Active Session"?

**A**: You can only check in after your instructor starts a session for that course. Tap Retry once it has started.

**Q**: What happens if I arrive late?

**A**: If you check in after the grace period set by your instructor, you are marked Late instead of Present.

**Q**: Can my instructor change my attendance?

**A**: Yes. Instructors can correct any attendance record from your Student Profile.

**Q:** How do I join a course?

**A**: Sign in, tap Join a Course on the Home screen, and scan the invitation QR code your instructor shows.
