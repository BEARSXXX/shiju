"""Isolated browser-test data, separate from the classroom demo database."""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import uvicorn
from backend.main import create_app

if __name__ == '__main__':
    uvicorn.run(create_app(ROOT / 'qa' / 'user-qa.sqlite3'), host='127.0.0.1', port=18766)
