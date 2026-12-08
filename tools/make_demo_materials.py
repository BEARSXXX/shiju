"""生成「对方材料核验」演示用的测试图片，输出到 docs/demo-materials/。

画一张假的转账页面截图（iPhone 15 原生尺寸 1179×2556，纯色背景），再做几个变体：
  1-真截图.png             干净的截图，应当「未发现明显修改痕迹」
  2-带AI标识.png            元数据里写了国标 GB 45438-2025 的 AIGC 隐式标识
  3-带AI标识.jpg            同上，JPG 版本（标识写在 XMP 里）
  4-修图软件保存过.jpg      EXIF 的 Software 字段写着 Adobe Photoshop
  5-SD生成参数.png          PNG 文本块里有 Stable Diffusion 的生成参数
  6-缩小导出.jpg            整张图同比例缩小到 72%，模拟 P 图软件导出

需要 Pillow：python tools/make_demo_materials.py [字体文件路径]
没给字体时尝试常见的中文字体位置；都找不到就用 Pillow 自带字体（中文会显示成方块，不影响检测）。
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, PngImagePlugin

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs' / 'demo-materials'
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


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    shot = draw_screenshot()
    shot.save(OUT / '1-真截图.png')

    info = PngImagePlugin.PngInfo()
    info.add_itxt('XML:com.adobe.xmp', AIGC_XMP)
    shot.save(OUT / '2-带AI标识.png', pnginfo=info)
    shot.save(OUT / '3-带AI标识.jpg', quality=92, xmp=AIGC_XMP.encode('utf-8'))

    exif = Image.Exif()
    exif[0x0131] = 'Adobe Photoshop 25.0 (Windows)'      # EXIF 的 Software 字段
    shot.save(OUT / '4-修图软件保存过.jpg', quality=92, exif=exif)

    info = PngImagePlugin.PngInfo()
    info.add_text('parameters', SD_PARAMETERS)
    shot.save(OUT / '5-SD生成参数.png', pnginfo=info)

    small = shot.resize((round(WIDTH * 0.72), round(HEIGHT * 0.72)), Image.LANCZOS)
    small.save(OUT / '6-缩小导出.jpg', quality=92)
    print('已生成到', OUT)


if __name__ == '__main__':
    main()
