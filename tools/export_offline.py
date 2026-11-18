"""Validate and export the same case packs and limits used by the server."""
import json
from pathlib import Path
import sys
import tomllib

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.cases import load_cases

if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    data = {'cases': load_cases(ROOT / 'cases'),
            'limits': tomllib.loads((ROOT / 'config.toml').read_text(encoding='utf-8'))['training']}
    print(json.dumps(data, ensure_ascii=False))
