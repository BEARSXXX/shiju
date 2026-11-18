# Generate reference routes with the existing Python engine, independently of the port.
from collections import deque
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import random
import sys
import tomllib

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.cases import load_cases, public_case
from backend.dialogue import Dialogue
from backend.engine import new_state, available_actions, apply_action, public_state, training_result, tool_details

limits = tomllib.loads((ROOT/'config.toml').read_text(encoding='utf-8'))['training']
dialogue = Dialogue({'provider': 'scripted'})
cases = load_cases(ROOT/'cases')

def normalize(value):
    if isinstance(value, list): return [normalize(v) for v in value]
    if isinstance(value, dict):
        return {k: normalize(v) for k, v in value.items()
                if k not in ('at', 'created_at') and not (k == 'id' and 'role' in value and 'text' in value)}
    return value

def digest(value):
    return hashlib.sha256(json.dumps(normalize(value), sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()

traces, outcomes, scores = [], set(), set()
def trace(case, path):
    state = new_state(case)
    item = {'case_id': case['id'], 'initial': digest(public_state('session', state, case)), 'steps': []}
    for action_id, text in path:
        apply_action(state, case, action_id, text, dialogue, limits)
        if state['status'] == 'completed':
            response = {'id': 'session', 'status': 'completed', 'revision': state['revision'], 'outcome': state['outcome'], 'result': training_result(state, case)}
            outcomes.add((case['id'], state['outcome'])); scores.add(response['result']['score'])
        else:
            response = public_state('session', state, case)
            if action_id.startswith('tool:'): response['opened_tool'] = tool_details(state, case, action_id[5:])
        item['steps'].append({'action_id': action_id, 'text': text, 'expected': digest(response)})
    traces.append(item)

rng = random.Random(20261118)
coverage = {}
for case in cases.values():
    queue, seen, states = deque([(new_state(case), [])]), set(), set()
    while queue:
        state, path = queue.popleft()
        key = (state['node'], tuple(state['flags']))
        if key in states: continue
        states.add(key)
        seen.add(state['node'])
        if state['status'] == 'completed': continue
        for action in available_actions(state, case):
            route = path + [(action['id'], '')]
            trace(case, route)
            successor = deepcopy(state)
            apply_action(successor, case, action['id'], '', dialogue, limits)
            queue.append((successor, route))
            for phrase in action.get('typed_questions', []):
                trace(case, path + [('system:say', phrase)])
                trace(case, path + [('system:say', '请问 '+phrase+'？')])
        trace(case, path + [('system:say', '这个我还要想想。')])
        for tool_id, tool in case['tools'].items():
            if set(tool.get('requires', [])) <= set(state['flags']):
                route = path + [('tool:'+tool_id, '')]
                trace(case, route)
                successor = deepcopy(state)
                apply_action(successor, case, 'tool:'+tool_id, '', dialogue, limits)
                if successor['flags'] != state['flags']: queue.append((successor, route))
    for _ in range(600):
        state, path = new_state(case), []
        while state['status'] == 'active' and len(path) < 80:
            choices = [(a['id'], '') for a in available_actions(state, case)]
            tools = [('tool:'+k, '') for k,t in case['tools'].items() if set(t.get('requires', [])) <= set(state['flags']) and 'tool:'+k not in state['actions_taken']]
            if tools and rng.random() < .25: choices = tools
            action, text = rng.choice(choices)
            path.append((action, text)); apply_action(state, case, action, text, dialogue, limits)
        trace(case, path)
    assert not set(case['nodes']) - seen, set(case['nodes']) - seen
    coverage[case['id']] = {'nodes': len(seen), 'total_nodes': len(case['nodes']), 'endings': sorted(o for cid,o in outcomes if cid == case['id'])}

payload = {'cases': cases, 'limits': limits, 'catalogue': [public_case(c) for c in cases.values()], 'traces': traces,
           'coverage': coverage, 'trace_count': len(traces), 'transitions': sum(len(t['steps']) for t in traces), 'scores': sorted(scores, key=lambda x: -1 if x is None else x)}
(ROOT/'qa/offline-reference.json').write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(json.dumps({k:v for k,v in payload.items() if k not in ('cases', 'traces', 'limits', 'catalogue')}, ensure_ascii=False))
