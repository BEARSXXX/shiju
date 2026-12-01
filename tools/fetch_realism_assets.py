"""Fetch public CC0 art sources for the rental scene into the development cache."""
import json
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
CACHE=ROOT/'.cache'/'realism-source'
CACHE.mkdir(parents=True,exist_ok=True)
HEADERS={'User-Agent':'ShijuCourseProject/1.0 (local educational demo)'}
def fetch(url,target,limit=30_000_000):
    if target.exists():return target.read_bytes()
    request=urllib.request.Request(url,headers=HEADERS)
    with urllib.request.urlopen(request,timeout=60) as response:data=response.read(limit+1)
    if len(data)>limit:raise ValueError('Asset exceeds configured limit')
    target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data);return data

def catalog():
    if '--poly-only' in sys.argv:return polyhaven_catalog()
    url='https://files.makehumancommunity.org/sites/default/files/assets.json'
    data=json.loads(fetch(url,CACHE/'makehuman-assets.json'))
    selected=[]
    for key,item in data.items():
        title=item.get('title','').lower();category=item.get('category','').lower()
        if item.get('license')!='CC0':continue
        if (item.get('type')=='skin' or 'skin' in category or
            any(word in title for word in ('male suit','male shirt','male jeans','male casual','men suit','short hair','short messy','jacket','business','asian male'))):
            selected.append({k:item.get(k) for k in ('nid','title','type','category','username','files')})
    print(json.dumps([{k:v for k,v in item.items() if k!='files'} for item in selected],ensure_ascii=False,indent=2))
    polyhaven_catalog()

def polyhaven_catalog():
    for asset in ['modern_arm_chair_01','fabric_pattern_07','painted_plaster_wall','urban_alley_01']:
        try:
            details=json.loads(fetch('https://api.polyhaven.com/files/'+asset,CACHE/(asset+'.json')))
            print('POLYHAVEN',asset,[(k,list(v)[:5]) for k,v in details.items() if isinstance(v,dict)])
        except Exception as error:print('POLYHAVEN',asset,str(error))

def selected():
    """Keep upstream originals in cache; only reviewed CC0 assets are selected."""
    data=json.loads((CACHE/'makehuman-assets.json').read_text(encoding='utf-8'))
    jobs=[]
    for nid in [92,102,2445,2892,1265,1732,2909,1964,1966]:
        entry=data[str(nid)]
        if entry['license']!='CC0':raise ValueError(f'Unreviewed license: {nid}')
        for key,url in entry['files'].items():
            if key not in ['obj','mhclo','mhmat','diffuse','normals','bump','render']:continue
            url=url.replace('http:','https:').replace(' ','%20')
            suffix=Path(url).suffix
            jobs.append((url,CACHE/str(nid)/(key+suffix)))
    commit='a8bc2d54ff0ac92e78ff71431b1023eda42bf482'
    for name in ['default.mhskel','default_weights.mhw']:
        jobs.append((f'https://raw.githubusercontent.com/makehumancommunity/makehuman/{commit}/makehuman/data/rigs/{name}',CACHE/name))
    shape_paths=['head/head-oval','head/head-square','head/head-fat-incr','head/head-fat-decr','nose/nose-width1-incr','nose/nose-scale-depth-incr']
    for side in ['l','r']:
        shape_paths.extend([f'eyes/{side}-eye-height2-incr',f'eyes/{side}-eye-bag-incr'])
    for name in shape_paths:
        jobs.append((f'https://raw.githubusercontent.com/makehumancommunity/makehuman/{commit}/makehuman/data/targets/{name}.target',CACHE/'shapes'/(name.split('/')[-1]+'.target')))
    for name,channels in [('fabric_pattern_07',['col_1','nor_gl','Rough']),('painted_plaster_wall',['Diffuse','nor_gl','Rough'])]:
        metadata=json.loads((CACHE/(name+'.json')).read_text())
        for channel in channels:
            entry=metadata[channel]['1k']['jpg'];jobs.append((entry['url'],CACHE/name/(channel+'.jpg')))
    metadata=json.loads((CACHE/'modern_arm_chair_01.json').read_text())['gltf']['1k']['gltf']
    jobs.append((metadata['url'],CACHE/'armchair'/'model.gltf'))
    for name,entry in metadata['include'].items():jobs.append((entry['url'],CACHE/'armchair'/name))
    def run(job):
        url,path=job
        try:
            payload=fetch(url,path);return f'{path.relative_to(CACHE)} {len(payload)}'
        except Exception as error:return f'FAILED {url}: {error}'
    with ThreadPoolExecutor(max_workers=4) as pool:
        for message in pool.map(run,jobs):print(message,flush=True)

if __name__=='__main__':
    if '--selected' in sys.argv:selected()
    else:catalog()
