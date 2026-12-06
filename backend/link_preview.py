"""二维码与链接预览：由后端代替用户访问链接，只读回跳转过程、网页标题和简介。

风险由运行后端的这台机器承担：用户自己的浏览器不会打开这个链接，
请求里也不带用户的登录状态或 Cookie。
为了不让这个功能被拿来探测局域网，每一次跳转前都会检查目标地址，
内网、本机等地址一律拒绝访问。
"""
import html
import ipaddress
import re
import socket
from urllib.parse import urljoin, urlsplit

import httpx

MAX_REDIRECTS = 5
MAX_BYTES = 256 * 1024          # 只读网页开头的 256 KB，够取标题和简介
TIMEOUT_SECONDS = 8
HEADERS = {
    # 有些网站对没有浏览器标识的请求直接拒绝，这里用一个普通手机浏览器的标识
    'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
}


class PreviewError(Exception):
    """带 HTTP 状态码的错误，main.py 会把它转成对应的响应。"""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def _check_public(url: str) -> None:
    """只允许访问公网上的 http/https 地址。"""
    parts = urlsplit(url)
    if parts.scheme not in ('http', 'https') or not parts.hostname:
        raise PreviewError(400, '只能预览 http 或 https 开头的网页链接。')
    try:
        infos = socket.getaddrinfo(parts.hostname, parts.port or (443 if parts.scheme == 'https' else 80))
    except socket.gaierror:
        raise PreviewError(422, f'找不到 {parts.hostname} 这个网站，域名可能不存在或已失效。')
    for info in infos:
        address = ipaddress.ip_address(info[4][0])
        if not address.is_global:
            raise PreviewError(422, '这个链接指向内网或本机地址，为了安全不进行访问。')


def _decode(body: bytes, response: httpx.Response) -> str:
    """按响应头或网页里声明的编码解码，国内网站常见 GBK。"""
    charset = response.charset_encoding
    if not charset:
        found = re.search(rb'<meta[^>]+charset=["\']?([\w-]+)', body[:4096], re.I)
        charset = found.group(1).decode('ascii') if found else 'utf-8'
    try:
        return body.decode(charset, errors='replace')
    except LookupError:
        return body.decode('utf-8', errors='replace')


def _meta(page: str, name: str) -> str:
    """取 <meta name=... content=...> 或 property=... 的内容，两种属性顺序都试一下。"""
    for pattern in (
        rf'<meta[^>]+(?:name|property)=["\']{name}["\'][^>]*content=["\']([^"\']*)',
        rf'<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:name|property)=["\']{name}["\']',
    ):
        found = re.search(pattern, page, re.I)
        if found:
            return found.group(1)
    return ''


def _clean(text: str, limit: int) -> str:
    return re.sub(r'\s+', ' ', html.unescape(text)).strip()[:limit]


def preview_link(url: str) -> dict:
    """手动逐跳跟随重定向，每一跳都先检查地址，最后读取网页标题和简介。"""
    chain = []
    current = url
    with httpx.Client(timeout=TIMEOUT_SECONDS, headers=HEADERS, follow_redirects=False) as client:
        for _ in range(MAX_REDIRECTS + 1):
            _check_public(current)
            try:
                with client.stream('GET', current) as response:
                    chain.append({'url': current, 'status': response.status_code})
                    location = response.headers.get('location')
                    if response.is_redirect and location:
                        current = urljoin(current, location)
                        continue
                    body = b''
                    for piece in response.iter_bytes():
                        body += piece
                        if len(body) >= MAX_BYTES:
                            break
                    content_type = response.headers.get('content-type', '').split(';')[0].strip()
                    title = description = ''
                    if 'html' in content_type or not content_type:
                        page = _decode(body, response)
                        found = re.search(r'<title[^>]*>(.*?)</title>', page, re.I | re.S)
                        title = _clean(found.group(1), 200) if found else ''
                        description = _clean(_meta(page, 'description') or _meta(page, 'og:description'), 300)
                    return {
                        'final_url': current,
                        'chain': chain,
                        'content_type': content_type,
                        'title': title,
                        'description': description,
                    }
            except httpx.TimeoutException:
                raise PreviewError(504, '网站响应超时，可能已经失效，或者故意拒绝了预览。')
            except httpx.HTTPError:
                raise PreviewError(502, '连不上这个网站，可能已经失效。')
    raise PreviewError(422, f'跳转超过 {MAX_REDIRECTS} 次，已停止跟随。正常网站很少这样反复跳转。')
