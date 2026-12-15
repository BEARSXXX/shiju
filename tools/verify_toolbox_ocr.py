"""Run the teammate's unmodified RapidOCR on the fictional demo images.
Save raw detections, automatic pixel masks and measured expected-region coverage.
"""
import base64
import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from backend.sensitive_text import detect
folder=ROOT/'demo'/'toolbox'
cases=json.loads((folder/'privacy'/'expected.json').read_text(encoding='utf-8'))
report=[]
for case in cases:
    source=folder/case['file']
    result=detect('data:image/png;base64,'+base64.b64encode(source.read_bytes()).decode())
    image=Image.open(source).convert('RGB');draw=ImageDraw.Draw(image)
    active=[i for i in result['items'] if i['type']!='long_number']
    for item in active:
        x,y,w,h=item['box'];draw.rectangle((x,y,x+w-1,y+h-1),fill=(25,30,36))
    image.save(folder/'results'/(source.stem+'-automatic.png'))
    coverage=[]
    for item in case['expected']:
        x,y,w,h=item['box']; covered=0
        for py in range(y,y+h):
            for px in range(x,x+w):
                covered+=any(b['box'][0]<=px<b['box'][0]+b['box'][2] and b['box'][1]<=py<b['box'][1]+b['box'][3] for b in active)
        coverage.append({'type':item['type'],'text':item['text'],'coverage':round(covered/max(1,w*h),3)})
    report.append({'file':case['file'],'detections':result['items'],'activeMasks':len(active),'expectedCoverage':coverage})
    print(source.name, 'detections:',len(result['items']), 'active:',len(active),'coverage:',[c['coverage'] for c in coverage],flush=True)
(folder/'results'/'ocr-actual.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
