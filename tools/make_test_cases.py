"""生成反诈工具箱的测试用例图片，输出到 docs/测试用例/（全部为虚构数据）。

材料真实性核查：画一张假的转账页面截图（iPhone 15 原生尺寸 1179×2556，纯色背景），再做几个变体
  材料真实性核查-生成截图-干净.png          应当「未发现明显修改痕迹」
  材料真实性核查-生成截图-带AI标识.png      元数据里写了国标 GB 45438-2025 的 AIGC 隐式标识
  材料真实性核查-生成截图-带AI标识.jpg      同上，JPG 版本（标识写在 XMP 里）
  材料真实性核查-生成截图-修图软件保存过.jpg  EXIF 的 Software 字段写着 Adobe Photoshop
  材料真实性核查-生成截图-SD生成参数.png    PNG 文本块里有 Stable Diffusion 的生成参数
  材料真实性核查-生成截图-缩小导出.jpg      整张图同比例缩小到 72%，模拟 P 图软件导出
截图隐私处理：
  截图隐私处理-聊天含多种敏感信息.png       手机号、身份证号、银行卡号、地址、验证码
  截图隐私处理-订单页无敏感信息.png         订单号、价格、日期，不应被自动遮挡

需要 Pillow：python tools/make_demo_materials.py [字体文件路径]
没给字体时尝试常见的中文字体位置；都找不到就用 Pillow 自带字体（中文会显示成方块，不影响检测）。
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, PngImagePlugin

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs' / '测试用例'
WIDTH, HEIGHT = 1179, 2556

FONT_CANDIDATES = [
    'C:/Windows/Fonts/msyh.ttc',
    '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
    '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
    '/System/Library/Fonts/PingFang.ttc',
]

# 国标隐式标识：XMP 命名空间 http://www.tc260.org.cn/ns/AIGC/1.0/ 下的 AIGC 属性，值是一段 JSON
AIGC_JSON = ('{"Label":"1","ContentProducer":"001191000000DEMO","ProduceID":"demo-0001",'
             '"ReservedCode1":"","ContentPropagator":"001191000000DEMO","PropagateID":"demo-0001","ReservedCode2":""}')
AIGC_XMP = (
    '<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>'
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
    '<rdf:Description rdf:about="" xmlns:TC260="http://www.tc260.org.cn/ns/AIGC/1.0/" '
    f'TC260:AIGC="{AIGC_JSON.replace(chr(34), "&quot;")}"/>'
    '</rdf:RDF></x:xmpmeta><?xpacket end="w"?>'
)
SD_PARAMETERS = ('a phone screenshot of a bank transfer page\n'
                 'Negative prompt: blurry\n'
                 'Steps: 30, Sampler: DPM++ 2M Karras, CFG scale: 7, Seed: 12345, Size: 1179x2556')


def load_font(size):
    paths = sys.argv[1:] + FONT_CANDIDATES
    for path in paths:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def draw_screenshot():
    """一张纯色背景的假转账页面，数字都是虚构的。"""
    image = Image.new('RGB', (WIDTH, HEIGHT), (244, 244, 244))
    draw = ImageDraw.Draw(image)
    big, normal, small = load_font(52), load_font(44), load_font(38)
    draw.rectangle((0, 0, WIDTH, 290), fill=(255, 255, 255))
    draw.text((150, 60), '16:11', fill=(0, 0, 0), font=big)
    draw.text((480, 190), '账号转账', fill=(0, 0, 0), font=big)
    draw.rectangle((0, 330, WIDTH, 750), fill=(255, 255, 255))
    draw.text((48, 380), '收款人', fill=(0, 0, 0), font=big)
    draw.text((48, 510), '户名', fill=(30, 30, 30), font=normal)
    draw.text((670, 510), '请输入收款人户名', fill=(160, 160, 160), font=normal)
    draw.line((48, 605, WIDTH - 48, 605), fill=(235, 235, 235), width=2)
    draw.text((48, 660), '账号', fill=(30, 30, 30), font=normal)
    draw.text((670, 660), '请输入收款人账号', fill=(160, 160, 160), font=normal)
    draw.rectangle((0, 790, WIDTH, 1360), fill=(255, 255, 255))
    draw.text((48, 850), '转账金额（人民币元）', fill=(0, 0, 0), font=big)
    draw.text((48, 1010), '请输入转账金额（免手续费）', fill=(160, 160, 160), font=normal)
    draw.text((48, 1190), '付款账户', fill=(30, 30, 30), font=normal)
    draw.text((720, 1190), '6200 **** 0000', fill=(30, 30, 30), font=normal)
    draw.text((48, 1290), '可用余额', fill=(110, 110, 110), font=small)
    draw.text((230, 1290), '人民币元 88.00', fill=(214, 0, 60), font=small)
    draw.rounded_rectangle((48, 1665, WIDTH - 48, 1795), radius=14, fill=(0, 106, 230))
    draw.text((520, 1705), '下一步', fill=(255, 255, 255), font=big)
    draw.text((48, 1930), '演示用图片，数据均为虚构', fill=(120, 120, 120), font=small)
    return image


def draw_chat():
    """一张聊天截图，里面有各种格式正确的虚构敏感信息。"""
    image = Image.new('RGB', (WIDTH, HEIGHT), (237, 237, 237))
    draw = ImageDraw.Draw(image)
    title, normal = load_font(52), load_font(44)
    draw.rectangle((0, 0, WIDTH, 260), fill=(247, 247, 247))
    draw.text((470, 170), '快递客服', fill=(0, 0, 0), font=title)
    lines = [
        (True, '您好，这边是快递理赔专员'),
        (True, '请提供收件信息核对'),
        (False, '收件人：陈小雨'),
        (False, '手机：13912345678'),
        (False, '身份证 110101199003071233'),
        (False, '收货地址：杭州市西湖区文三路100号5栋302室'),
        (True, '理赔款打到哪张卡？'),
        (False, '卡号：6222 0202 0000 0000 006'),
        (True, '【某某银行】您的验证码是 482913，5分钟内有效'),
    ]
    y = 330
    for from_other, text in lines:
        width = int(draw.textlength(text, font=normal)) + 60
        x = 60 if from_other else WIDTH - 60 - width
        draw.rounded_rectangle((x, y, x + width, y + 100), radius=18, fill=(255, 255, 255) if from_other else (149, 236, 105))
        draw.text((x + 30, y + 24), text, fill=(20, 20, 20), font=normal)
        y += 150
    draw.text((60, y + 40), '测试样本，信息均为虚构', fill=(130, 130, 130), font=normal)
    return image


def draw_order():
    """订单详情页：只有订单号、价格、日期，不应被当成敏感信息。"""
    image = Image.new('RGB', (WIDTH, HEIGHT), (244, 244, 244))
    draw = ImageDraw.Draw(image)
    title, normal = load_font(52), load_font(44)
    draw.rectangle((0, 0, WIDTH, 260), fill=(255, 255, 255))
    draw.text((470, 170), '订单详情', fill=(0, 0, 0), font=title)
    draw.rectangle((0, 300, WIDTH, 1300), fill=(255, 255, 255))
    rows = ['商品：无线耳机（白色）', '数量 x2', '商品合计 ¥128.00', '优惠 -10.00', '实付 ¥118.00',
            '下单时间 2026-12-06 14:32:05', '单据 110101199003071234', '交易流水 20261206143205998877']
    for i, text in enumerate(rows):
        draw.text((60, 350 + i * 115), text, fill=(30, 30, 30), font=normal)
    draw.text((60, 1400), '测试样本，信息均为虚构', fill=(130, 130, 130), font=normal)
    return image


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    shot = draw_screenshot()
    shot.save(OUT / '材料真实性核查-生成截图-干净.png')

    info = PngImagePlugin.PngInfo()
    info.add_itxt('XML:com.adobe.xmp', AIGC_XMP)
    shot.save(OUT / '材料真实性核查-生成截图-带AI标识.png', pnginfo=info)
    shot.save(OUT / '材料真实性核查-生成截图-带AI标识.jpg', quality=92, xmp=AIGC_XMP.encode('utf-8'))

    exif = Image.Exif()
    exif[0x0131] = 'Adobe Photoshop 25.0 (Windows)'      # EXIF 的 Software 字段
    shot.save(OUT / '材料真实性核查-生成截图-修图软件保存过.jpg', quality=92, exif=exif)

    info = PngImagePlugin.PngInfo()
    info.add_text('parameters', SD_PARAMETERS)
    shot.save(OUT / '材料真实性核查-生成截图-SD生成参数.png', pnginfo=info)

    small = shot.resize((round(WIDTH * 0.72), round(HEIGHT * 0.72)), Image.LANCZOS)
    small.save(OUT / '材料真实性核查-生成截图-缩小导出.jpg', quality=92)

    draw_chat().save(OUT / '截图隐私处理-聊天含多种敏感信息.png')
    draw_order().save(OUT / '截图隐私处理-订单页无敏感信息.png')
    print('已生成到', OUT)


if __name__ == '__main__':
    main()
