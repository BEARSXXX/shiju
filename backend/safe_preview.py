"""Non-executing safe web & PDF preview helpers for '陌生内容安全预检'.

Two-stage defense-in-depth architecture for web URLs:
1. Pre-flight SSRF & Download Firewall (`httpx` stream, zero cookies, every redirect hop validated):
   - Blocks loopback/private/link-local/reserved IPs & non-http(s) schemes.
   - Immediately aborts and flags forced file downloads (e.g., `.apk`, `.exe`, `Content-Disposition: attachment`).
2. Isolated Disposable Headless Browser Render (system Chrome/Edge via Playwright, `headless=True`):
   - Ephemeral incognito context, `accept_downloads=False`, per-request SSRF route firewall blocking internal IPs & non-http(s).
   - Captures a dead static 1280x800 visual screenshot (`screenshot_data_url`) plus rendered title, visible text,
     outbound links, and dynamically-rendered phishing form inputs (even on Vue/React SPAs like sf-express.com / 12306.cn).
   - Gracefully falls back to strict stdlib HTML sanitization (`<iframe sandbox="">` + `CSP default-src 'none'`) if headless browser is unavailable.
"""

from __future__ import annotations

import base64
from html import escape as html_escape
from html.parser import HTMLParser
from io import BytesIO
import ipaddress
import os
from pathlib import Path
import re
import socket
from urllib.parse import urljoin, urlparse

import httpx

from .message_analysis import AnalysisError

MAX_HTML_BYTES = 1_500_000
MAX_REDIRECTS = 5
TIMEOUT_SECONDS = 8.0
HEADLESS_TIMEOUT_MS = 12_000
MAX_PDF_BYTES = 12_000_000

BROWSER_UA = (
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
    '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
)

SENSITIVE_FIELD_RE = re.compile(
    r'(?:pass(?:word|wd)?|pwd|pin|cvv|card|bank|account|id_?card|identity|phone|mobile|tel|sms|otp|code|captcha|'
    r'密码|支付密码|银行卡|卡号|身份证|证件号|手机号|验证码|安全码|余额)',
    re.IGNORECASE,
)

SKIP_CONTENT_TAGS = {
    'script', 'style', 'iframe', 'object', 'embed', 'applet', 'svg', 'math',
    'noscript', 'template', 'audio', 'video', 'source', 'canvas', 'link', 'base',
}
ALLOW_BLOCK_TAGS = {
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'div', 'section', 'article',
    'header', 'main', 'nav', 'footer', 'ul', 'ol', 'li', 'table', 'thead',
    'tbody', 'tr', 'th', 'td', 'blockquote', 'pre', 'code', 'strong', 'b',
    'em', 'i', 'small', 'span', 'label',
}
VOID_TAGS = {'br', 'hr'}

TUN_FAKE_IP_NET = ipaddress.ip_network('198.18.0.0/15')


def _is_blocked_ip(ip_str: str, *, allow_tun_fake_ip: bool = False) -> bool:
    try:
        addr = ipaddress.ip_address(ip_str)
    except ValueError:
        return True
    if allow_tun_fake_ip and isinstance(addr, ipaddress.IPv4Address) and addr in TUN_FAKE_IP_NET:
        return False
    return (
        addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
    )


def _is_safe_subrequest_url(raw_url: str) -> bool:
    """Fast per-request check used by headless browser route firewall."""
    try:
        parsed = urlparse(raw_url)
    except Exception:
        return False
    if parsed.scheme.lower() not in ('http', 'https', 'data', 'blob'):
        return False
    if parsed.scheme.lower() in ('data', 'blob'):
        return True
    host = (parsed.hostname or '').strip().rstrip('.').lower()
    if not host or host in ('localhost', 'localhost.localdomain') or host.endswith(('.local', '.internal')):
        return False
    try:
        ipaddress.ip_address(host)
        return not _is_blocked_ip(host)
    except ValueError:
        return True


def _validate_public_url(raw_url: str) -> str:
    url = raw_url.strip()
    if not url:
        raise AnalysisError(400, '请输入需要安全预览的网址。')
    if not re.match(r'^https?://', url, re.IGNORECASE):
        url = 'https://' + url
    parsed = urlparse(url)
    if parsed.scheme.lower() not in ('http', 'https'):
        raise AnalysisError(400, f'隔离预览仅支持 http/https 网址，已拦截协议：{parsed.scheme}')
    host = (parsed.hostname or '').strip().rstrip('.').lower()
    if not host:
        raise AnalysisError(400, '网址缺少有效主机名。')
    if host in ('localhost', 'localhost.localdomain') or host.endswith('.local') or host.endswith('.internal'):
        raise AnalysisError(403, '安全策略已拦截本机或内网地址。')
    try:
        ipaddress.ip_address(host)
        if _is_blocked_ip(host):
            raise AnalysisError(403, '安全策略已拦截内网或保留 IP 地址。')
    except ValueError:
        pass
    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme.lower() == 'https' else 80), type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise AnalysisError(422, f'域名「{host}」无法解析（可能是不存在的虚构域名、已失效钓鱼站或未联网）。') from exc
    except OSError as exc:
        raise AnalysisError(502, f'域名「{host}」解析失败：{exc}') from exc
    if not infos:
        raise AnalysisError(422, f'域名「{host}」没有返回可用地址。')
    for info in infos:
        ip_str = info[4][0]
        if _is_blocked_ip(ip_str, allow_tun_fake_ip=True):
            raise AnalysisError(403, f'安全策略已拦截：域名「{host}」解析到了内网或保留地址。')
    return url


def _find_system_browser() -> str | None:
    env_exe = os.getenv('SHIJU_HEADLESS_BROWSER', '').strip()
    if env_exe and Path(env_exe).is_file():
        return env_exe
    candidates = [
        r'C:\Program Files\Google\Chrome\Application\chrome.exe',
        r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
        r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
        r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
        '/usr/bin/google-chrome',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ]
    for path in candidates:
        if Path(path).is_file():
            return path
    return None


def _decode_html_bytes(raw_bytes: bytes, header_encoding: str | None) -> str:
    head = raw_bytes[:4096].decode('ascii', errors='ignore')
    m = re.search(r'charset\s*=\s*["\']?([a-zA-Z0-9_-]+)', head, re.IGNORECASE)
    enc = (m.group(1) if m else (header_encoding or 'utf-8')).strip().lower()
    if enc in ('gb2312', 'gbk'):
        enc = 'gb18030'
    try:
        return raw_bytes.decode(enc, errors='replace')
    except LookupError:
        return raw_bytes.decode('utf-8', errors='replace')


class _SafeHtmlSanitizer(HTMLParser):
    def __init__(self, base_url: str):
        super().__init__(convert_charrefs=True)
        self.base_url = base_url
        self.skip_depth = 0
        self.in_title = False
        self.title_parts: list[str] = []
        self.meta_title = ''
        self.meta_desc = ''
        self.html_parts: list[str] = []
        self.text_parts: list[str] = []
        self.links: list[dict[str, str]] = []
        self._seen_links: set[str] = set()
        self._current_link_href: str | None = None
        self._current_link_text: list[str] = []
        self.sensitive_fields: list[str] = []
        self._seen_fields: set[str] = set()
        self.form_count = 0
        self.script_count = 0
        self.iframe_count = 0
        self.meta_refresh: str = ''

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]):
        t = tag.lower()
        attr_map = {k.lower(): (v or '') for k, v in attrs}

        if t == 'script':
            self.script_count += 1
        elif t == 'iframe':
            self.iframe_count += 1
        elif t == 'meta':
            if attr_map.get('http-equiv', '').lower() == 'refresh' and attr_map.get('content'):
                self.meta_refresh = attr_map['content'][:200]
            prop = (attr_map.get('property') or attr_map.get('name') or '').lower()
            if prop in ('og:title', 'twitter:title') and attr_map.get('content'):
                self.meta_title = attr_map['content'].strip()[:120]
            elif prop in ('description', 'og:description') and attr_map.get('content'):
                self.meta_desc = attr_map['content'].strip()[:300]
            return

        if t == 'title':
            self.in_title = True
            return

        if t in SKIP_CONTENT_TAGS:
            self.skip_depth += 1
            return
        if self.skip_depth > 0:
            return

        if t == 'form':
            self.form_count += 1
            self.html_parts.append('<div class="shiju-form"><span class="shiju-form-tag">交互表单（隔离区已禁用提交）</span>')
            return

        if t == 'input':
            itype = (attr_map.get('type') or 'text').lower()
            if itype == 'hidden':
                return
            hint = ' / '.join(p for p in [
                attr_map.get('placeholder', '').strip(),
                attr_map.get('aria-label', '').strip(),
                attr_map.get('name', '').strip(),
            ] if p)[:60]
            probe = f'{itype} {hint} {attr_map.get("id", "")}'
            if itype == 'password' or SENSITIVE_FIELD_RE.search(probe):
                label = hint or ('密码输入框' if itype == 'password' else itype)
                if label not in self._seen_fields and len(self.sensitive_fields) < 12:
                    self._seen_fields.add(label)
                    self.sensitive_fields.append(label)
            shown = html_escape(hint or itype)
            self.html_parts.append(f'<span class="shiju-input">[输入框：{shown}]</span>')
            return

        if t == 'button':
            self.html_parts.append('<span class="shiju-btn">')
            return

        if t == 'img':
            alt = attr_map.get('alt', '').strip()[:40]
            self.html_parts.append(f'<span class="shiju-img">[已拦截外链图片{("：" + html_escape(alt)) if alt else ""}]</span>')
            return

        if t == 'a':
            href = attr_map.get('href', '').strip()
            resolved = urljoin(self.base_url, href) if href and not href.startswith('#') else ''
            self._current_link_href = resolved
            self._current_link_text = []
            self.html_parts.append('<span class="shiju-link">')
            return

        if t in VOID_TAGS:
            self.html_parts.append(f'<{t}>')
            if t == 'br':
                self.text_parts.append('\n')
            return

        if t in ALLOW_BLOCK_TAGS:
            self.html_parts.append(f'<{t}>')
            if t in ('p', 'div', 'li', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'article'):
                self.text_parts.append('\n')

    def handle_endtag(self, tag: str):
        t = tag.lower()
        if t == 'title':
            self.in_title = False
            return
        if t in SKIP_CONTENT_TAGS:
            if self.skip_depth > 0:
                self.skip_depth -= 1
            return
        if self.skip_depth > 0:
            return
        if t == 'form':
            self.html_parts.append('</div>')
            return
        if t == 'button':
            self.html_parts.append('</span>')
            return
        if t == 'a':
            self.html_parts.append('</span>')
            if self._current_link_href:
                href = self._current_link_href
                link_text = ''.join(self._current_link_text).strip()[:60] or href[:60]
                if href not in self._seen_links and len(self.links) < 30:
                    self._seen_links.add(href)
                    host = (urlparse(href).hostname or '').lower()
                    self.links.append({'text': link_text, 'href': href[:300], 'host': host})
            self._current_link_href = None
            self._current_link_text = []
            return
        if t in ALLOW_BLOCK_TAGS:
            self.html_parts.append(f'</{t}>')

    def handle_data(self, data: str):
        if self.in_title:
            self.title_parts.append(data)
            return
        if self.skip_depth > 0 or not data:
            return
        if self._current_link_href is not None:
            self._current_link_text.append(data)
        self.html_parts.append(html_escape(data))
        self.text_parts.append(data)


def _wrap_sandbox_html(title: str, body_html: str) -> str:
    safe_title = html_escape(title or '安全隔离预览')
    return (
        '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\';">'
        f'<title>{safe_title}</title>'
        '<style>'
        'body{font-family:system-ui,-apple-system,"Microsoft YaHei",sans-serif;margin:14px;color:#1d323c;background:#fff;font-size:13.5px;line-height:1.6;word-break:break-word;}'
        'h1,h2,h3,h4{color:#173642;margin:10px 0 6px;line-height:1.35;}'
        'h1{font-size:18px;}h2{font-size:16px;}h3{font-size:14.5px;}'
        'p,ul,ol,table{margin:6px 0;}ul,ol{padding-left:20px;}'
        'table{border-collapse:collapse;width:100%;font-size:12.5px;}th,td{border:1px solid #d5e1e5;padding:5px 7px;text-align:left;}th{background:#f1f6f8;}'
        '.shiju-link{color:#215b75;text-decoration:underline dotted;cursor:not-allowed;}'
        '.shiju-img{display:inline-block;padding:1px 6px;margin:2px;border-radius:4px;background:#eef3f5;border:1px dashed #b0c4cc;color:#556e7a;font-size:11.5px;}'
        '.shiju-form{margin:10px 0;padding:10px;border-radius:8px;background:#fdf6f2;border:1px dashed #d89b84;}'
        '.shiju-form-tag{display:block;font-size:11.5px;font-weight:700;color:#8c3216;margin-bottom:6px;}'
        '.shiju-input{display:inline-block;margin:3px 4px 3px 0;padding:4px 8px;border-radius:5px;background:#fff;border:1px solid #c9d7dc;color:#4a636f;font-size:12px;}'
        '.shiju-btn{display:inline-block;margin:3px 4px 3px 0;padding:4px 10px;border-radius:5px;background:#e4eef2;color:#355360;font-size:12px;font-weight:600;}'
        'pre,code{background:#f2f6f8;padding:2px 5px;border-radius:4px;font-family:Consolas,monospace;font-size:12px;}'
        '</style></head><body>'
        f'{body_html[:120000]}'
        '</body></html>'
    )


def _capture_with_headless_browser(target_url: str) -> dict | None:
    """Render target URL inside an ephemeral, isolated headless Chrome/Edge context
    and return a static JPEG screenshot + rendered DOM text/links/forms."""
    exe = _find_system_browser()
    if not exe:
        return None
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return None

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                executable_path=exe,
                headless=True,
                args=[
                    '--disable-gpu',
                    '--no-sandbox',
                    '--disable-extensions',
                    '--disable-background-networking',
                    '--disable-sync',
                    '--mute-audio',
                ],
            )
            try:
                context = browser.new_context(
                    viewport={'width': 1280, 'height': 800},
                    device_scale_factor=1,
                    accept_downloads=False,
                    user_agent=BROWSER_UA,
                    locale='zh-CN',
                )

                def _route_guard(route):
                    if not _is_safe_subrequest_url(route.request.url):
                        route.abort('blockedbyclient')
                        return
                    route.continue_()

                context.route('**/*', _route_guard)
                page = context.new_page()
                page.on('dialog', lambda d: d.dismiss())

                page.goto(target_url, wait_until='domcontentloaded', timeout=HEADLESS_TIMEOUT_MS)
                try:
                    page.wait_for_load_state('networkidle', timeout=3500)
                except Exception:
                    page.wait_for_timeout(1400)

                final_url = page.url
                # Verify final URL after client-side JS redirects is still safe
                if not _is_safe_subrequest_url(final_url):
                    return None

                shot_bytes = page.screenshot(type='jpeg', quality=82, full_page=False)
                screenshot_data_url = 'data:image/jpeg;base64,' + base64.b64encode(shot_bytes).decode('ascii')

                extracted = page.evaluate(
                    """() => {
                        const title = (document.title || '').trim();
                        const text = (document.body?.innerText || '')
                            .replace(/\\n{3,}/g, '\\n\\n')
                            .trim()
                            .slice(0, 3000);
                        const seen = new Set();
                        const links = [];
                        for (const a of document.querySelectorAll('a[href]')) {
                            const href = a.href || '';
                            if (!/^https?:/i.test(href) || seen.has(href)) continue;
                            seen.add(href);
                            let host = '';
                            try { host = new URL(href).hostname.toLowerCase(); } catch {}
                            const label = (a.innerText || a.getAttribute('aria-label') || a.title || href).replace(/\\s+/g, ' ').trim().slice(0, 60);
                            links.push({ text: label || href.slice(0, 60), href: href.slice(0, 300), host });
                            if (links.length >= 30) break;
                        }
                        const fields = [];
                        const seenF = new Set();
                        const re = /(pass(word|wd)?|pwd|pin|cvv|card|bank|account|id_?card|identity|phone|mobile|tel|sms|otp|code|captcha|密码|支付密码|银行卡|卡号|身份证|证件号|手机号|验证码|安全码|余额)/i;
                        for (const el of document.querySelectorAll('input')) {
                            const t = (el.type || 'text').toLowerCase();
                            if (t === 'hidden' || t === 'submit' || t === 'button') continue;
                            const hint = [el.placeholder, el.getAttribute('aria-label'), el.name].filter(Boolean).join(' / ').trim().slice(0, 60);
                            const probe = `${t} ${hint} ${el.id || ''}`;
                            if (t === 'password' || re.test(probe)) {
                                const key = hint || (t === 'password' ? '密码输入框' : t);
                                if (!seenF.has(key) && fields.length < 12) { seenF.add(key); fields.push(key); }
                            }
                        }
                        const scripts = document.querySelectorAll('script').length;
                        const iframes = document.querySelectorAll('iframe').length;
                        const forms = document.querySelectorAll('form').length;
                        const html = document.documentElement?.outerHTML || '';
                        return { title, text, links, fields, scripts, iframes, forms, html: html.slice(0, 300000) };
                    }"""
                )
                context.close()
                return {
                    'final_url': final_url,
                    'screenshot_data_url': screenshot_data_url,
                    **extracted,
                }
            finally:
                browser.close()
    except Exception:
        return None


DANGEROUS_DIRECT_DOWNLOAD_EXTS = {
    '.apk': 'Android 安装包（.apk）',
    '.ipa': 'iOS 安装包（.ipa）',
    '.exe': 'Windows 可执行程序（.exe）',
    '.msi': 'Windows 安装包（.msi）',
    '.dmg': 'macOS 磁盘镜像安装包（.dmg）',
    '.pkg': 'macOS 安装包（.pkg）',
    '.bat': '批处理脚本（.bat）',
    '.cmd': '命令脚本（.cmd）',
    '.vbs': 'VBScript 脚本（.vbs）',
    '.ps1': 'PowerShell 脚本（.ps1）',
    '.scr': '伪装屏保程序（.scr）',
    '.pif': '快捷执行程序（.pif）',
    '.com': 'DOS 可执行程序（.com）',
}


def fetch_safe_preview(raw_url: str) -> dict:
    current_url = _validate_public_url(raw_url)
    parsed_initial = urlparse(current_url)
    initial_host = (parsed_initial.hostname or '').lower()
    initial_name = parsed_initial.path.rsplit('/', 1)[-1]
    lower_name = initial_name.lower()
    for ext, label in DANGEROUS_DIRECT_DOWNLOAD_EXTS.items():
        if lower_name.endswith(ext):
            return {
                'blocked_download': True,
                'render_mode': 'blocked',
                'screenshot_data_url': '',
                'status_code': 0,
                'final_url': current_url,
                'final_host': initial_host,
                'content_type': f'直接指向{label}（非正常网页，已拦截下载）',
                'download_filename': initial_name,
                'redirects': [{'url': current_url, 'status': 0}],
                'title': '',
                'text_preview': '',
                'sanitized_html': '',
                'links': [],
                'sensitive_fields': [],
                'stats': {'scripts_stripped': 0, 'iframes_stripped': 0, 'forms_disabled': 0},
                'meta_refresh': '',
            }
    if initial_host.endswith(('.invalid', '.example', '.test')) or initial_host in ('invalid', 'example', 'test'):
        raise AnalysisError(422, '该网址使用的是演示保留域名（.invalid/.example），并不指向真实服务器；上方的风险拆解与仿冒对照已完整生效。')
    redirects: list[dict[str, object]] = []
    headers = {
        'User-Agent': BROWSER_UA,
        'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.5',
    }

    try:
        with httpx.Client(timeout=TIMEOUT_SECONDS, follow_redirects=False, verify=True) as client:
            for hop in range(MAX_REDIRECTS + 1):
                with client.stream('GET', current_url, headers=headers) as resp:
                    status = resp.status_code
                    location = resp.headers.get('location')
                    redirects.append({'url': current_url, 'status': status})

                    if status in (301, 302, 303, 307, 308) and location:
                        if hop >= MAX_REDIRECTS:
                            raise AnalysisError(422, f'重定向次数超过 {MAX_REDIRECTS} 次，已停止追踪（常见于多层跳转藏匿真实落地点）。')
                        next_url = urljoin(current_url, location.strip())
                        current_url = _validate_public_url(next_url)
                        continue

                    ctype = (resp.headers.get('content-type') or '').split(';')[0].strip().lower()
                    cdisp = resp.headers.get('content-disposition') or ''
                    is_attachment = 'attachment' in cdisp.lower()
                    is_text_like = ctype.startswith('text/') or ctype in ('application/xhtml+xml', 'application/json', 'application/xml', '')

                    if is_attachment or not is_text_like:
                        fname_match = re.search(r'filename\*?=(?:UTF-8\'\')?"?([^";]+)"?', cdisp, re.IGNORECASE)
                        fname = fname_match.group(1).strip() if fname_match else urlparse(current_url).path.rsplit('/', 1)[-1]
                        return {
                            'blocked_download': True,
                            'render_mode': 'blocked',
                            'screenshot_data_url': '',
                            'status_code': status,
                            'final_url': current_url,
                            'final_host': (urlparse(current_url).hostname or '').lower(),
                            'content_type': ctype or '未知二进制类型',
                            'download_filename': fname,
                            'redirects': redirects,
                            'title': '',
                            'text_preview': '',
                            'sanitized_html': '',
                            'links': [],
                            'sensitive_fields': [],
                            'stats': {'scripts_stripped': 0, 'iframes_stripped': 0, 'forms_disabled': 0},
                            'meta_refresh': '',
                        }

                    chunks: list[bytes] = []
                    total = 0
                    truncated = False
                    for chunk in resp.iter_bytes():
                        if total + len(chunk) > MAX_HTML_BYTES:
                            chunks.append(chunk[:MAX_HTML_BYTES - total])
                            truncated = True
                            break
                        chunks.append(chunk)
                        total += len(chunk)
                    raw_bytes = b''.join(chunks)
                    decoded = _decode_html_bytes(raw_bytes, resp.encoding)

                    if ctype in ('text/plain', 'application/json', 'application/xml'):
                        plain = decoded[:4000]
                        return {
                            'blocked_download': False,
                            'render_mode': 'static',
                            'screenshot_data_url': '',
                            'status_code': status,
                            'final_url': current_url,
                            'final_host': (urlparse(current_url).hostname or '').lower(),
                            'content_type': ctype,
                            'download_filename': '',
                            'redirects': redirects,
                            'title': '纯文本内容',
                            'text_preview': plain,
                            'sanitized_html': _wrap_sandbox_html('纯文本预览', f'<pre>{html_escape(plain)}</pre>'),
                            'links': [],
                            'sensitive_fields': [],
                            'stats': {'scripts_stripped': 0, 'iframes_stripped': 0, 'forms_disabled': 0},
                            'meta_refresh': '',
                            'truncated': truncated,
                        }

                    # 第一步先做静态解析（保留 meta_refresh / 原始脚本计数）
                    parser = _SafeHtmlSanitizer(current_url)
                    parser.feed(decoded)
                    parser.close()

                    # 第二步调用一次性无头隔离浏览器抓取真实渲染截图 + SPA 正文与外链
                    rendered = _capture_with_headless_browser(current_url)
                    if rendered:
                        final_url = rendered['final_url'] or current_url
                        if final_url != current_url:
                            redirects.append({'url': final_url, 'status': 200})
                        r_parser = _SafeHtmlSanitizer(final_url)
                        r_parser.feed(rendered.get('html', ''))
                        r_parser.close()
                        title = rendered.get('title') or re.sub(r'\s+', ' ', ''.join(parser.title_parts)).strip() or parser.meta_title or '(无标题页面)'
                        clean_text = rendered.get('text') or parser.meta_desc or ''
                        body_html = ''.join(r_parser.html_parts) or ''.join(parser.html_parts)
                        if not body_html.strip():
                            body_html = f'<p>{html_escape(clean_text or "已捕获真实页面截图，请切换到「隔离实景截图」查看。")}</p>'
                        return {
                            'blocked_download': False,
                            'render_mode': 'headless',
                            'screenshot_data_url': rendered['screenshot_data_url'],
                            'status_code': status,
                            'final_url': final_url,
                            'final_host': (urlparse(final_url).hostname or '').lower(),
                            'content_type': ctype or 'text/html',
                            'download_filename': '',
                            'redirects': redirects,
                            'title': title[:120],
                            'text_preview': clean_text[:3000],
                            'sanitized_html': _wrap_sandbox_html(title, body_html),
                            'links': rendered.get('links') or parser.links,
                            'sensitive_fields': rendered.get('fields') or parser.sensitive_fields,
                            'stats': {
                                'scripts_stripped': max(parser.script_count, int(rendered.get('scripts', 0))),
                                'iframes_stripped': max(parser.iframe_count, int(rendered.get('iframes', 0))),
                                'forms_disabled': max(parser.form_count, int(rendered.get('forms', 0))),
                            },
                            'meta_refresh': parser.meta_refresh,
                            'truncated': truncated,
                        }

                    # 降级路径：无本机无头浏览器时返回静态去毒结果
                    title = re.sub(r'\s+', ' ', ''.join(parser.title_parts)).strip()[:120] or parser.meta_title or '(无标题页面)'
                    raw_text = ''.join(parser.text_parts)
                    clean_lines = [re.sub(r'[ \t]+', ' ', ln).strip() for ln in raw_text.splitlines()]
                    clean_text = '\n'.join(ln for ln in clean_lines if ln)[:2600] or parser.meta_desc
                    body_html = ''.join(parser.html_parts)
                    if not clean_text and not body_html.strip():
                        body_html = '<p>（该页面为纯前端脚本动态渲染页，静态模式未能抓到正文）</p>'

                    return {
                        'blocked_download': False,
                        'render_mode': 'static',
                        'screenshot_data_url': '',
                        'status_code': status,
                        'final_url': current_url,
                        'final_host': (urlparse(current_url).hostname or '').lower(),
                        'content_type': ctype or 'text/html',
                        'download_filename': '',
                        'redirects': redirects,
                        'title': title,
                        'text_preview': clean_text,
                        'sanitized_html': _wrap_sandbox_html(title, body_html),
                        'links': parser.links,
                        'sensitive_fields': parser.sensitive_fields,
                        'stats': {
                            'scripts_stripped': parser.script_count,
                            'iframes_stripped': parser.iframe_count,
                            'forms_disabled': parser.form_count,
                        },
                        'meta_refresh': parser.meta_refresh,
                        'truncated': truncated,
                    }
    except AnalysisError:
        raise
    except httpx.TimeoutException as exc:
        raise AnalysisError(504, '目标网址响应超时（已超过 8 秒安全上限），隔离获取已自动中止。') from exc
    except httpx.ConnectError as exc:
        raise AnalysisError(502, '目标网址当前无法连接（域名可能已失效、已被封禁，或对方服务器无响应；这在“打一枪换一个域名”的诈骗链接中很常见）。') from exc
    except httpx.HTTPError as exc:
        raise AnalysisError(502, '无法安全访问目标网页（对方服务器连接异常或 HTTPS 证书不可信，隔离区已中止访问）。') from exc

    raise AnalysisError(502, '未能获取目标页面。')


def render_pdf_pages(pdf_data_b64: str, max_pages: int = 3) -> dict:
    """Render up to 3 pages of a PDF into clean inert PNG images (no JS/links can execute)."""
    raw_str = pdf_data_b64.strip()
    if ',' in raw_str and raw_str.startswith('data:'):
        raw_str = raw_str.split(',', 1)[1]
    try:
        pdf_bytes = base64.b64decode(raw_str, validate=True)
    except Exception as exc:
        raise AnalysisError(400, 'PDF 数据编码格式无效。') from exc
    if not pdf_bytes.startswith(b'%PDF-'):
        raise AnalysisError(400, '不是有效的 PDF 文件头，已拒绝渲染。')
    if len(pdf_bytes) > MAX_PDF_BYTES:
        raise AnalysisError(400, 'PDF 超过 12 MB 安全预览上限。')

    try:
        import pypdfium2 as pdfium
    except ImportError as exc:
        raise AnalysisError(503, '本机未安装 PDF 静态渲染组件。') from exc

    try:
        doc = pdfium.PdfDocument(pdf_bytes)
        total_pages = len(doc)
        pages: list[dict[str, object]] = []
        for idx in range(min(total_pages, max_pages)):
            page = doc[idx]
            bitmap = page.render(scale=1.35)
            pil_img = bitmap.to_pil()
            buf = BytesIO()
            pil_img.save(buf, format='PNG', optimize=True)
            b64 = base64.b64encode(buf.getvalue()).decode('ascii')
            pages.append({
                'page': idx + 1,
                'width': pil_img.width,
                'height': pil_img.height,
                'data_url': f'data:image/png;base64,{b64}',
            })
            page.close()
        doc.close()
        return {'total_pages': total_pages, 'rendered': len(pages), 'pages': pages}
    except Exception as exc:
        raise AnalysisError(422, f'PDF 静态渲染失败（可能加密或结构损坏）：{exc}') from exc
