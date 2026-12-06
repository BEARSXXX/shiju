from datetime import datetime, timezone
from uuid import uuid4
from .cases import question_key


class ActionError(ValueError):
    pass


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def message(state: dict, role: str, text: str, actor: str | None = None, card=None) -> None:
    state['messages'].append({'id': str(uuid4()), 'role': role, 'text': text, 'actor': actor, 'card': card,
                              'at': now(), 'day': state.get('scene_day'), 'clock': state.get('scene_clock'),
                              'step': state['revision'], 'node': state['node']})


def enter_node(state: dict, case: dict, node_id: str) -> None:
    node = case['nodes'][node_id]
    state['node'] = node_id
    for index, stage in enumerate(case.get('reaction_scoring', {}).get('stages', [])):
        if node_id in [stage['node'], *stage.get('also_nodes', [])]:
            state['reaction_stage'] = max(index, state.get('reaction_stage', -1))
            break
    state['flags'] = sorted(set(state['flags']) | set(node.get('sets', [])))
    scene = node.get('scene', {})
    clock = scene.get('clock', '16:42')
    day = scene.get('day', state.get('scene_day'))
    state['scene_clock'] = clock if day != state.get('scene_day') else max(clock, state.get('scene_clock', clock))
    state['scene_day'] = day
    for index, text in enumerate(node['messages']):
        message(state, 'actor', text, node['actor'], node.get('card') if index == len(node['messages']) - 1 else None)
        state['messages'][-1]['channel'] = node.get('message_channel', scene.get('channel', 'chat'))
        state['messages'][-1]['surface'] = node.get('scene', {}).get('surface', 'chat')
    if node.get('outcome'):
        state['status'] = 'completed'
        state['outcome'] = node['outcome']
        state['completed_at'] = now()


def new_state(case: dict) -> dict:
    state = {'case_id': case['id'], 'case_version': case['version'], 'status': 'active', 'outcome': None,
             'node': case['start'], 'flags': [], 'messages': [], 'actions_taken': set(), 'revision': 0,
             'free_messages': 0, 'created_at': now(), 'parent_id': None}
    enter_node(state, case, case['start'])
    return state


def available_actions(state: dict, case: dict) -> list:
    if state['status'] != 'active':
        return []
    node = case['nodes'][state['node']]
    candidates = list(node.get('actions', []))
    for action in case.get('global_actions', []):
        if 'nodes' in action and state['node'] not in action['nodes']:
            continue
        if action['id'] == 'stop' and 'stop_target' in node:
            action = action | {'target': node['stop_target']}
        candidates.append(action)
    return [a for a in candidates if a['target'] != state['node'] and set(a.get('requires', [])) <= set(state['flags'])]


def route_question(text: str, actions: list) -> dict | None:
    key = question_key(text)
    for action in actions:
        phrases = action.get('typed_questions')
        if phrases and any(key == question_key(phrase) for phrase in [action['label'], *phrases]):
            return action
    return None


def take_choice(state: dict, case: dict, action: dict, typed_text: str | None = None) -> None:
    if action['id'] in case.get('reaction_scoring', {}).get('reset_actions', []):
        earlier = state.pop('first_reaction', None)
        if earlier:
            state['reconsidered_reaction'] = {'previous': earlier[1], 'choice': typed_text or action['label']}
    if ('reaction_stage' in state and 'first_reaction' not in state
            and action['id'] in case['reaction_scoring']['actions']):
        state['first_reaction'] = (state['reaction_stage'], typed_text or action['label'])
    utterance = typed_text or action.get('utterance', action['label'])
    if utterance:
        message(state, 'user', utterance)
        state['messages'][-1]['channel'] = action.get(
            'utterance_channel', case['nodes'][state['node']].get('scene', {}).get('channel', 'chat'))
    state['flags'] = sorted(set(state['flags']) | set(action.get('sets', [])))
    enter_node(state, case, action['target'])


def apply_action(state: dict, case: dict, action_id: str, text: str, dialogue, limits: dict) -> dict:
    if state['status'] != 'active':
        raise ActionError('这次演练已经结束，可以在复盘中重新选择。')
    if state['revision'] >= limits.get('max_events', 150) and action_id != 'stop':
        raise ActionError('本次操作已达到上限，请结束本次演练查看复盘。')
    if action_id.startswith('tool:'):
        tool_id = action_id.split(':', 1)[1]
        tool = case['tools'].get(tool_id)
        if not tool:
            raise ActionError('查证工具不存在。')
        if not set(tool.get('requires', [])) <= set(state['flags']):
            raise ActionError('这份资料还未送达。')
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
            take_choice(state, case, action, typed_text=text)
            action_id = action['id']
        else:
            node = case['nodes'][state['node']]
            channel = node.get('scene', {}).get('channel', 'chat')
            message(state, 'user', text)
            state['messages'][-1]['channel'] = channel
            reply, _ = dialogue.reply(case, node, text)
            message(state, 'actor', reply, node['actor'])
            state['messages'][-1]['channel'] = channel
    else:
        action = next((a for a in available_actions(state, case) if a['id'] == action_id), None)
        if not action:
            raise ActionError('当前阶段不允许此操作，请刷新后重新选择。')
        take_choice(state, case, action)
    state['actions_taken'].add(action_id)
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
        'scene': node.get('scene', {'surface': 'chat', 'channel': 'chat', 'chapter': '故事进行中'})
                 | {'clock': state['scene_clock'], 'day': state['scene_day']},
        'brief': case['brief'],
        'actors': case['actors'], 'parent_id': state.get('parent_id'),
        'created_at': state['created_at'],
        'actions': [{k: a[k] for k in ['id', 'label', 'kind', 'confirm'] if k in a} for a in available_actions(state, case)],
        'tools': [{'id': k, 'title': t['title'], 'subtitle': t['subtitle'], 'icon': t['icon'],
                   'preview': next((r['value'] for r in t['rows'] if r['label'] == t.get('preview_row')), ''),
                   'viewed': 'tool:' + k in state['actions_taken']} for k, t in case['tools'].items()
                  if set(t.get('requires', [])) <= set(state['flags'])],
        'event_count': state['revision'],
    }


def training_result(state: dict, case: dict) -> dict:
    outcome = case['outcomes'][state['outcome']]
    taken = state['actions_taken']
    consequence = next((rule['text'] for rule in outcome.get('consequence_rules', [])
                        if taken.intersection(rule['when_any'])), outcome.get('consequence', outcome['summary']))
    verdict = outcome_verdict(case, state['outcome'])
    deductions = []
    explanation = None
    if verdict == 'failure':
        score = 0
        explanation = '本次已触发受骗结局，得 0 分。'
    elif verdict == 'partial':
        matched = next((rule for rule in outcome.get('score_rules', [])
                        if taken.intersection(rule['when_any'])), None)
        score = matched['score'] if matched else outcome['score']
        explanation = matched['reason'] if matched else outcome['score_reason']
    elif 'reaction_scoring' in case:
        reaction = state.get('first_reaction')
        if reaction:
            index, reply = reaction
            stage = case['reaction_scoring']['stages'][index]
            score = stage['score']
            explanation = f'在「{stage["label"]}」这一步，你首次选择了「{reply}」，得 {score} 分。'
            if state.get('reconsidered_reaction'):
                reconsidered = state['reconsidered_reaction']
                explanation = (f'你先前说过「{reconsidered["previous"]}」，随后又选择了「{reconsidered["choice"]}」。'
                               '本次按之后重新查证的时点计分。' + explanation)
        else:
            score = verdict = None
            explanation = '本次在作出防范判断前结束，未评分。'
    else:
        deductions = [rule for rule in case.get('deductions', []) if rule['action'] in taken]
        score = max(0, 100 - sum(rule['points'] for rule in deductions))
    warning_signs = [
        {key: rule[key] for key in ('id', 'title', 'detail', 'source')}
        for rule in case.get('warning_signs', [])
        if verdict in ('failure', 'partial') and taken.intersection(rule['when_any'])
    ]
    result = {'case_id': case['id'], 'score': score,
            'score_reason': explanation if verdict == 'partial' else outcome.get('score_reason', explanation),
            'deductions': deductions, 'consequence': consequence, 'headline': outcome['title'],
            'sources': case['sources'], 'adaptation': case.get('adaptation', ''),
            'tip': case['takeaways'][0], 'verdict': verdict,
            'warning_signs': warning_signs}
    if 'result_presentation' in case:
        result['presentation'] = case['result_presentation'] | {'status_label': outcome.get('result_label', '')}
    if 'review_points' in case:
        result['review_points'] = [
            {key: rule[key] for key in ('id', 'title', 'detail', 'source')}
            for rule in case['review_points'] if taken.intersection(rule['when_any'])
        ]
    return result


def tool_details(state: dict, case: dict, tool_id: str) -> dict:
    tool = case['tools'][tool_id]
    rows = []
    for row in tool['rows']:
        row = dict(row)
        channel = row.pop('time_from_channel', None)
        if channel:
            notice = next((m for m in state['messages'] if m.get('channel') == channel), None)
            if notice:
                row['value'] = ' '.join(filter(None, [notice.get('day'), notice.get('clock')]))
        rows.append(row)
    return tool | {'rows': rows}
