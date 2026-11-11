from pathlib import Path
import tomllib
import uvicorn

if __name__ == '__main__':
    root = Path(__file__).resolve().parent
    config = tomllib.loads((root / 'config.toml').read_text(encoding='utf-8'))
    uvicorn.run('backend.main:create_app', factory=True, host=config['server']['host'], port=config['server']['port'])
