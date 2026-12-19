from pathlib import Path
import os, sqlite3, re
from datetime import datetime, timezone, timedelta
import bcrypt
import jwt
import psycopg
from psycopg.rows import dict_row
from fastapi import FastAPI, HTTPException, Depends
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field

BASE = Path(__file__).parent
WEB = BASE / "frontend"
DB = Path(os.getenv("DATABASE_PATH", "/tmp/study_sphere.db"))
DATABASE_URL = os.getenv("DATABASE_URL")
JWT_SECRET = os.getenv("JWT_SECRET")
JWT_ALGORITHM = "HS256"
TOKEN_HOURS = 24 * 7
security = HTTPBearer(auto_error=False)

def connect_analytics():
    c = sqlite3.connect(DB)
    c.execute("""CREATE TABLE IF NOT EXISTS sample_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event TEXT NOT NULL,
        created_at TEXT NOT NULL
    )""")
    return c

def pg():
    if not DATABASE_URL:
        raise HTTPException(503, "Cloud database is not configured")
    return psycopg.connect(DATABASE_URL, row_factory=dict_row)

def issue_token(user_id: int, username: str):
    if not JWT_SECRET:
        raise HTTPException(503, "Authentication is not configured")
    return jwt.encode(
        {"sub": str(user_id), "username": username,
         "exp": datetime.now(timezone.utc) + timedelta(hours=TOKEN_HOURS)},
        JWT_SECRET, algorithm=JWT_ALGORITHM
    )

def current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    if not credentials or not JWT_SECRET:
        raise HTTPException(401, "Please sign in")
    try:
        payload = jwt.decode(credentials.credentials, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        return {"id": int(payload["sub"]), "username": payload["username"]}
    except (jwt.InvalidTokenError, KeyError, ValueError):
        raise HTTPException(401, "Session expired. Please sign in again")

app = FastAPI(title="Study Sphere API", version="2.0.0")

class SampleEvent(BaseModel):
    event: str = Field(min_length=2, max_length=40, pattern="^[a-z0-9_]+$")

class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=32, pattern="^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=8, max_length=72)

class StudyData(BaseModel):
    sessions: list[dict] = Field(default_factory=list, max_length=2000)
    plans: list[dict] = Field(default_factory=list, max_length=1000)
    notes: list[dict] = Field(default_factory=list, max_length=2000)

@app.get("/api/health")
def health():
    try:
        if DATABASE_URL:
            with pg() as c:
                c.execute("SELECT 1")
        with connect_analytics() as c:
            c.execute("SELECT 1")
        return {"status": "ok", "service": "Study Sphere",
                "cloud_database": "connected" if DATABASE_URL else "not_configured"}
    except Exception:
        raise HTTPException(503, "Database unavailable")

@app.post("/api/register")
def register(item: Credentials):
    username = item.username.strip().lower()
    password_hash = bcrypt.hashpw(item.password.encode(), bcrypt.gensalt(rounds=12)).decode()
    try:
        with pg() as c:
            row = c.execute(
                "INSERT INTO study_sphere_users(username,password_hash) VALUES (%s,%s) RETURNING id,username",
                (username, password_hash)
            ).fetchone()
            c.execute("INSERT INTO study_sphere_user_data(user_id) VALUES (%s)", (row["id"],))
        return {"token": issue_token(row["id"], row["username"]), "username": row["username"]}
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "That username is already taken. Please choose another.")

@app.post("/api/login")
def login(item: Credentials):
    username = item.username.strip().lower()
    with pg() as c:
        row = c.execute(
            "SELECT id,username,password_hash FROM study_sphere_users WHERE username=%s",
            (username,)
        ).fetchone()
    if not row or not bcrypt.checkpw(item.password.encode(), row["password_hash"].encode()):
        raise HTTPException(401, "Incorrect username or password")
    return {"token": issue_token(row["id"], row["username"]), "username": row["username"]}

@app.get("/api/data")
def get_data(user=Depends(current_user)):
    with pg() as c:
        row = c.execute(
            "SELECT data FROM study_sphere_user_data WHERE user_id=%s",
            (user["id"],)
        ).fetchone()
    return row["data"] if row else {"sessions": [], "plans": [], "notes": []}

@app.put("/api/data")
def save_data(item: StudyData, user=Depends(current_user)):
    data = item.model_dump()
    with pg() as c:
        c.execute(
            """INSERT INTO study_sphere_user_data(user_id,data,updated_at)
               VALUES (%s,%s::jsonb,NOW())
               ON CONFLICT(user_id) DO UPDATE SET data=EXCLUDED.data,updated_at=NOW()""",
            (user["id"], __import__("json").dumps(data))
        )
    return {"saved": True}

@app.post("/api/sample-event")
def sample_event(item: SampleEvent):
    # Anonymous event labels only; never collect usernames, notes or schedules.
    with connect_analytics() as c:
        c.execute("INSERT INTO sample_events(event, created_at) VALUES(?, ?)",
                  (item.event, datetime.now(timezone.utc).isoformat()))
    return {"accepted": True}

@app.get("/api/sample-stats")
def sample_stats():
    with connect_analytics() as c:
        rows = c.execute("SELECT event, COUNT(*) FROM sample_events GROUP BY event").fetchall()
    return {"events": {key: count for key, count in rows}}

@app.get("/")
def home():
    return FileResponse(WEB / "index.html")

app.mount("/", StaticFiles(directory=WEB, html=True), name="frontend")
