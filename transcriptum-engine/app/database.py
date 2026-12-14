import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator

from .config import settings


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def connect() -> sqlite3.Connection:
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(settings.database_path, timeout=30)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys=ON")
    return connection


@contextmanager
def session() -> Iterator[sqlite3.Connection]:
    db = connect()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def init_db() -> None:
    with session() as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute(
            """
            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY,
                status TEXT NOT NULL,
                stage TEXT NOT NULL,
                progress INTEGER NOT NULL DEFAULT 0,
                page_start INTEGER NOT NULL,
                page_end INTEGER NOT NULL,
                pdf_path TEXT NOT NULL,
                docx_path TEXT NOT NULL,
                artifact_path TEXT,
                error TEXT,
                metadata_json TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        db.execute("CREATE INDEX IF NOT EXISTS jobs_status_created ON jobs(status, created_at)")


def create_job(job_id: str, pdf_path: str, docx_path: str, page_start: int, page_end: int) -> None:
    timestamp = now_iso()
    with session() as db:
        db.execute(
            """
            INSERT INTO jobs (
                id, status, stage, progress, page_start, page_end,
                pdf_path, docx_path, created_at, updated_at
            ) VALUES (?, 'queued', 'En cola', 0, ?, ?, ?, ?, ?, ?)
            """,
            (job_id, page_start, page_end, pdf_path, docx_path, timestamp, timestamp),
        )


def claim_next_job() -> dict[str, Any] | None:
    with session() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            "SELECT * FROM jobs WHERE status='queued' ORDER BY created_at LIMIT 1"
        ).fetchone()
        if row is None:
            return None
        timestamp = now_iso()
        db.execute(
            "UPDATE jobs SET status='processing', stage='Preparando documentos', progress=1, updated_at=? WHERE id=?",
            (timestamp, row["id"]),
        )
        claimed = dict(row)
        claimed.update(status="processing", stage="Preparando documentos", progress=1)
        return claimed


def update_job(job_id: str, **fields: Any) -> None:
    allowed = {"status", "stage", "progress", "artifact_path", "error", "metadata_json"}
    updates = {key: value for key, value in fields.items() if key in allowed}
    if not updates:
        return
    updates["updated_at"] = now_iso()
    columns = ", ".join(f"{key}=?" for key in updates)
    values = list(updates.values()) + [job_id]
    with session() as db:
        db.execute(f"UPDATE jobs SET {columns} WHERE id=?", values)


def get_job(job_id: str) -> dict[str, Any] | None:
    with session() as db:
        row = db.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        return dict(row) if row else None


def recover_interrupted_jobs() -> None:
    with session() as db:
        db.execute(
            """
            UPDATE jobs
            SET status='queued', stage='Reanudando trabajo interrumpido',
                progress=0, updated_at=?
            WHERE status='processing'
            """,
            (now_iso(),),
        )


def database_ok() -> bool:
    try:
        with session() as db:
            db.execute("SELECT 1").fetchone()
        return True
    except sqlite3.Error:
        return False
