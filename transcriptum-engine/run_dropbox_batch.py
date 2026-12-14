from __future__ import annotations

import json
import os
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from app.processor import process_job


def request_dropbox_access_token() -> str:
    app_key = os.environ["DROPBOX_APP_KEY"]
    app_secret = os.environ["DROPBOX_APP_SECRET"]
    refresh_token = os.environ["DROPBOX_REFRESH_TOKEN"]
    body = urllib.parse.urlencode({
        "grant_type": "refresh_token",
        "refresh_token": refresh_token,
    }).encode("utf-8")
    request = urllib.request.Request(
        "https://api.dropbox.com/oauth2/token",
        data=body,
        headers={
            "Authorization": "Basic " + __import__("base64").b64encode(
                f"{app_key}:{app_secret}".encode("utf-8")
            ).decode("ascii"),
            "Content-Type": "application/x-www-form-urlencoded",
        },
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        data = json.loads(response.read().decode("utf-8"))
    return data["access_token"]


def download_dropbox_file(token: str, dropbox_path: str, destination: Path) -> None:
    argument = json.dumps({"path": dropbox_path}, separators=(",", ":"))
    request = urllib.request.Request(
        "https://content.dropboxapi.com/2/files/download",
        headers={
            "Authorization": f"Bearer {token}",
            "Dropbox-API-Arg": argument,
        },
        method="POST",
    )
    destination.parent.mkdir(parents=True, exist_ok=True)
    try:
        with urllib.request.urlopen(request, timeout=180) as response, destination.open("wb") as output:
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                output.write(chunk)
    except urllib.error.HTTPError as exc:
        detail = exc.read(2000).decode("utf-8", errors="replace")
        raise RuntimeError(f"Dropbox download failed (HTTP {exc.code}): {detail}") from exc


def main() -> None:
    page_start = int(os.environ.get("PAGE_START", "1"))
    page_end = int(os.environ.get("PAGE_END", "15"))
    if page_start < 1 or page_end < page_start or page_end - page_start + 1 > 30:
        raise SystemExit("Invalid page range: select 1–30 pages per run.")

    pdf_path = Path("run-data/source.pdf")
    docx_path = Path("run-data/source.docx")
    output_dir = Path("run-data/output")
    output_dir.mkdir(parents=True, exist_ok=True)

    print("Obtaining a temporary Dropbox access token.")
    token = request_dropbox_access_token()
    print("Downloading the source PDF and Word document from Dropbox.")
    download_dropbox_file(
        token,
        os.environ.get(
            "DROPBOX_PDF_PATH",
            "/Biblioporium Transcriptum/Blanquez F. Agustin. Diccionario latino-español.pdf",
        ),
        pdf_path,
    )
    download_dropbox_file(
        token,
        os.environ.get(
            "DROPBOX_DOCX_PATH",
            "/Biblioporium Transcriptum/Blanquez_diccionario_A-Z_completo.docx",
        ),
        docx_path,
    )

    job = {
        "pdf_path": str(pdf_path),
        "docx_path": str(docx_path),
        "page_start": page_start,
        "page_end": page_end,
    }
    result = process_job(
        job,
        lambda percent, stage: print(f"{percent}% — {stage}", flush=True),
    )
    target = output_dir / "transcriptum-inspection.json"
    target.write_bytes(result.read_bytes())
    print(f"Inspection completed: {target}")


if __name__ == "__main__":
    main()
