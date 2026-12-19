# Study Sphere

A student study-planning PWA with a FastAPI backend. The hosted app serves its own frontend; visitors do not install Python or run terminal commands.

## Features
- Study-hour tracker and daily goals
- Weekly timetable planner
- Subject-wise personal notes
- Quick quizzes and extractive topic summarizer
- Installable PWA with offline app shell
- Anonymous sample usage counters (event labels only)

## Privacy
Study hours, timetable entries, and notes are stored in the user's browser using localStorage. They are not sent to the backend. The sample analytics endpoint stores only coarse event labels and timestamps; it does not accept names, emails, notes, or schedules.

## Deploy on Render
This repository includes `render.yaml`. In Render choose **New + → Blueprint**, connect this repository, and apply the blueprint. Render builds the Python service and serves the frontend and API from one URL.

Health check: `/api/health`; sample aggregate: `/api/sample-stats`.

## Local development
```bash
pip install -r requirements.txt
uvicorn main:app --reload
```
Then open http://127.0.0.1:8000.

The topic summarizer is extractive and runs in the browser; it is not an AI service. Browser-local records remain on that device/browser. On Render's free plan the sample analytics SQLite file is ephemeral and may reset on redeploy/restart; study records remain in each user's browser.
