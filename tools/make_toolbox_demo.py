"""Generate fictional classroom fixtures; requires Pillow and qrcode only for generation.
Usage: python tools/make_toolbox_demo.py. Never downloads or opens sample targets.
"""
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_STORED
from io import BytesIO
from PIL import Image, ImageDraw, ImageFont
import qrcode

ROOT = Path(__file__).resolve().parents[1] / 'demo' / 'toolbox'
for folder in ['privacy', 'qr', 'files', 'incident', 'results']:
    (ROOT / folder).mkdir(parents=True, exist_ok=True)
font_path = Path('C:/Windows/Fonts/msyh.ttc')
font = ImageFont.truetype(str(font_path), 30)
small = ImageFont.truetype(str(font_path), 23)
manifest = []


def screenshot(folder, name, title, lines):
    image = Image.new('RGB', (1100, 180 + 78 * len(lines)), '#ffffff')
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 1100, 110), fill='#214453')
    draw.text((40, 18), title, font=font, fill='white')
    draw.text((40, 65), '课堂演示 · 全部为虚构数据 · 不联系、不付款', font=small, fill='white')
    expected = []
    for i, (line, value, kind) in enumerate(lines):
        x, y = 40, 140 + i * 78
        draw.text((x, y), line, font=font, fill='#172f3a')
        if value:
            left = x + draw.textlength(line[:line.index(value)], font=font)
            bbox = draw.textbbox((left, y), value, font=font)
            expected.append({'type':kind, 'text':value, 'box':[round(bbox[0]), bbox[1], round(bbox[2]-bbox[0]), bbox[3]-bbox[1]]})
    image.save(ROOT / folder / (name+'.png'))
    if folder == 'privacy':
        annotated = image.copy()
        overlay = ImageDraw.Draw(annotated)
        for item in expected:
            x,y,w,h=item['box']
            overlay.rectangle((x-3,y-3,x+w+3,y+h+3), outline='#c23d29', width=3)
        annotated.save(ROOT / folder / (name+'-expected.png'))
        manifest.append({'file':folder+'/'+name+'.png','expected':expected})


screenshot('privacy','01-sensitive','隐私正例：虚构登记信息',[
    ('姓名：演示同学','演示同学','account'),
    ('手机号：13800000000','13800000000','phone'),
    ('身份证号：000000199001010018','000000199001010018','id_card'),
    ('银行卡号：0000000000000000','0000000000000000','bank_card'),
    ('地址：示例市虚构区演示路88号','示例市虚构区演示路88号','address'),
    ('验证码：246810','246810','code')])
screenshot('privacy','02-notice','隐私反例：普通活动通知',[
    ('欢迎参加反诈课堂体验。',None,None),('请携带笔记本，按小组依次演示。',None,None),('下课后请关好门窗。',None,None)])
screenshot('privacy','03-numbers','易误报例：日期、金额与订单',[
    ('活动日期：2026年12月15日',None,None),('费用合计：128.50元',None,None),('订单号：202612150001',None,None),('集合时间：14:30',None,None)])
screenshot('privacy','04-mixed','混合中英文与多行：人工复核',[
    ('Contact: demo.student@example.invalid','demo.student@example.invalid','account'),
    ('Verification code',None,None),('246810','246810','code'),
    ('地址：示例市演示路88号','示例市演示路88号','address'),
    ('第二行补充：虚构楼B座三层','虚构楼B座三层','address'),
    ('演示同学（无姓名标签）','演示同学','account')])
screenshot('incident','chat','虚构聊天记录 · 仅作证据整理演示',[
    ('演示联系人：需要先交500元核验费。',None,None),('演示同学：我将通过原平台核实。',None,None),('演示联系人：再交200元可以解冻。',None,None),('演示同学：已停止操作并联系官方。',None,None)])
screenshot('incident','receipt','虚构转账凭证 · 无实际交易',[
    ('演示交易单号：DEMO-20261215-001',None,None),('金额：500.00元',None,None),('演示时间：2026-12-15 10:05',None,None),('收款方：虚构演示账户（不可用）',None,None)])
for name, value in [('01-text','SHIJU-CLASSROOM-TEXT'),('02-url','https://example.com'),('03-host','https://shop.example@desk.invalid')]:
    qrcode.make(value).save(ROOT/'qr'/(name+'.png'))
    (ROOT/'qr'/(name+'.txt')).write_text(value,encoding='utf-8')
(ROOT/'urls.txt').write_text('\n'.join(['https://example.com','https://shop.example@desk.invalid','http://127.0.0.1:8080/demo?token=DEMO_ONLY','javascript:void(0)','https://bit.ly/DEMO-NOT-TO-OPEN','https://xn--fsqu00a.xn--0zwm56d/']),encoding='utf-8')

image = Image.new('RGB',(320,180),'#dae9e6')
ImageDraw.Draw(image).text((24,60),'普通图片 · 演示',font=font,fill='#214453')
image.save(ROOT/'files'/'normal.png')
(ROOT/'files'/'mismatch.pdf').write_bytes((ROOT/'files'/'normal.png').read_bytes())
(ROOT/'files'/'refund.pdf.exe').write_bytes(b'INERT CLASSROOM TEXT ONLY. Not a program, no instructions.\n')
objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>']
stream='BT /F1 18 Tf 30 220 Td (Harmless classroom PDF) Tj ET'
objects += [f'<< /Length {len(stream)} >>\nstream\n{stream}\nendstream','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
pdf='%PDF-1.7\n';positions=[]
for i,body in enumerate(objects):
    positions.append(len(pdf));pdf+=f'{i+1} 0 obj\n{body}\nendobj\n'
xref=len(pdf)
pdf+='xref\n0 6\n0000000000 65535 f \n'+''.join(f'{p:010d} 00000 n \n' for p in positions)
pdf+=f'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'
(ROOT/'files'/'normal.pdf').write_bytes(pdf.encode('ascii'))
with ZipFile(ROOT/'files'/'normal.docx','w',ZIP_STORED) as z:
    z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
    z.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
    z.writestr('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Harmless classroom document. No macros or external references.</w:t></w:r></w:p><w:sectPr/></w:body></w:document>')
with ZipFile(ROOT/'files'/'suspicious-names.zip','w',ZIP_STORED) as z:
    z.writestr('refund.pdf.exe',b'');z.writestr('shortcut.lnk',b'');z.writestr('readme.txt','Empty inert entries for filename checks only.')
inner=BytesIO()
with ZipFile(inner,'w',ZIP_STORED) as z: z.writestr('note.txt','inert')
with ZipFile(ROOT/'files'/'nested.zip','w',ZIP_STORED) as z: z.writestr('inner.zip',inner.getvalue())
(ROOT/'files'/'broken.zip').write_bytes(inner.getvalue()[:20])
(ROOT/'privacy'/'expected.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
scenarios=[
    {'id':'message','name':'仅收到可疑消息','selected':['message'],'tasks':['verify','evidence'],'amount':'','what':'收到要求支付核验费的消息，未点击、未付款。'},
    {'id':'payment','name':'已经转账','selected':['payment'],'tasks':['police','stop','secure','evidence'],'amount':'500.00','what':'演示转账500元后发现异常，停止后续付款。'},
    {'id':'code','name':'泄露密码或验证码','selected':['code'],'tasks':['stop','secure','evidence'],'amount':'0','what':'曾向对方透露凭据，尚未发现扣款。此处不记录具体密码或验证码。'},
    {'id':'combined','name':'安装陌生软件且资金损失','selected':['software','payment'],'tasks':['police','disconnect','stop','secure','software','evidence'],'amount':'500.00','what':'安装演示中的陌生软件后发生扣款，已改用可信设备联系官方。'},
]
(ROOT/'incident'/'scenarios.json').write_text(json.dumps(scenarios,ensure_ascii=False,indent=2),encoding='utf-8')
print('Generated harmless fixtures:',ROOT)
