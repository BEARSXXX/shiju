"""截图隐私处理：在本机识别截图上的文字，找出手机号、身份证号等敏感信息的位置。

文字识别用开源的 RapidOCR，模型随 Python 包一起安装，完全在本机运行，截图不会发出去。
OCR 给出的是“一行字”的方框；敏感信息只占其中一段时，按字符宽度比例估算那一段的位置。
针对支付宝/微信账单、银行回执等“左标签、右数值”的分栏布局，也支持跨框坐标配对。

后端一次返回所有类型的结果，每条带 type（类型代号）和 kind（中文名称）。
前端用类型开关决定遮哪些，切换开关不用重新识别。
二维码不在这里识别，由前端用 jsQR 循环定位。
"""
import io
import re

from PIL import Image, ImageOps

from .message_analysis import AnalysisError, parse_image

_engine = None
_MAX_OCR_EDGE = 2200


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
    'passport': '护照/通行证',
    'plate': '车牌号',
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
    ('address', re.compile(r'(?:收货地址|收件地址|家庭住址|详细地址|联系地址|居住地址|住址|地址)\s*[:：]\s*(\S.*)'), None),
    ('account', re.compile(r'(?:真实姓名|姓名|收货人|收件人|联系人|收款人|付款人|收款方|付款方|收款户名|对方户名|户名|持卡人|开户人|微信号|微信账号|QQ号?|支付宝账号|账号|账户)\s*[:：]\s*(\S.*)'), None),
    ('long_number', re.compile(r'(?:订单号|订单编号|运单号|快递单号|交易单号|商户单号|流水号)\s*[:：]\s*(\S.*)'), None),
    # 写了「卡号：」「证件号：」「护照号：」的直接按对应类型遮挡：OCR 认错一位或带星号也不会漏遮
    ('bank_card', re.compile(r'(?:银行卡号|收款卡号|付款卡号|储蓄卡号|信用卡号|卡号)\s*[:：]\s*(\S.*)'), None),
    ('id_card', re.compile(r'(?:身份证号码|身份证号|证件号码|证件号)\s*[:：]\s*([0-9Xx*＊\s-]{6,})'), None),
    ('passport', re.compile(r'(?:护照号码|护照号|通行证号|港澳通行证)\s*[:：]\s*([A-Za-z0-9*＊\s-]{6,})'), None),
    # 身份证号中间 8 位是出生日期，先按日期格式筛一遍，再算校验码
    ('id_card', re.compile(r'(?<!\d)\d{6}\s?(?:18|19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\s?\d{3}[\dXx](?![\dXx])'), is_valid_id_card),
    # 带星号的半脱敏身份证号（如 310***********1234 / 110101********123X）
    ('id_card', re.compile(r'(?<!\d)\d{3,6}[*＊]{6,12}[\dXx]{2,4}(?![\dXx])'), None),
    # 完整银行卡号（Luhn 校验）及带星号的半脱敏银行卡号（如 6222 **** **** 1234）
    ('bank_card', re.compile(r'(?<!\d)(?:\d{4}[\s-]?){3}\d{4}(?:[\s-]?\d{1,3})?(?!\d)'), is_valid_bank_card),
    ('bank_card', re.compile(r'(?<!\d)\d{4,6}[\s-]?(?:[*＊]{4}[\s-]?){1,3}\d{3,4}(?!\d)'), None),
    # 手机号（含 +86 及带星号的 138****5678）、区号固话、常见澳洲手机号（+61 4xx / 04xx）
    ('phone', re.compile(r'(?<!\d)(?:\+?86[\s-]?)?1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}(?!\d)'), None),
    ('phone', re.compile(r'(?<!\d)(?:\+?86[\s-]?)?1[3-9]\d[\s-]?[*＊]{3,5}[\s-]?\d{3,4}(?!\d)'), None),
    ('phone', re.compile(r'(?<!\d)0\d{2,3}-\d{7,8}(?!\d)'), None),
    ('phone', re.compile(r'(?<!\d)(?:\+61[\s-]?|0)4\d{2}[\s-]?\d{3}[\s-]?\d{3}(?!\d)'), None),
    # 中国普通护照（E+字母/数字+7位、G+8位）与港澳通行证（C/H/M+8位）
    ('passport', re.compile(r'(?<![A-Za-z0-9])(?:E[A-HJ-NP-Z0-9]\d{7}|G\d{8}|[CHM]\d{8})(?![A-Za-z0-9])'), None),
    # 车牌号（普通 7 位 / 新能源 8 位，如 京A·12345 / 粤B12345D）
    ('plate', re.compile(r'(?<![\u4e00-\u9fffA-Za-z0-9])[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼][A-HJ-NP-Z][·•\-\s]?[A-HJ-NP-Z0-9]{4,5}[A-HJ-NP-Z0-9挂学警港澳](?![A-Za-z0-9])'), None),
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

# 账单/表单左右分栏或上下分行时的独立标签框映射（纯标签文字，可带结尾冒号）
_STANDALONE_LABELS: list[tuple[str, re.Pattern]] = [
    ('address', re.compile(r'^(?:收货地址|收件地址|家庭住址|详细地址|联系地址|居住地址|住址|地址)\s*[:：]?$')),
    ('account', re.compile(r'^(?:真实姓名|姓名|收货人|收件人|联系人|收款人|付款人|收款方|付款方|收款户名|对方户名|户名|持卡人|开户人|微信号|微信账号|QQ号?|支付宝账号|对方账户|账户名)\s*[:：]?$')),
    ('bank_card', re.compile(r'^(?:银行卡号|收款卡号|付款卡号|储蓄卡号|信用卡号|收款账号|银行账号|卡号)\s*[:：]?$')),
    ('id_card', re.compile(r'^(?:身份证号码|身份证号|证件号码|证件号|身份证)\s*[:：]?$')),
    ('passport', re.compile(r'^(?:护照号码|护照号|通行证号|港澳通行证)\s*[:：]?$')),
    ('phone', re.compile(r'^(?:手机号|手机号码|联系电话|电话号码|联系方式)\s*[:：]?$')),
    ('plate', re.compile(r'^(?:车牌号|车牌号码|号牌号码)\s*[:：]?$')),
    ('long_number', re.compile(r'^(?:订单号|订单编号|运单号|快递单号|交易单号|商户单号|流水号)\s*[:：]?$')),
]


def _standalone_label_kind(text: str) -> str | None:
    stripped = text.strip()
    if not stripped or len(stripped) > 12:
        return None
    for kind, pattern in _STANDALONE_LABELS:
        if pattern.match(stripped):
            return kind
    return None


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
    if len(text) <= 1:
        return '*'
    if len(text) <= 4:
        return text[0] + '*' * (len(text) - 1)
    keep = 3 if len(text) > 8 else 1
    return text[:keep] + '*' * (len(text) - keep * 2) + text[-keep:]


def _pair_adjacent_values(lines: list[dict], covered_indices: set[int]) -> list[tuple[int, str]]:
    """为独立的“左标签、右数值”或“上标签、下数值”框配对敏感类型，返回 [(行下标, 类型代号)]。"""
    paired: list[tuple[int, str]] = []
    label_kinds = [_standalone_label_kind(line['text']) for line in lines]
    claimed_targets: set[int] = set()

    for idx, kind in enumerate(label_kinds):
        if kind is None:
            continue
        lx, ly, lw, lh = lines[idx]['box']
        l_right = lx + lw
        l_bottom = ly + lh
        l_yc = ly + lh / 2

        # 规则 A：优先找同一水平行右侧最近的非标签框（支付宝/微信账单/银行回执最常见）
        best_right: tuple[float, int] | None = None
        for j, other in enumerate(lines):
            if j == idx or j in covered_indices or j in claimed_targets or label_kinds[j] is not None:
                continue
            if not other['text'].strip():
                continue
            ox, oy, ow, oh = other['box']
            o_yc = oy + oh / 2
            if ox < l_right - max(lh, oh) * 0.5:
                continue
            if abs(o_yc - l_yc) > max(lh, oh) * 0.65:
                continue
            dist = ox - l_right
            if best_right is None or dist < best_right[0]:
                best_right = (dist, j)

        if best_right is not None:
            target = best_right[1]
            claimed_targets.add(target)
            paired.append((target, kind))
            continue

        # 规则 B：若右侧没有，则找紧邻下方、左对齐的非标签框（表单上下排版）
        best_below: tuple[float, int] | None = None
        for j, other in enumerate(lines):
            if j == idx or j in covered_indices or j in claimed_targets or label_kinds[j] is not None:
                continue
            if not other['text'].strip():
                continue
            ox, oy, ow, oh = other['box']
            dy = oy - l_bottom
            if dy < -lh * 0.2 or dy > max(lh, oh) * 0.95:
                continue
            if abs(ox - lx) > max(lh, oh) * 2.5:
                continue
            if best_below is None or dy < best_below[0]:
                best_below = (dy, j)

        if best_below is not None:
            target = best_below[1]
            claimed_targets.add(target)
            paired.append((target, kind))

    return paired


def _find_multiline_address_continuations(lines: list[dict], covered_indices: set[int]) -> list[int]:
    """处理跨两行的无标签地址：上一行有省市区/道路名，紧邻下一行有门牌号（两行都纳入地址）。"""
    extras: list[int] = []
    seen: set[int] = set()
    for i in range(len(lines) - 1):
        curr, nxt = lines[i], lines[i + 1]
        if (i + 1) in covered_indices or _standalone_label_kind(nxt['text']) is not None:
            continue
        if not ADDRESS_AREA.search(curr['text']) or not ADDRESS_DOOR.search(nxt['text']):
            continue
        cx, cy, cw, ch = curr['box']
        nx, ny, nw, nh = nxt['box']
        dy = ny - (cy + ch)
        if -ch * 0.2 <= dy <= max(ch, nh) * 0.9 and abs(nx - cx) <= max(cw, nw, ch * 4):
            if i not in covered_indices and i not in seen and _standalone_label_kind(curr['text']) is None:
                seen.add(i)
                extras.append(i)
            if (i + 1) not in seen:
                seen.add(i + 1)
                extras.append(i + 1)
    return extras


def find_sensitive(lines: list[dict]) -> list[dict]:
    """在每一行文字里找敏感信息，返回类型代号、中文名称、打码后的预览和要遮挡的方框。"""
    found = []
    covered_indices: set[int] = set()
    previous_text = ''

    # 1. 行内规则匹配
    for idx, line in enumerate(lines):
        text, box = line['text'], line['box']
        spans = _spans_in_line(text, previous_text)
        if spans:
            covered_indices.add(idx)
            for kind, start, end in spans:
                found.append({
                    'type': kind,
                    'kind': KINDS[kind],
                    'preview': _masked(text[start:end]),
                    'box': _sub_box(text, box, start, end),
                })
        previous_text = text

    # 2. 账单/表单“左标签、右数值”或“上标签、下数值”跨框配对
    for target_idx, kind in _pair_adjacent_values(lines, covered_indices):
        covered_indices.add(target_idx)
        line = lines[target_idx]
        text = line['text'].strip()
        x, y, width, height = line['box']
        found.append({
            'type': kind,
            'kind': KINDS[kind],
            'preview': _masked(text),
            'box': [round(x), round(y), round(width), round(height)],
        })

    # 3. 跨行地址续行（如第一行省市区道路、第二行门牌号）
    for extra_idx in _find_multiline_address_continuations(lines, covered_indices):
        covered_indices.add(extra_idx)
        line = lines[extra_idx]
        text = line['text'].strip()
        x, y, width, height = line['box']
        found.append({
            'type': 'address',
            'kind': KINDS['address'],
            'preview': _masked(text),
            'box': [round(x), round(y), round(width), round(height)],
        })

    return found


def _prepare_ocr_image(raw: bytes) -> tuple[bytes, int, int, float, float]:
    """自动按 EXIF 方向矫正，并对超大图等比缩放提速，返回 (送检字节, 原宽, 原高, 宽倍率, 高倍率)。"""
    with Image.open(io.BytesIO(raw)) as opened:
        orientation = opened.getexif().get(274, 1)
        img = ImageOps.exif_transpose(opened)
        orig_w, orig_h = img.size
        longest = max(orig_w, orig_h)
        if longest <= _MAX_OCR_EDGE and orientation == 1:
            return raw, orig_w, orig_h, 1.0, 1.0
        if longest > _MAX_OCR_EDGE:
            ratio = _MAX_OCR_EDGE / longest
            new_w = max(1, round(orig_w * ratio))
            new_h = max(1, round(orig_h * ratio))
            out_img = img.convert('RGB').resize((new_w, new_h), Image.Resampling.LANCZOS)
        else:
            new_w, new_h = orig_w, orig_h
            out_img = img.convert('RGB')
        buf = io.BytesIO()
        out_img.save(buf, format='PNG')
        return buf.getvalue(), orig_w, orig_h, orig_w / new_w, orig_h / new_h


def detect(data_url: str) -> dict:
    """主流程：检查图片 → 超大图缩放与方向矫正 → 本机 OCR → 坐标还原与防露边外扩 → 找出敏感信息。"""
    _, raw = parse_image(data_url)
    ocr_bytes, orig_w, orig_h, sx, sy = _prepare_ocr_image(raw)
    result, _ = _get_engine()(ocr_bytes)
    lines = []
    for points, text, _score in result or []:
        xs = [p[0] * sx for p in points]
        ys = [p[1] * sy for p in points]
        x0, x1 = min(xs), max(xs)
        y0, y1 = min(ys), max(ys)
        h = max(1.0, y1 - y0)
        # 轻微外扩防 OCR 紧贴字迹导致脱敏露边
        pad_x = max(2.0, h * 0.10)
        pad_y = max(2.0, h * 0.08)
        left = max(0.0, x0 - pad_x)
        top = max(0.0, y0 - pad_y)
        right = min(float(orig_w), x1 + pad_x)
        bottom = min(float(orig_h), y1 + pad_y)
        lines.append({'text': text, 'box': [left, top, max(1.0, right - left), max(1.0, bottom - top)]})
    return {'items': find_sensitive(lines)}
