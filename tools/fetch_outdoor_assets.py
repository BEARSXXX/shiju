"""Package Poly Haven CC0 1K maps; normal startup uses the committed files."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import urllib.request

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'src/assets/rental/outdoor'
ASSETS={'brick_wall_001':'brick','concrete_floor_02':'concrete','pavement_03':'pavement'}
HEADERS={'User-Agent':'ShijuCourseProject/1.0 (local educational project)'}

def read(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers=HEADERS),timeout=50) as response:
        return response.read()

def fetch(asset):
    metadata=json.loads(read('https://api.polyhaven.com/files/'+asset))
    maps={}
    for semantic,keys in [('color',['Diffuse','diff']),('normal',['nor_gl']),('rough',['Rough','rough'])]:
        key=next(k for k in keys if k in metadata)
        record=metadata[key]['1k']['jpg'];payload=read(record['url'])
        if len(payload)!=record['size'] or hashlib.md5(payload).hexdigest()!=record['md5']:
            raise ValueError('Texture integrity check failed: '+asset+' '+semantic)
        name=ASSETS[asset]+'-'+semantic+'.jpg';(OUT/name).write_bytes(payload)
        maps[name]={'url':record['url'],'bytes':len(payload),'sha256':hashlib.sha256(payload).hexdigest()}
    return {'asset':asset,'page':'https://polyhaven.com/a/'+asset,'license':'CC0-1.0','files':maps}

if __name__=='__main__':
    OUT.mkdir(parents=True,exist_ok=True)
    with ThreadPoolExecutor(max_workers=3) as pool: records=list(pool.map(fetch,ASSETS))
    (OUT/'sources.json').write_text(json.dumps({'license_url':'https://polyhaven.com/license','assets':records},indent=2)+'\n',encoding='utf-8')
    print(json.dumps({'textures':sum(len(item['files']) for item in records),'bytes':sum(f['bytes'] for item in records for f in item['files'].values())}),flush=True)
