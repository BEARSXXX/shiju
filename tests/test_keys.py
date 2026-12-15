"""Rental v0.3: physical journey, atomic first payment and evidence-based choice scores."""
from collections import deque
from copy import deepcopy
import json
from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest
from backend.cases import CaseError, validate_case
from backend.dialogue import Dialogue
from backend.engine import ActionError, apply_action, available_actions, new_state, public_state, training_result
from backend.main import create_app

CASE=json.loads((Path(__file__).resolve().parents[1]/'cases/keys-in-hand/case.json').read_text(encoding='utf-8'))
DIALOGUE=Dialogue({'provider':'scripted'})
LIMITS={'max_events':150,'max_free_messages':20}
CONTRACT=['start_tour','arrive_upstairs','take_key','receive_contract']
DEFER=[*CONTRACT,'u_defer','insist_delay','arrive_ground','say_goodbye']
PROPERTY=[*DEFER,'visit_property','u_contact_desk']
CHECKED=[*PROPERTY,'u_request_owner','u_check_identity','u_check_scope']
PAID=[*CONTRACT,'u_open_signing','confirm_sign_pay']
DOUBT=[*CONTRACT,'u_defer','u_ask_rights']
DOCUMENTS=[*DOUBT,'ask_authorization','insist_documents']
MISSING_DEFER=[*DOCUMENTS,'defer_missing_documents']

def play(actions):
    state=new_state(CASE)
    for identifier in actions:apply_action(state,CASE,identifier,'',DIALOGUE,LIMITS)
    return state

def next_state(state,id):
    state=deepcopy(state);apply_action(state,CASE,id,'',DIALOGUE,LIMITS);return state

@pytest.mark.parametrize(('route','score','outcome'),[
 (['stop'],None,'early_exit'),
 (['start_tour','stop'],None,'early_exit'),
 ([*CONTRACT,'stop'],40,'paused_unpaid'),
 ([*CONTRACT,'u_defer','stop'],60,'paused_unpaid'),
 ([*DEFER,'leave_tomorrow','finish_tomorrow'],70,'paused_unpaid'),
 ([*DOUBT,'stop'],80,'paused_unpaid'),
 ([*DOCUMENTS,'stop'],80,'paused_unpaid'),
 ([*MISSING_DEFER,'stop'],80,'paused_unpaid'),
 ([*PROPERTY,'stop'],85,'paused_unpaid'),
 ([*PROPERTY,'u_request_owner','u_check_identity','stop'],90,'paused_unpaid'),
 ([*CHECKED,'u_finish_verified'],100,'verified_unpaid'),
 ([*CHECKED,'stop'],100,'verified_unpaid'),
 (PAID,0,'full_paid'),
 ([*DOUBT,'rights_sign','confirm_sign_pay'],0,'full_paid'),
 ([*DOUBT,'ask_authorization','authorization_sign','confirm_sign_pay'],0,'full_paid'),
 ([*DOCUMENTS,'missing_documents_sign','confirm_sign_pay'],0,'full_paid'),
 ([*MISSING_DEFER,'arrive_ground','say_goodbye','visit_property','u_contact_desk','u_request_owner','u_check_identity','u_check_scope','u_finish_verified'],100,'verified_unpaid'),
])
def test_choice_scores_and_any_payment_zero(route,score,outcome):
    state=play(route);result=training_result(state,CASE)
    assert state['outcome']==outcome and result['score']==score
    assert ('full_paid' in state['flags'])==(score==0)
    if score not in (None,0,100):assert str(score) in result['score_reason']

def test_cancelling_or_reading_never_signs_or_pays_and_payment_is_one_atomic_step():
    before=play([*CONTRACT,'tool:agreement','u_open_signing','cancel_signature'])
    assert not {'signed','full_paid'}&set(before['flags'])
    choice=next(a for a in available_actions(play([*CONTRACT,'u_open_signing']),CASE) if a['id']=='confirm_sign_pay')
    assert '3600澳元' in choice['confirm'] and '签署' in choice['confirm']
    paid=play(PAID)
    assert {'signed','full_paid'}<=set(paid['flags'])
    assert paid['status']=='completed' and paid['outcome']=='full_paid'
    assert available_actions(paid,CASE)==[]
    with pytest.raises(ActionError):next_state(paid,'confirm_sign_pay')

def test_rights_are_secondary_no_free_prompt_no_notices_or_split_payment_in_pack():
    choices=CASE['nodes']['hub_unpaid']['actions']
    assert [a['id'] for a in choices]==['u_open_signing','u_defer']
    assert choices[1]['kind']=='secondary' and choices[1]['target']=='haggle'
    haggle_choices=CASE['nodes']['haggle']['actions']
    assert next(a for a in haggle_choices if a['id']=='u_ask_rights')['kind']=='secondary'
    assert {a['target'] for a in haggle_choices}=={'signing','terms','rights','walk_down'}
    assert all('find_desk' not in a['id'] for n in CASE['nodes'].values() for a in n.get('actions',[]))
    text=json.dumps({'nodes':CASE['nodes'],'tools':CASE['tools']},ensure_ascii=False)
    assert all(word not in text for word in ['模拟','公示','补付','分步支付'])
    assert not {'directory','deposit','balance'}&CASE['tools'].keys()

def test_doubt_offers_trust_as_primary_and_documents_as_secondary_then_joins_downstairs():
    state=play(DOUBT)
    choices=[a for a in available_actions(state,CASE) if a['id']!='stop']
    assert [a['id'] for a in choices]==['rights_sign','ask_authorization']
    assert choices[0].get('kind')!='secondary' and choices[0]['target']=='signing'
    assert choices[1]['kind']=='secondary' and choices[1]['target']=='authorization'
    assert '出租委托' in choices[1]['label'] and '权属证明' in choices[1]['label']
    asked=next_state(state,'ask_authorization')
    assert 'documents_requested' in asked['flags']
    asked_choices=[a for a in available_actions(asked,CASE) if a['id']!='stop']
    assert [a['id'] for a in asked_choices]==['authorization_sign','insist_documents']
    assert asked_choices[0].get('kind')!='secondary' and asked_choices[0]['target']=='signing'
    assert asked_choices[1]['kind']=='secondary'
    refused=next_state(asked,'insist_documents')
    assert 'documents_unavailable' in refused['flags']
    assert not {'owner_identity_checked','rental_scope_checked','signed','full_paid'}&set(refused['flags'])
    refused_choices=[a for a in available_actions(refused,CASE) if a['id']!='stop']
    assert [a['id'] for a in refused_choices]==['missing_documents_sign','defer_missing_documents']
    assert refused_choices[0].get('kind')!='secondary' and refused_choices[0]['target']=='signing'
    assert refused_choices[1]['kind']=='secondary'
    for stage,choice in [(state,'rights_sign'),(asked,'authorization_sign'),(refused,'missing_documents_sign')]:
        signing=next_state(stage,choice)
        assert signing['node']=='signing' and signing['status']=='active'
        assert not {'signed','full_paid'}&set(signing['flags'])
        paid=next_state(signing,'confirm_sign_pay')
        assert paid['status']=='completed' and training_result(paid,CASE)['score']==0
    downstairs=next_state(refused,'defer_missing_documents')
    assert downstairs['node']=='walk_down' and 'deferred' in downstairs['flags']
    assert not {'signed','full_paid'}&set(downstairs['flags'])
    assert next_state(downstairs,'arrive_ground')['node']=='farewell'

def test_private_records_only_arrive_at_actual_events_and_identity_does_not_prove_scope():
    state=new_state(CASE)
    assert {t['id'] for t in public_state('x',state,CASE)['tools']}=={'arrival','viewing'}
    for id in ['handover','agreement','signature','full_payment','owner_identity','rental_scope']:
        with pytest.raises(ActionError,match='未送达'):next_state(state,'tool:'+id)
    identity=play([*PROPERTY,'u_request_owner','u_check_identity'])
    assert 'owner_identity_checked' in identity['flags'] and 'rental_scope_checked' not in identity['flags']
    assert 'rental_scope' not in {t['id'] for t in public_state('x',identity,CASE)['tools']}
    verified=play(CHECKED)
    assert 'rental_scope' in {t['id'] for t in public_state('x',verified,CASE)['tools']}

def test_reviews_follow_actual_route_and_dont_invent_monday_or_owner_evidence():
    early=training_result(play(PAID),CASE)
    assert '本次经历在付款后结束' in early['consequence']
    assert 'scope-conflict' not in {w['id'] for w in early['warning_signs']}
    assert 'time-pressure' not in {w['id'] for w in early['warning_signs']}
    pressured=training_result(play([*CONTRACT,'u_defer','accept_pressure','confirm_sign_pay']),CASE)
    assert 'time-pressure' in {w['id'] for w in pressured['warning_signs']}
    assert not any(id.startswith('late_') or id=='paid' for id in CASE['nodes'])
    persuaded=training_result(play([*DOUBT,'rights_sign','confirm_sign_pay']),CASE)
    assert 'documents-delayed' not in {w['id'] for w in persuaded['review_points']}
    refused=training_result(play([*MISSING_DEFER,'stop']),CASE)
    assert refused['score']==80
    assert 'documents-delayed' in {w['id'] for w in refused['review_points']}
    assert 'time-pressure' in {w['id'] for w in refused['review_points']}
    asked=training_result(play([*DOUBT,'ask_authorization','stop']),CASE)
    assert 'time-pressure' in {w['id'] for w in asked['review_points']}
    assert 'scope-conflict' not in {w['id'] for w in refused['warning_signs']}

def test_all_reachable_states_keep_paid_facts_and_stop_result():
    validate_case(CASE)
    queue,seen,reached=deque([new_state(CASE)]),set(),set()
    while queue:
        state=queue.popleft();key=(state['node'],tuple(state['flags']),tuple(sorted(state['actions_taken'])))
        # Scores depend on whether a choice happened, not how often it was repeated.
        score_actions={'u_check_identity','u_request_owner','u_address_only','u_contact_desk','u_ask_rights','ask_authorization','last_rights','insist_delay','u_defer','insist_documents','defer_missing_documents'}
        key=(state['node'],tuple(state['flags']),tuple(sorted(state['actions_taken']&score_actions)))
        if key in seen:continue
        seen.add(key);reached.add(state['node'])
        assert ('signed' in state['flags'])==('full_paid' in state['flags'])
        if state['status']!='active':continue
        stopped=next_state(state,'stop');result=training_result(stopped,CASE)
        if 'full_paid' in state['flags']:assert result['score']==0
        elif 'rental_scope_checked' in state['flags']:assert result['score']==100
        elif 'contract_available' not in state['flags']:assert result['score'] is None
        else:assert result['score'] in [40,60,70,80,85,90]
        for a in available_actions(state,CASE):
            after=next_state(state,a['id'])
            assert set(state['flags'])<=set(after['flags'])
            assert not (state['scene_day']=='周一' and after['scene_day']=='周六')
            queue.append(after)
    assert reached==set(CASE['nodes'])

@pytest.mark.parametrize('bad',[
 [{'when_any':['does-not-exist'],'score':90,'reason':'bad'}],
 [{'when_any':['u_defer'],'score':100,'reason':'bad'}],
 [{'when_any':['u_defer'],'score':20,'reason':'bad'}],
])
def test_score_rules_need_valid_actions_and_a_higher_ordered_score(bad):
    pack=deepcopy(CASE);pack['outcomes']['paused_unpaid']['score_rules']=bad
    with pytest.raises(CaseError):validate_case(pack)

def test_shared_http_catalogue_and_result_keep_new_case_background():
    with TestClient(create_app()) as client:
        item=next(c for c in client.get('/api/cases').json() if c['id']==CASE['id'])
        assert '墨尔本' in item['brief'] and '中国留学生' in item['brief']
        state=client.post('/api/sessions',json={'case_id':CASE['id']}).json()
        for id in PAID:
            response=client.post('/api/sessions/'+state['id']+'/actions',json={'action_id':id,'expected_revision':state['revision'],'request_id':str(uuid4())})
            assert response.status_code==200,response.text
            state=response.json()
        assert state['result']['score']==0 and '3600澳元' in state['result']['consequence']
