"""微步在线（ThreatBook v3）多能力威胁情报接入：
1. v3/file/report           — 文件指纹查库 + 28 家反病毒引擎（免费 300 次/天）
2. v3/file/upload           — 原文件上传云沙箱深度分析（免费 300 次/天，需用户勾选隐私确认）
3. v3/scene/dns             — 域名失陷/钓鱼情报检测（免费 20 次/月，按需触发）
4. v3/scene/ip_reputation   — IP 信誉/归属地/恶意行为检测（免费 20 次/月，按需触发）

安全与省额设计：
- API Key 仅从环境变量 `SHIJU_THREATBOOK_API_KEY` 读取，不写入代码仓库；
- 所有接口全部按需手动触发、不做自动背景消耗；
- 本地进程缓存命中后返回 `cached: true`，重复查询零配额消耗；
- 本地配额计数器按天/按月自动重置，帮助用户实时掌握剩余免费次数。
"""

from __future__ import annotations

import base64
import datetime
import hashlib
import ipaddress
import json
import os
import re
import tempfile
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from .message_analysis import AnalysisError

THREATBOOK_API_BASE = 'https://api.threatbook.cn/v3'
THREATBOOK_REPORT_WEB = 'https://s.threatbook.com/report/file/'
THREATBOOK_X_DOMAIN_WEB = 'https://x.threatbook.com/v5/domain/'
THREATBOOK_X_IP_WEB = 'https://x.threatbook.com/v5/ip/'
SHA256_RE = re.compile(r'^[0-9a-f]{64}$')
DOMAIN_RE = re.compile(r'^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$')
MAX_UPLOAD_BYTES = 20 * 1024 * 1024  # 20 MB
TIMEOUT_SECONDS = 18.0

QUOTA_LIMITS: dict[str, tuple[int, str, str]] = {
    'file_report': (300, 'day', '每天'),
    'file_upload': (300, 'day', '每天'),
    'dns': (20, 'month', '每月'),
    'ip_reputation': (20, 'month', '每月'),
}

_QUOTA_FILE = Path(tempfile.gettempdir()) / 'shiju_threatbook_quota.json'

ENGINE_LABELS: dict[str, str] = {
    'Microsoft': '微软 Defender',
    'Kaspersky': '卡巴斯基',
    'Qihu360': '360 安全卫士',
    'Tencent': '腾讯电脑管家',
    'ESET': 'ESET NOD32',
    'Avast': 'Avast',
    'Avira': '小红伞 Avira',
    'AVG': 'AVG',
    'Baidu-China': '百度安全',
    'Antiy': '安天 Antiy',
    'Rising': '瑞星',
    'JiangMin': '江民',
    'DrWeb': '大蜘蛛 DrWeb',
    'GDATA': 'GDATA',
    'Sophos': 'Sophos',
    'BitDefender': 'BitDefender',
    'ClamAV': 'ClamAV',
    'IKARUS': 'IKARUS',
    'Panda': 'Panda',
    'K7': 'K7',
}
ENGINE_PRIORITY = list(ENGINE_LABELS.keys())

JUDGMENT_LABELS: dict[str, str] = {
    'Phishing': '钓鱼网站',
    'C2': '远控木马服务器 (C2)',
    'Malware': '恶意软件分发',
    'Zombie': '僵尸网络/肉鸡',
    'Compromised': '失陷主机',
    'Scanner': '扫描/爆破源',
    'Brute Force': '暴力破解',
    'Exploit': '漏洞攻击',
    'Mining': '挖矿木马',
    'Mining Pool': '恶意矿池',
    'Spam': '垃圾邮件/诈骗群发',
    'Suspicious': '可疑活动',
    'Proxy': '代理节点',
    'VPN': 'VPN 节点',
    'IDC': '机房/云服务器',
    'Tor': '匿名网络节点',
    'Whitelist': '官方白名单',
    'Sinkhole': '安全沉洞',
    'Hijacked': '疑似被劫持',
    'DGA': '恶意动态生成域名',
}

SEVERITY_LABELS: dict[str, str] = {
    'critical': '极高危',
    'high': '高危',
    'medium': '中危',
    'low': '低危',
    'info': '提示/无风险',
    '极高': '极高危',
    '高': '高危',
    '中': '中危',
    '低': '低危',
    '无威胁': '无威胁',
}

CONFIDENCE_LABELS: dict[str, str] = {
    'high': '高可信度',
    'medium': '中可信度',
    'low': '低可信度',
    '高': '高可信度',
    '中': '中可信度',
    '低': '低可信度',
}

_REPORT_CACHE: dict[str, dict[str, Any]] = {}
_HOST_CACHE: dict[str, dict[str, Any]] = {}


def _get_api_key() -> str:
    return os.environ.get('SHIJU_THREATBOOK_API_KEY', '').strip()


def is_configured() -> bool:
    return bool(_get_api_key())


def clear_cache() -> None:
    _REPORT_CACHE.clear()
    _HOST_CACHE.clear()


def _current_bucket(period: str) -> str:
    now = datetime.datetime.now()
    return now.strftime('%Y-%m-%d') if period == 'day' else now.strftime('%Y-%m')


def _load_quota_state() -> dict[str, dict[str, Any]]:
    try:
        if _QUOTA_FILE.exists():
            data = json.loads(_QUOTA_FILE.read_text(encoding='utf-8'))
            if isinstance(data, dict):
                return data
    except Exception:
        pass
    return {}


def _save_quota_state(state: dict[str, dict[str, Any]]) -> None:
    try:
        _QUOTA_FILE.write_text(json.dumps(state, ensure_ascii=False), encoding='utf-8')
    except Exception:
        pass


def get_quota_snapshot() -> dict[str, dict[str, Any]]:
    state = _load_quota_state()
    out: dict[str, dict[str, Any]] = {}
    for key, (limit, period, period_cn) in QUOTA_LIMITS.items():
        bucket = _current_bucket(period)
        rec = state.get(key) if isinstance(state.get(key), dict) else {}
        used = int(rec.get('used', 0)) if rec.get('bucket') == bucket else 0
        used = max(0, min(limit, used))
        out[key] = {
            'limit': limit,
            'used': used,
            'remaining': max(0, limit - used),
            'period': period,
            'period_cn': period_cn,
            'bucket': bucket,
        }
    return out


def _record_quota_use(key: str, exhausted: bool = False) -> dict[str, dict[str, Any]]:
    limit, period, _ = QUOTA_LIMITS[key]
    bucket = _current_bucket(period)
    state = _load_quota_state()
    rec = state.get(key) if isinstance(state.get(key), dict) else {}
    used = int(rec.get('used', 0)) if rec.get('bucket') == bucket else 0
    state[key] = {'bucket': bucket, 'used': limit if exhausted else min(limit, used + 1)}
    _save_quota_state(state)
    return get_quota_snapshot()


def get_status() -> dict[str, Any]:
    return {
        'configured': is_configured(),
        'quotas': get_quota_snapshot(),
    }


def _normalize_sha256(raw: str) -> str:
    value = (raw or '').strip().lower()
    if not SHA256_RE.match(value):
        raise AnalysisError(400, '文件指纹格式无效，需要 64 位十六进制 SHA-256。')
    return value


def _parse_multiengines(raw_result: Any) -> tuple[list[dict[str, str]], int, int]:
    if not isinstance(raw_result, dict):
        return [], 0, 0

    detections: list[dict[str, str]] = []
    safe_count = 0
    for engine, verdict in raw_result.items():
        if isinstance(verdict, dict):
            is_mal = bool(verdict.get('malicious'))
            label = str(verdict.get('plugin') or verdict.get('category') or '').strip()
            if is_mal:
                detections.append({
                    'engine': str(engine),
                    'engine_cn': ENGINE_LABELS.get(str(engine), str(engine)),
                    'result': label or 'Malware',
                })
            else:
                safe_count += 1
        else:
            text = str(verdict or '').strip()
            if not text or text.lower() in ('safe', 'clean', 'unscanned', 'none', 'null'):
                safe_count += 1
            else:
                detections.append({
                    'engine': str(engine),
                    'engine_cn': ENGINE_LABELS.get(str(engine), str(engine)),
                    'result': text,
                })

    def _rank(item: dict[str, str]) -> tuple[int, str]:
        eng = item['engine']
        return (ENGINE_PRIORITY.index(eng) if eng in ENGINE_PRIORITY else 999, eng)

    detections.sort(key=_rank)
    total = len(detections) + safe_count
    return detections, safe_count, total


def _parse_detect_rate(rate_str: str, fallback_det: int, fallback_total: int) -> tuple[int, int]:
    m = re.match(r'^\s*(\d+)\s*/\s*(\d+)\s*$', str(rate_str or ''))
    if m:
        return int(m.group(1)), int(m.group(2))
    return fallback_det, fallback_total


def _build_found_payload(sha256: str, data: dict[str, Any]) -> dict[str, Any]:
    summary = data.get('summary') if isinstance(data.get('summary'), dict) else {}
    me = data.get('multiengines') if isinstance(data.get('multiengines'), dict) else {}

    detections, safe_count, parsed_total = _parse_multiengines(me.get('result'))
    rate_raw = str(me.get('detect_rate') or summary.get('multi_engines') or '').strip()
    det_count, total_engines = _parse_detect_rate(rate_raw, len(detections), parsed_total)
    if total_engines == 0 and parsed_total > 0:
        total_engines = parsed_total

    threat_level = str(summary.get('threat_level') or 'unknown').lower()
    is_whitelist = bool(summary.get('is_whitelist', False))
    if threat_level not in ('malicious', 'suspicious', 'clean'):
        if det_count >= 3:
            threat_level = 'malicious'
        elif det_count >= 1:
            threat_level = 'suspicious'
        elif is_whitelist or total_engines > 0:
            threat_level = 'clean'
        else:
            threat_level = 'unknown'

    tag_obj = summary.get('tag') if isinstance(summary.get('tag'), dict) else {}
    tags: list[str] = []
    for k in ('x', 's'):
        vals = tag_obj.get(k)
        if isinstance(vals, list):
            for v in vals:
                sv = str(v).strip()
                if sv and sv not in tags:
                    tags.append(sv)

    threat_score = summary.get('threat_score')
    try:
        threat_score = int(round(float(threat_score))) if threat_score is not None else None
    except (TypeError, ValueError):
        threat_score = None

    permalink = str(data.get('permalink') or f'{THREATBOOK_REPORT_WEB}{sha256}')

    return {
        'status': 'found',
        'cached': False,
        'sha256': sha256,
        'threat_level': threat_level,
        'threat_score': threat_score,
        'is_whitelist': is_whitelist,
        'detect_rate': rate_raw or f'{det_count}/{total_engines}',
        'detected_count': det_count,
        'total_engines': total_engines,
        'safe_engines_count': max(0, total_engines - det_count),
        'malware_type': str(summary.get('malware_type') or ''),
        'malware_family': str(summary.get('malware_family') or ''),
        'tags': tags[:8],
        'last_detection_time': str(me.get('scan_time') or summary.get('last_detection_time') or ''),
        'permalink': permalink,
        'detections': detections[:18],
    }


def _handle_api_error(resp: httpx.Response, payload: dict[str, Any] | None, quota_key: str) -> None:
    if resp.status_code == 429:
        _record_quota_use(quota_key, exhausted=True)
        raise AnalysisError(429, '微步在线 API 免费配额已用完或触发频率限制；可注册微步社区免费领取个人 API Key 后继续使用。')
    if resp.status_code in (401, 403):
        raise AnalysisError(502, '微步在线 API Key 无效或未开通该接口权限。')
    if payload:
        code = payload.get('response_code')
        msg = str(payload.get('verbose_msg') or payload.get('msg') or '')
        low = msg.lower()
        if code == -4 or 'exceed' in low or 'limit' in low or 'quota' in low:
            _record_quota_use(quota_key, exhausted=True)
            raise AnalysisError(429, '微步在线当前接口免费配额已用完；可去微步 X 情报社区免费注册个人 Key 后继续使用。')
        if 'invalid api' in low or 'apikey' in low:
            raise AnalysisError(502, '微步在线 API Key 校验失败，请检查环境变量 SHIJU_THREATBOOK_API_KEY。')


def query_file_hash(sha256: str, force_refresh: bool = False) -> dict[str, Any]:
    """Query ThreatBook v3/file/report by SHA-256 without uploading the file."""
    digest = _normalize_sha256(sha256)
    if not force_refresh and digest in _REPORT_CACHE:
        cached = dict(_REPORT_CACHE[digest])
        cached['cached'] = True
        cached['quotas'] = get_quota_snapshot()
        return cached

    apikey = _get_api_key()
    if not apikey:
        raise AnalysisError(503, '本机尚未配置微步在线 API Key（环境变量 SHIJU_THREATBOOK_API_KEY），可点击下方指引免费申请个人 Key。')

    try:
        with httpx.Client(timeout=TIMEOUT_SECONDS) as client:
            resp = client.get(
                f'{THREATBOOK_API_BASE}/file/report',
                params={
                    'apikey': apikey,
                    'sha256': digest,
                    'query_fields': 'summary,multiengines',
                },
            )
    except httpx.TimeoutException as exc:
        raise AnalysisError(504, '连接微步在线病毒库超时，请稍后重试。') from exc
    except httpx.HTTPError as exc:
        raise AnalysisError(502, '暂时无法连接微步在线服务器，请检查本机网络。') from exc

    try:
        payload = resp.json()
    except Exception as exc:
        raise AnalysisError(502, '微步在线返回了无法解析的响应内容。') from exc

    _handle_api_error(resp, payload, 'file_report')
    quotas = _record_quota_use('file_report')
    code = payload.get('response_code')
    msg = str(payload.get('verbose_msg') or '')
    low = msg.lower()
    permalink = f'{THREATBOOK_REPORT_WEB}{digest}'

    if code == 0 and isinstance(payload.get('data'), dict):
        result = _build_found_payload(digest, payload['data'])
        _REPORT_CACHE[digest] = dict(result)
        result['quotas'] = quotas
        return result

    if code in (1, 3) or any(k in low for k in ('running', 'analyz', 'queu', 'process', 'pending')):
        return {
            'status': 'scanning',
            'cached': False,
            'sha256': digest,
            'permalink': permalink,
            'message': '微步云沙箱仍在云端排队或动态分析中（免费队列通常需要 2～10 分钟，请隔 1～2 分钟再点刷新，避免频繁点击浪费每日配额；也可点右上角「查看官网完整报告」实时查看进度）。',
            'quotas': quotas,
        }

    if code in (-1, 2, 4) or any(k in low for k in ('not found', 'no report', 'file_not_found', 'not exist', 'non-existent')):
        return {
            'status': 'not_found',
            'cached': False,
            'sha256': digest,
            'permalink': permalink,
            'message': '微步权威病毒库暂未收录该文件指纹（常见于刚打包的陌生文件或个人新建文档）。如确认文件不含个人隐私，可手动提交至云沙箱深度查杀。',
            'quotas': quotas,
        }

    raise AnalysisError(502, f'微步在线查询未成功（{msg or f"状态码 {code}"}）。')


def upload_file_to_sandbox(filename: str, file_b64: str) -> dict[str, Any]:
    """Explicitly upload a user-approved file to ThreatBook v3/file/upload for cloud sandbox analysis."""
    apikey = _get_api_key()
    if not apikey:
        raise AnalysisError(503, '本机尚未配置微步在线 API Key（环境变量 SHIJU_THREATBOOK_API_KEY）。')

    raw_str = (file_b64 or '').strip()
    if ',' in raw_str and raw_str.startswith('data:'):
        raw_str = raw_str.split(',', 1)[1]
    try:
        raw_bytes = base64.b64decode(raw_str, validate=True)
    except Exception as exc:
        raise AnalysisError(400, '文件编码格式无效，无法提交云沙箱。') from exc

    if not raw_bytes:
        raise AnalysisError(400, '空文件无需提交云沙箱分析。')
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise AnalysisError(400, '文件超过 20 MB 上传上限，请改用指纹查库或本地杀毒软件扫描。')

    digest = hashlib.sha256(raw_bytes).hexdigest()
    if digest in _REPORT_CACHE:
        cached = dict(_REPORT_CACHE[digest])
        cached['cached'] = True
        cached['quotas'] = get_quota_snapshot()
        return cached

    safe_name = Path(filename or 'sample.bin').name[:120] or 'sample.bin'

    try:
        with httpx.Client(timeout=35.0) as client:
            resp = client.post(
                f'{THREATBOOK_API_BASE}/file/upload',
                data={
                    'apikey': apikey,
                    'sandbox_type': 'win10_1903_enx64_office2016',
                    'run_time': '60',
                },
                files={'file': (safe_name, raw_bytes, 'application/octet-stream')},
            )
    except httpx.TimeoutException as exc:
        raise AnalysisError(504, '上传文件至微步云沙箱超时，请稍后重试。') from exc
    except httpx.HTTPError as exc:
        raise AnalysisError(502, '暂时无法连接微步云沙箱上传接口，请检查本机网络。') from exc

    try:
        payload = resp.json()
    except Exception as exc:
        raise AnalysisError(502, '微步云沙箱返回了无法解析的响应内容。') from exc

    _handle_api_error(resp, payload, 'file_upload')
    quotas = _record_quota_use('file_upload')
    code = payload.get('response_code')
    msg = str(payload.get('verbose_msg') or '')
    data = payload.get('data') if isinstance(payload.get('data'), dict) else {}

    if code == 0:
        out_sha = str(data.get('sha256') or digest).lower()
        permalink = str(data.get('permalink') or f'{THREATBOOK_REPORT_WEB}{out_sha}')
        return {
            'status': 'scanning',
            'cached': False,
            'sha256': out_sha,
            'permalink': permalink,
            'message': '文件已提交微步云沙箱进行多引擎静态查杀与动态行为分析（免费队列通常需要 2～10 分钟），稍后点击「刷新云沙箱分析结果」或点右上角官网链接查看进度。',
            'quotas': quotas,
        }

    raise AnalysisError(502, f'微步云沙箱提交失败（{msg or f"状态码 {code}"}）。')


def _extract_host(target: str) -> str:
    raw = (target or '').strip()
    if not raw:
        raise AnalysisError(400, '请提供要查询的域名、IP 或网址。')
    if '://' in raw:
        host = (urlparse(raw).hostname or '').strip().lower()
    else:
        host = raw.split('/', 1)[0].split('?', 1)[0].split('#', 1)[0].strip().lower()
        if ':' in host and not host.startswith('['):
            # strip IPv4:port
            maybe_ip, _, maybe_port = host.rpartition(':')
            if maybe_port.isdigit():
                host = maybe_ip
        host = host.strip('[]')
    return host.rstrip('.')


def _translate_judgments(items: Any) -> list[str]:
    if not isinstance(items, list):
        return []
    out: list[str] = []
    for raw in items:
        s = str(raw).strip()
        if not s:
            continue
        cn = JUDGMENT_LABELS.get(s, s)
        if cn not in out:
            out.append(cn)
    return out


def _extract_tags_classes(items: Any) -> list[str]:
    if not isinstance(items, list):
        return []
    out: list[str] = []
    for item in items:
        if isinstance(item, dict):
            tags = item.get('tags')
            added = False
            if isinstance(tags, list):
                for t in tags:
                    st = str(t).strip()
                    if st and st not in out:
                        out.append(st)
                        added = True
            if not added:
                t_type = str(item.get('tags_type') or '').strip()
                if t_type and t_type not in out:
                    out.append(t_type)
        elif isinstance(item, str) and item.strip() and item.strip() not in out:
            out.append(item.strip())
    return out[:8]


def query_host_intel(target: str) -> dict[str, Any]:
    """Query ThreatBook v3/scene/ip_reputation (for public IP) or v3/scene/dns (for public domain)."""
    host = _extract_host(target)
    if not host:
        raise AnalysisError(400, '未能从内容中解析出有效的域名或 IP。')

    # 识别是 IP 还是域名，先在本地拦掉内网与演示保留域，绝不浪费每月 20 次配额
    kind = 'domain'
    try:
        addr = ipaddress.ip_address(host)
        kind = 'ip'
        if addr.is_private or addr.is_loopback or addr.is_link_local or addr.is_reserved or addr.is_multicast:
            raise AnalysisError(400, '该地址属于内网或保留 IP，未向外部威胁情报库查询（已为您保留免费配额）。')
    except ValueError:
        if host == 'localhost' or host.endswith(('.invalid', '.example', '.test', '.local', '.lan')):
            raise AnalysisError(400, '该域名属于本地或课堂演示保留域名（.invalid/.example），不会消耗微步每月免费额度；请使用真实公网域名体验云端威胁情报。')
        if not DOMAIN_RE.match(host):
            raise AnalysisError(400, '域名格式不规范，无法查询微步威胁情报。')

    cache_key = f'{kind}:{host}'
    if cache_key in _HOST_CACHE:
        cached = dict(_HOST_CACHE[cache_key])
        cached['cached'] = True
        cached['quotas'] = get_quota_snapshot()
        return cached

    apikey = _get_api_key()
    if not apikey:
        raise AnalysisError(503, '本机尚未配置微步在线 API Key（环境变量 SHIJU_THREATBOOK_API_KEY），可按下方指引免费领取个人 Key。')

    endpoint = 'scene/ip_reputation' if kind == 'ip' else 'scene/dns'
    quota_key = 'ip_reputation' if kind == 'ip' else 'dns'
    permalink = f'{THREATBOOK_X_IP_WEB}{host}' if kind == 'ip' else f'{THREATBOOK_X_DOMAIN_WEB}{host}'

    try:
        with httpx.Client(timeout=TIMEOUT_SECONDS) as client:
            resp = client.get(
                f'{THREATBOOK_API_BASE}/{endpoint}',
                params={
                    'apikey': apikey,
                    'resource': host,
                    'lang': 'zh',
                },
            )
    except httpx.TimeoutException as exc:
        raise AnalysisError(504, '连接微步在线威胁情报超时，请稍后重试。') from exc
    except httpx.HTTPError as exc:
        raise AnalysisError(502, '暂时无法连接微步在线服务器，请检查本机网络。') from exc

    try:
        payload = resp.json()
    except Exception as exc:
        raise AnalysisError(502, '微步在线返回了无法解析的情报数据。') from exc

    _handle_api_error(resp, payload, quota_key)
    quotas = _record_quota_use(quota_key)

    code = payload.get('response_code')
    msg = str(payload.get('verbose_msg') or payload.get('msg') or '')
    if code != 0:
        raise AnalysisError(502, f'微步威胁情报查询未成功（{msg or f"状态码 {code}"}）。')

    raw_data = payload.get('data') if isinstance(payload.get('data'), dict) else {}
    # v3/scene/dns 返回 data.domains[host]；v3/scene/ip_reputation 返回 data[host]（兼容 data.ips[host]）
    container = raw_data
    if kind == 'domain' and isinstance(raw_data.get('domains'), dict):
        container = raw_data['domains']
    elif kind == 'ip' and isinstance(raw_data.get('ips'), dict):
        container = raw_data['ips']
    entry = container.get(host)
    if not isinstance(entry, dict) and container:
        first_val = next(iter(container.values()))
        entry = first_val if isinstance(first_val, dict) else {}
    entry = entry or {}
    if isinstance(entry.get('permalink'), str) and entry['permalink'].strip():
        permalink = entry['permalink'].strip()

    is_malicious = bool(entry.get('is_malicious', False))
    severity_raw = str(entry.get('severity') or ('high' if is_malicious else 'info')).lower()
    confidence_raw = str(entry.get('confidence_level') or '').lower()
    judgments = _translate_judgments(entry.get('judgments'))
    tags = _extract_tags_classes(entry.get('tags_classes'))

    basic = entry.get('basic') if isinstance(entry.get('basic'), dict) else {}
    loc = basic.get('location') if isinstance(basic.get('location'), dict) else {}
    loc_parts = [str(loc.get(k) or '').strip() for k in ('country', 'province', 'city')]
    location = ' · '.join(p for p in loc_parts if p)
    carrier = str(basic.get('carrier') or '').strip()
    asn_obj = entry.get('asn') if isinstance(entry.get('asn'), dict) else {}
    asn_info = str(asn_obj.get('info') or '').strip()
    if asn_obj.get('number') and asn_info:
        asn_info = f"AS{asn_obj.get('number')} {asn_info}"

    result: dict[str, Any] = {
        'kind': kind,
        'api_name': 'IP 信誉 (v3/scene/ip_reputation)' if kind == 'ip' else '失陷检测 (v3/scene/dns)',
        'resource': host,
        'cached': False,
        'is_malicious': is_malicious,
        'severity': severity_raw,
        'severity_cn': SEVERITY_LABELS.get(severity_raw, severity_raw or '常规'),
        'confidence': confidence_raw,
        'confidence_cn': CONFIDENCE_LABELS.get(confidence_raw, ''),
        'judgments': judgments,
        'tags': tags,
        'location': location,
        'carrier': carrier,
        'asn': asn_info,
        'update_time': str(entry.get('update_time') or ''),
        'permalink': permalink,
    }
    _HOST_CACHE[cache_key] = dict(result)
    result['quotas'] = quotas
    return result
