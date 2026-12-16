"""下载并校验「材料真实性核查」所需的本机离线 ONNX 视觉模型。

用法：
    python tools/download_models.py
    python tools/download_models.py --release-tag v1.0.0
    python tools/download_models.py --mirror https://gh-proxy.com/

说明：
- 两个 ONNX 模型合计约 139 MB，不直接随 Git 源码提交，托管在 GitHub Releases 附件中；
- 即使未下载模型，「识局」所有其他功能（元数据/ELA/噪点热区/PDF鉴伪/260家官方库/隔离预检/OCR/应急报案包）均可正常运行。
"""

from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
import sys
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
MODELS_DIR = ROOT / 'data' / 'models'
DEFAULT_REPO = 'BEARSXXX/shiju'
DEFAULT_TAG = 'v1.0.0'

MODELS = [
    {
        'filename': 'ai_image_detect.onnx',
        'desc': 'ViT-Distilled 通用画面 AI 生成检测模型 (约 56 MB)',
        'sha256': '87b4331f22418a4cb50901851a1c28f64a0ca4f58728442d073b4bed9922ba86',
    },
    {
        'filename': 'deepfake_v2_int8.onnx',
        'desc': 'DeepFake-v2 人像伪造检测模型 INT8 量化版 (约 83 MB)',
        'sha256': 'd8238e449fc640c2f0959e36e8aa778bd006065c0a8af4c7f6f54c8be9c9d9e4',
    },
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest().lower()


def download_one(url: str, dest: Path, expected_sha256: str) -> None:
    tmp = dest.with_suffix(dest.suffix + '.part')
    print(f'  下载地址：{url}')
    req = urllib.request.Request(url, headers={'User-Agent': 'shiju-model-downloader/1.0'})
    with urllib.request.urlopen(req, timeout=60) as resp, tmp.open('wb') as out:
        total = int(resp.headers.get('Content-Length') or 0)
        done = 0
        while True:
            chunk = resp.read(256 * 1024)
            if not chunk:
                break
            out.write(chunk)
            done += len(chunk)
            if total > 0:
                pct = done * 100 / total
                print(f'\r  进度：{done / 1048576:.1f} / {total / 1048576:.1f} MB ({pct:.1f}%)', end='', flush=True)
    print()
    actual = sha256_file(tmp)
    if expected_sha256 and actual != expected_sha256:
        tmp.unlink(missing_ok=True)
        raise RuntimeError(f'SHA-256 校验失败！期望 {expected_sha256}，实际 {actual}')
    tmp.replace(dest)
    print(f'  校验通过：{dest}')


def main() -> int:
    parser = argparse.ArgumentParser(description='下载并校验识局本机离线 ONNX 视觉模型')
    parser.add_argument('--repo', default=DEFAULT_REPO, help='GitHub 仓库（默认 BEARSXXX/shiju）')
    parser.add_argument('--release-tag', default=DEFAULT_TAG, help='GitHub Release 标签（默认 v1.0.0）')
    parser.add_argument('--mirror', default='', help='可选加速前缀，例如 https://gh-proxy.com/')
    args = parser.parse_args()

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    mirror = args.mirror.strip()
    if mirror and not mirror.endswith('/'):
        mirror += '/'

    for item in MODELS:
        filename = item['filename']
        dest = MODELS_DIR / filename
        print(f"\n[{filename}] {item['desc']}")
        if dest.is_file():
            if sha256_file(dest) == item['sha256']:
                print('  已存在且 SHA-256 校验通过，跳过下载。')
                continue
            print('  本地文件校验不一致，将重新下载。')
        raw_url = f"https://github.com/{args.repo}/releases/download/{args.release_tag}/{filename}"
        url = (mirror + raw_url) if mirror else raw_url
        try:
            download_one(url, dest, item['sha256'])
        except Exception as exc:
            print(f'  下载失败：{exc}', file=sys.stderr)
            print('  提示：如网络受限，可加 --mirror 参数，或从 Releases 页面手动下载放到 data/models/ 目录。', file=sys.stderr)
            return 1

    print('\n全部本机 ONNX 模型已就绪，重启识局即可启用双模型离线鉴伪！')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
