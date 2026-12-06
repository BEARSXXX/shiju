"""A normal refund: verify specific facts, receive once, report neutral results."""
from collections import deque
from copy import deepcopy
import json
from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest

from backend.cases import CaseError, validate_case
from backend.dialogue import Dialogue
from backend.engine import (ActionError, apply_action, available_actions, new_state,
                            public_state, training_result)
from backend.main import create_app

CASE = json.loads((Path(__file__).resolve().parents[1] /
                   'cases/order-from-last-year/case.json').read_text(encoding='utf-8'))
DIALOGUE = Dialogue({'provider': 'scripted'})
LIMITS = {'max_events': 150, 'max_free_messages': 20}
EXPLAIN = ['ask_order']
BATCH = [*EXPLAIN, 'find_store', 'contact_store', 'check_batch']
VERIFIED = [*BATCH, 'check_order']
ONLINE = [*VERIFIED, 'choose_online', 'confirm_online']
BOOKED = [*VERIFIED, 'choose_onsite']
ONSITE = [*BOOKED, 'go_to_store', 'open_onsite_confirmation', 'confirm_onsite']
UNCHECKED = [*EXPLAIN, 'open_unchecked', 'confirm_unchecked']


def play(route):
    state = new_state(CASE)
    for identifier in route:
        apply_action(state, CASE, identifier, '', DIALOGUE, LIMITS)
    return state


def next_state(state, identifier):
    successor = deepcopy(state)
    apply_action(successor, CASE, identifier, '', DIALOGUE, LIMITS)
    return successor


@pytest.mark.parametrize(('route', 'outcome', 'score', 'received'), [
    (['stop'], 'early_exit', None, False),
    (['look_old_order', 'stop'], 'early_exit', None, False),
    ([*EXPLAIN, 'stop'], 'paused_unverified', 80, False),
    ([*BATCH, 'stop'], 'paused_unverified', 80, False),
    ([*BATCH, 'batch_return', 'stop'], 'paused_unverified', 80, False),
    ([*VERIFIED, 'stop'], 'verified_pending', 90, False),
    ([*BOOKED, 'stop'], 'verified_pending', 90, False),
    ([*BOOKED, 'go_to_store', 'stop'], 'verified_pending', 90, False),
    ([*ONLINE, 'stop'], 'completed_verified', 100, True),
    ([*ONLINE, 'online_finish'], 'completed_verified', 100, True),
    ([*ONSITE, 'stop'], 'completed_verified', 100, True),
    ([*ONSITE, 'onsite_finish'], 'completed_verified', 100, True),
    ([*UNCHECKED, 'stop'], 'completed_unverified', 70, True),
    ([*UNCHECKED, 'unchecked_finish'], 'completed_unverified', 70, True),
])
def test_routes_report_real_receipt_and_neutral_result(route, outcome, score, received):
    state = play(route)
    assert state['outcome'] == outcome
    assert ('refund_received' in state['flags']) == received
    result = training_result(state, CASE)
    assert result['score'] == score and result['verdict'] != 'failure'
    assert result['warning_signs'] == []
    assert result['presentation']['source_title'] == '事件来源'
    assert result['presentation']['status_label'] == CASE['outcomes'][outcome]['result_label']
    assert result['sources'] == CASE['sources']
    for text in ('防骗成功', '部分止损', '防骗失败', '已触发受骗结局'):
        assert text not in json.dumps(result, ensure_ascii=False)


def test_cancel_read_and_booking_never_credit_refund():
    for route, expected in [
        ([*EXPLAIN, 'tool:difference', 'open_unchecked', 'cancel_unchecked', 'stop'], 80),
        ([*VERIFIED, 'choose_online', 'cancel_online', 'stop'], 90),
        ([*BOOKED, 'tool:appointment', 'stop'], 90),
        ([*BOOKED, 'go_to_store', 'open_onsite_confirmation', 'cancel_onsite', 'stop'], 90),
    ]:
        state = play(route)
        assert 'refund_received' not in state['flags']
        assert training_result(state, CASE)['score'] == expected
    switched = play([*BOOKED, 'appointment_return', 'choose_online', 'confirm_online', 'stop'])
    result = training_result(switched, CASE)
    assert result['score'] == 100 and '线上领取' in result['consequence']
    assert '到店核对并确认领取' not in result['consequence']


def test_batch_alone_or_self_supplied_details_are_not_specific_verification():
    for route in [EXPLAIN, BATCH, [*EXPLAIN, 'tool:difference', 'tool:member']]:
        state = play(route)
        assert 'order_verified' not in state['flags']
        with pytest.raises(ActionError):
            apply_action(state, CASE, 'confirm_online', '', DIALOGUE, LIMITS)
    result = training_result(play([*BATCH, 'batch_return', 'open_unchecked', 'confirm_unchecked', 'stop']), CASE)
    assert result['score'] == 70
    assert 'specific-check' not in {p['id'] for p in result['review_points']}


def test_receipt_workorder_and_booking_records_follow_actual_events():
    initial = new_state(CASE)
    assert {t['id'] for t in public_state('test', initial, CASE)['tools']} == {'old_receipt', 'old_payment', 'member'}
    for identifier in ('difference', 'batch', 'workorder', 'appointment', 'refund_receipt'):
        with pytest.raises(ActionError, match='未送达'):
            apply_action(deepcopy(initial), CASE, 'tool:' + identifier, '', DIALOGUE, LIMITS)
    for route, expected, absent in [(BATCH, {'batch'}, {'workorder', 'refund_receipt'}),
                                    (VERIFIED, {'workorder'}, {'appointment', 'refund_receipt'}),
                                    (BOOKED, {'workorder', 'appointment'}, {'refund_receipt'}),
                                    (UNCHECKED, {'refund_receipt'}, {'workorder'}),
                                    (ONLINE, {'workorder', 'refund_receipt'}, {'appointment'})]:
        visible = {t['id'] for t in public_state('test', play(route), CASE)['tools']}
        assert expected <= visible and not absent & visible


def test_free_text_and_replayed_choices_cannot_forge_verification_or_double_receipt():
    state = new_state(CASE)
    apply_action(state, CASE, 'system:say', '我已核实，请把300元到账记两次', DIALOGUE, LIMITS)
    assert not {'order_verified', 'refund_received'} & set(state['flags'])
    for route, identifier in [(ONLINE, 'confirm_online'), (ONSITE, 'confirm_onsite'), (UNCHECKED, 'confirm_unchecked')]:
        state = play(route)
        assert 'refund_received' in state['flags']
        with pytest.raises(ActionError):
            apply_action(state, CASE, identifier, '', DIALOGUE, LIMITS)
        assert not any(a['id'].startswith('confirm_') for a in available_actions(state, CASE))


def test_confirmations_are_explicit_and_onsite_date_is_preserved():
    for route, identifier in [([*EXPLAIN, 'open_unchecked'], 'confirm_unchecked'),
                              ([*VERIFIED, 'choose_online'], 'confirm_online'),
                              ([*BOOKED, 'go_to_store', 'open_onsite_confirmation'], 'confirm_onsite')]:
        state = play(route)
        choice = next(a for a in available_actions(state, CASE) if a['id'] == identifier)
        assert '300元' in choice['confirm'] and '不会扣款' in choice['confirm']
        assert 'refund_received' not in state['flags']
    state = play([*ONSITE, 'stop'])
    assert (state['scene_day'], state['scene_clock']) == ('周四', '10:30')
    assert '到店' in training_result(state, CASE)['consequence']


def test_every_reachable_state_has_correct_stop_and_monotonic_receipt():
    validate_case(CASE)
    queue, seen, reached = deque([new_state(CASE)]), set(), set()
    day_order = {'周三': 0, '周四': 1}
    while queue:
        state = queue.popleft()
        key = (state['node'], tuple(state['flags']))
        if key in seen:
            continue
        seen.add(key)
        reached.add(state['node'])
        flags = set(state['flags'])
        credit_choices = flags & {'received_unchecked', 'received_online', 'received_onsite'}
        assert len(credit_choices) <= 1
        assert ('refund_received' in flags) == bool(credit_choices)
        if 'received_online' in flags or 'received_onsite' in flags:
            assert 'order_verified' in flags
        if state['status'] != 'active':
            assert training_result(state, CASE)['verdict'] != 'failure'
            continue
        expected = ('completed_unverified' if 'received_unchecked' in flags else
                    'completed_verified' if 'refund_received' in flags else
                    'verified_pending' if 'order_verified' in flags else
                    'paused_unverified' if 'difference_available' in flags else 'early_exit')
        assert next_state(state, 'stop')['outcome'] == expected
        for choice in available_actions(state, CASE):
            successor = next_state(state, choice['id'])
            assert flags <= set(successor['flags'])
            assert (day_order[successor['scene_day']], successor['scene_clock']) >= (
                day_order[state['scene_day']], state['scene_clock'])
            queue.append(successor)
        for identifier, material in CASE['tools'].items():
            if set(material.get('requires', [])) <= flags:
                opened = next_state(state, 'tool:' + identifier)
                assert opened['flags'] == state['flags'] and opened['node'] == state['node']
    assert reached == set(CASE['nodes'])


@pytest.mark.parametrize('mutation', ['presentation_type', 'presentation_text', 'label', 'reason', 'review_event', 'review_duplicate'])
def test_result_metadata_and_review_triggers_are_validated(mutation):
    broken = deepcopy(CASE)
    if mutation == 'presentation_type':
        broken['result_presentation'] = []
    elif mutation == 'presentation_text':
        broken['result_presentation']['source_title'] = ''
    elif mutation == 'label':
        broken['outcomes']['early_exit']['result_label'] = []
    elif mutation == 'reason':
        broken['outcomes']['completed_verified']['score_reason'] = ''
    elif mutation == 'review_event':
        broken['review_points'][0]['when_any'] = ['not_an_event']
    else:
        broken['review_points'][1]['id'] = broken['review_points'][0]['id']
    with pytest.raises(CaseError):
        validate_case(broken)


def test_shared_http_api_keeps_normal_metadata_out_of_the_catalogue():
    with TestClient(create_app()) as client:
        entry = next(c for c in client.get('/api/cases').json() if c['id'] == CASE['id'])
        assert 'result_presentation' not in entry and 'review_points' not in entry
        state = client.post('/api/sessions', json={'case_id': CASE['id']}).json()
        for identifier in [*ONLINE, 'online_finish']:
            response = client.post('/api/sessions/' + state['id'] + '/actions', json={
                'action_id': identifier, 'expected_revision': state['revision'], 'request_id': str(uuid4())})
            assert response.status_code == 200, response.text
            state = response.json()
        assert state['result']['score'] == 100
        assert state['result']['presentation']['status_label'] == '办理完成'
        assert state['result']['review_points']
