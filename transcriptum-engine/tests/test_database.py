import tempfile
import unittest
from pathlib import Path

from app import database
from app.config import settings


class DatabaseTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_data_dir = settings.data_dir
        self.original_database_path = settings.database_path
        settings.data_dir = Path(self.temp_dir.name)
        settings.database_path = settings.data_dir / "test.sqlite3"
        database.init_db()

    def tearDown(self):
        settings.data_dir = self.original_data_dir
        settings.database_path = self.original_database_path
        self.temp_dir.cleanup()

    def test_queued_job_can_be_claimed_and_recovered(self):
        database.create_job("job-1", "/tmp/source.pdf", "/tmp/source.docx", 1, 15)
        claimed = database.claim_next_job()
        self.assertEqual(claimed["id"], "job-1")
        self.assertEqual(claimed["status"], "processing")

        database.recover_interrupted_jobs()
        recovered = database.get_job("job-1")
        self.assertEqual(recovered["status"], "queued")
        self.assertEqual(recovered["progress"], 0)


if __name__ == "__main__":
    unittest.main()
