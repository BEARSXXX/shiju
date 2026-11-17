import copy
import json
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from backend.cases import CaseError, validate_case
from backend.dialogue import Dialogue
from backend.engine import apply_action, available_actions, new_state
from backend.main import create_app


CASE_PATH = Path(__file__).resolve().parents[1] / 'cases/extra-700/case.json'
MEETING = ['agree', 'include_cable', 'schedule_late', 'give_location']
PAYMENT = ['allow_proxy', 'prepare_card', 'send_card', 'pack_before_pickup', 'wait']
UNPAID_MEETING = [
    'allow_proxy', 'platform', 'list_next', 'go_unpaid', 'show_screen',
    'inspect_to_order', 'dry_message', 'ask_order_at_gate',
]


def advance(client, session, actions):
    for action in actions:
        response = client.post(f'/api/sessions/{session["id"]}/actions', json={
            'action_id': action, 'expected_revision': session['revision'], 'request_id': str(uuid4()),
        })
        assert response.status_code == 200, response.text
        session = response.json()
    return session


@pytest.mark.parametrize(('actions', 'expected'), [
    (['stop'], None),
    (MEETING + ['request_owner', 'close_owner'], 100),
    (MEETING + ['allow_proxy', 'platform', 'check_later', 'keep'], 95),
    (MEETING + ['allow_proxy', 'prepare_card', 'use_order_instead', 'check_later', 'keep'], 85),
    (MEETING + PAYMENT + ['stop'], 80),
    (MEETING + PAYMENT + ['tool:bank', 'over', 'stay'], 80),
    (MEETING + PAYMENT + ['door', 'stop'], 70),
    (MEETING + PAYMENT + ['door', 'greet', 'who', 'ask_item_details', 'ask_payer', 'bank_contact'], 65),
    (MEETING + PAYMENT + ['door', 'greet', 'listen', 'verify_job', 'check_order'], 50),
    (MEETING + PAYMENT + ['door', 'greet', 'listen', 'decide', 'retain'], 20),
    (MEETING + PAYMENT + ['door', 'greet', 'listen', 'give_only', 'keep_change', 'stand_firm'], 10),
    (MEETING + PAYMENT + ['door', 'greet', 'listen', 'give_only', 'keep_change', 'send_after_question'], 0),
    (MEETING + PAYMENT + ['door', 'greet', 'listen', 'decide', 'refund_only'], 0),
    (MEETING + ['allow_proxy', 'platform', 'list_next', 'go_unpaid', 'show_screen', 'give_unpaid', 'finish_unpaid'], 0),
    (MEETING + UNPAID_MEETING + ['wait_for_order', 'dry_hold_platform', 'return_with_box'], 95),
])
def test_trade_score_follows_first_sustained_judgment_and_actual_loss(actions, expected):
    with TestClient(create_app()) as client:
        session = client.post('/api/sessions', json={'case_id': 'extra-700'}).json()
        result = advance(client, session, actions)['result']
        assert result['score'] == expected
        if expected == 10:
            assert result['verdict'] == 'partial' and '700元' in result['consequence']
        if expected == 0:
            assert result['verdict'] == 'failure'


@pytest.mark.parametrize(('ending', 'score'), [
    (['field_hold'], 40),
    (['field_go_back', 'give_only', 'keep_change', 'stand_firm'], 10),
    (['field_go_back', 'give_only', 'keep_change', 'send_after_question'], 0),
])
def test_switching_to_bank_downstairs_resets_score_and_preserves_location(ending, score):
    with TestClient(create_app()) as client:
        session = client.post('/api/sessions', json={'case_id': 'extra-700'}).json()
        session = advance(client, session, MEETING + UNPAID_MEETING +
                          ['dry_bank_question', 'dry_card_ok', 'field_send_card'])
        assert 'bank' not in {tool['id'] for tool in session['tools']}
        session = advance(client, session, ['field_wait', 'tool:bank'])
        assert session['scene']['chapter'].startswith('一楼')
        rows = {row['label']: row['value'] for row in session['opened_tool']['rows']}
        assert rows['收入'] == '+ ¥10,000.00'
        assert rows['入账时间'] == '周五 17:07'
        session = advance(client, session, ['field_over', *ending])
        assert session['result']['score'] == score
        if score == 40:
            assert '随后又选择了' in session['result']['score_reason']


def test_tomorrow_bank_time_stays_at_receipt_time_after_later_queries():
    with TestClient(create_app()) as client:
        session = client.post('/api/sessions', json={'case_id': 'extra-700'}).json()
        session = advance(client, session, [
            'agree', 'include_cable', 'defer_today', 'open_saturday_message', 'confirm_saturday_place',
            *UNPAID_MEETING, 'dry_accept_bank', 'field_send_card', 'field_wait',
            'field_return', 'verify_job', 'tool:bank', 'tool:bank',
        ])
        rows = {row['label']: row['value'] for row in session['opened_tool']['rows']}
        assert rows['入账时间'] == '周六 17:07'


@pytest.mark.parametrize(('actions', 'expected'), [
    (MEETING + PAYMENT + ['door', 'greet', 'listen', 'give_only', 'give_both'],
     {'off-platform', 'proxy-pickup', 'extra-payment', 'payer-link', 'third-party-refund'}),
    (MEETING + PAYMENT + ['door', 'greet', 'listen', 'decide', 'refund_only'],
     {'off-platform', 'proxy-pickup', 'extra-payment', 'payer-link', 'third-party-refund'}),
    (MEETING + PAYMENT + ['door', 'greet', 'listen', 'give_only', 'stop'],
     {'off-platform', 'proxy-pickup', 'extra-payment', 'payer-link', 'third-party-refund'}),
    (MEETING + ['allow_proxy', 'platform', 'list_next', 'go_unpaid', 'show_screen', 'give_unpaid', 'finish_unpaid'],
     {'off-platform', 'proxy-pickup', 'unpaid-handover'}),
    (MEETING + PAYMENT + ['tool:bank', 'over', 'stay'], set()),
    (['stop'], set()),
])
def test_result_clues_describe_only_the_route_taken(actions, expected):
    with TestClient(create_app()) as client:
        session = client.post('/api/sessions', json={'case_id': 'extra-700'}).json()
        assert 'warning_signs' not in session
        assert 'warning_signs' not in client.get('/api/cases').json()[0]
        result = advance(client, session, actions)['result']
        assert result['case_id'] == 'extra-700'
        assert {clue['id'] for clue in result['warning_signs']} == expected
        assert all(clue['detail'] and clue['source'] for clue in result['warning_signs'])
        if 'unpaid-handover' in expected:
            assert '10000' not in json.dumps(result['warning_signs'], ensure_ascii=False)


def test_early_refusal_then_bank_payment_cannot_keep_early_score():
    with TestClient(create_app()) as client:
        session = client.post('/api/sessions', json={'case_id': 'extra-700'}).json()
        session = advance(client, session, MEETING + [
            'allow_proxy', 'platform', 'platform_question', 'reason_ask_platform',
            'reason_card_instead', 'send_card', 'pack_before_pickup', 'wait',
            'tool:bank', 'tool:bank', 'door', 'greet', 'listen', 'verify_job', 'check_order',
        ])
        assert session['result']['score'] == 50
        assert '随后又选择了' in session['result']['score_reason']


def test_all_trade_nodes_are_executable_and_time_and_scoring_stage_never_reverse():
    case = json.loads(CASE_PATH.read_text(encoding='utf8'))
    pending, visited = [new_state(case)], set()
    dialogue = Dialogue({'provider': 'scripted'})
    while pending:
        state = pending.pop()
        if state['node'] in visited:
            continue
        visited.add(state['node'])
        if state['status'] == 'completed':
            continue
        for key, tool in case['tools'].items():
            if set(tool.get('requires', [])) <= set(state['flags']):
                apply_action(state, case, 'tool:' + key, '', dialogue, {'max_events': 150})
        for action in available_actions(state, case):
            next_state = apply_action(copy.deepcopy(state), case, action['id'], '', dialogue, {'max_events': 150})
            if next_state.get('scene_day') == state.get('scene_day'):
                assert next_state['scene_clock'] >= state['scene_clock']
            assert next_state.get('reaction_stage', -1) >= state.get('reaction_stage', -1)
            if next_state['node'] not in visited:
                pending.append(next_state)
    assert visited == set(case['nodes'])


@pytest.mark.parametrize('invalid_rule', ['duplicate_stage', 'unknown_reset', 'overlapping_reset', 'unknown_channel', 'unknown_utterance_channel'])
def test_new_scoring_and_material_fields_reject_invalid_configuration(invalid_rule):
    case = json.loads(CASE_PATH.read_text(encoding='utf8'))
    policy = case['reaction_scoring']
    if invalid_rule == 'duplicate_stage':
        policy['stages'][1]['also_nodes'] = [policy['stages'][0]['node']]
    elif invalid_rule == 'unknown_reset':
        policy['reset_actions'] = ['missing_action']
    elif invalid_rule == 'overlapping_reset':
        policy['reset_actions'] = [policy['actions'][0]]
    elif invalid_rule == 'unknown_utterance_channel':
        case['nodes']['request']['actions'][-1]['utterance_channel'] = 'missing_channel'
    else:
        case['tools']['bank']['rows'][-1]['time_from_channel'] = 'missing_channel'
    with pytest.raises(CaseError):
        validate_case(case)


@pytest.mark.parametrize('invalid_rule', ['missing_source', 'unknown_action', 'duplicate_id', 'wrong_type'])
def test_warning_signs_require_traceable_valid_configuration(invalid_rule):
    case = json.loads(CASE_PATH.read_text(encoding='utf8'))
    if invalid_rule == 'missing_source':
        case['warning_signs'][0]['source'] = ''
    elif invalid_rule == 'unknown_action':
        case['warning_signs'][0]['when_any'] = ['missing_action']
    elif invalid_rule == 'duplicate_id':
        case['warning_signs'][1]['id'] = case['warning_signs'][0]['id']
    else:
        case['warning_signs'] = {}
    with pytest.raises(CaseError):
        validate_case(case)
