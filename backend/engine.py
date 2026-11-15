import copy
from datetime import datetime, timezone
from uuid import uuid4
from .cases import question_key


class ActionError(ValueError):
    pass


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def message(state: dict, role: str, text: str, actor: str | None = None, card=None) -> None:
    state['messages'].append({'id': str(uuid4()), 'role': role, 'text': text, 'actor': actor, 'card': card, 'at': now()})


def enter_node(state: dict, case: dict, node_id: str) -> None:
    node = case['nodes'][node_id]
    state['node'] = node_id
    state['flags'] = sorted(set(state['flags']) | set(node.get('sets', [])))
    # Scene time is fictional; revisiting a node must not move its clock backward.
    scene_clock = node.get('scene', {}).get('clock', '16:42')
    state['scene_clock'] = max(state.get('scene_clock', scene_clock), scene_clock)
    for index, text in enumerate(node['messages']):
        message(state, 'actor', text, node['actor'], node.get('card') if index == len(node['messages']) - 1 else None)
        state['messages'][-1]['channel'] = node.get('scene', {}).get('channel', 'chat')
        state['messages'][-1]['surface'] = node.get('scene', {}).get('surface', 'chat')
    if node.get('outcome'):
        state['status'] = 'completed'
        state['outcome'] = node['outcome']
        state['completed_at'] = now()


def new_state(case: dict) -> dict:
    state = {'case_id': case['id'], 'case_version': case['version'], 'status': 'active', 'outcome': None,
             'node': case['start'], 'flags': [], 'messages': [], 'events': [], 'revision': 0,
             'free_messages': 0, 'created_at': now(), 'parent_id': None}
    enter_node(state, case, case['start'])
    return state


def available_actions(state: dict, case: dict) -> list:
    if state['status'] != 'active':
        return []
    candidates = case['nodes'][state['node']].get('actions', []) + case.get('global_actions', [])
    return [a for a in candidates if a['target'] != state['node'] and set(a.get('requires', [])) <= set(state['flags'])]


def route_question(text: str, actions: list) -> dict | None:
    key = question_key(text)
    for action in actions:
        phrases = action.get('typed_questions')
        if phrases and any(key == question_key(phrase) for phrase in [action['label'], *phrases]):
            return action
    return None


def take_choice(state: dict, case: dict, action: dict, event: dict, typed_text: str | None = None) -> None:
    event.update(kind='choice', action_id=action['id'], label=action['label'],
                 evidence=typed_text or action.get('observation', action['label']))
    utterance = typed_text or action.get('utterance', action['label'])
    if utterance:
        message(state, 'user', utterance)
        state['messages'][-1]['channel'] = case['nodes'][state['node']].get('scene', {}).get('channel', 'chat')
    state['flags'] = sorted(set(state['flags']) | set(action.get('sets', [])))
    enter_node(state, case, action['target'])


def apply_action(state: dict, case: dict, action_id: str, text: str, dialogue, limits: dict) -> dict:
    if state['status'] != 'active':
        raise ActionError('这次演练已经结束，可以在复盘中重新选择。')
    if len(state['events']) >= limits.get('max_events', 150) and action_id != 'stop':
        raise ActionError('本次操作已达到上限，请结束本次演练查看复盘。')
    before = {k: copy.deepcopy(v) for k, v in state.items() if k != 'events'}
    event = {'id': str(uuid4()), 'action_id': action_id, 'node': state['node'], 'at': now(), 'before': before}
    if action_id.startswith('tool:'):
        tool_id = action_id.split(':', 1)[1]
        tool = case['tools'].get(tool_id)
        if not tool:
            raise ActionError('查证工具不存在。')
        if not set(tool.get('requires', [])) <= set(state['flags']):
            raise ActionError('这份资料还未送达。')
        event.update(kind='tool', label=tool['title'], evidence=tool['finding'], tool_id=tool_id)
        state['flags'] = sorted(set(state['flags']) | set(tool.get('sets', [])))
        message(state, 'system', f'已查看：{tool["title"]}')
    elif action_id == 'system:say':
        text = text.strip()
        if not text or len(text) > 400:
            raise ActionError('请输入1至400字的回复。')
        if state['free_messages'] >= limits.get('max_free_messages', 20):
            raise ActionError('本次自由回复已达上限，请通过操作继续或结束演练。')
        state['free_messages'] += 1
        action = route_question(text, available_actions(state, case))
        if action:
            take_choice(state, case, action, event, typed_text=text)
            event['input_method'] = 'typed'
        else:
            node = case['nodes'][state['node']]
            channel = node.get('scene', {}).get('channel', 'chat')
            message(state, 'user', text)
            state['messages'][-1]['channel'] = channel
            reply, mode = dialogue.reply(case, node, text)
            message(state, 'actor', reply, node['actor'])
            state['messages'][-1]['channel'] = channel
            event.update(kind='message', label='自由回复', evidence=text, mode=mode)
    else:
        action = next((a for a in available_actions(state, case) if a['id'] == action_id), None)
        if not action:
            raise ActionError('当前阶段不允许此操作，请刷新后重新选择。')
        take_choice(state, case, action, event)
    event['message_ids'] = [m['id'] for m in state['messages'][len(before['messages']):]]
    state['events'].append(event)
    state['revision'] += 1
    return state


def outcome_verdict(case: dict, outcome_id: str | None) -> str | None:
    if not outcome_id:
        return None
    outcome = case['outcomes'][outcome_id]
    if 'verdict' in outcome:
        return outcome['verdict']
    # Completed sessions keep their original case pack. This case predates explicit verdicts.
    if case['id'] == 'service-call':
        return {'verified': 'success', 'stopped': 'success', 'risk': 'failure'}.get(outcome_id)
    return None


def public_state(session_id: str, state: dict, case: dict) -> dict:
    node = case['nodes'][state['node']]
    return {
        'id': session_id, 'case_id': state['case_id'], 'case_version': state['case_version'],
        'title': case['title'], 'status': state['status'], 'revision': state['revision'],
        'phase': node['phase'], 'outcome': state['outcome'], 'verdict': outcome_verdict(case, state['outcome']),
        'messages': state['messages'],
        'scene': node.get('scene', {'surface': 'chat', 'channel': 'chat', 'clock': '16:42', 'chapter': '故事进行中'}) | {'clock': state.get('scene_clock', '16:42')},
        'brief': case['brief'],
        'actors': case['actors'], 'parent_id': state.get('parent_id'),
        'created_at': state['created_at'],
        'actions': [{k: a[k] for k in ['id', 'label', 'kind', 'confirm'] if k in a} for a in available_actions(state, case)],
        'tools': [{'id': k, 'title': t['title'], 'subtitle': t['subtitle'], 'icon': t['icon'],
                   'viewed': any(e.get('tool_id') == k for e in state['events'])} for k, t in case['tools'].items()
                  if set(t.get('requires', [])) <= set(state['flags'])],
        'event_count': len(state['events']),
    }


def debrief(session_id: str, state: dict, case: dict, notes: dict | None = None) -> dict:
    if state['status'] != 'completed':
        raise ActionError('结束演练后才会揭示复盘。')
    events = state['events']
    insights = []
    for rule in case['reviews']:
        evidence = [e for e in events if e['action_id'] in rule.get('when_any', [])]
        if evidence:
            insights.append({k: rule[k] for k in ['id', 'title', 'body', 'mechanism', 'tone']} | {
                'event_ids': [e['id'] for e in evidence], 'message_ids': [m for e in evidence for m in e['message_ids']],
            })
    outcome = case['outcomes'][state['outcome']]
    # Historical paths and verdicts stay pinned; compatible editions may add educational notes.
    notes = notes or case
    outcome_notes = notes['outcomes'].get(state['outcome'], outcome)
    actions_taken = {e['action_id'] for e in events}
    consequence = next(
        (rule['text'] for rule in outcome_notes.get('consequence_rules', [])
         if actions_taken.intersection(rule['when_any'])),
        outcome_notes.get('consequence'),
    )
    return {
        'id': session_id, 'title': case['title'], 'case_version': state['case_version'],
        'outcome': state['outcome'], 'verdict': outcome_verdict(case, state['outcome']),
        'headline': outcome['title'], 'summary': outcome['summary'],
        'consequence': consequence,
        'related_cases': [source for source in notes['sources'] if source.get('example_title')],
        'notes_version': notes['version'],
        'insights': insights, 'sources': case['sources'], 'adaptation': case['adaptation'],
        'takeaways': case['takeaways'], 'parent_id': state.get('parent_id'),
        'events': [public_event(e, case) for e in events],
        'messages': state['messages'], 'actors': case['actors'],
        'metrics': {'decisions': sum(e['kind'] == 'choice' for e in events),
                    'tools': len({e.get('tool_id') for e in events if e['kind'] == 'tool'}),
                    'messages': state['free_messages']},
    }


def public_event(event: dict, case: dict) -> dict:
    record = {key: value for key, value in event.items() if key != 'before'}
    node = case['nodes'][event['node']]
    if event['kind'] == 'choice' and node.get('scene', {}).get('surface') == 'document' and node.get('card'):
        record['document'] = node['card']
    if event['kind'] == 'tool':
        tool = case['tools'].get(event.get('tool_id'), {})
        record['source_label'] = tool.get('source_label', '')
    return record
