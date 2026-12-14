import json
from pathlib import Path
from typing import Callable, Any

import fitz
from docx import Document
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph

from .layout import assign_blocks_to_columns
from .ocr import ocr_pdf_page


ProgressCallback = Callable[[int, str], None]


def iter_docx_blocks(document: Document):
    body = document.element.body
    for child in body.iterchildren():
        if isinstance(child, CT_P):
            yield Paragraph(child, document)
        elif isinstance(child, CT_Tbl):
            yield Table(child, document)


def extract_word_structure(path: Path) -> dict[str, Any]:
    document = Document(str(path))
    blocks: list[dict[str, Any]] = []
    word_count = 0

    for position, block in enumerate(iter_docx_blocks(document), start=1):
        if isinstance(block, Paragraph):
            runs = []
            for run in block.runs:
                if not run.text:
                    continue
                runs.append({
                    "text": run.text,
                    "bold": bool(run.bold),
                    "italic": bool(run.italic),
                })
            text = "".join(run["text"] for run in runs)
            if text.strip():
                word_count += len(text.split())
            blocks.append({
                "position": position,
                "type": "paragraph",
                "style": block.style.name if block.style else None,
                "text": text,
                "runs": runs,
            })
        else:
            rows = []
            for row in block.rows:
                cells = [cell.text for cell in row.cells]
                rows.append(cells)
                word_count += sum(len(cell.split()) for cell in cells)
            blocks.append({
                "position": position,
                "type": "table",
                "rows": rows,
            })

    return {
        "paragraph_and_table_blocks": len(blocks),
        "word_count_estimate": word_count,
        "blocks": blocks,
    }


def extract_pdf_range(
    path: Path,
    page_start: int,
    page_end: int,
    progress: ProgressCallback,
) -> dict[str, Any]:
    pages: list[dict[str, Any]] = []
    with fitz.open(str(path)) as pdf:
        total_pages = pdf.page_count
        if page_start < 1 or page_end > total_pages or page_end < page_start:
            raise ValueError(
                f"Rango inválido: el PDF tiene {total_pages} páginas y se pidió "
                f"de {page_start} a {page_end}."
            )

        selected_total = page_end - page_start + 1
        for offset, page_number in enumerate(range(page_start, page_end + 1), start=1):
            page = pdf.load_page(page_number - 1)
            text = page.get_text("text", sort=True)
            structured_blocks = []
            data = page.get_text("dict", sort=True)

            for block in data.get("blocks", []):
                if block.get("type") != 0:
                    continue
                spans = []
                block_text_parts = []
                for line in block.get("lines", []):
                    for span in line.get("spans", []):
                        value = span.get("text", "")
                        if not value:
                            continue
                        flags = int(span.get("flags", 0))
                        spans.append({
                            "text": value,
                            "font": span.get("font", ""),
                            "size": span.get("size", 0),
                            "bold": bool(flags & 16),
                            "italic": bool(flags & 2),
                        })
                        block_text_parts.append(value)
                if block_text_parts:
                    structured_blocks.append({
                        "bbox": block.get("bbox"),
                        "text": "".join(block_text_parts),
                        "spans": spans,
                    })

            columns, spanning_blocks = assign_blocks_to_columns(
                structured_blocks,
                float(page.rect.width),
            )
            ordered_column_text = "\n\n".join(
                column["text"] for column in columns if column["text"].strip()
            )
            ocr_result = None
            if len(text.strip()) < 30:
                progress(5 + int(((offset - 1) / selected_total) * 80), f"OCR: preparando página {page_number}")
                ocr_result = ocr_pdf_page(page)

            pages.append({
                "page": page_number,
                "page_size": [round(page.rect.width, 2), round(page.rect.height, 2)],
                "text": text,
                "reading_order_text": text,
                "column_reading_order_text": ordered_column_text,
                "column_count_estimate": len(columns),
                "columns": columns,
                "spanning_blocks": spanning_blocks,
                "word_count_estimate": len(text.split()),
                "text_layer_present": len(text.strip()) >= 30,
                "ocr_required": len(text.strip()) < 30,
                "ocr": ocr_result,
                "ocr_text": ocr_result.get("text", "") if ocr_result else "",
                "blocks": structured_blocks,
            })
            percent = 5 + int((offset / selected_total) * 80)
            progress(percent, f"Leyendo PDF: página {page_number} de {page_end}")

    return {
        "pdf_page_count": total_pages,
        "selected_range": {"start": page_start, "end": page_end},
        "pages": pages,
        "pages_requiring_ocr": [page["page"] for page in pages if page["ocr_required"]],
    }


def process_job(job: dict[str, Any], progress: ProgressCallback) -> Path:
    pdf_path = Path(job["pdf_path"])
    docx_path = Path(job["docx_path"])
    job_dir = pdf_path.parent

    progress(3, "Inspeccionando estructura del Word")
    word_data = extract_word_structure(docx_path)

    pdf_data = extract_pdf_range(
        pdf_path,
        int(job["page_start"]),
        int(job["page_end"]),
        progress,
    )

    progress(90, "Guardando extracción estructurada")
    result = {
        "engine": "TRANSCRIPTUM Python Engine",
        "engine_stage": "initial_document_inspection",
        "note": (
            "Esta salida es una inspección estructurada inicial. "
            "Todavía no es el cotejo lexicográfico ni el Word reconstruido."
        ),
        "word": word_data,
        "pdf": pdf_data,
    }
    output_path = job_dir / "inspection.json"
    output_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    progress(98, "Finalizando inspección")
    return output_path
