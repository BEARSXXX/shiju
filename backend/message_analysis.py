"""消息疑点检查：把聊天截图或聊天文字交给大模型，取回风险点和建议。

两种输入走同一套分析要求：
  - 截图：模型先抄录截图里的对话，再分析（需要能看图的模型）。
  - 文字：用户直接粘贴的聊天内容，模型只做分析，原文由我们自己放回结果里。
模型返回的内容在这里做格式检查和长度限制，多给的字段一律丢掉。
"""
import base64
import binascii
import json
import os
import re

import httpx

KEY_ENV = 'SHIJU_VISION_API_KEY'
MAX_IMAGE_BYTES = 8 * 1024 * 1024
LEVELS = ('高', '中', '低')

# 两种输入共用的分析要求
ANALYSIS = (
    '找出对话里可能是诈骗的地方，例如：索要验证码或密码、要求共享屏幕或下载陌生应用、'
    '要求转账到个人账户或「安全账户」、先交保证金或解冻费、冒充客服或公检法、刷单返利、'
    '诱导点击链接或扫码、引导添加陌生客服、制造紧迫感或要求保密。\n'
    '每个风险点给出：title（不超过 16 字的名称）、level（只能是 高、中、低 之一）、'
    'evidence（对话中对应的原话，照抄）、advice（一句具体的核实或应对建议）。\n'
    '没有发现风险就返回空数组，不要硬凑。\n'
    '最后用一两句话写 summary，说明整体判断，并点明它最像哪一类常见骗局（如果像的话）。\n'
)

IMAGE_PROMPT = (
    '你是反诈工具里的聊天分析助手。用户上传了一张聊天或短信截图。\n'
    '第一步，按从上到下的顺序抄录截图里的对话文字，每条消息一行，'
    '能分辨发送方时在行首写「对方：」或「我：」。看不清的字用「□」代替，不要猜测补全。\n'
    '第二步，' + ANALYSIS +
    '只输出一个 JSON 对象，不要输出其他文字，格式为：\n'
    '{"text": "抄录的对话", "risks": [{"title": "", "level": "", "evidence": "", "advice": ""}], "summary": ""}'
)

TEXT_PROMPT = (
    '你是反诈工具里的聊天分析助手。下面是用户粘贴的一段聊天或短信内容。\n'
    + ANALYSIS +
    '只输出一个 JSON 对象，不要输出其他文字，格式为：\n'
    '{"risks": [{"title": "", "level": "", "evidence": "", "advice": ""}], "summary": ""}\n'
    '聊天内容如下：\n'
)


CHANNEL_PROMPT = (
    '你是反诈工具里的官方渠道核验助手。用户收到了自称某机构的联系，下面是对方的信息和本地号码规则的判断。\n'
    '请判断：对方自称的身份和留下的号码、要求安装的软件是否对得上，是否符合该机构正规的联系方式。\n'
    '如果你确切知道该机构公开的官方客服号码或官方 App 名称，可以写在 advice 里；不确定就不要写号码，'
    '改为建议用户到该机构官网或手机应用商店里的官方 App 查找。绝不要编造号码。\n'
    '每个风险点给出：title（不超过 16 字的名称）、level（只能是 高、中、低 之一）、'
    'evidence（对应的号码、软件名或对方的说法，照抄）、advice（一句具体的核实或应对建议）。\n'
    '没有发现风险就返回空数组，不要硬凑。最后用一两句话写 summary，说明整体判断。\n'
    '只输出一个 JSON 对象，不要输出其他文字，格式为：\n'
    '{"risks": [{"title": "", "level": "", "evidence": "", "advice": ""}], "summary": ""}\n'
)


LINK_PROMPT = (
    '你是反诈工具里的链接分析助手。用户扫了一个二维码或收到一个链接，下面是它的内容、'
    '后端代为访问得到的预览（跳转过程、网页标题和简介），以及本地规则给出的提示。\n'
    '请判断这个链接或二维码可能被用来做什么，是否存在仿冒官方、钓鱼登录、诱导付款或下载等风险。\n'
    '如果你确切知道相关机构的官方域名，可以写在 advice 里；不确定就不要写，绝不要编造域名。\n'
    '每个风险点给出：title（不超过 16 字的名称）、level（只能是 高、中、低 之一）、'
    'evidence（对应的域名、网页标题或内容片段，照抄）、advice（一句具体的核实或应对建议）。\n'
    '没有发现风险就返回空数组，不要硬凑。最后用一两句话写 summary，说明整体判断。\n'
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
        'max_tokens': 2000,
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


def check_screenshot(settings: dict, data_url: str) -> dict:
    """截图：检查图片 → 模型抄录并分析 → 整理结果。"""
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


def check_channel(settings: dict, claimed: str, number: str, app: str, rule: str) -> dict:
    """官方渠道核验：把自称身份、号码、软件和本地规则的结论一起交给模型综合判断。"""
    fields = [('对方自称', claimed), ('联系号码', number), ('要求安装的软件', app), ('本地号码规则判断', rule)]
    lines = [f'{label}：{value.strip()}' for label, value in fields if value.strip()]
    if not any(value.strip() for label, value in fields[:3]):
        raise AnalysisError(400, '请至少填写对方自称的身份、号码或软件名中的一项。')
    result = _ask_model(settings, [{'type': 'text', 'text': CHANNEL_PROMPT + '\n'.join(lines)}])
    return normalize(result, '')


def check_link(settings: dict, content: str, preview: str, hints: str) -> dict:
    """二维码与链接：把原始内容、预览结果和本地提示一起交给模型综合判断。"""
    if not content.strip():
        raise AnalysisError(400, '没有可以分析的内容。')
    fields = [('原始内容', content), ('访问预览', preview), ('本地提示', hints)]
    lines = [f'{label}：{value.strip()}' for label, value in fields if value.strip()]
    result = _ask_model(settings, [{'type': 'text', 'text': LINK_PROMPT + '\n'.join(lines)}])
    return normalize(result, '')


def check_text(settings: dict, text: str) -> dict:
    """文字：直接把用户粘贴的内容交给模型分析。"""
    text = text.strip()
    if not text:
        raise AnalysisError(400, '请先粘贴要检查的消息。')
    result = _ask_model(settings, [{'type': 'text', 'text': TEXT_PROMPT + text}])
    return normalize(result, text)
