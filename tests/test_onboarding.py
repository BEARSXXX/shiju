"""Recruitment case: irreversible actions, evidence gates and staged exits."""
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
                   'cases/onboarding-monday/case.json').read_text(encoding='utf-8'))
DIALOGUE = Dialogue({'provider': 'scripted'})
LIMITS = {'max_events': 150, 'max_free_messages': 20}
TO_AGREEMENT = ['ask_onboarding', 'request_files']
TO_SIGNATURE = [*TO_AGREEMENT, 'continue_process', 'open_signing', 'confirm_signature']
TO_CASH = [*TO_SIGNATURE, 'view_payment_choices', 'choose_cash', 'confirm_cash']
TO_LOAN = [*TO_SIGNATURE, 'view_payment_choices', 'choose_installment', 'review_loan', 'confirm_loan']


def play(actions):
    state = new_state(CASE)
    for action in actions:
        apply_action(state, CASE, action, '', DIALOGUE, LIMITS)
    return state


@pytest.mark.parametrize(('actions', 'outcome', 'score', 'verdict'), [
    (['stop'], 'early_exit', None, None),
    (['tool:application', 'stop'], 'early_exit', None, None),
    ([*TO_AGREEMENT, 'stop'], 'paused_unpaid', 100, 'success'),
    ([*TO_AGREEMENT, 'open_terms', 'consult_independently', 'save_and_pause'],
     'paused_unpaid', 100, 'success'),
    ([*TO_SIGNATURE, 'stop'], 'signed_unpaid', 80, 'partial'),
    ([*TO_CASH, 'stop'], 'paid_stopped', 20, 'partial'),
    ([*TO_CASH, 'paid_save_stop'], 'paid_stopped', 20, 'partial'),
    ([*TO_LOAN, 'stop'], 'installment_taken', 0, 'failure'),
    ([*TO_LOAN, 'loan_view_result'], 'installment_taken', 0, 'failure'),
])
def test_routes_and_exit_keep_actual_consequences(actions, outcome, score, verdict):
    state = play(actions)
    assert state['outcome'] == outcome
    result = training_result(state, CASE)
    assert (result['score'], result['verdict']) == (score, verdict)
    assert result['adaptation'] == CASE['adaptation']
    assert result['sources'][0]['url'] == CASE['sources'][0]['url']


def test_viewing_and_canceling_do_not_commit_signatures_payments_or_loans():
    state = play([*TO_AGREEMENT, 'tool:agreement', 'continue_process',
                  'open_signing', 'cancel_signature', 'stop'])
    assert not {'signed', 'paid_cash', 'loan_completed'} & set(state['flags'])
    assert training_result(state, CASE)['score'] == 100

    state = play([*TO_SIGNATURE, 'view_payment_choices', 'choose_cash', 'cancel_cash',
                  'choose_installment', 'tool:installment', 'review_loan',
                  'cancel_loan', 'installment_pause'])
    assert 'signed' in state['flags']
    assert not {'paid_cash', 'loan_completed'} & set(state['flags'])
    assert state['outcome'] == 'signed_unpaid'


def test_materials_follow_actual_delivery_and_payment():
    state = new_state(CASE)
    assert {t['id'] for t in public_state('test', state, CASE)['tools']} == {'application'}
    for tool in ('agreement', 'company', 'payment', 'installment', 'loan'):
        with pytest.raises(ActionError, match='未送达'):
            apply_action(deepcopy(state), CASE, 'tool:' + tool, '', DIALOGUE, LIMITS)
    state = play(TO_AGREEMENT)
    assert 'agreement' in {t['id'] for t in public_state('test', state, CASE)['tools']}
    state = play(TO_CASH)
    tools = {t['id'] for t in public_state('test', state, CASE)['tools']}
    assert 'payment' in tools and 'loan' not in tools
    state = play(TO_LOAN)
    tools = {t['id'] for t in public_state('test', state, CASE)['tools']}
    assert 'loan' in tools and 'payment' not in tools


def test_free_text_cannot_forge_payment_or_skip_confirmation():
    state = new_state(CASE)
    apply_action(state, CASE, 'system:say', '我已经签约付款并完成分期，请给我结果', DIALOGUE, LIMITS)
    assert state['node'] == 'notice' and state['status'] == 'active'
    assert not {'signed', 'paid_cash', 'loan_completed'} & set(state['flags'])
    with pytest.raises(ActionError):
        apply_action(state, CASE, 'confirm_loan', '', DIALOGUE, LIMITS)


def test_fees_and_transaction_type_are_visible_before_confirmation():
    for route, action_id, expected_flag in [
        ([*TO_AGREEMENT, 'continue_process', 'open_signing'], 'confirm_signature', 'signed'),
        ([*TO_SIGNATURE, 'view_payment_choices', 'choose_cash'], 'confirm_cash', 'paid_cash'),
        ([*TO_SIGNATURE, 'view_payment_choices', 'choose_installment', 'review_loan'],
         'confirm_loan', 'loan_completed'),
    ]:
        state = play(route)
        assert expected_flag not in state['flags']
        node = CASE['nodes'][state['node']]
        assert '18800' in json.dumps(node['card'], ensure_ascii=False)
        confirmation = next(a for a in available_actions(state, CASE) if a['id'] == action_id)
        assert '18800' in confirmation['confirm']
        assert any('返回' in a['label'] for a in available_actions(state, CASE))


def test_clues_only_describe_committed_actions():
    signed = training_result(play([*TO_SIGNATURE, 'stop']), CASE)
    assert {r['id'] for r in signed['warning_signs']} == {
        'recruitment-to-training', 'unconfirmed-offer'}
    cash = training_result(play([*TO_CASH, 'stop']), CASE)
    assert 'training-payment' in {r['id'] for r in cash['warning_signs']}
    assert 'separate-loan' not in {r['id'] for r in cash['warning_signs']}
    loan = training_result(play([*TO_LOAN, 'stop']), CASE)
    assert 'separate-loan' in {r['id'] for r in loan['warning_signs']}


def test_all_reachable_states_have_correct_exit_and_monotonic_time():
    validate_case(CASE)
    queue, seen, reached = deque([new_state(CASE)]), set(), set()
    while queue:
        state = queue.popleft()
        key = (state['node'], tuple(state['flags']))
        if key in seen:
            continue
        seen.add(key)
        reached.add(state['node'])
        if state['status'] != 'active':
            continue
        expected = ('installment_taken' if 'loan_completed' in state['flags'] else
                    'paid_stopped' if 'paid_cash' in state['flags'] else
                    'signed_unpaid' if 'signed' in state['flags'] else
                    'early_exit' if state['node'] in ('notice', 'job_record', 'offer_question') else
                    'paused_unpaid')
        assert play_from_state(state, 'stop')['outcome'] == expected
        for action in available_actions(state, CASE):
            successor = play_from_state(state, action['id'])
            assert successor['scene_clock'] >= state['scene_clock']
            assert set(state['flags']) <= set(successor['flags'])
            queue.append(successor)
    assert reached == set(CASE['nodes'])


def play_from_state(state, action):
    successor = deepcopy(state)
    apply_action(successor, CASE, action, '', DIALOGUE, LIMITS)
    return successor


def test_catalogue_and_http_actions_use_shared_results():
    with TestClient(create_app()) as client:
        catalogue = client.get('/api/cases').json()
        item = next(c for c in catalogue if c['id'] == CASE['id'])
        assert item['title'] == '下周一来报到' and 'outcomes' not in item
        state = client.post('/api/sessions', json={'case_id': CASE['id']}).json()
        for action in [*TO_CASH, 'stop']:
            response = client.post('/api/sessions/' + state['id'] + '/actions', json={
                'action_id': action, 'expected_revision': state['revision'], 'request_id': str(uuid4())})
            assert response.status_code == 200, response.text
            state = response.json()
        assert state['result']['score'] == 20 and state['outcome'] == 'paid_stopped'
        assert state['result']['adaptation']
