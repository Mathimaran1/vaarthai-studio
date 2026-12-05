"""Test setup: isolated data dir so tests run offline."""
import os
import sys
import tempfile
from pathlib import Path

os.environ.setdefault("VAARTHAI_DATA_DIR", tempfile.mkdtemp(prefix="vaarthai-test-"))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
