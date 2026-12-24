# StudySphere — All-in-One Student Study Management Website

StudySphere is a 100% offline, privacy-first student productivity platform built with **HTML5**, **CSS3**, and **Vanilla JavaScript** — with **no AI**, **no external APIs**, **no subscriptions**, and **no backend required**.

## Features

1. **Dashboard**: Today/Week/Month study hours, completed sessions, pending tasks, daily goal progress bar, Canvas weekly activity chart, today's schedule, subject progress, recent activities, and randomized motivational quotes.
2. **Study Timer**: Timestamp-backed stopwatch (`HH:MM:SS`) that stays accurate across page refreshes, manual session logging, daily/weekly/monthly stats, subject totals, and study history.
3. **Smart Timetable & Reminders**: One-time, daily, and weekly study schedules with overlap detection, overdue/completed highlighting, Browser Notifications API alerts, Web Audio API chimes, in-app reminder banner, and snooze options.
   > **Note:** Browser notifications and reminders run while StudySphere is open in your browser and may not trigger if the browser is completely closed.
4. **My Subjects**: Unlimited subjects with unique names, custom colors, target study hours, and syllabus topic checklists.
5. **Notes Manager**: Subject-linked notes with topic/chapter organization, keyword search, subject filtering, pinning, favorites, soft-delete Trash with restore, debounced auto-save, and TXT/JSON export & import.
6. **Topic Summarizer (No AI)**: Pure JavaScript extractive summarization using sentence tokenization, stop-word removal, word-frequency scoring, top keyword extraction, and original sentence ordering.
7. **Quiz Generator (No AI)**: Algorithmic generator creating fill-in-the-blank MCQs and True/False questions from study material with difficulty levels, explanations, interactive scoring, retake support, and saved quiz history.
8. **Study Progress**: Per-subject study time, session count, notes count, quizzes attempted, average quiz score, syllabus topic completion percentage, editable subject goals, and Canvas charts.
9. **Calendar & Tasks**: Monthly calendar with schedule/task/exam dots, day detail panel, task/assignment/exam creation with Low/Medium/High priority, completion checkboxes, and overdue indicators.
10. **Settings & Data Privacy**: Light/Dark theme switcher, daily/weekly study goals, audio & notification controls, full JSON backup export/import, sample student data loader, and data reset.

## Project Structure

- `index.html` — Semantic HTML5 SPA structure for all 10 pages
- `style.css` — Responsive SaaS CSS3 styling with Light & Dark themes
- `script.js` — Main SPA router, UI bindings, timer & reminder engine
- `js/storage.js` — IndexedDB (`StudySphereDB`) & LocalStorage persistence + backup/sample data
- `js/audio.js` — Web Audio API chime synthesizer & Browser Notifications helper
- `js/algorithms.js` — Pure JS extractive summarizer & non-AI quiz generator
- `js/charts.js` — HiDPI HTML5 Canvas bar and line charts

## How to Run Locally

### Windows Quick Start
After installing requirements once with `python -m pip install -r requirements.txt`, run `.` + '`start-local.ps1`' + ` to start FastAPI at `http://localhost:8000`. Press `Ctrl+C` in the PowerShell window to stop it.

### Option 1: Open Directly in Any Modern Browser
Double-click `index.html` (or open it via **File → Open File** in Chrome, Edge, Firefox, or Safari). All scripts use standard `<script>` tags and inline SVGs, so everything runs directly via `file://` without a server.

### Option 2: Run With a Simple Static Web Server (Recommended for Browser Notifications)
Some browsers restrict the Browser Notifications API on `file://` URLs. Serving the folder over `localhost` enables full notification support:

```powershell
# From the StudySphere project folder
python -m http.server 8080 --bind 127.0.0.1

# Or using Node.js
npx serve .
```

Then open `http://localhost:8080` in your browser. Stop the Python server with `Ctrl+C` in its terminal when you are finished.

If IndexedDB is unavailable, StudySphere falls back to browser local storage. Browser data remains on that browser profile and is not synchronized between devices.

## Deployment
The app is a static site and can be served by any static host. The uploaded Study Sphere repository serves this frontend from `frontend/` through FastAPI; its existing `render.yaml` is ready for a Render Blueprint deployment. Study sessions, notes, tasks, and preferences stay in each visitor's browser.
