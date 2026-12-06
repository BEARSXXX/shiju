"""截图隐私处理：在本机识别截图上的文字，找出手机号、身份证号等敏感信息的位置。

文字识别用开源的 RapidOCR，模型随 Python 包一起安装，完全在本机运行，截图不会发出去。
OCR 给出的是“一行字”的方框；敏感信息只占其中一段时，按字符宽度比例估算那一段的位置。
"""
import re

from .message_analysis import AnalysisError, parse_image

_engine = None


def _get_engine():
    """第一次用到时才加载模型（要一两秒），之后复用。"""
    global _engine
    if _engine is None:
        try:
            from rapidocr_onnxruntime import RapidOCR
        except ImportError:
            raise AnalysisError(503, '本机没有安装文字识别组件，请运行 pip install -r requirements.txt 后重启；仍可手动框选遮挡。')
        _engine = RapidOCR()
    return _engine


# 按顺序匹配，先匹配到的优先；后面的规则不会再覆盖已经标出的部分
RULES = [
    # 带标签的放最前：冒号后面的姓名、地址、账号、单号整段遮挡，不再细分
    ('标注的个人信息', re.compile(r'(?:姓名|收货人|收件人|联系人|户名|收货地址|收件地址|地址|微信号|QQ号?|支付宝账号|账号|订单号|运单号|快递单号)\s*[:：]\s*(\S.*)')),
    # 身份证号中间 8 位是出生日期，按日期格式检查，避免把 18 位订单号认成身份证
    ('身份证号', re.compile(r'(?<!\d)\d{6}\s?(?:18|19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\s?\d{3}[\dXx](?![\dXx])')),
    ('银行卡号', re.compile(r'(?<!\d)(?:\d{4}[\s-]?){3}\d{4}(?:[\s-]?\d{1,3})?(?!\d)')),
    ('手机号', re.compile(r'(?<!\d)(?:\+?86[\s-]?)?1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}(?!\d)')),
    ('座机号码', re.compile(r'(?<!\d)0\d{2,3}-\d{7,8}(?!\d)')),
    ('邮箱', re.compile(r'[\w.+-]+@[\w-]+(?:\.[\w-]+)+')),
    ('长串数字', re.compile(r'(?<![\d.])\d{10,}(?![\d.])')),
]


def _char_width(char: str) -> float:
    """中文等全角字符大约是数字、字母宽度的两倍。"""
    return 1.0 if ord(char) > 0x2E80 else 0.55


def _sub_box(line: str, box: list[float], start: int, end: int) -> list[float]:
    """按字符宽度比例，从整行的方框里截出 [start, end) 这一段，左右各留一点余量。"""
    x, y, width, height = box
    widths = [_char_width(c) for c in line]
    total = sum(widths) or 1
    left = x + width * sum(widths[:start]) / total
    right = x + width * sum(widths[:end]) / total
    pad = height * 0.15
    left = max(x, left - pad)
    right = min(x + width, right + pad)
    return [round(left), round(y), round(right - left), round(height)]


def _masked(text: str) -> str:
    """清单里显示的预览：只露出头尾，免得清单本身泄露信息。"""
    text = text.strip()
    if len(text) <= 4:
        return text[0] + '*' * (len(text) - 1)
    keep = 3 if len(text) > 8 else 1
    return text[:keep] + '*' * (len(text) - keep * 2) + text[-keep:]


def find_sensitive(lines: list[dict]) -> list[dict]:
    """在每一行文字里找敏感信息，返回类型、打码后的预览和要遮挡的方框。"""
    found = []
    for line in lines:
        text, box = line['text'], line['box']
        taken: list[tuple[int, int]] = []
        for kind, pattern in RULES:
            for match in pattern.finditer(text):
                # 有分组的规则（标签类）只遮挡冒号后面的值
                start, end = match.span(1) if match.groups() else match.span()
                if any(start < e and s < end for s, e in taken):
                    continue
                taken.append((start, end))
                found.append({'kind': kind, 'preview': _masked(text[start:end]), 'box': _sub_box(text, box, start, end)})
    return found


def detect(data_url: str) -> dict:
    """主流程：检查图片 → 本机 OCR → 找出敏感信息。"""
    _, raw = parse_image(data_url)
    result, _ = _get_engine()(raw)
    lines = []
    for points, text, _score in result or []:
        xs = [p[0] for p in points]
        ys = [p[1] for p in points]
        lines.append({'text': text, 'box': [min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys)]})
    return {'items': find_sensitive(lines)}
