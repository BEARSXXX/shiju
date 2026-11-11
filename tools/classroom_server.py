"""Entry point shipped inside the offline classroom folder."""
import argparse
from pathlib import Path
import socket
import threading
import tomllib
import webbrowser

import uvicorn
from backend.main import create_app


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    config = tomllib.loads((root / 'config.toml').read_text(encoding='utf-8'))
    app = create_app()
    with socket.socket() as listener:
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            listener.bind(('127.0.0.1', config['server']['port']))
        except OSError as error:
            if error.winerror not in (10048, 10013):
                raise
            listener.bind(('127.0.0.1', 0))
        listener.listen()
        url = f'http://127.0.0.1:{listener.getsockname()[1]}'
        print(f'Open {url} in Edge or Chrome. Keep this window open. Ctrl+C to stop.', flush=True)
        if not args.no_browser:
            threading.Timer(1, webbrowser.open, args=(url,)).start()
        uvicorn.Server(uvicorn.Config(app, host='127.0.0.1', access_log=False)).run(sockets=[listener])
