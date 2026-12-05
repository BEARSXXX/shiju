"""聊天截图风险识别：把截图交给能看图的大模型，取回聊天文字和风险点。

模型只负责「读图 + 给出分析」。返回的内容在这里做格式检查和长度限制，
前端再把识别出的文字交给原有的消息规则复查一遍。
"""
import base64
import binascii
import json
import os
import re

import httpx

MAX_IMAGE_BYTES = 8 * 1024 * 1024
LEVELS = ('高', '中', '低')

PROMPT = (
    '你是反诈工具里的聊天截图分析助手。用户上传了一张聊天或短信截图。\n'
    '第一步，按从上到下的顺序抄录截图里的对话文字，每条消息一行，'
    '能分辨发送方时在行首写「对方：」或「我：」。看不清的字用「□」代替，不要猜测补全。\n'
    '第二步，找出对话里可能是诈骗的地方，例如：索要验证码或密码、要求共享屏幕或下载陌生应用、'
    '要求转账到个人账户或「安全账户」、先交保证金或解冻费、冒充客服或公检法、刷单返利、'
    '诱导点击链接或扫码、制造紧迫感或要求保密。\n'
    '每个风险点给出：title（不超过 16 字的名称）、level（只能是 高、中、低 之一）、'
    'evidence（截图中对应的原话，照抄）、advice（一句具体的核实或应对建议）。\n'
    '没有发现风险就返回空数组，不要硬凑。\n'
    '最后用一两句话写 summary，说明整体判断。\n'
    '只输出一个 JSON 对象，不要输出其他文字，格式为：\n'
    '{"text": "抄录的对话", "risks": [{"title": "", "level": "", "evidence": "", "advice": ""}], "summary": ""}'
)


class ScreenshotError(Exception):
    """带 HTTP 状态码的错误，main.py 会把它转成对应的响应。"""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def parse_image(data_url: str) -> tuple[str, bytes]:
    """把前端传来的 data URL 拆成 (MIME 类型, 图片字节)，并检查确实是图片。"""
    match = re.fullmatch(r'data:(image/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)', data_url)
    if not match:
        raise ScreenshotError(400, '请上传 PNG、JPG 或 WebP 格式的截图。')
    mime, encoded = match.groups()
    try:
        raw = base64.b64decode(encoded, validate=False)
    except (binascii.Error, ValueError):
        raise ScreenshotError(400, '图片数据损坏，请重新选择。')
    if not raw:
        raise ScreenshotError(400, '图片是空的，请重新选择。')
    if len(raw) > MAX_IMAGE_BYTES:
        raise ScreenshotError(400, '截图超过 8 MB，请裁剪后再试。')
    # 只看文件头，防止把别的文件改个后缀就传上来。
    looks_like = {
        'image/png': raw.startswith(b'\x89PNG\r\n\x1a\n'),
        'image/jpeg': raw.startswith(b'\xff\xd8\xff'),
        'image/webp': raw[:4] == b'RIFF' and raw[8:12] == b'WEBP',
    }
    if not looks_like[mime]:
        raise ScreenshotError(400, '文件内容和图片格式对不上，请换一张截图。')
    return mime, raw


def _extract_json(reply: str) -> dict:
    """模型偶尔会在 JSON 外面包一层 ```json 代码块或多写几个字，这里取出最外层的大括号。"""
    start, end = reply.find('{'), reply.rfind('}')
    if start == -1 or end <= start:
        raise ValueError('no json object')
    return json.loads(reply[start:end + 1])


def _clean(value, limit: int) -> str:
    return str(value or '').strip()[:limit]


def normalize(result: dict) -> dict:
    """只保留约定好的字段，并限制长度，模型多给的东西一律丢掉。"""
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
        'text': _clean(result.get('text'), 8000),
        'risks': risks[:10],
        'summary': _clean(result.get('summary'), 300),
    }


def check_screenshot(settings: dict, data_url: str) -> dict:
    """主流程：检查配置 → 检查图片 → 调用视觉模型 → 整理结果。"""
    key = os.getenv(settings.get('api_key_env', 'SHIJU_VISION_API_KEY'), '')
    if settings.get('provider') != 'compatible' or not key or not settings.get('base_url') or not settings.get('model'):
        raise ScreenshotError(503, '截图识别还没有配置视觉模型。请在 config.toml 的 [vision] 中启用，并设置 API Key 环境变量。')
    mime, raw = parse_image(data_url)
    image_url = f'data:{mime};base64,' + base64.b64encode(raw).decode('ascii')
    payload = {
        'model': settings['model'],
        'messages': [{'role': 'user', 'content': [
            {'type': 'text', 'text': PROMPT},
            {'type': 'image_url', 'image_url': {'url': image_url}},
        ]}],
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
        raise ScreenshotError(504, '模型响应超时，请稍后再试，或裁剪截图后重试。')
    except httpx.HTTPStatusError as exc:
        raise ScreenshotError(502, f'模型接口返回错误（{exc.response.status_code}），请检查模型名称和 API Key。')
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
        raise ScreenshotError(502, '没有连上模型接口，请检查网络和 base_url。')
    try:
        result = normalize(_extract_json(reply))
    except (ValueError, AttributeError):
        raise ScreenshotError(502, '模型没有按约定格式返回结果，请再试一次。')
    if not result['text']:
        raise ScreenshotError(422, '没有从截图里读到文字，请换一张更清晰的截图。')
    return result
