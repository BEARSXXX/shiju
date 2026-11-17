"""Entry point shipped inside the offline classroom folder."""
import argparse
from html.parser import HTMLParser
import os
from pathlib import Path
import socket
import subprocess
import tomllib
from urllib.parse import unquote, urlsplit
from uuid import uuid4
import webbrowser

import uvicorn
from backend.main import create_app


def check_frontend(root):
    """Fail in the launcher instead of serving a blank page after a partial copy."""
    dist = root / 'dist'
    index = dist / 'index.html'
    if not index.is_file():
        raise ValueError('缺少 dist/index.html，请将演示包完整解压后再启动。')

    class Assets(HTMLParser):
        def handle_starttag(self, tag, attrs):
            attrs = dict(attrs)
            url = attrs.get('src') if tag == 'script' else attrs.get('href') if tag == 'link' else None
            if not url:
                return
            parsed = urlsplit(url)
            if parsed.scheme or parsed.netloc:
                raise ValueError('演示包包含外部网页资源，无法保证离线运行。')
            asset = (dist / unquote(parsed.path).lstrip('/')).resolve()
            if not asset.is_relative_to(dist.resolve()) or not asset.is_file():
                raise ValueError(f'缺少网页资源：{url}。请重新完整解压，不要只复制启动文件。')

    Assets().feed(index.read_text(encoding='utf-8'))


def open_browser(url):
    # Open an installed browser directly; never change the Windows default browser.
    for browser in ('Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe'):
        for variable in ('ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'):
            directory = os.environ.get(variable)
            if directory and (executable := Path(directory) / browser).is_file():
                try:
                    subprocess.Popen([str(executable), '--new-window', url])
                    return
                except OSError:
                    continue
    webbrowser.open(url)


class ClassroomServer(uvicorn.Server):
    def __init__(self, config, url, launch_browser):
        super().__init__(config)
        self.url, self.launch_browser = url, launch_browser

    async def startup(self, sockets=None):
        await super().startup(sockets=sockets)
        if self.started:
            print(f'识局已启动：{self.url}\n展示期间请保留本窗口，结束时按 Ctrl+C。', flush=True)
            if self.launch_browser:
                try:
                    open_browser(self.url)
                except Exception:
                    print('未能自动打开浏览器，请复制上面的地址到 Edge 或 Chrome。', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    try:
        check_frontend(root)
    except ValueError as error:
        raise SystemExit(str(error))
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
        # A fresh entry URL also avoids an old HTML document cached by a previous package.
        url = f'http://127.0.0.1:{listener.getsockname()[1]}/?launch={uuid4().hex[:8]}'
        ClassroomServer(uvicorn.Config(app, host='127.0.0.1', access_log=False), url,
                        not args.no_browser).run(sockets=[listener])
