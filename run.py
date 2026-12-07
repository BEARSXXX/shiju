from pathlib import Path
import argparse
import getpass
import os
import sys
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
    # 消息疑点检查要用大模型。key 只在启动时粘贴、只存在这次运行的内存里，不写进任何文件。
    # 已经设置了环境变量 SHIJU_VISION_API_KEY 的话就不再询问。
    vision = config.get('vision', {})
    if vision.get('provider') == 'compatible' and not os.getenv('SHIJU_VISION_API_KEY') and sys.stdin and sys.stdin.isatty():
        key = getpass.getpass('粘贴消息分析用的 API Key 后按回车（输入不会显示；直接回车则不启用）：').strip()
        if key:
            os.environ['SHIJU_VISION_API_KEY'] = key
    server_config = uvicorn.Config('backend.main:create_app', factory=True,
                                   host=config['server']['host'], port=config['server']['port'])
    server_class = BrowserServer if args.open_browser else uvicorn.Server
    server_class(server_config).run()
