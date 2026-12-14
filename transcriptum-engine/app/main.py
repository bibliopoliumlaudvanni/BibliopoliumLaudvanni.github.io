import hmac
import logging
import shutil
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from .config import settings
from .database import create_job, database_ok, get_job, init_db, recover_interrupted_jobs
from .worker import start_worker, stop_event

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("transcriptum.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    init_db()
    recover_interrupted_jobs()
    stop_event.clear()
    worker_thread = start_worker()
    app.state.worker_thread = worker_thread
    yield
    stop_event.set()
    worker_thread.join(timeout=10)


app = FastAPI(
    title="TRANSCRIPTUM Engine",
    version="0.1.0",
    description="Backend de procesamiento por lotes para reconstrucción lexicográfica.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-API-Key"],
)


def require_api_key(x_api_key: str | None = Header(default=None)) -> None:
    if not settings.api_key:
        raise HTTPException(
            status_code=503,
            detail="El motor no tiene configurada la clave de acceso.",
        )
    if not x_api_key or not hmac.compare_digest(x_api_key, settings.api_key):
        raise HTTPException(status_code=401, detail="Clave de acceso inválida.")


@app.get("/health")
def health():
    if not database_ok():
        raise HTTPException(status_code=503, detail="Base de datos no disponible.")
    return {"status": "ok", "service": "transcriptum-engine", "version": "0.1.0"}


async def save_upload(upload: UploadFile, destination: Path) -> int:
    total = 0
    with destination.open("wb") as output:
        while True:
            chunk = await upload.read(1024 * 1024)
            if not chunk:
                break
            total += len(chunk)
            if total > settings.max_upload_bytes:
                output.close()
                destination.unlink(missing_ok=True)
                raise HTTPException(
                    status_code=413,
                    detail="El archivo supera el límite permitido.",
                )
            output.write(chunk)
    await upload.close()
    return total


@app.post("/api/v1/jobs", dependencies=[Depends(require_api_key)])
async def submit_job(
    pdf: UploadFile = File(...),
    docx: UploadFile = File(...),
    page_start: int = Form(default=1, ge=1),
    page_end: int = Form(default=15, ge=1),
):
    if Path(pdf.filename or "").suffix.lower() != ".pdf":
        raise HTTPException(status_code=415, detail="El primer archivo debe ser PDF.")
    if Path(docx.filename or "").suffix.lower() != ".docx":
        raise HTTPException(status_code=415, detail="El segundo archivo debe ser DOCX.")
    if page_end < page_start:
        raise HTTPException(status_code=422, detail="La página final debe ser posterior a la inicial.")
    if page_end - page_start + 1 > settings.max_pages_per_job:
        raise HTTPException(
            status_code=422,
            detail=f"Cada tanda admite como máximo {settings.max_pages_per_job} páginas.",
        )

    job_id = str(uuid.uuid4())
    job_dir = settings.data_dir / "jobs" / job_id
    job_dir.mkdir(parents=True, exist_ok=False)
    pdf_path = job_dir / "source.pdf"
    docx_path = job_dir / "source.docx"

    try:
        await save_upload(pdf, pdf_path)
        await save_upload(docx, docx_path)
        create_job(job_id, str(pdf_path), str(docx_path), page_start, page_end)
    except Exception:
        shutil.rmtree(job_dir, ignore_errors=True)
        raise

    return {
        "job_id": job_id,
        "status": "queued",
        "page_range": {"start": page_start, "end": page_end},
        "status_url": f"/api/v1/jobs/{job_id}",
        "message": "Documentos recibidos; el trabajo quedó en cola.",
    }


@app.get("/api/v1/jobs/{job_id}", dependencies=[Depends(require_api_key)])
def job_status(job_id: str):
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Trabajo no encontrado.")
    return {
        "job_id": job["id"],
        "status": job["status"],
        "stage": job["stage"],
        "progress": job["progress"],
        "page_range": {"start": job["page_start"], "end": job["page_end"]},
        "error": job["error"],
        "created_at": job["created_at"],
        "updated_at": job["updated_at"],
        "artifact_available": bool(job["artifact_path"]),
    }


@app.get("/api/v1/jobs/{job_id}/artifact", dependencies=[Depends(require_api_key)])
def job_artifact(job_id: str):
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Trabajo no encontrado.")
    if job["status"] != "completed" or not job["artifact_path"]:
        raise HTTPException(status_code=409, detail="El resultado todavía no está disponible.")
    path = Path(job["artifact_path"])
    if not path.is_file():
        raise HTTPException(status_code=410, detail="El archivo de resultado ya no está disponible.")
    return FileResponse(
        path,
        media_type="application/json",
        filename=f"transcriptum-{job_id}-inspeccion.json",
    )
