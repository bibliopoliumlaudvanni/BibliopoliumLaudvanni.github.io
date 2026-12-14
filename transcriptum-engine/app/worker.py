import logging
import threading
import time

from .config import settings
from .database import claim_next_job, update_job
from .processor import process_job

logger = logging.getLogger("transcriptum.worker")
stop_event = threading.Event()


def run_worker() -> None:
    logger.info("TRANSCRIPTUM worker started")
    while not stop_event.is_set():
        job = None
        try:
            job = claim_next_job()
            if job is None:
                stop_event.wait(settings.worker_poll_seconds)
                continue

            def report(progress: int, stage: str) -> None:
                update_job(job["id"], progress=max(0, min(99, progress)), stage=stage)

            artifact = process_job(job, report)
            update_job(
                job["id"],
                status="completed",
                stage="Inspección inicial completada",
                progress=100,
                artifact_path=str(artifact),
                error=None,
            )
            logger.info("Job %s completed", job["id"])
        except Exception as exc:
            logger.exception("Job %s failed", job["id"] if job else "unknown")
            if job:
                update_job(
                    job["id"],
                    status="failed",
                    stage="Error de procesamiento",
                    error=str(exc)[:2000],
                )
        time.sleep(0.1)
    logger.info("TRANSCRIPTUM worker stopped")


def start_worker() -> threading.Thread:
    thread = threading.Thread(target=run_worker, name="transcriptum-worker", daemon=True)
    thread.start()
    return thread
