import tempfile
import unittest
from pathlib import Path

import fitz
from docx import Document

from app.processor import extract_pdf_range, extract_word_structure, process_job


class ProcessorTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_dir.name)

        self.pdf_path = self.root / "sample.pdf"
        pdf = fitz.open()
        page = pdf.new_page()
        page.insert_text((72, 72), "AMICITIA, ae, f. Amistad y afecto.")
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
        self.assertTrue(result["pages"][0]["text_layer_present"])
        self.assertIn("AMICITIA", result["pages"][0]["text"])
        self.assertEqual(result["pages_requiring_ocr"], [])
        self.assertTrue(updates)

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
