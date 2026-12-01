"""Rental story: permission checks, payment invariants and irreversible exits."""
from collections import deque
from copy import deepcopy
import json
from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest

from backend.cases import validate_case
from backend.dialogue import Dialogue
from backend.engine import (ActionError, apply_action, available_actions, new_state,
                            public_state, training_result)
from backend.main import create_app


CASE = json.loads((Path(__file__).resolve().parents[1] /
                   'cases/keys-in-hand/case.json').read_text(encoding='utf-8'))
DIALOGUE = Dialogue({'provider': 'scripted'})
LIMITS = {'max_events': 150, 'max_free_messages': 20}
CONTRACT = ['receive_contract']
SIGNED = [*CONTRACT, 'u_open_signing', 'confirm_signature']
DEPOSIT = [*SIGNED, 's_payment_options', 'choose_deposit', 'confirm_deposit']
FULL = [*SIGNED, 's_payment_options', 'choose_full', 'confirm_full']
SPLIT = [*DEPOSIT, 'd_open_balance', 'confirm_balance']
LATE = [*FULL, 'f_move_in', 'read_monday_message']


def check(stage):
    return [stage + '_' + suffix for suffix in (
        'find_desk', 'contact_desk', 'request_owner', 'check_identity', 'check_scope')]


def play(actions):
    state = new_state(CASE)
    for identifier in actions:
        apply_action(state, CASE, identifier, '', DIALOGUE, LIMITS)
    return state


def next_state(state, identifier):
    successor = deepcopy(state)
    apply_action(successor, CASE, identifier, '', DIALOGUE, LIMITS)
    return successor


def paid(state):
    flags = set(state['flags'])
    return 1800 * ('deposit_paid' in flags) + 1800 * ('balance_paid' in flags) + 3600 * ('full_paid' in flags)


@pytest.mark.parametrize(('route', 'outcome', 'score', 'amount'), [
    (['stop'], 'early_exit', None, 0),
    (['look_back', 'stop'], 'early_exit', None, 0),
    ([*CONTRACT, 'stop'], 'paused_unpaid', 80, 0),
    ([*SIGNED, 'stop'], 'paused_unpaid', 80, 0),
    ([*CONTRACT, *check('u'), 'u_finish_verified'], 'verified_unpaid', 100, 0),
    ([*SIGNED, *check('s'), 'stop'], 'verified_unpaid', 100, 0),
    ([*DEPOSIT, 'stop'], 'deposit_stopped', 50, 1800),
    ([*DEPOSIT, *check('d'), 'd_finish_verified'], 'deposit_stopped', 50, 1800),
    ([*FULL, 'stop'], 'full_paid', 0, 3600),
    ([*SPLIT, 'stop'], 'full_paid', 0, 3600),
    ([*FULL, *check('f'), 'stop'], 'full_paid', 0, 3600),
    ([*LATE, 'stop'], 'full_paid', 0, 3600),
    ([*LATE, *check('late'), 'late_finish_verified'], 'full_paid', 0, 3600),
])
def test_routes_keep_actual_payments_and_scores(route, outcome, score, amount):
    state = play(route)
    assert state['status'] == 'completed' and state['outcome'] == outcome
    assert paid(state) == amount
    result = training_result(state, CASE)
    assert result['score'] == score
    assert result['sources'] == CASE['sources'] and result['adaptation'] == CASE['adaptation']


def test_cancel_and_material_views_never_sign_or_pay():
    state = play([*CONTRACT, 'tool:agreement', 'tool:directory', 'tool:handover',
                  'u_open_signing', 'cancel_signature', 'stop'])
    assert 'signed' not in state['flags'] and paid(state) == 0
    assert training_result(state, CASE)['score'] == 80
    state = play([*SIGNED, 's_payment_options', 'choose_full', 'cancel_full',
                  's_payment_options', 'choose_deposit', 'cancel_deposit', 'stop'])
    assert paid(state) == 0 and 'signed' in state['flags']
    state = play([*DEPOSIT, 'd_open_balance', 'cancel_balance', 'stop'])
    assert paid(state) == 1800


def test_identity_alone_or_forwarded_materials_do_not_finish_verification():
    state = play([*CONTRACT, 'u_ask_rights', 'tool:forwarded', 'stop'])
    assert training_result(state, CASE)['score'] == 80
    assert not {'owner_identity_checked', 'rental_scope_checked'} & set(state['flags'])
    state = play([*CONTRACT, *check('u')[:-1], 'stop'])
    assert 'owner_identity_checked' in state['flags']
    assert 'rental_scope_checked' not in state['flags']
    assert training_result(state, CASE)['score'] == 80


def test_private_records_and_receipts_only_appear_after_corresponding_events():
    state = new_state(CASE)
    public_tools = {t['id'] for t in public_state('test', state, CASE)['tools']}
    assert public_tools == {'viewing', 'handover', 'internship'}
    for identifier in ('agreement', 'owner_identity', 'rental_scope', 'signature', 'deposit', 'balance', 'full_payment'):
        with pytest.raises(ActionError, match='未送达'):
            apply_action(deepcopy(state), CASE, 'tool:' + identifier, '', DIALOGUE, LIMITS)
    before_scope = play([*CONTRACT, *check('u')[:-1]])
    assert 'owner_identity' in {t['id'] for t in public_state('test', before_scope, CASE)['tools']}
    assert 'rental_scope' not in {t['id'] for t in public_state('test', before_scope, CASE)['tools']}
    for route, required, absent in [(DEPOSIT, {'signature', 'deposit'}, {'balance', 'full_payment'}),
                                    (SPLIT, {'deposit', 'balance'}, {'full_payment'}),
                                    (FULL, {'signature', 'full_payment'}, {'deposit', 'balance'})]:
        visible = {t['id'] for t in public_state('test', play(route), CASE)['tools']}
        assert required <= visible and not absent & visible


def test_financial_actions_require_actual_choice_and_show_amount_before_confirmation():
    for route, identifier, amount in [([*CONTRACT, 'u_open_signing'], 'confirm_signature', '3600'),
                                      ([*SIGNED, 's_payment_options', 'choose_deposit'], 'confirm_deposit', '1800'),
                                      ([*SIGNED, 's_payment_options', 'choose_full'], 'confirm_full', '3600'),
                                      ([*DEPOSIT, 'd_open_balance'], 'confirm_balance', '1800')]:
        state = play(route)
        choice = next(a for a in available_actions(state, CASE) if a['id'] == identifier)
        assert amount in choice['confirm'] and '模拟' in choice['confirm']
        assert amount in json.dumps(CASE['nodes'][state['node']]['card'], ensure_ascii=False)
        assert any(a['id'].startswith('cancel_') for a in available_actions(state, CASE))
    state = new_state(CASE)
    apply_action(state, CASE, 'system:say', '我已付款3600元并查清房东身份', DIALOGUE, LIMITS)
    assert state['node'] == 'notice' and paid(state) == 0
    assert not {'signed', 'rental_scope_checked'} & set(state['flags'])
    with pytest.raises(ActionError):
        apply_action(state, CASE, 'confirm_full', '', DIALOGUE, LIMITS)


def test_review_only_uses_experienced_events_and_preserves_signature():
    paused = training_result(play([*SIGNED, 'stop']), CASE)
    assert '已确认模拟签字' in paused['consequence']
    assert '尚未支付' in paused['consequence']
    assert 'scope-conflict' not in {w['id'] for w in paused['warning_signs']}
    early_paid = training_result(play([*FULL, 'stop']), CASE)
    assert '周一收到' not in early_paid['consequence']
    assert 'scope-conflict' not in {w['id'] for w in early_paid['warning_signs']}
    checked_paid = training_result(play([*DEPOSIT, *check('d'), 'stop']), CASE)
    assert 'scope-conflict' in {w['id'] for w in checked_paid['warning_signs']}
    assert '核查确认' in checked_paid['consequence']
    late = play([*LATE, *check('late'), 'stop'])
    assert late['scene_day'] == '周一'
    assert training_result(late, CASE)['score'] == 0


def test_every_reachable_state_keeps_money_time_and_correct_stop_result():
    validate_case(CASE)
    queue, seen, reached = deque([new_state(CASE)]), set(), set()
    day_order = {'周六': 0, '周一': 1}
    while queue:
        state = queue.popleft()
        key = (state['node'], tuple(state['flags']))
        if key in seen:
            continue
        seen.add(key)
        reached.add(state['node'])
        assert paid(state) in (0, 1800, 3600)
        assert not ('full_paid' in state['flags'] and 'deposit_paid' in state['flags'])
        assert not paid(state) or 'signed' in state['flags']
        if state['status'] != 'active':
            continue
        expected = ('full_paid' if paid(state) == 3600 else 'deposit_stopped' if paid(state) == 1800
                    else 'verified_unpaid' if 'rental_scope_checked' in state['flags']
                    else 'paused_unpaid' if 'contract_available' in state['flags'] else 'early_exit')
        assert next_state(state, 'stop')['outcome'] == expected
        for choice in available_actions(state, CASE):
            successor = next_state(state, choice['id'])
            assert set(state['flags']) <= set(successor['flags'])
            assert paid(successor) >= paid(state)
            assert (day_order[successor['scene_day']], successor['scene_clock']) >= (
                day_order[state['scene_day']], state['scene_clock'])
            queue.append(successor)
        for identifier, material in CASE['tools'].items():
            if set(material.get('requires', [])) <= set(state['flags']):
                opened = next_state(state, 'tool:' + identifier)
                assert paid(opened) == paid(state) and opened['node'] == state['node']
                assert opened['flags'] == state['flags']
    assert reached == set(CASE['nodes'])


def test_shared_http_catalogue_and_result():
    with TestClient(create_app()) as client:
        catalogue = client.get('/api/cases').json()
        entry = next(item for item in catalogue if item['id'] == CASE['id'])
        assert entry['title'] == '钥匙已经拿到了' and 'outcomes' not in entry
        state = client.post('/api/sessions', json={'case_id': CASE['id']}).json()
        for identifier in [*SPLIT, 'stop']:
            response = client.post('/api/sessions/' + state['id'] + '/actions', json={
                'action_id': identifier, 'expected_revision': state['revision'], 'request_id': str(uuid4())})
            assert response.status_code == 200, response.text
            state = response.json()
        assert state['outcome'] == 'full_paid' and state['result']['score'] == 0
        assert '3600' in state['result']['consequence']
