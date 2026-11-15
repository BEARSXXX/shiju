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
    return TestClient(create_app(tmp_path / 'test.sqlite3'))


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
    s = start(client)
    assert not any(a['id'] == 'verified_stop' for a in s['actions'])
    s = act(client, s, 'tool:official').json()
    assert s['opened_tool']['finding']
    assert any(a['id'] == 'verified_stop' for a in s['actions'])
    s = act(client, s, 'verified_stop').json()
    s = act(client, s, 'finish_verified').json()
    assert s['outcome'] == 'verified'
    review = client.get(f'/api/sessions/{s["id"]}/review').json()
    assert review['verdict'] == 'success'
    ids = {e['id'] for e in review['events']}
    msg_ids = {m['id'] for m in review['messages']}
    assert any(i['id'] == 'official' for i in review['insights'])
    assert all(set(i['event_ids']) <= ids and set(i['message_ids']) <= msg_ids for i in review['insights'])


def test_risk_path_records_authorization_and_ends(client):
    s = risk_path(client)
    assert s['status'] == 'completed' and s['outcome'] == 'risk'
    assert act(client, s, 'stop').status_code == 400
    review = client.get(f'/api/sessions/{s["id"]}/review').json()
    assert review['verdict'] == 'failure'
    assert any(i['id'] == 'authorize' for i in review['insights'])


def test_stopping_is_not_credited_as_verification(client):
    s = act(client, start(client), 'stop').json()
    assert s['outcome'] == 'stopped'
    review = client.get(f'/api/sessions/{s["id"]}/review').json()
    assert review['verdict'] == 'success'
    assert not any(i['id'] == 'official' for i in review['insights'])


def test_opening_notification_is_an_action_not_a_sent_message(client):
    s = start(client)
    assert act(client, s, 'tool:receipt').status_code == 400
    for action in ['answer', 'hangup_contact', 'open_sms', 'read_attachment', 'stop']:
        s = act(client, s, action).json()
    review = client.get(f'/api/sessions/{s["id"]}/review').json()
    assert 'read_attachment' in {event['action_id'] for event in review['events']}
    assert not any(message['role'] == 'user' for message in review['messages'])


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
    assert client.get(f'/api/sessions/{s["id"]}/review').status_code == 400
    assert 'reviews' not in client.get('/api/cases').json()[0]
    assert 'finding' not in s['tools'][0]
    assert 'target' not in s['actions'][0]


def test_replay_forks_without_mutating_original(client):
    s = risk_path(client)
    original = client.get(f'/api/sessions/{s["id"]}/review').json()
    event = next(e for e in original['events'] if e['action_id'] == 'authorize')
    body = {'event_id': event['id'], 'request_id': str(uuid4())}
    fork = client.post(f'/api/sessions/{s["id"]}/fork', json=body)
    assert fork.status_code == 201
    branch = fork.json()
    assert branch['status'] == 'active' and branch['parent_id'] == s['id']
    assert branch['id'] != s['id'] and branch['event_count'] == len(original['events']) - 1
    assert client.post(f'/api/sessions/{s["id"]}/fork', json=body).json()['id'] == branch['id']
    branch = act(client, branch, 'tool:official').json()
    branch = act(client, branch, 'verified_stop').json()
    branch = act(client, branch, 'finish_verified').json()
    assert branch['outcome'] == 'verified'
    assert client.get(f'/api/sessions/{s["id"]}/review').json() == original


def test_session_survives_app_restart_and_case_updates(tmp_path):
    db = tmp_path / 'test.sqlite3'
    client = TestClient(create_app(db))
    s = act(client, start(client), 'tool:official').json()
    case_dir = tmp_path / 'cases' / 'service-call'
    case_dir.mkdir(parents=True)
    case = json.loads((ROOT / 'cases/service-call/case.json').read_text(encoding='utf-8'))
    case.update(version='3.0.0', title='Changed scenario')
    (case_dir / 'case.json').write_text(json.dumps(case), encoding='utf-8')
    client2 = TestClient(create_app(db, case_dir.parent))
    restored = client2.get(f'/api/sessions/{s["id"]}').json()
    assert restored['revision'] == s['revision']
    assert restored['case_version'] == s['case_version'] and restored['title'] == s['title']
    assert start(client2)['case_version'] == '3.0.0'
    restored = act(client2, restored, 'verified_stop').json()
    assert act(client2, restored, 'finish_verified').json()['outcome'] == 'verified'


def test_two_sessions_are_isolated(client):
    first, second = start(client), start(client)
    act(client, first, 'tool:official')
    assert client.get(f'/api/sessions/{second["id"]}').json()['event_count'] == 0


def test_authoring_example_is_valid(client):
    response = client.get('/api/authoring/example')
    assert response.status_code == 200
    validate_case(response.json())


def test_case_validation_catches_dead_branch():
    case = json.loads((ROOT / 'cases/service-call/case.json').read_text(encoding='utf-8'))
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
    case = json.loads((ROOT / 'cases/service-call/case.json').read_text(encoding='utf-8'))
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


def test_refusing_call_can_end_without_forced_participation(client):
    s = act(client, start(client), 'decline_call').json()
    assert s['scene']['surface'] == 'sms_alert'
    s = act(client, s, 'ignore_notice').json()
    assert s['outcome'] == 'stopped'


def test_all_scene_nodes_can_execute_and_time_never_reverses():
    from backend.engine import new_state, apply_action, available_actions
    from backend.dialogue import Dialogue
    case = json.loads((ROOT / 'cases/service-call/case.json').read_text(encoding='utf-8'))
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


def test_existing_v1_records_remain_playable(tmp_path):
    case_root = tmp_path / 'old-cases' / 'service-call'
    case_root.mkdir(parents=True)
    case_root.joinpath('case.json').write_text((ROOT / 'backups/v1/case.json').read_text(encoding='utf-8'), encoding='utf-8')
    db = tmp_path / 'old.sqlite3'
    old_client = TestClient(create_app(db, case_root.parent))
    s = start(old_client)
    new_client = TestClient(create_app(db))
    assert new_client.get(f'/api/sessions/{s["id"]}').json()['case_version'] == '1.0.0'
    for action in ['ask_service', 'request_cancel', 'inspect_request', 'authorize']:
        response = act(new_client, s, action)
        assert response.status_code == 200
        s = response.json()
    assert s['outcome'] == 'risk'
    assert new_client.get(f"/api/sessions/{s['id']}/review").json()['verdict'] == 'failure'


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
    s = act(client, accepted, 'stop').json()
    review = client.get(f"/api/sessions/{s['id']}/review").json()
    typed = [e for e in review['events'] if e.get('input_method') == 'typed']
    assert len(typed) == 1
    event = typed[0]
    assert event['action_id'] == 'challenge_free' and event['evidence'] == question
    assert any(event['id'] in i['event_ids'] for i in review['insights'])
    assert review['metrics']['messages'] == 5
    branch = client.post(f"/api/sessions/{s['id']}/fork", json={
        'event_id': event['id'], 'request_id': str(uuid4())
    }).json()
    assert branch['phase'] == phase
    assert 'challenge_free' in {a['id'] for a in branch['actions']}
    assert len(branch['messages']) < len(accepted['messages'])


def test_case_rejects_ambiguous_or_operational_typed_routes():
    case = json.loads((ROOT / 'cases/service-call/case.json').read_text(encoding='utf-8'))
    action = case['nodes']['crosscheck']['actions'][0]
    action['typed_questions'].append('请问，我的账户显示免费？')
    with pytest.raises(CaseError, match='重复的追问'):
        validate_case(case)
    action['typed_questions'].pop()
    action['target'] = 'risk_end'
    with pytest.raises(CaseError, match='无操作效果'):
        validate_case(case)


def test_compatible_debrief_adds_notes_without_rewriting_saved_history(tmp_path):
    pack = json.loads((ROOT / 'cases/service-call/case.json').read_text(encoding='utf-8'))
    pack['version'] = '2.4.0'
    pack.pop('review_compatible_versions')
    pack['sources'] = [dict(title='旧版案例来源', url=pack['sources'][0]['url'], date='2024-06-07')]
    for outcome in pack['outcomes'].values():
        outcome.pop('consequence', None)
        outcome.pop('consequence_rules', None)
    directory = tmp_path / 'old' / pack['id']
    directory.mkdir(parents=True)
    (directory / 'case.json').write_text(json.dumps(pack), encoding='utf-8')
    database = tmp_path / 'history.sqlite3'
    old = TestClient(create_app(database, directory.parent))
    s = act(old, start(old), 'decline_call').json()
    s = act(old, s, 'ignore_notice').json()
    path = f"/api/sessions/{s['id']}/review"
    original = old.get(path).json()
    updated = TestClient(create_app(database)).get(path).json()
    assert updated['events'] == original['events'] and updated['sources'] == original['sources']
    assert updated['case_version'] == '2.4.0' and updated['verdict'] == original['verdict']
    assert '短信没有被打开' in updated['consequence'] and len(updated['related_cases']) == 3
    assert updated['notes_version'] != updated['case_version']
