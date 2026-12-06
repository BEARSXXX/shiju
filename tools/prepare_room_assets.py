"""Package the selected Poly Haven CC0 room sources for offline loading."""
import hashlib
import json
import shutil
import struct
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
CACHE=ROOT/'.cache'/'realism-source'
OUT=ROOT/'src'/'assets'/'rental'/'interior'

def build():
    OUT.mkdir(parents=True,exist_ok=True)
    sources=[]
    for name,channels in [('fabric_pattern_07',['col_1','nor_gl','Rough']),('painted_plaster_wall',['Diffuse','nor_gl','Rough'])]:
        metadata=json.loads((CACHE/(name+'.json')).read_text())
        for channel in channels:
            source=CACHE/name/(channel+'.jpg');destination=OUT/(name+'-'+channel+'.jpg')
            shutil.copyfile(source,destination)
            sources.append({'file':destination.name,'url':metadata[channel]['1k']['jpg']['url'],'sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'license':'CC0-1.0'})
    source=CACHE/'armchair';doc=json.loads((source/'model.gltf').read_text())
    data=bytearray((source/doc['buffers'][0]['uri']).read_bytes())
    doc['buffers'][0].pop('uri')
    for image in doc['images']:
        while len(data)%4:data.append(0)
        payload=(source/image.pop('uri')).read_bytes();image['bufferView']=len(doc['bufferViews'])
        doc['bufferViews'].append({'buffer':0,'byteOffset':len(data),'byteLength':len(payload)});data.extend(payload)
    while len(data)%4:data.append(0)
    doc['buffers'][0]['byteLength']=len(data)
    text=json.dumps(doc,separators=(',',':')).encode();text+=b' '*((-len(text))%4)
    payload=struct.pack('<III',0x46546c67,2,28+len(text)+len(data))+struct.pack('<II',len(text),0x4e4f534a)+text+struct.pack('<II',len(data),0x004e4942)+data
    (OUT/'oak-armchair.glb').write_bytes(payload)
    sources.append({'file':'oak-armchair.glb','source':'https://polyhaven.com/a/modern_arm_chair_01','author':'Vibrant Nordic','license':'CC0-1.0','derivation':'Unchanged original 1k glTF geometry/materials, embedded binary buffers and images in GLB container.'})
    (OUT/'sources.json').write_text(json.dumps({'provider':'Poly Haven','license_url':'https://polyhaven.com/license','assets':sources},indent=2)+'\n',encoding='utf-8')
    print('Packaged',len(sources),'CC0 room assets')

if __name__=='__main__':build()
