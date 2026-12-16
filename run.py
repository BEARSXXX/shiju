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


def _load_dotenv(env_path: Path) -> None:
    """加载当前目录可选的 .env 文件（仅补充未在系统环境变量中设置的项，.env 已被 .gitignore 忽略）。"""
    if not env_path.is_file():
        return
    try:
        for raw_line in env_path.read_text(encoding='utf-8').splitlines():
            line = raw_line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            key, _, value = line.partition('=')
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and value and not os.getenv(key):
                os.environ[key] = value
    except OSError:
        pass


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--open-browser', action='store_true')
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    _load_dotenv(root / '.env')
    config = tomllib.loads((root / 'config.toml').read_text(encoding='utf-8'))
    # 消息疑点检查与官方渠道 AI 补充使用大模型。key 可通过 .env、环境变量或启动时临时粘贴提供，不写进代码仓库。
    vision = config.get('vision', {})
    if vision.get('provider') == 'compatible' and not os.getenv('SHIJU_VISION_API_KEY') and sys.stdin and sys.stdin.isatty():
        key = getpass.getpass('粘贴消息分析用的 API Key 后按回车（输入不会显示；直接回车则不启用，可在 .env 中配置）：').strip()
        if key:
            os.environ['SHIJU_VISION_API_KEY'] = key
    server_config = uvicorn.Config('backend.main:create_app', factory=True,
                                   host=config['server']['host'], port=config['server']['port'])
    server_class = BrowserServer if args.open_browser else uvicorn.Server
    server_class(server_config).run()
