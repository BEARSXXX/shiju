"""消息疑点检查：把聊天截图或聊天文字交给大模型，取回风险点和建议。

两种输入走同一套分析要求：
  - 截图：模型先抄录截图里的对话，再分析（需要能看图的模型）。
  - 文字：用户直接粘贴的聊天内容，模型只做分析，原文由我们自己放回结果里。
模型返回的内容在这里做格式检查和长度限制，多给的字段一律丢掉。
"""
import base64
import binascii
import io
import json
import os
import re

import httpx
from PIL import Image, ImageDraw, ImageFont

KEY_ENV = 'SHIJU_VISION_API_KEY'
MAX_IMAGE_BYTES = 8 * 1024 * 1024
LEVELS = ('高', '中', '低')

# 两种输入共用的分析要求
ANALYSIS = (
    '找出对话里可能是诈骗的风险点，重点关注：\n'
    '1. 资金与凭据诱骗：索要短信验证码/支付密码、要求转账到个人账户或「安全账户」、先交保证金/解冻费/认证金；\n'
    '2. 设备接管与外链诱导：要求下载远程控制/会议软件（如腾讯会议、向日葵、ToDesk、银联会议等）或开启屏幕共享、诱导点击非官方链接/扫码；\n'
    '3. 身份冒充与话术套路：冒充公检法/银行/快递理赔/电商客服/熟人借钱、刷单返利、高收益投资、注销校园贷/修复征信；\n'
    '4. 心理操控与隔离：制造限时冻结/影响征信等紧迫感，或要求「切勿告诉家人/保密」。\n'
    '补充约束：\n'
    '- 输入中若出现「[已脱敏手机号]」「[已脱敏银行卡号]」「[已脱敏验证码]」「[已脱敏身份证号]」「[已脱敏虚拟号段xxx手机号]」等占位符，'
    '是系统在本地为保护用户隐私所做的脱敏替换，请按对应正常字段语义进行分析，不要将其当成乱码或格式错误。\n'
    '- 若内容明显是正常通知、普通聊天或反诈科普提醒（如“警惕骗子索要验证码”“切勿向陌生人转账”），请勿误报，risks 返回空数组。\n'
    '- 每个风险点必须包含：title（不超过 16 字的名称）、level（只能是 高、中、低 之一）、'
    'evidence（照抄原文对应句子）、advice（一句具体可执行的核实或止损建议，绝不编造不确定的客服电话）。\n'
    '- 最后用一两句话写 summary，给出明确结论，若疑似诈骗请点明它最接近哪一类高发骗局。\n'
)

IMAGE_PROMPT = (
    '你是反诈工具里的聊天分析助手。用户上传了一张聊天或短信截图。\n'
    '第一步，完整抄录截图里所有对话气泡与正文文字（必须包含全部消息正文，不要只抄顶部联系人名称或时间栏），'
    '按从上到下的顺序每条消息一行，能分辨发送方时在行首写「对方：」或「我：」。看不清的字用「□」代替，不要猜测补全。\n'
    '第二步，' + ANALYSIS +
    '只输出一个 JSON 对象，不要输出其他文字，格式为：\n'
    '{"text": "完整抄录的全部对话内容", "risks": [{"title": "", "level": "", "evidence": "", "advice": ""}], "summary": ""}'
)

TEXT_PROMPT = (
    '你是反诈工具里的聊天分析助手。下面是用户粘贴的一段聊天或短信内容。\n'
    + ANALYSIS +
    '只输出一个 JSON 对象，不要输出其他文字，格式为：\n'
    '{"risks": [{"title": "", "level": "", "evidence": "", "advice": ""}], "summary": ""}\n'
    '聊天内容如下：\n'
)


CHANNEL_PROMPT = (
    '你是反诈工具里的官方渠道核验助手。本机静态规则已经完成号码归属地、非常规域名和软件白名单等基础检查，现在请你做「增量语义深度研判」。\n'
    '【严格要求】\n'
    '1. 严禁把“本机已提示”里已经写过的条目（如“境外号码”“高危非常规后缀域名”“未收录软件”）当作标题重新复述一遍；\n'
    '2. 请专注输出本机静态白名单看不出来的 2～4 个增量风险洞察，例如：\n'
    '   - 拆解背后的具体复合诈骗剧本与下一步陷阱（如“教培机构退费清退→先小额返利/登记，再诱导在陌生软件内认购国债、基金或刷单垫资”“仿冒政策补贴/解冻费”等）；\n'
    '   - 识别话术中的心理施压与漏洞（如“今日18点前截止”“名额有限”制造紧迫感、要求向个人免费邮箱发送报名凭证等）；\n'
    '   - 评估小众未收录机构/非正规清退类软件的实际风险与核实路径（如提醒通过原报名合同、官方 App 订单记录、企业信用信息公示系统核实，而不是联系短信里的专线）。\n'
    '3. 如果你确切知道该机构公开的官方客服号码或官方 App 名称，可以写在 advice 里；不确定就绝不要编造号码。\n'
    '每个风险点给出：title（不超过 16 字的新增洞察标题）、level（只能是 高、中、低 之一）、'
    'evidence（引用的具体机构名、软件名、邮箱或话术片段）、advice（一句具体的套路拆解或核实建议）。\n'
    '最后用两三句话写 summary，一针见血说明这是什么诈骗剧本、骗子下一步通常会做什么、以及如何独立核实。\n'
    '只输出一个 JSON 对象，不要输出其他文字，格式为：\n'
    '{"risks": [{"title": "", "level": "", "evidence": "", "advice": ""}], "summary": ""}\n'
)


class AnalysisError(Exception):
    """带 HTTP 状态码的错误，main.py 会把它转成对应的响应。"""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def parse_image(data_url: str) -> tuple[str, bytes]:
    """把前端传来的 data URL 拆成 (MIME 类型, 图片字节)，并检查确实是图片。"""
    match = re.fullmatch(r'data:(image/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)', data_url)
    if not match:
        raise AnalysisError(400, '请上传 PNG、JPG 或 WebP 格式的截图。')
    mime, encoded = match.groups()
    try:
        raw = base64.b64decode(encoded, validate=False)
    except (binascii.Error, ValueError):
        raise AnalysisError(400, '图片数据损坏，请重新选择。')
    if not raw:
        raise AnalysisError(400, '图片是空的，请重新选择。')
    if len(raw) > MAX_IMAGE_BYTES:
        raise AnalysisError(400, '截图超过 8 MB，请裁剪后再试。')
    # 只看文件头，防止把别的文件改个后缀就传上来。
    looks_like = {
        'image/png': raw.startswith(b'\x89PNG\r\n\x1a\n'),
        'image/jpeg': raw.startswith(b'\xff\xd8\xff'),
        'image/webp': raw[:4] == b'RIFF' and raw[8:12] == b'WEBP',
    }
    if not looks_like[mime]:
        raise AnalysisError(400, '文件内容和图片格式对不上，请换一张截图。')
    return mime, raw


def _extract_json(reply: str) -> dict:
    """模型偶尔会在 JSON 外面包一层 ```json 代码块或多写几个字，这里取出最外层的大括号。"""
    start, end = reply.find('{'), reply.rfind('}')
    if start == -1 or end <= start:
        raise ValueError('no json object')
    return json.loads(reply[start:end + 1])


def _clean(value, limit: int) -> str:
    return str(value or '').strip()[:limit]


def normalize(result: dict, text: str) -> dict:
    """只保留约定好的字段，并限制长度。text 由调用方决定：截图用模型抄录的，文字用用户原文。"""
    risks = []
    for item in result.get('risks') or []:
        if not isinstance(item, dict):
            continue
        title = _clean(item.get('title'), 30)
        if not title:
            continue
        level = _clean(item.get('level'), 2)
        risks.append({
            'title': title,
            'level': level if level in LEVELS else '中',
            'evidence': _clean(item.get('evidence'), 300),
            'advice': _clean(item.get('advice'), 200),
        })
    return {
        'text': _clean(text, 8000),
        'risks': risks[:10],
        'summary': _clean(result.get('summary'), 300),
    }


def _ask_model(settings: dict, content: list) -> dict:
    """把一条用户消息发给模型，返回解析好的 JSON。网络和格式问题都转成 AnalysisError。"""
    # key 由 run.py 启动时询问后放进这个环境变量，不落盘
    key = os.getenv(KEY_ENV, '').strip()
    if settings.get('provider') != 'compatible' or not key or not settings.get('base_url') or not settings.get('model'):
        raise AnalysisError(503, '消息分析还没有配置大模型。请重新启动，并在终端提示时粘贴 API Key。')
    payload = {
        'model': settings['model'],
        'messages': [{'role': 'user', 'content': content}],
        'temperature': 0.2,
        'max_tokens': int(settings.get('max_tokens', 1024)),
    }
    try:
        with httpx.Client(timeout=float(settings.get('timeout_seconds', 40))) as client:
            response = client.post(
                settings['base_url'].rstrip('/') + '/chat/completions',
                headers={'Authorization': f'Bearer {key}'},
                json=payload,
            )
            response.raise_for_status()
            reply = response.json()['choices'][0]['message']['content']
    except httpx.TimeoutException:
        raise AnalysisError(504, '模型响应超时，请稍后再试。')
    except httpx.HTTPStatusError as exc:
        raise AnalysisError(502, f'模型接口返回错误（{exc.response.status_code}），请检查模型名称和 API Key。')
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
        raise AnalysisError(502, '没有连上模型接口，请检查网络和 base_url。')
    try:
        result = _extract_json(reply)
        if not isinstance(result, dict):
            raise ValueError('not an object')
        return result
    except ValueError:
        raise AnalysisError(502, '模型没有按约定格式返回结果，请再试一次。')


def _stitch_images(parsed: list[tuple[str, bytes]]) -> tuple[str, bytes]:
    """把多张连续聊天截图按顺序纵向拼接成一张清晰长图（附带编号分隔条），兼容所有单图视觉模型。"""
    pil_images: list[Image.Image] = []
    for _, raw in parsed:
        with Image.open(io.BytesIO(raw)) as im:
            pil_images.append(im.convert('RGB'))

    target_w = min(900, max(im.width for im in pil_images))
    resized: list[Image.Image] = []
    for im in pil_images:
        if im.width != target_w:
            new_h = max(1, round(im.height * target_w / im.width))
            im = im.resize((target_w, new_h), Image.Resampling.LANCZOS)
        resized.append(im)

    bar_h = 40
    total_h = sum(im.height for im in resized) + bar_h * len(resized)
    canvas = Image.new('RGB', (target_w, total_h), (245, 245, 247))
    draw = ImageDraw.Draw(canvas)
    try:
        font = ImageFont.truetype(r'C:\Windows\Fonts\msyhbd.ttc', 20)
    except OSError:
        font = ImageFont.load_default()

    y = 0
    for idx, im in enumerate(resized, start=1):
        draw.rectangle([0, y, target_w, y + bar_h], fill=(232, 232, 237))
        draw.text((16, y + 8), f'--- Chat Screenshot #{idx} / {len(resized)} ---', fill=(29, 29, 31), font=font)
        y += bar_h
        canvas.paste(im, (0, y))
        y += im.height

    # 控制总高度，确保视觉大模型清晰识字且不超传输体积限制
    max_total_h = 3400
    if canvas.height > max_total_h:
        scale = max_total_h / canvas.height
        canvas = canvas.resize((max(1, round(canvas.width * scale)), max_total_h), Image.Resampling.LANCZOS)

    buf = io.BytesIO()
    canvas.save(buf, format='JPEG', quality=88, optimize=True)
    return 'image/jpeg', buf.getvalue()


def check_screenshot(settings: dict, data_url: str) -> dict:
    """单张截图：检查图片 → 模型抄录并分析 → 整理结果。"""
    mime, raw = parse_image(data_url)
    image_url = f'data:{mime};base64,' + base64.b64encode(raw).decode('ascii')
    result = _ask_model(settings, [
        {'type': 'text', 'text': IMAGE_PROMPT},
        {'type': 'image_url', 'image_url': {'url': image_url}},
    ])
    report = normalize(result, result.get('text'))
    if not report['text']:
        raise AnalysisError(422, '没有从截图里读到文字，请换一张更清晰的截图。')
    return report


def check_screenshots(settings: dict, data_urls: list[str]) -> dict:
    """支持 1～5 张连续聊天截图：多张自动按顺序拼接为长图并结合前后文演变做整体反诈拆解。"""
    cleaned = [u for u in data_urls if isinstance(u, str) and u.strip()]
    if not cleaned:
        raise AnalysisError(400, '请先上传至少一张聊天截图。')
    if len(cleaned) > 5:
        raise AnalysisError(400, '单次最多同时分析 5 张连续聊天截图，请分批上传。')
    if len(cleaned) == 1:
        return check_screenshot(settings, cleaned[0])

    parsed = [parse_image(u) for u in cleaned]
    mime, stitched = _stitch_images(parsed)
    image_url = f'data:{mime};base64,' + base64.b64encode(stitched).decode('ascii')
    multi_prompt = (
        f'你是反诈工具里的聊天分析助手。下面是由用户按时间顺序上传的 {len(cleaned)} 张连续聊天截图纵向拼接而成的长图（每张之间有 #1/#2/... 编号分隔条）。\n'
        '第一步，按从第 1 张到最后一张的时间顺序，完整抄录所有对话气泡与正文文字（必须包含其中出现的网址、手机号、银行卡号、软件名与金额，不要只抄顶部标题栏），'
        '每条消息一行，能分辨发送方时在行首写「对方：」或「我：」。\n'
        '第二步，结合多张截图的前后文套路演变，' + ANALYSIS +
        '只输出一个 JSON 对象，不要输出其他文字，格式为：\n'
        '{"text": "完整抄录的全部连续对话内容", "risks": [{"title": "", "level": "", "evidence": "", "advice": ""}], "summary": ""}'
    )
    result = _ask_model(settings, [
        {'type': 'text', 'text': multi_prompt},
        {'type': 'image_url', 'image_url': {'url': image_url}},
    ])
    report = normalize(result, result.get('text'))
    if not report['text']:
        raise AnalysisError(422, '没有从这组截图里读到文字，请换更清晰的聊天截图。')
    return report


def check_channel(settings: dict, claimed: str, number: str, app: str, rule: str) -> dict:
    """官方渠道核验：把自称身份、号码、软件和本地规则的结论（含脱敏收款与域名信息）交给模型补充研判。"""
    fields = [('对方自称', claimed), ('联系号码', number), ('要求安装的软件', app), ('本地交叉核验与补充线索', rule)]
    lines = [f'{label}：{value.strip()}' for label, value in fields if value.strip()]
    if not lines:
        raise AnalysisError(400, '请至少填写对方自称的身份、号码、软件或收款线索中的一项。')
    result = _ask_model(settings, [{'type': 'text', 'text': CHANNEL_PROMPT + '\n'.join(lines)}])
    return normalize(result, '')


def check_text(settings: dict, text: str) -> dict:
    """文字：直接把用户粘贴的内容交给模型分析。"""
    text = text.strip()
    if not text:
        raise AnalysisError(400, '请先粘贴要检查的消息。')
    result = _ask_model(settings, [{'type': 'text', 'text': TEXT_PROMPT + text}])
    return normalize(result, text)
