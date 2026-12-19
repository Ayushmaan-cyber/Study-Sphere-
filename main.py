from pathlib import Path
import os, sqlite3, json
from datetime import datetime, timezone
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BASE=Path(__file__).parent
WEB=BASE/"frontend"
DB=Path(os.getenv("DATABASE_PATH","/var/data/study_sphere.db"))
if not DB.parent.exists():
    DB=BASE/"study_sphere.db"

def connect():
    c=sqlite3.connect(DB)
    c.execute("""CREATE TABLE IF NOT EXISTS sample_events(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event TEXT NOT NULL,
      created_at TEXT NOT NULL
    )""")
    return c

app=FastAPI(title="Study Sphere API",version="1.0.0")
app.add_middleware(CORSMiddleware,allow_origins=["*"],allow_methods=["GET","POST"],allow_headers=["Content-Type"])

class SampleEvent(BaseModel):
    event: str = Field(min_length=2,max_length=40,pattern="^[a-z0-9_]+$")

@app.get("/api/health")
def health():
    try:
        with connect() as c: c.execute("SELECT 1")
        return {"status":"ok","service":"Study Sphere"}
    except Exception as e:
        raise HTTPException(503,"Database unavailable")

@app.post("/api/sample-event")
def sample_event(item:SampleEvent):
    # Only a coarse event label is stored. No names, notes, schedules or account data.
    with connect() as c:
        c.execute("INSERT INTO sample_events(event,created_at) VALUES(?,?)",
                  (item.event,datetime.now(timezone.utc).isoformat()))
    return {"accepted":True}

@app.get("/api/sample-stats")
def sample_stats():
    with connect() as c:
        rows=c.execute("SELECT event,COUNT(*) FROM sample_events GROUP BY event").fetchall()
    return {"events":{k:v for k,v in rows}}

@app.get("/")
def home():
    return FileResponse(WEB/"index.html")

app.mount("/",StaticFiles(directory=WEB,html=True),name="frontend")
