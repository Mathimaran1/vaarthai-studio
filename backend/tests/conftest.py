"""Test setup: isolated data dir + demo Whisper so tests run fast and offline."""
import os
import sys
import tempfile
from pathlib import Path

os.environ.setdefault("VAARTHAI_DATA_DIR", tempfile.mkdtemp(prefix="vaarthai-test-"))
os.environ.setdefault("VAARTHAI_MOCK_WHISPER", "1")
os.environ.setdefault("OLLAMA_URL", "http://127.0.0.1:9")  # force offline fallback
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
