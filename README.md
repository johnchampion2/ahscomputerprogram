# Adventist Health System SL – Computer Training Program

## Folder
index.html · manifest.json · sw.js · css/style.css · js/config.js · js/app.js · backend/Code.gs
assets/images/ (school-logo.png, computer-system.png, ahs-background-1..7.png) · assets/icons/ (PWA icons)

## Setup (10 minutes)
1. Create a Google Sheet > Extensions > Apps Script > paste `backend/Code.gs` (replace everything).
2. If you already have student records from an old version, set `LEGACY_YEAR` (for example `"2026"`) so they land in the right year. Then run `setup()` once and authorise. All sheets are created / upgraded automatically.
3. Deploy > **Manage deployments > Edit > New version > Deploy** (first time: New deployment > Web app > Execute as **Me**, access **Anyone**). Copy the URL into `js/config.js` (`API_URL`).
4. Upload the whole folder to your HTTPS host (Netlify, GitHub Pages, Vercel…) or test it with VS Code Live Server.

## Features
* **Landing page** with a zooming background slideshow (`assets/images/ahs-background-*.png`, timing in `SLIDE_SECONDS`).
* **Years** – every record belongs to a year (2026–2060). Students sign in with Student ID + Year.
* **Results** – seven programs, automatic interpretation, final average. Pass mark 50 in every program.
* **Certificates** – only when all 7 programs are graded and passed. Ten ribbon templates, two signatories per year, print as image / PDF / paper. Statement of Result (A4 portrait) for every student.
* **Registration** – student register with a per-year custom form builder (Main Admin).
* **Grading portal** – Main Admin can close/open grade entry for everyone else.

## Devices & browsers
Works on phones, tablets, laptops and desktops (iOS Safari, Android Chrome, Edge, Firefox). Phones get bottom-sheet forms and a slide-out menu; tablets and laptops get the full sidebar layout. Notch / home-bar safe areas, 16px inputs (no iOS zoom), large touch targets and landscape orientation are supported.

## Messages
Every save, error, warning, confirmation (delete, log out) and network problem is shown in a dialog box: green = success, red = error, amber = confirm. A thin loading bar shows while the server is working, and the system tells the user when they go offline.

## First Main Admin
Open the website > Staff Login > **Register**. While the USERS sheet is empty, the first person to register becomes the **Main Admin** (approved at once). Every later registration is an Admin or Tutor and waits for approval.

## Roles

## Install as an app
Host on HTTPS and share the link. Android/Chrome/Edge: one-tap install. iPhone: Safari > Share > Add to Home Screen.

## Notes
* After any change to `Code.gs`, deploy a **new version**. After changing front-end files, refresh twice (offline cache; bump `V` in `sw.js` when you release changes).
* Profile pictures are resized to 200px so they fit in a Google Sheets cell.


## Admin Control Panel
The Main Admin has a tabbed control panel:
- **Grading** – one button that reads **Close Grading Portal** while open and **Open Grading Portal** while closed, with a live status badge.
- **Certificates** – choose one of **10 certificate designs** (all A4 landscape on white) per academic year, preview with demo data, and manage years and signatories.
- **Users** – approve staff, assign the *Enter Grades* responsibility, or remove accounts.

Certificates open in a zoomable viewer (Fit, +, −) that works on phones, tablets and laptops. Fees and Student Registration were removed; any old FEES / FEE_PAYMENTS / REGISTRATIONS sheets in your Google Sheet are simply ignored.

## Updating
Paste the new `backend/Code.gs`, deploy a **new version** of the web app, upload the folder, then refresh twice (the service worker cache is `ahs-v11`).
