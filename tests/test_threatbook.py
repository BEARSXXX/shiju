import base64
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from backend.main import create_app
from backend import threatbook

EICAR_SHA256 = '275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f'


def _fake_response(status_code: int, body: dict):
    resp = MagicMock()
    resp.status_code = status_code
    resp.json.return_value = body
    return resp


def test_threatbook_hash_lookup_and_cache(monkeypatch, tmp_path):
    threatbook.clear_cache()
    monkeypatch.setattr(threatbook, '_QUOTA_FILE', tmp_path / 'quota.json')
    monkeypatch.setenv('SHIJU_THREATBOOK_API_KEY', 'test-key-123')

    sample_json = {
        'response_code': 0,
        'verbose_msg': 'OK',
        'data': {
            'permalink': f'https://s.threatbook.com/report/file/{EICAR_SHA256}',
            'summary': {
                'threat_level': 'malicious',
                'threat_score': 70,
                'is_whitelist': False,
                'multi_engines': '2/4',
                'malware_type': 'Virus',
                'malware_family': 'EICAR_Test_File',
                'tag': {'x': ['Virus', 'EICAR_Test_File'], 's': ['com']},
            },
            'multiengines': {
                'detect_rate': '2/4',
                'scan_time': '2026-12-15 11:32:25',
                'result': {
                    'Microsoft': 'Virus:DOS/EICAR_Test_File',
                    'Qihu360': 'qex.eicar.gen.gen',
                    'ClamAV': 'safe',
                    'Sophos': 'safe',
                },
            },
        },
    }

    fake_client = MagicMock()
    fake_client.__enter__.return_value.get.return_value = _fake_response(200, sample_json)

    client = TestClient(create_app())
    st = client.get('/api/tools/threatbook/status').json()
    assert st['configured'] is True
    assert st['quotas']['file_report']['remaining'] == 300
    assert st['quotas']['dns']['remaining'] == 20

    with patch('backend.threatbook.httpx.Client', return_value=fake_client):
        r1 = client.post('/api/tools/threatbook/hash', json={'sha256': EICAR_SHA256})
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1['status'] == 'found'
        assert d1['cached'] is False
        assert d1['threat_level'] == 'malicious'
        assert d1['detected_count'] == 2
        assert d1['quotas']['file_report']['remaining'] == 299

        # Second call hits cache and preserves quota
        r2 = client.post('/api/tools/threatbook/hash', json={'sha256': EICAR_SHA256})
        assert r2.status_code == 200
        assert r2.json()['cached'] is True
        assert r2.json()['quotas']['file_report']['remaining'] == 299
        assert fake_client.__enter__.return_value.get.call_count == 1


def test_threatbook_not_found_and_explicit_upload(monkeypatch, tmp_path):
    threatbook.clear_cache()
    monkeypatch.setattr(threatbook, '_QUOTA_FILE', tmp_path / 'quota.json')
    monkeypatch.setenv('SHIJU_THREATBOOK_API_KEY', 'test-key-123')
    unknown_sha = 'a' * 64

    fake_client = MagicMock()
    fake_client.__enter__.return_value.get.return_value = _fake_response(
        200, {'response_code': -1, 'verbose_msg': 'FILE_NOT_FOUND'}
    )
    fake_client.__enter__.return_value.post.return_value = _fake_response(
        200,
        {
            'response_code': 0,
            'verbose_msg': 'OK',
            'data': {'sha256': unknown_sha, 'permalink': f'https://s.threatbook.com/report/file/{unknown_sha}'},
        },
    )

    client = TestClient(create_app())
    with patch('backend.threatbook.httpx.Client', return_value=fake_client):
        r_nf = client.post('/api/tools/threatbook/hash', json={'sha256': unknown_sha})
        assert r_nf.status_code == 200
        assert r_nf.json()['status'] == 'not_found'

        b64 = base64.b64encode(b'hello demo').decode('ascii')
        r_up = client.post('/api/tools/threatbook/upload', json={'filename': 'demo.txt', 'file_b64': b64})
        assert r_up.status_code == 200
        assert r_up.json()['status'] == 'scanning'
        assert r_up.json()['quotas']['file_upload']['remaining'] == 299


def test_threatbook_ip_and_dns_intel_and_guard(monkeypatch, tmp_path):
    threatbook.clear_cache()
    monkeypatch.setattr(threatbook, '_QUOTA_FILE', tmp_path / 'quota.json')
    monkeypatch.setenv('SHIJU_THREATBOOK_API_KEY', 'test-key-123')

    client = TestClient(create_app())

    # Local/demo reserved host blocked before hitting ThreatBook (0 quota spent)
    r_inv = client.post('/api/tools/threatbook/host', json={'target': 'https://sf-claim.invalid/a'})
    assert r_inv.status_code == 400
    r_priv = client.post('/api/tools/threatbook/host', json={'target': '127.0.0.1'})
    assert r_priv.status_code == 400

    ip_payload = {
        'response_code': 0,
        'verbose_msg': 'OK',
        'data': {
            '37.59.54.205': {
                'is_malicious': True,
                'severity': 'high',
                'confidence_level': 'high',
                'judgments': ['Phishing', 'IDC'],
                'tags_classes': [{'tags_type': 'phishing', 'tags': ['FakeBank']}],
                'basic': {'carrier': 'OVH SAS', 'location': {'country': '法国', 'province': '', 'city': '巴黎'}},
                'asn': {'number': 16276, 'info': 'OVH'},
                'update_time': '2026-12-15 10:00:00',
            }
        },
    }
    dns_payload = {
        'response_code': 0,
        'verbose_msg': 'OK',
        'data': {
            'www.sf-express.com': {
                'is_malicious': False,
                'severity': 'info',
                'confidence_level': 'high',
                'judgments': ['Whitelist'],
                'tags_classes': [],
                'update_time': '2026-12-15 10:00:00',
            }
        },
    }

    fake_client = MagicMock()
    fake_client.__enter__.return_value.get.side_effect = [
        _fake_response(200, ip_payload),
        _fake_response(200, dns_payload),
    ]

    with patch('backend.threatbook.httpx.Client', return_value=fake_client):
        r_ip = client.post('/api/tools/threatbook/host', json={'target': 'http://37.59.54.205:8080/login'})
        assert r_ip.status_code == 200
        d_ip = r_ip.json()
        assert d_ip['kind'] == 'ip'
        assert d_ip['is_malicious'] is True
        assert '钓鱼网站' in d_ip['judgments']
        assert d_ip['quotas']['ip_reputation']['remaining'] == 19

        r_dns = client.post('/api/tools/threatbook/host', json={'target': 'https://www.sf-express.com/cn/sc/'})
        assert r_dns.status_code == 200
        d_dns = r_dns.json()
        assert d_dns['kind'] == 'domain'
        assert d_dns['is_malicious'] is False
        assert '官方白名单' in d_dns['judgments']
        assert d_dns['quotas']['dns']['remaining'] == 19


def test_threatbook_unconfigured_returns_503(monkeypatch, tmp_path):
    threatbook.clear_cache()
    monkeypatch.setattr(threatbook, '_QUOTA_FILE', tmp_path / 'quota.json')
    monkeypatch.delenv('SHIJU_THREATBOOK_API_KEY', raising=False)
    client = TestClient(create_app())
    assert client.get('/api/tools/threatbook/status').json()['configured'] is False
    r = client.post('/api/tools/threatbook/hash', json={'sha256': EICAR_SHA256})
    assert r.status_code == 503
