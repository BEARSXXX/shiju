"""Fetch reviewed Microsoft Rocketbox MIT avatars, converted for the web."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json,hashlib,shutil,struct,sys
from fetch_realism_assets import fetch
ROOT=Path(__file__).resolve().parents[1]
CACHE=ROOT/'.cache'/'character-candidates'
OUT=ROOT/'src'/'assets'/'rental'/'stock-people'
CLIPS=['m_idle_neutral_01','m_gestic_talk_neutral_01','m_walk_neutral_01']

def document(payload):
    if payload[:4]!=b'glTF':raise ValueError('Expected a glTF binary')
    length=struct.unpack_from('<I',payload,12)[0];return json.loads(payload[20:20+length])

def build(download=False):
    OUT.mkdir(parents=True,exist_ok=True);sources=[]
    jobs=[(f'https://models.codelove.in/models/business-male-0{i}.glb',f'business-male-0{i}.glb') for i in [1,2,4]]
    jobs.extend((f'https://models.codelove.in/animations/{name}.glb',name+'.glb') for name in CLIPS)
    for url,name in jobs:
        source=CACHE/name
        if download:fetch(url,source,limit=15_000_000)
        payload=source.read_bytes();doc=document(payload)
        license_text=doc.get('asset',{}).get('extras',{}).get('licenseText','')
        if 'MIT License' not in license_text or 'Microsoft' not in license_text:raise ValueError('Missing Microsoft MIT attribution: '+name)
        shutil.copyfile(source,OUT/name)
        (OUT/'LICENSE.txt').write_text(license_text+'\n',encoding='utf-8')
        sources.append({'file':name,'url':url,'sha256':hashlib.sha256(payload).hexdigest(),'copyright':doc['asset'].get('copyright'),'license':'MIT'})
        print(name,len(payload),'animations',[a.get('name') for a in doc.get('animations',[])],flush=True)
    (OUT/'sources.json').write_text(json.dumps({'original':'https://github.com/microsoft/Microsoft-Rocketbox','original_license':'https://github.com/microsoft/Microsoft-Rocketbox/blob/master/LICENSE.md','web_conversion_provider':'https://models.codelove.in','files':sources,'runtime_changes':'Normalise height and floor placement; play the provided idle/talk/walk animations; use existing facial bones for eye contact and subtle expressions. The original meshes, UVs and appearance are preserved.'},indent=2)+'\n',encoding='utf-8')

if __name__=='__main__':build('--download' in sys.argv)
