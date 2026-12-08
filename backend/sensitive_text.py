"""截图隐私处理：在本机识别截图上的文字，找出手机号、身份证号等敏感信息的位置。

文字识别用开源的 RapidOCR，模型随 Python 包一起安装，完全在本机运行，截图不会发出去。
OCR 给出的是“一行字”的方框；敏感信息只占其中一段时，按字符宽度比例估算那一段的位置。

后端一次返回所有类型的结果，每条带 type（类型代号）和 kind（中文名称）。
前端用类型开关决定遮哪些，切换开关不用重新识别。
二维码不在这里识别，由前端用 jsQR 定位。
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


# 类型代号 → 前端显示的中文名称。前端的开关按这个代号过滤。
KINDS = {
    'phone': '电话号码',
    'id_card': '身份证号',
    'bank_card': '银行卡号',
    'address': '地址',
    'code': '验证码',
    'account': '姓名与账号',
    'long_number': '订单号等长数字',
}


# ---------- 号码校验 ----------

_ID_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
_ID_CHECK_CODES = '10X98765432'


def _digits_only(text: str) -> str:
    return re.sub(r'[\s-]', '', text)


def is_valid_id_card(text: str) -> bool:
    """国标 GB 11643 的校验码：前 17 位分别乘权重求和，除以 11 的余数对应最后一位。"""
    number = _digits_only(text).upper()
    if len(number) != 18:
        return False
    total = sum(int(digit) * weight for digit, weight in zip(number[:17], _ID_WEIGHTS))
    return _ID_CHECK_CODES[total % 11] == number[17]


def is_valid_bank_card(text: str) -> bool:
    """Luhn 校验：从右往左，偶数位乘 2（超过 9 减 9），全部加起来能被 10 整除。"""
    number = _digits_only(text)
    total = 0
    for position, char in enumerate(reversed(number)):
        digit = int(char)
        if position % 2 == 1:
            digit = digit * 2
            if digit > 9:
                digit = digit - 9
        total = total + digit
    return total % 10 == 0


# ---------- 规则 ----------
# 每条规则：(类型代号, 正则, 校验函数或 None)。
# 按顺序匹配，先标出的部分后面的规则不再覆盖。
# 校验不通过的不算数，留给后面的规则（比如校验失败的 18 位数字最后会落到「订单号等长数字」）。
# 有分组的规则只遮挡分组 1（冒号后面的值）。
RULES = [
    ('address', re.compile(r'(?:收货地址|收件地址|家庭住址|住址|地址)\s*[:：]\s*(\S.*)'), None),
    ('account', re.compile(r'(?:姓名|收货人|收件人|联系人|户名|微信号|QQ号?|支付宝账号|账号|账户)\s*[:：]\s*(\S.*)'), None),
    ('long_number', re.compile(r'(?:订单号|订单编号|运单号|快递单号)\s*[:：]\s*(\S.*)'), None),
    # 写了「卡号：」的直接算银行卡，不做 Luhn 校验：OCR 认错一位数字时也不会漏遮
    ('bank_card', re.compile(r'(?:银行卡号|卡号)\s*[:：]\s*(\S.*)'), None),
    # 身份证号中间 8 位是出生日期，先按日期格式筛一遍，再算校验码
    ('id_card', re.compile(r'(?<!\d)\d{6}\s?(?:18|19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\s?\d{3}[\dXx](?![\dXx])'), is_valid_id_card),
    ('bank_card', re.compile(r'(?<!\d)(?:\d{4}[\s-]?){3}\d{4}(?:[\s-]?\d{1,3})?(?!\d)'), is_valid_bank_card),
    ('phone', re.compile(r'(?<!\d)(?:\+?86[\s-]?)?1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}(?!\d)'), None),
    ('phone', re.compile(r'(?<!\d)0\d{2,3}-\d{7,8}(?!\d)'), None),
    ('account', re.compile(r'[\w.+-]+@[\w-]+(?:\.[\w-]+)+'), None),
    ('long_number', re.compile(r'(?<![\d.])\d{10,}(?![\d.])'), None),
]

# 验证码：这一行或上一行出现关键词，就遮住这一行里 4 到 6 位的数字
CODE_KEYWORD = re.compile(r'验证码|校验码|动态码|确认码|动态密码|code', re.IGNORECASE)
CODE_NUMBER = re.compile(r'(?<![\d.])\d{4,6}(?![\d.])')

# 没有「地址：」标签的地址：既要有行政区或道路名，又要有「数字 + 号/栋/室」这样的门牌
ADDRESS_AREA = re.compile(r'省|市|区|县|镇|乡|村|路|街|巷|大道')
ADDRESS_DOOR = re.compile(r'\d+\s*(?:号楼|号院|号|栋|幢|单元|室|弄|楼)')
SEGMENT_BREAK = re.compile(r'[，。,;；！!？?\s]')


def _overlaps(start: int, end: int, taken: list[tuple[int, int]]) -> bool:
    for taken_start, taken_end in taken:
        if start < taken_end and taken_start < end:
            return True
    return False


def _find_address(text: str) -> tuple[int, int] | None:
    """返回无标签地址在这一行里的 [起点, 终点)，找不到返回 None。"""
    area = ADDRESS_AREA.search(text)
    doors = list(ADDRESS_DOOR.finditer(text))
    if area is None or not doors:
        return None
    # 起点：第一个行政区/道路名所在的那一小段（以标点或空格分段）的开头
    start = area.start()
    while start > 0 and not SEGMENT_BREAK.match(text[start - 1]):
        start = start - 1
    end = doors[-1].end()
    if end <= start:
        return None
    return start, end


def _spans_in_line(text: str, previous_text: str) -> list[tuple[str, int, int]]:
    """在一行文字里找出所有敏感片段，返回 (类型代号, 起点, 终点) 的列表。"""
    spans: list[tuple[str, int, int]] = []
    taken: list[tuple[int, int]] = []

    def add(kind: str, start: int, end: int) -> None:
        if start < end and not _overlaps(start, end, taken):
            taken.append((start, end))
            spans.append((kind, start, end))

    # 1. 带标签的和格式明确的号码
    for kind, pattern, validator in RULES:
        for match in pattern.finditer(text):
            if match.groups():
                start, end = match.span(1)
            else:
                start, end = match.span()
            if validator is not None and not validator(text[start:end]):
                continue
            add(kind, start, end)

    # 2. 验证码（放在号码规则之后，避免把手机号的一段认成验证码）
    if CODE_KEYWORD.search(text) or CODE_KEYWORD.search(previous_text):
        for match in CODE_NUMBER.finditer(text):
            add('code', match.start(), match.end())

    # 3. 没有标签的地址
    address = _find_address(text)
    if address is not None:
        add('address', address[0], address[1])

    return spans


# ---------- 位置换算 ----------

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
    """在每一行文字里找敏感信息，返回类型代号、中文名称、打码后的预览和要遮挡的方框。"""
    found = []
    previous_text = ''
    for line in lines:
        text, box = line['text'], line['box']
        for kind, start, end in _spans_in_line(text, previous_text):
            found.append({
                'type': kind,
                'kind': KINDS[kind],
                'preview': _masked(text[start:end]),
                'box': _sub_box(text, box, start, end),
            })
        previous_text = text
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
