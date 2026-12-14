import os
from pathlib import Path


class Settings:
    def __init__(self) -> None:
        self.data_dir = Path(os.getenv("TRANSCRIPTUM_DATA_DIR", "./data")).resolve()
        self.database_path = self.data_dir / "transcriptum.sqlite3"
        self.max_upload_bytes = int(os.getenv("TRANSCRIPTUM_MAX_UPLOAD_MB", "250")) * 1024 * 1024
        self.max_pages_per_job = int(os.getenv("TRANSCRIPTUM_MAX_PAGES_PER_JOB", "30"))
        self.worker_poll_seconds = float(os.getenv("TRANSCRIPTUM_WORKER_POLL_SECONDS", "2"))
        self.api_key = os.getenv("TRANSCRIPTUM_API_KEY", "").strip()
        origins = os.getenv(
            "TRANSCRIPTUM_ALLOWED_ORIGINS",
            "https://bibliopoliumlaudvanni.github.io",
        )
        self.allowed_origins = [item.strip() for item in origins.split(",") if item.strip()]


settings = Settings()
