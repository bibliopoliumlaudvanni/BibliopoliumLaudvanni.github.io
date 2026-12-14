import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

import fitz
from docx import Document

from app.layout import assign_blocks_to_columns, detect_column_regions
from app.processor import extract_pdf_range, extract_word_structure, process_job


class LayoutTests(unittest.TestCase):
    def test_detects_two_columns_from_whitespace_gutter(self):
        blocks = [
            {"bbox": [40, 50, 240, 100], "text": "left top"},
            {"bbox": [40, 120, 240, 170], "text": "left bottom"},
            {"bbox": [340, 50, 550, 100], "text": "right top"},
            {"bbox": [340, 120, 550, 170], "text": "right bottom"},
        ]
        regions = detect_column_regions(blocks, 600)
        self.assertEqual(len(regions), 2)
        self.assertEqual(regions[0][1], regions[1][0])
        self.assertGreater(regions[0][1], 240)
        self.assertLess(regions[1][0], 340)

    def test_assigns_blocks_and_keeps_wide_heading_separate(self):
        blocks = [
            {"bbox": [40, 10, 560, 35], "text": "FULL WIDTH HEADING"},
            {"bbox": [40, 50, 240, 100], "text": "left"},
            {"bbox": [340, 50, 550, 100], "text": "right"},
        ]
        columns, spanning = assign_blocks_to_columns(blocks, 600)
        self.assertEqual(len(columns), 2)
        self.assertEqual(columns[0]["text"], "left")
        self.assertEqual(columns[1]["text"], "right")
        self.assertEqual(spanning[0]["text"], "FULL WIDTH HEADING")


class ProcessorTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_dir.name)

        self.pdf_path = self.root / "sample.pdf"
        pdf = fitz.open()
        page = pdf.new_page()
        page.insert_text((72, 72), "AMICITIA, ae, f. Amistad y afecto.")
        page.insert_text((330, 110), "AMOR, oris, m. Amor y afecto.")
        pdf.save(self.pdf_path)
        pdf.close()

        self.docx_path = self.root / "sample.docx"
        document = Document()
        paragraph = document.add_paragraph()
        run = paragraph.add_run("AMICITIA")
        run.bold = True
        paragraph.add_run(", ae, f. Amistad y afecto.")
        document.save(self.docx_path)

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_extract_pdf_page_and_text_layer(self):
        updates = []
        result = extract_pdf_range(
            self.pdf_path,
            1,
            1,
            lambda percent, stage: updates.append((percent, stage)),
        )
        self.assertEqual(result["pdf_page_count"], 1)
        self.assertEqual(result["selected_range"], {"start": 1, "end": 1})
        page = result["pages"][0]
        self.assertTrue(page["text_layer_present"])
        self.assertIn("AMICITIA", page["text"])
        self.assertEqual(page["column_count_estimate"], 2)
        self.assertEqual(result["pages_requiring_ocr"], [])
        self.assertTrue(updates)

    def test_scanned_page_uses_ocr_without_loading_all_pages(self):
        scanned_pdf = self.root / "scanned.pdf"
        pdf = fitz.open()
        pdf.new_page()
        pdf.save(scanned_pdf)
        pdf.close()
        fake_ocr = {
            "status": "completed", "languages": "spa+lat+ell",
            "text": "TEXTO RECONOCIDO", "words": [], "mean_confidence": 91.0
        }
        with patch("app.processor.ocr_pdf_page", return_value=fake_ocr) as ocr_mock:
            result = extract_pdf_range(scanned_pdf, 1, 1, lambda percent, stage: None)
        self.assertEqual(result["pages"][0]["ocr_text"], "TEXTO RECONOCIDO")
        self.assertEqual(result["pages"][0]["ocr"]["status"], "completed")
        ocr_mock.assert_called_once()

    def test_extract_word_preserves_basic_run_formatting(self):
        result = extract_word_structure(self.docx_path)
        self.assertGreater(result["word_count_estimate"], 0)
        runs = result["blocks"][0]["runs"]
        self.assertTrue(any(run["text"] == "AMICITIA" and run["bold"] for run in runs))

    def test_process_job_writes_inspection_json(self):
        job = {
            "pdf_path": str(self.pdf_path),
            "docx_path": str(self.docx_path),
            "page_start": 1,
            "page_end": 1,
        }
        output = process_job(job, lambda percent, stage: None)
        self.assertTrue(output.is_file())
        self.assertIn("initial_document_inspection", output.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
