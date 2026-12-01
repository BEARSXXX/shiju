"""Fetch the small CC0 material set used by the rental scene, once at development time."""
import json
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

root = Path(__file__).resolve().parents[1] / 'src' / 'assets' / 'rental'
root.mkdir(parents=True, exist_ok=True)
with urllib.request.urlopen(urllib.request.Request('https://api.polyhaven.com/files/wood_floor', headers={'User-Agent': 'ShijuCourseProject/1.0 (educational offline demo)'}), timeout=30) as response:
    files = json.load(response)
manifest = {'asset': 'wood_floor', 'source': 'https://polyhaven.com/a/wood_floor',
            'license': 'CC0-1.0', 'license_url': 'https://polyhaven.com/license', 'files': {}}
for kind in ('diff', 'nor_gl', 'rough'):
    source = next((key for key in {'diff': ('diff', 'diffuse', 'Diffuse'), 'nor_gl': ('nor_gl',), 'rough': ('rough', 'Rough')}[kind] if key in files), None)
    if source is None:
        raise ValueError(f'Material map {kind} unavailable; keys: {list(files)}')
    record = files[source]['1k']['jpg']
    url = record['url']
    if urlparse(url).hostname != 'dl.polyhaven.org':
        raise ValueError('Unexpected material host')
    target = root / f'wood-floor-{kind}.jpg'
    with urllib.request.urlopen(url, timeout=45) as response:
        target.write_bytes(response.read())
    manifest['files'][target.name] = {'url': url, 'bytes': target.stat().st_size}
    print(target.name, target.stat().st_size)
(root / 'sources.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
