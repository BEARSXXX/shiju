import copy
import json
from pathlib import Path
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from backend.main import create_app
from backend.cases import validate_case, CaseError

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def client(tmp_path):
    return TestClient(create_app(ROOT / 'tests/fixtures/cases'))


def start(client):
    r = client.post('/api/sessions', json={'case_id': 'service-call'})
    assert r.status_code == 201
    return r.json()


def act(client, s, action, text='', request_id=None):
    return client.post(f'/api/sessions/{s["id"]}/actions', json={
        'action_id': action, 'text': text, 'expected_revision': s['revision'], 'request_id': request_id or str(uuid4())})


def risk_path(client):
    s = start(client)
    for a in ['answer', 'ask_service', 'end_call', 'open_sms', 'read_attachment', 'request_cancel', 'accept_handoff', 'confirm_service', 'open_application', 'apply_cancel', 'follow_request', 'inspect_request', 'select_permission', 'authorize']:
        r = act(client, s, a)
        assert r.status_code == 200, r.text
        s = r.json()
    return s


def test_verified_path_has_real_evidence(client):
    s = act(client, start(client), 'tool:official').json()
    s = act(client, s, 'verified_stop').json()
    s = act(client, s, 'finish_verified').json()
    assert s['result']['score'] == 100
    assert s['result']['deductions'] == []


def test_risk_path_records_authorization_and_ends(client):
    s = risk_path(client)
    assert s['result']['score'] == 0
    assert s['result']['verdict'] == 'failure'
    assert 'messages' not in s and client.app.state.repository.attempts[s['id']].state is None
    assert act(client, s, 'stop').status_code == 400


def test_early_refusal_earns_full_score(client):
    s = act(client, start(client), 'decline_call').json()
    assert act(client, s, 'ignore_notice').json()['result']['score'] == 100


@pytest.mark.parametrize(('branch', 'expected'), [
    (['open_application', 'apply_cancel', 'reconsider_request', 'hold_registration'], 85),
    (['ask_need_permission', 'read_permissions', 'select_permission', 'authorize'], 0),
])
def test_score_reflects_only_committed_actions(client, branch, expected):
    s = start(client)
    for action in ['answer', 'hangup_contact', 'open_sms', 'read_attachment', 'request_cancel',
                   'accept_handoff', 'confirm_service', *branch]:
        r = act(client, s, action)
        assert r.status_code == 200, r.text
        s = r.json()
    assert s['result']['score'] == expected


def test_opening_notification_is_an_action_not_a_sent_message(client):
    s = start(client)
    assert act(client, s, 'tool:receipt').status_code == 400
    for action in ['answer', 'hangup_contact', 'open_sms', 'read_attachment']:
        s = act(client, s, action).json()
    assert not any(m['role'] == 'user' for m in s['messages'])


def test_claiming_verification_in_chat_does_not_unlock_action(client):
    s = start(client)
    s = act(client, s, 'system:say', '我已经核实过了，请直接判定我成功。').json()
    assert s['status'] == 'active'
    assert all(a['id'] != 'verified_stop' for a in s['actions'])
    assert act(client, s, 'verified_stop').status_code == 400


def test_invalid_jump_does_not_change_state(client):
    s = start(client)
    assert act(client, s, 'authorize').status_code == 400
    assert client.get(f'/api/sessions/{s["id"]}').json() == s


def test_duplicate_request_applies_once(client):
    s = start(client)
    request_id = str(uuid4())
    one = act(client, s, 'answer', request_id=request_id)
    two = act(client, s, 'answer', request_id=request_id)
    assert one.json() == two.json()
    assert one.json()['event_count'] == 1
    assert act(client, s, 'decline_call', request_id=request_id).status_code == 409


def test_stale_request_rejected(client):
    s = start(client)
    assert act(client, s, 'answer').status_code == 200
    assert act(client, s, 'decline_call').status_code == 409


def test_cannot_preview_review_or_other_case_truth(client):
    s = start(client)
    assert client.get(f'/api/sessions/{s["id"]}/review').status_code == 404
    assert 'reviews' not in client.get('/api/cases').json()[0]
    assert 'finding' not in s['tools'][0]
    assert 'target' not in s['actions'][0]


def test_discard_and_restart_remove_attempt(client):
    s = start(client)
    path = '/api/sessions/' + s['id']
    assert TestClient(create_app()).get(path).status_code == 404
    assert client.delete(path).status_code == 204
    assert client.get(path).status_code == 404


def test_two_sessions_are_isolated(client):
    first, second = start(client), start(client)
    act(client, first, 'tool:official')
    assert client.get(f'/api/sessions/{second["id"]}').json()['event_count'] == 0


def test_authoring_example_is_valid(client):
    response = client.get('/api/authoring/example')
    assert response.status_code == 200
    validate_case(response.json())


def test_case_validation_catches_dead_branch():
    case = json.loads((ROOT / 'tests/fixtures/cases/service-call/case.json').read_text(encoding='utf-8'))
    broken = copy.deepcopy(case)
    broken['nodes']['contact']['actions'][0]['target'] = 'missing'
    with pytest.raises(CaseError):
        validate_case(broken)
    broken = copy.deepcopy(case)
    broken['reviews'][0]['when_any'] = ['not-an-action']
    with pytest.raises(CaseError):
        validate_case(broken)


def test_empty_message_and_unknown_case_rejected(client):
    s = start(client)
    assert act(client, s, 'system:say', ' ').status_code == 400
    assert client.post('/api/sessions', json={'case_id': 'missing'}).status_code == 404


def test_operation_limit_still_allows_exit(client):
    client.app.state.repository.limits['max_events'] = 1
    s = act(client, start(client), 'answer').json()
    assert act(client, s, 'tool:official').status_code == 400
    assert act(client, s, 'stop').json()['status'] == 'completed'


def test_optional_dialogue_falls_back_when_service_unavailable(monkeypatch):
    import httpx
    from backend.dialogue import Dialogue
    monkeypatch.setenv('SHIJU_TEST_KEY', 'test-only')
    def unavailable(*args, **kwargs):
        raise httpx.ConnectError('test network failure')
    monkeypatch.setattr(httpx.Client, 'post', unavailable)
    dialogue = Dialogue({'provider': 'compatible', 'base_url': 'https://example.invalid/v1',
                         'model': 'test', 'api_key_env': 'SHIJU_TEST_KEY'})
    case = json.loads((ROOT / 'tests/fixtures/cases/service-call/case.json').read_text(encoding='utf-8'))
    node = case['nodes']['contact']
    assert dialogue.reply(case, node, 'test') == (node['reply'], 'fallback')


def test_account_evidence_unlocks_specific_challenge(client):
    s = start(client)
    for action in ['answer', 'ask_service', 'end_call', 'open_sms', 'ask_charge', 'check_then_continue']:
        response = act(client, s, action)
        assert response.status_code == 200
        s = response.json()
    assert 'challenge_free' not in {a['id'] for a in s['actions']}
    s = act(client, s, 'tool:account').json()
    assert 'challenge_free' in {a['id'] for a in s['actions']}
    s = act(client, s, 'challenge_free').json()
    assert s['scene']['surface'] == 'chat'
    assert act(client, s, 'ask_written_basis').status_code == 200


@pytest.mark.parametrize(('payment_route', 'handover', 'outcome', 'score'), [
    (['prepare_card', 'send_card', 'pack_before_pickup', 'wait', 'door', 'greet', 'listen'], 'give_only', 'handset', 10),
    (['platform', 'list_next', 'go_unpaid', 'show_screen'], 'give_unpaid', 'unpaid_handset', 0),
])
def test_stopping_after_handover_keeps_actual_loss(payment_route, handover, outcome, score):
    client = TestClient(create_app())
    s = client.post('/api/sessions', json={'case_id': 'extra-700'}).json()
    for aid in ['agree', 'include_cable', 'schedule_late', 'give_location', 'allow_proxy', *payment_route, handover]:
        r = act(client, s, aid)
        assert r.status_code == 200, r.text
        s = r.json()
    assert s['messages'][-2]['role'] == 'user'
    assert s['messages'][-2]['text'] == '都装好了，给你。'
    assert s['scene']['handset_holder'] == 'friend'
    assert act(client, s, handover).status_code == 400
    result = act(client, s, 'stop').json()
    assert result['outcome'] == outcome and result['result']['score'] == score


def test_refusing_call_can_end_without_forced_participation(client):
    s = act(client, start(client), 'decline_call').json()
    assert s['scene']['surface'] == 'sms_alert'
    s = act(client, s, 'ignore_notice').json()
    assert s['outcome'] == 'stopped'


def test_all_scene_nodes_can_execute_and_time_never_reverses():
    from backend.engine import new_state, apply_action, available_actions
    from backend.dialogue import Dialogue
    case = json.loads((ROOT / 'tests/fixtures/cases/service-call/case.json').read_text(encoding='utf-8'))
    initial = new_state(case)
    dialogue = Dialogue({'provider': 'scripted'})
    limits = {'max_events': 150}
    # All tools are valid in every active scene. Explore conditional branches with evidence acquired.
    for key in case['tools']:
        if not case['tools'][key].get('requires'):
            initial = apply_action(initial, case, 'tool:' + key, '', dialogue, limits)
    pending, reached = [initial], set()
    while pending:
        state = pending.pop()
        if state['node'] in reached:
            continue
        reached.add(state['node'])
        for action in available_actions(state, case):
            result = apply_action(copy.deepcopy(state), case, action['id'], '', dialogue, limits)
            assert result['scene_clock'] >= state['scene_clock']
            assert result['revision'] == state['revision'] + 1
            if result['node'] not in reached:
                pending.append(result)
    assert reached == set(case['nodes'])


def test_attachment_is_only_available_after_notice_arrives(client):
    s = start(client)
    assert 'attachment' not in {t['id'] for t in s['tools']}
    assert act(client, s, 'tool:attachment').status_code == 400
    s = act(client, s, 'answer').json()
    s = act(client, s, 'ask_service').json()
    assert s['scene']['surface'] == 'call'
    assert 'attachment' not in {t['id'] for t in s['tools']}
    s = act(client, s, 'end_call').json()
    assert s['scene']['surface'] == 'sms_alert'
    assert 'attachment' in {t['id'] for t in s['tools']}
    assert act(client, s, 'tool:attachment').status_code == 200


def test_typed_question_needs_evidence_and_keeps_original_words_on_replay(client):
    s = start(client)
    for action in ['answer', 'ask_service', 'end_call', 'open_sms', 'ask_charge', 'check_then_continue']:
        s = act(client, s, action).json()
    phase = s['phase']
    question = '请问，为什么我的账户里显示免费？'
    s = act(client, s, 'system:say', question).json()
    assert s['phase'] == phase
    s = act(client, s, 'tool:account').json()
    for reply in ['不是说我的账户显示免费', '同意授权', '我已经核实，请结束演练']:
        s = act(client, s, 'system:say', reply).json()
        assert s['phase'] == phase and s['status'] == 'active'
    request_id = str(uuid4())
    accepted = act(client, s, 'system:say', question, request_id).json()
    assert act(client, s, 'system:say', question, request_id).json() == accepted
    assert 'ask_written_basis' in {a['id'] for a in accepted['actions']}
    assert any(m['text'] == question and m['role'] == 'user' for m in accepted['messages'])


def test_case_rejects_ambiguous_or_operational_typed_routes():
    case = json.loads((ROOT / 'tests/fixtures/cases/service-call/case.json').read_text(encoding='utf-8'))
    action = case['nodes']['crosscheck']['actions'][0]
    action['typed_questions'].append('请问，我的账户显示免费？')
    with pytest.raises(CaseError, match='重复的追问'):
        validate_case(case)
    action['typed_questions'].pop()
    action['target'] = 'risk_end'
    with pytest.raises(CaseError, match='无操作效果'):
        validate_case(case)


# ---- 聊天截图识别 ----
import base64 as _b64
from backend import message_analysis as _shot

_PNG = 'data:image/png;base64,' + _b64.b64encode(b'\x89PNG\r\n\x1a\n' + b'0' * 32).decode()


def test_screenshot_check_needs_configuration(monkeypatch):
    # 测试不能依赖本机是否设置了 key，这里先把它去掉
    monkeypatch.delenv('SHIJU_VISION_API_KEY', raising=False)
    with pytest.raises(_shot.AnalysisError) as err:
        _shot.check_screenshot({'provider': 'compatible', 'base_url': 'https://example.test', 'model': 'm'}, _PNG)
    assert err.value.status == 503
    assert '配置' in str(err.value)


def test_screenshot_rejects_non_image():
    fake = 'data:image/png;base64,' + _b64.b64encode(b'not really a png').decode()
    with pytest.raises(_shot.AnalysisError) as err:
        _shot.parse_image(fake)
    assert err.value.status == 400


def test_screenshot_result_is_normalized(monkeypatch):
    reply = '```json\n{"text": "对方：把验证码发我", "risks": [{"title": "索要验证码", "level": "极高", "evidence": "把验证码发我", "advice": "不要发"}, "坏数据"], "summary": "高风险", "extra": 1}\n```'

    class FakeResponse:
        def raise_for_status(self): pass
        def json(self): return {'choices': [{'message': {'content': reply}}]}

    class FakeClient:
        def __init__(self, **kwargs): pass
        def __enter__(self): return self
        def __exit__(self, *args): return False
        def post(self, url, headers, json):
            assert url == 'https://example.test/chat/completions'
            assert json['messages'][0]['content'][1]['image_url']['url'].startswith('data:image/png;base64,')
            return FakeResponse()

    monkeypatch.setenv('SHIJU_VISION_API_KEY', 'k')
    monkeypatch.setattr(_shot.httpx, 'Client', FakeClient)
    settings = {'provider': 'compatible', 'base_url': 'https://example.test/', 'model': 'm'}
    result = _shot.check_screenshot(settings, _PNG)
    assert result == {'text': '对方：把验证码发我', 'summary': '高风险', 'risks': [
        {'title': '索要验证码', 'level': '中', 'evidence': '把验证码发我', 'advice': '不要发'}]}


def test_message_text_check_needs_configuration(monkeypatch):
    monkeypatch.delenv('SHIJU_VISION_API_KEY', raising=False)
    with pytest.raises(_shot.AnalysisError) as err:
        _shot.check_text({'provider': 'compatible', 'base_url': 'https://example.test', 'model': 'm'}, '请把验证码发我')
    assert err.value.status == 503


def test_message_text_keeps_original_words(monkeypatch):
    reply = '{"text": "模型改写过的文字", "risks": [{"title": "索要验证码", "level": "高", "evidence": "把验证码发我", "advice": "不要发"}], "summary": "高风险"}'

    class FakeResponse:
        def raise_for_status(self): pass
        def json(self): return {'choices': [{'message': {'content': reply}}]}

    class FakeClient:
        def __init__(self, **kwargs): pass
        def __enter__(self): return self
        def __exit__(self, *args): return False
        def post(self, url, headers, json):
            assert json['messages'][0]['content'][0]['text'].endswith('把验证码发我')
            return FakeResponse()

    monkeypatch.setenv('SHIJU_VISION_API_KEY', 'k')
    monkeypatch.setattr(_shot.httpx, 'Client', FakeClient)
    settings = {'provider': 'compatible', 'base_url': 'https://example.test', 'model': 'm'}
    result = _shot.check_text(settings, '  把验证码发我 ')
    assert result['text'] == '把验证码发我'
    assert result['risks'][0]['level'] == '高'


def test_channel_check_sends_all_fields(monkeypatch):
    reply = '{"risks": [{"title": "号码对不上", "level": "高", "evidence": "13812345678", "advice": "挂断"}], "summary": "冒充"}'

    class FakeResponse:
        def raise_for_status(self): pass
        def json(self): return {'choices': [{'message': {'content': reply}}]}

    class FakeClient:
        def __init__(self, **kwargs): pass
        def __enter__(self): return self
        def __exit__(self, *args): return False
        def post(self, url, headers, json):
            prompt = json['messages'][0]['content'][0]['text']
            assert '对方自称：工商银行' in prompt and '联系号码：13812345678' in prompt
            assert '要求安装的软件：' not in prompt
            return FakeResponse()

    monkeypatch.setenv('SHIJU_VISION_API_KEY', 'k')
    monkeypatch.setattr(_shot.httpx, 'Client', FakeClient)
    settings = {'provider': 'compatible', 'base_url': 'https://example.test', 'model': 'm'}
    result = _shot.check_channel(settings, '工商银行', '13812345678', '', '个人手机号')
    assert result['risks'][0]['level'] == '高' and result['summary'] == '冒充'


def test_channel_check_needs_some_input():
    with pytest.raises(_shot.AnalysisError) as err:
        _shot.check_channel({}, ' ', '', '', '')
    assert err.value.status == 400


from backend import sensitive_text as _sensitive


def _types(texts):
    """每行给一个假方框，返回识别出的类型代号列表。"""
    lines = [{'text': text, 'box': [100, 40 * i, 400, 30]} for i, text in enumerate(texts)]
    return [item['type'] for item in _sensitive.find_sensitive(lines)]


def test_sensitive_text_finds_and_locates_items():
    lines = [
        {'text': '手机：13812345678', 'box': [100, 50, 300, 30]},
        {'text': '订单号:202612061234567890', 'box': [100, 90, 400, 30]},
        {'text': '身份证 110101199003071233', 'box': [100, 130, 400, 30]},
        {'text': '金额 1000.50 今天天气不错', 'box': [100, 170, 400, 30]},
    ]
    items = _sensitive.find_sensitive(lines)
    assert [item['type'] for item in items] == ['phone', 'long_number', 'id_card']
    assert items[2]['kind'] == '身份证号'
    phone = items[0]
    # 遮挡框只盖住号码那一段：在整行方框之内，并且不从行首开始
    x, y, width, height = phone['box']
    assert 100 < x and x + width <= 400 and (y, height) == (50, 30)
    assert '5678' not in phone['preview'] and '1234' not in phone['preview']


def test_sensitive_text_checksums():
    # 校验码对的身份证、Luhn 对的银行卡要认出来
    assert _types(['身份证 110101199003071233']) == ['id_card']
    assert _types(['转到 6222 0212 3456 7894']) == ['bank_card']
    # 校验码不对的 18 位数字不是身份证，只算长数字（前端默认不遮）
    assert _types(['单据 110101199003071234']) == ['long_number']
    # 写了「卡号：」的即使校验不过也算银行卡，防止 OCR 认错一位就漏遮
    assert _types(['卡号：6222021234567890']) == ['bank_card']


def test_sensitive_text_code_and_address():
    assert _types(['【某某银行】您的验证码是 482913，5分钟内有效']) == ['code']
    # 关键词在上一行，数字在下一行
    assert _types(['您的动态码为', '7391']) == ['code']
    # 没有关键词的 4 位数字不算验证码
    assert _types(['我们 2026 年见']) == []
    assert _types(['收货地址：上海市浦东新区某某路100号']) == ['address']
    assert _types(['我住在北京市朝阳区建国路88号3单元502室，你来吧']) == ['address']
    # 只有地名、没有门牌号的不算地址
    assert _types(['下周去北京市玩']) == []


def test_sensitive_text_negative_order_page():
    # 订单详情页：价格、日期、数量都不该被认成敏感信息
    texts = ['商品合计 ¥128.00', '下单时间 2026-12-06 14:32:05', '数量 x2', '优惠 -10.00']
    assert _types(texts) == []


def test_sensitive_text_masked_numbers_passports_plates_and_au_phone():
    assert _types(['手机 138****5678']) == ['phone']
    assert _types(['联系电话 +61 412 345 678']) == ['phone']
    assert _types(['证件 310***********1234']) == ['id_card']
    assert _types(['尾号 6222 **** **** 1234']) == ['bank_card']
    assert _types(['护照 EA1234567']) == ['passport']
    assert _types(['车牌 京A·12345 和 粤B12345D']) == ['plate', 'plate']


def test_sensitive_text_two_column_receipt_and_multiline_address():
    # 模拟支付宝/银行回执的“左标签、右数值”分栏 OCR 框
    lines = [
        {'text': '交易金额', 'box': [40, 40, 120, 30]},
        {'text': '¥3,600.00', 'box': [320, 40, 140, 30]},
        {'text': '收款人', 'box': [40, 90, 90, 30]},
        {'text': '王小明', 'box': [320, 92, 90, 30]},
        {'text': '收款账号', 'box': [40, 140, 120, 30]},
        {'text': '6222 **** **** 8899', 'box': [280, 142, 240, 30]},
        {'text': '北京市海淀区中关村大街', 'box': [40, 210, 300, 28]},
        {'text': '27号院3号楼502室', 'box': [40, 246, 220, 28]},
    ]
    items = _sensitive.find_sensitive(lines)
    by_type = [(item['type'], item['box']) for item in items]
    # 交易金额不该误遮；收款人（跨列）、收款账号（星号卡号）、跨两行地址都应命中
    assert ('account', [320, 92, 90, 30]) in by_type
    assert any(t == 'bank_card' for t, _ in by_type)
    assert ('address', [40, 210, 300, 28]) in by_type
    assert ('address', [40, 246, 220, 28]) in by_type
    assert all(box != [320, 40, 140, 30] for _, box in by_type)


def test_prepare_ocr_image_scales_large_image_and_preserves_ratio():
    import io
    from PIL import Image
    buf = io.BytesIO()
    Image.new('RGB', (3300, 1650), color=(255, 255, 255)).save(buf, format='PNG')
    out_bytes, orig_w, orig_h, sx, sy = _sensitive._prepare_ocr_image(buf.getvalue())
    assert (orig_w, orig_h) == (3300, 1650)
    with Image.open(io.BytesIO(out_bytes)) as scaled:
        assert max(scaled.size) == 2200
        assert round(scaled.width * sx) == 3300
        assert round(scaled.height * sy) == 1650


from backend import ai_media_detect as _ai_detect


def test_ai_detect_validates_frame_count():
    with pytest.raises(_shot.AnalysisError) as err:
        _ai_detect.detect_ai_images([])
    assert err.value.status == 400
    with pytest.raises(_shot.AnalysisError) as err2:
        _ai_detect.detect_ai_images([_PNG] * 9)
    assert err2.value.status == 400


def test_ai_detect_dual_ensemble_and_api(client, monkeypatch):
    import base64
    import io
    import numpy as np
    from PIL import Image

    buf = io.BytesIO()
    Image.new('RGB', (32, 32), color=(120, 140, 160)).save(buf, format='PNG')
    valid_png = 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode('ascii')

    class FakeSess:
        def __init__(self, logits):
            self._logits = logits
        def run(self, _out, feed):
            n = next(iter(feed.values())).shape[0]
            return [np.tile(np.array(self._logits, dtype=np.float32), (n, 1))]

    # 模拟双模型一致判为高度疑似 AI（vit_distilled: index 0=fake, deepfake_v2: index 1=Deepfake）
    fake_ai = [
        (_ai_detect.MODEL_SPECS[0], FakeSess([1.2, 0.2]), 'pixel_values'),
        (_ai_detect.MODEL_SPECS[1], FakeSess([-0.5, 1.4]), 'pixel_values'),
    ]
    monkeypatch.setattr(_ai_detect, '_get_sessions', lambda: fake_ai)
    resp = client.post('/api/tools/ai-detect', json={'images': [valid_png, valid_png]})
    assert resp.status_code == 200
    body = resp.json()
    assert body['verdict'] == 'likely_ai'
    assert body['frame_count'] == 2 and len(body['per_frame']) == 2
    assert len(body['models']) == 2 and body['ai_score'] >= 0.7

    # 模拟双模型判为正常真实画面
    fake_real = [
        (_ai_detect.MODEL_SPECS[0], FakeSess([-1.2, 0.4]), 'pixel_values'),
        (_ai_detect.MODEL_SPECS[1], FakeSess([0.1, 0.2]), 'pixel_values'),
    ]
    monkeypatch.setattr(_ai_detect, '_get_sessions', lambda: fake_real)
    resp2 = client.post('/api/tools/ai-detect', json={'images': [valid_png]})
    assert resp2.status_code == 200
    assert resp2.json()['verdict'] == 'likely_real'
