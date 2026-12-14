from __future__ import annotations

import io
import os
from typing import Any

from PIL import Image
import fitz
import pytesseract
from pytesseract import Output


def ocr_pdf_page(page: fitz.Page, dpi: int = 250) -> dict[str, Any]:
    """Run OCR on one PDF page and release its raster image immediately."""
    languages = os.getenv("TRANSCRIPTUM_OCR_LANGUAGES", "spa+lat+ell")
    pixmap = None
    image = None
    try:
        pixmap = page.get_pixmap(dpi=dpi, colorspace=fitz.csGRAY, alpha=False)
        image = Image.open(io.BytesIO(pixmap.tobytes("png")))
        data = pytesseract.image_to_data(
            image, lang=languages, config="--psm 3", output_type=Output.DICT
        )
        words = []
        confidences = []
        for index, token in enumerate(data.get("text", [])):
            token = (token or "").strip()
            try:
                confidence = float(data.get("conf", [])[index])
            except (ValueError, TypeError, IndexError):
                confidence = -1
            if token and confidence >= 0:
                words.append({
                    "text": token,
                    "confidence": confidence,
                    "bbox": [
                        int(data["left"][index]), int(data["top"][index]),
                        int(data["width"][index]), int(data["height"][index])
                    ],
                })
                confidences.append(confidence)
        return {
            "status": "completed",
            "languages": languages,
            "dpi": dpi,
            "text": " ".join(item["text"] for item in words),
            "words": words,
            "mean_confidence": round(sum(confidences) / len(confidences), 2) if confidences else None,
        }
    except pytesseract.TesseractNotFoundError:
        return {"status": "engine_missing", "languages": languages, "text": "", "words": []}
    except pytesseract.TesseractError as exc:
        return {
            "status": "models_missing_or_error", "languages": languages,
            "text": "", "words": [], "error": str(exc)[:500]
        }
    finally:
        if image is not None:
            image.close()
        if pixmap is not None:
            del pixmap
