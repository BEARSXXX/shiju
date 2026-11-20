"""Pack a built frontend and the project's Windows CPython runtime for offline use."""
import argparse
from importlib import metadata
from pathlib import Path
import platform
import struct
import sys
import tempfile
import tomllib
from zipfile import ZIP_DEFLATED, ZipFile

from packaging.requirements import Requirement
from packaging.utils import canonicalize_name

ROOT = Path(__file__).resolve().parents[1]
FOLDER = '识局课堂演示'
GUIDE = '''识局课堂演示（Windows 10 / 11，64 位 x64）

1. 把整个 ZIP 从 U 盘复制到教室电脑桌面，右键“全部解压”。
2. 打开解压后的“识局课堂演示”文件夹，双击“开始演示.cmd”。
3. 程序检查网页文件并启动成功后，优先用已安装的 Edge（其次 Chrome）打开首页，不改变默认浏览器。
   若未自动打开，在浏览器输入黑色窗口中显示的完整地址。
4. 展示期间保留黑色窗口。结束后在窗口按 Ctrl+C 或关闭窗口。

演练可离线进行。完成后会在当前页面显示得分。
本次进度和成绩不写入磁盘。

更新演示包时先关闭旧的启动窗口，再完整解压到一个新文件夹，不要覆盖混用新旧文件。
如页面提示加载失败，可展开“查看诊断信息”，其中的错误文字有助于定位问题。
'''


def installed_dependencies():
    pending = ['fastapi', 'uvicorn', 'httpx']
    seen = set()
    while pending:
        name = canonicalize_name(pending.pop())
        if name in seen:
            continue
        seen.add(name)
        dist = metadata.distribution(name)
        yield dist
        for spec in dist.requires or []:
            req = Requirement(spec)
            if not req.marker or req.marker.evaluate():
                pending.append(req.name)


def pack(dest):
    if sys.platform != 'win32' or platform.machine().upper() not in ('AMD64', 'X86_64') or struct.calcsize('P') != 8:
        raise SystemExit('Build with Windows x64 CPython in the project environment.')
    if not (ROOT / 'dist/index.html').is_file():
        raise SystemExit('Build the frontend first.')
    sys.path.insert(0, str(ROOT))
    from backend.cases import load_cases
    load_cases(ROOT / 'cases')
    dest.parent.mkdir(parents=True, exist_ok=True)
    base = Path(sys.base_prefix)
    version = f'python{sys.version_info.major}{sys.version_info.minor}'
    with tempfile.TemporaryDirectory(dir=dest.parent) as staging:
        archive = Path(staging) / 'demo.zip'
        with ZipFile(archive, 'w', ZIP_DEFLATED) as z:
            def add(path, rel):
                z.write(path, f'{FOLDER}/{Path(rel).as_posix()}')
            def put(rel, content):
                z.writestr(f'{FOLDER}/{rel}', content)
            for name in ['python.exe', 'python3.dll', version+'.dll', 'LICENSE.txt']:
                add(base/name, 'runtime/'+name)
            for file in base.glob('vcruntime*.dll'):
                add(file, 'runtime/'+file.name)
            for file in (base/'DLLs').iterdir():
                if file.suffix.lower() in ('.dll', '.pyd'):
                    add(file, 'runtime/DLLs/'+file.name)
            skip = {'site-packages', '__pycache__', 'test', 'tests', 'idlelib', 'tkinter', 'turtledemo', 'ensurepip'}
            for file in (base/'Lib').rglob('*'):
                rel = file.relative_to(base)
                if file.is_file() and not skip.intersection(rel.parts) and file.suffix != '.pyc':
                    add(file, Path('runtime')/rel)
            put(f'runtime/{version}._pth', '.\nDLLs\nLib\nLib/site-packages\n..\n')
            for dist in installed_dependencies():
                for file in dist.files or []:
                    if '..' not in file.parts and file.suffix != '.pyc':
                        add(dist.locate_file(file), Path('runtime/Lib/site-packages')/file)
            for pattern in ('backend/*.py', 'cases/*/case.json', 'dist/**/*'):
                for file in ROOT.glob(pattern):
                    if file.is_file():
                        add(file, file.relative_to(ROOT))
            for dependency in ['vue', 'lucide-vue-next', 'jsqr', 'fflate', *[p.relative_to(ROOT/'node_modules').as_posix() for p in (ROOT/'node_modules/@vue').iterdir()]]:
                for file in (ROOT/'node_modules'/dependency).glob('LICENSE*'):
                    add(file, Path('licenses')/dependency/file.name)
            add(ROOT/'tools/classroom_server.py', 'classroom_server.py')
            limits = tomllib.loads((ROOT/'config.toml').read_text(encoding='utf-8'))['training']
            put('config.toml', '[server]\nhost="127.0.0.1"\nport=18785\n'
                '[dialogue]\nprovider="scripted"\n[training]\n'
                + ''.join(f'{key}={int(limits[key])}\n' for key in ('max_events','max_free_messages')))
            put('开始演示.cmd', '@echo off\r\nsetlocal\r\ncd /d "%~dp0"\r\n'
                '"%~dp0runtime\\python.exe" -B -X utf8 "%~dp0classroom_server.py" %*\r\nif errorlevel 1 pause\r\n')
            put('演示说明.txt', GUIDE.encode('utf-8-sig'))
        archive.replace(dest)
    print(dest)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('zip_path', type=Path)
    pack(parser.parse_args().zip_path.resolve())
