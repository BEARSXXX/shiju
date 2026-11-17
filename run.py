from pathlib import Path
import argparse
import tomllib
import webbrowser
import uvicorn


class BrowserServer(uvicorn.Server):
    async def startup(self, sockets=None):
        await super().startup(sockets=sockets)
        if self.started:
            url = f'http://127.0.0.1:{self.config.port}/'
            try:
                if webbrowser.open(url):
                    return
            except (webbrowser.Error, OSError):
                pass
            print(f'Open {url} in your browser.', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--open-browser', action='store_true')
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    config = tomllib.loads((root / 'config.toml').read_text(encoding='utf-8'))
    server_config = uvicorn.Config('backend.main:create_app', factory=True,
                                   host=config['server']['host'], port=config['server']['port'])
    server_class = BrowserServer if args.open_browser else uvicorn.Server
    server_class(server_config).run()
