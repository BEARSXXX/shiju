"""Load and validate independent case packs. No case-specific branches in engine."""
import json
import re
import unicodedata
from pathlib import Path


class CaseError(ValueError):
    pass


def question_key(text: str) -> str:
    text = re.sub(r'\s+', '', unicodedata.normalize('NFKC', text))
    text = re.sub(r'^(?:我想问一下|我想问问|请问一下|请问)[,:、]*', '', text)
    return text.rstrip('?!。.').casefold()


def validate_case(case: dict) -> None:
    required = ['id', 'version', 'title', 'summary', 'duration', 'tags', 'brief', 'actors', 'nodes',
                'tools', 'start', 'sources', 'reviews', 'outcomes', 'adaptation', 'takeaways', 'global_actions']
    for key in required:
        if key not in case:
            raise CaseError(f'案例缺少字段：{key}')
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,79}', case['id']):
        raise CaseError('案例 id 只能使用小写字母、数字和短横线')
    for key in ['actors', 'nodes', 'tools', 'outcomes']:
        if not isinstance(case[key], dict) or not case[key]:
            raise CaseError(f'{key} 必须为非空对象')
    for key in ['tags', 'sources', 'reviews', 'takeaways', 'global_actions']:
        if not isinstance(case[key], list) or not case[key]:
            raise CaseError(f'{key} 必须为非空数组')
    if 'result_presentation' in case:
        presentation = case['result_presentation']
        allowed = {'review_title', 'review_intro', 'source_title', 'score_fallback'}
        if (not isinstance(presentation, dict) or not set(presentation) <= allowed
                or not all(isinstance(value, str) and value.strip() for value in presentation.values())):
            raise CaseError('结果页文案需要有效的标题和说明文本')
    def need(value, keys, label):
        if not isinstance(value, dict) or any(not value.get(k) for k in keys):
            raise CaseError(f'{label} 缺少必需内容：{", ".join(keys)}')
    for key, actor in case['actors'].items():
        need(actor, ['name', 'role', 'initial', 'color'], f'角色 {key}')
    for source in case['sources']:
        need(source, ['title', 'url', 'date'], '来源')
        if not source['url'].startswith(('https://', 'http://')):
            raise CaseError('来源必须提供可访问的网页地址')
    flags = set()
    for key, tool in case['tools'].items():
        need(tool, ['title', 'subtitle', 'icon', 'source_label', 'rows', 'finding', 'body'], f'工具 {key}')
        for row in tool['rows']:
            channel = row.get('time_from_channel')
            if channel is not None and (not isinstance(channel, str) or not any(
                    node.get('message_channel', node.get('scene', {}).get('channel')) == channel
                    for node in case['nodes'].values())):
                raise CaseError(f'工具 {key} 的时间字段需要有效的消息渠道')
        flags.update(tool.get('sets', []))
    for outcome in case['outcomes'].values():
        need(outcome, ['title', 'summary'], '结局')
        for field in ('result_label', 'score_reason'):
            if field in outcome and (not isinstance(outcome[field], str) or not outcome[field].strip()):
                raise CaseError(f'结局 {field} 需要非空文本')
        if 'verdict' in outcome and outcome['verdict'] not in ('success', 'partial', 'failure'):
            raise CaseError('结局 verdict 应为 success、partial 或 failure')
        if outcome.get('verdict') == 'partial':
            score = outcome.get('score')
            reason = outcome.get('score_reason')
            if type(score) is not int or not 0 <= score < 100 or not isinstance(reason, str) or not reason.strip():
                raise CaseError('部分止损或未完成结局需要 0 至 99 的整数分数和评分理由')
    for node in case['nodes'].values():
        flags.update(node.get('sets', []))
        for action in node.get('actions', []):
            flags.update(action.get('sets', []))
    for action in case['global_actions']:
        flags.update(action.get('sets', []))
    for key, tool in case['tools'].items():
        if not set(tool.get('requires', [])) <= flags:
            raise CaseError(f'工具 {key} 依赖了无法设置的标记')
    def check_action(action):
        need(action, ['id', 'target', 'label'], '动作')
        if action['id'].startswith(('tool:', 'system:')):
            raise CaseError('动作 id 使用了系统保留前缀')
        if not set(action.get('requires', [])) <= flags:
            raise CaseError(f'动作 {action["id"]} 依赖了无法设置的标记')
        channel = action.get('utterance_channel')
        if channel is not None and (not isinstance(channel, str) or not any(
                node.get('scene', {}).get('channel', 'chat') == channel for node in case['nodes'].values())):
            raise CaseError(f'动作 {action["id"]} 的发言渠道无效')
    nodes, actors = case['nodes'], case['actors']
    if case['start'] not in nodes:
        raise CaseError('start 必须指向有效节点')
    if not case['sources']:
        raise CaseError('案例需要真实来源')
    ids = set()
    edges = {key: [] for key in nodes}
    for key, node in nodes.items():
        question_keys = set()
        need(node, ['phase', 'actor', 'messages'], f'节点 {key}')
        if 'scene' in node:
            need(node['scene'], ['surface', 'channel', 'clock', 'chapter'], f'节点 {key} 的场景')
            shortcuts = node['scene'].get('quick_tools', [])
            if not isinstance(shortcuts, list):
                raise CaseError(f'{key}: quick_tools 应为数组')
            if shortcuts and node['scene']['surface'] not in ('sms', 'chat'):
                raise CaseError(f'{key}: 资料快捷入口只用于短信和聊天')
            for shortcut in shortcuts:
                need(shortcut, ['tool', 'label'], f'{key} 的资料快捷入口')
                if (not isinstance(shortcut['label'], str) or not isinstance(shortcut['tool'], str)
                        or shortcut['tool'] not in case['tools']):
                    raise CaseError(f'{key}: 请检查资料快捷入口的名称和工具编号')
            if node['scene']['surface'] not in {'incoming', 'call', 'sms_alert', 'sms', 'document', 'chat', 'handoff', 'form', 'receipt', 'permission', 'support', 'market', 'courtyard', 'end'}:
                raise CaseError(f'{key}: 不支持的场景界面')
        if not isinstance(node['messages'], list) or not all(isinstance(m, str) and m.strip() for m in node['messages']):
            raise CaseError(f'{key}: messages 必须为非空文本数组')
        if node.get('outcome') and node['outcome'] not in case['outcomes']:
            raise CaseError(f'{key}: 结局说明不存在')
        if 'stop_target' in node and not nodes.get(node['stop_target'], {}).get('outcome'):
            raise CaseError(f'{key}: 停止操作必须通向有效结局')
        if node.get('actor') not in actors:
            raise CaseError(f'{key}: actor 不存在')
        if not node.get('messages'):
            raise CaseError(f'{key}: messages 不能为空')
        if node.get('outcome') and node.get('actions'):
            raise CaseError(f'{key}: 结局节点不能继续跳转')
        if not node.get('outcome') and not node.get('actions'):
            raise CaseError(f'{key}: 非结局节点必须提供动作')
        for action in node.get('actions', []):
            check_action(action)
            if action['target'] not in nodes:
                raise CaseError(f'{key}: 无效目标 {action["target"]}')
            if 'typed_questions' in action:
                target = nodes[action['target']]
                if (node.get('scene', {}).get('surface') != 'chat'
                        or target.get('scene', {}).get('surface') != 'chat'
                        or action.get('confirm') or action.get('sets') or target.get('sets') or target.get('outcome')):
                    raise CaseError(f'{key}: 输入追问只能进入无操作效果的聊天节点')
                phrases = action['typed_questions']
                if not isinstance(phrases, list) or not phrases:
                    raise CaseError(f'{key}: typed_questions 必须是非空文本数组')
                for phrase in [action['label'], *phrases]:
                    if not isinstance(phrase, str) or not question_key(phrase):
                        raise CaseError(f'{key}: 追问表达不能为空')
                    normalized = question_key(phrase)
                    if normalized in question_keys:
                        raise CaseError(f'{key}: 重复的追问表达 {phrase}')
                    question_keys.add(normalized)
            if action['id'] in ids or action['id'].startswith(('tool:', 'system:')):
                raise CaseError(f'重复或保留的动作编号：{action["id"]}')
            ids.add(action['id'])
            edges[key].append(action['target'])
    for action in case.get('global_actions', []):
        check_action(action)
        if 'typed_questions' in action:
            raise CaseError('输入追问只可配置在具体聊天节点')
        if action['id'] in ids or action['target'] not in nodes:
            raise CaseError('全局动作重复或目标不存在')
        ids.add(action['id'])
        scope = action.get('nodes', list(nodes))
        if not isinstance(scope, list) or not scope or not set(scope) <= nodes.keys():
            raise CaseError('全局动作的可用节点无效')
        if action['id'] == 'stop' and 'nodes' in action:
            raise CaseError('停止操作必须在所有节点可用')
        for key in scope:
            if not nodes[key].get('outcome'):
                target = nodes[key].get('stop_target', action['target']) if action['id'] == 'stop' else action['target']
                edges[key].append(target)
    stop = next((a for a in case['global_actions'] if a['id'] == 'stop'), None)
    if not stop or stop.get('requires') or not nodes[stop['target']].get('outcome'):
        raise CaseError('必须提供无前置条件、直达结局的全局 stop 动作')
    reached, pending = set(), [case['start']]
    while pending:
        key = pending.pop()
        if key not in reached:
            reached.add(key)
            pending.extend(edges[key])
    if reached != set(nodes):
        raise CaseError(f'存在不可达节点：{set(nodes) - reached}')
    terminal = {k for k, n in nodes.items() if n.get('outcome')}
    if not terminal:
        raise CaseError('案例至少需要一个结局')
    # Each node needs a structural route to an ending (conditions tested separately).
    can_end = set(terminal)
    while True:
        expanded = can_end | {k for k, targets in edges.items() if any(t in can_end for t in targets)}
        if expanded == can_end:
            break
        can_end = expanded
    if can_end != set(nodes):
        raise CaseError('存在无法到达结局的节点')
    valid_events = ids | {f'tool:{k}' for k in case['tools']}
    for field, label in [('warning_signs', '可疑点'), ('review_points', '复盘要点')]:
        rules = case.get(field, [])
        if not isinstance(rules, list):
            raise CaseError(f'{label}必须为数组')
        rule_ids = set()
        for rule in rules:
            need(rule, ['id', 'title', 'detail', 'source', 'when_any'], label)
            if (not all(isinstance(rule[k], str) and rule[k].strip() for k in ('id', 'title', 'detail', 'source'))
                    or rule['id'] in rule_ids or not isinstance(rule['when_any'], list)
                    or not all(isinstance(action, str) for action in rule['when_any'])
                    or not set(rule['when_any']) <= valid_events):
                raise CaseError(f'{label}需要唯一编号、说明、线索来源以及有效的触发动作')
            rule_ids.add(rule['id'])
    if 'reaction_scoring' in case:
        policy = case['reaction_scoring']
        need(policy, ['stages', 'actions'], '阶段评分')
        if (not isinstance(policy['actions'], list) or not set(policy['actions']) <= ids
                or not isinstance(policy['stages'], list) or case.get('deductions')):
            raise CaseError('阶段评分需要列出有效动作和阶段，不能同时使用扣分表')
        reset_actions = policy.get('reset_actions', [])
        if (not isinstance(reset_actions, list) or not all(isinstance(a, str) for a in reset_actions)
                or not set(reset_actions) <= ids or set(reset_actions) & set(policy['actions'])):
            raise CaseError('重新计分动作必须有效，且不能同时作为防范判断动作')
        previous = 101
        entries = set()
        for stage in policy['stages']:
            need(stage, ['node', 'label', 'score'], '评分阶段')
            score = stage['score']
            also_nodes = stage.get('also_nodes', [])
            if not isinstance(also_nodes, list) or not all(isinstance(n, str) for n in also_nodes):
                raise CaseError('评分阶段的 also_nodes 必须是节点编号数组')
            stage_nodes = [stage['node'], *also_nodes]
            if (not set(stage_nodes) <= nodes.keys() or set(stage_nodes) & entries
                    or len(stage_nodes) != len(set(stage_nodes)) or type(score) is not int
                    or not 0 < score < previous or (not entries and score != 100)):
                raise CaseError('评分阶段需要独立有效的入口，分数从 100 严格递减且大于 0')
            entries.update(stage_nodes)
            previous = score
    scored = set()
    for rule in case.get('deductions', []):
        need(rule, ['action', 'points', 'reason'], '扣分项')
        action = rule['action']
        if (action not in valid_events or action in scored or type(rule['points']) is not int
                or not 1 <= rule['points'] <= 100 or not str(rule['reason']).strip()):
            raise CaseError('扣分项必须关联唯一有效动作、1 至 100 分和理由')
        scored.add(action)
    for outcome in case['outcomes'].values():
        score_rules = outcome.get('score_rules', [])
        if not isinstance(score_rules, list):
            raise CaseError('选择评分规则必须为数组')
        previous_score = 100
        for rule in score_rules:
            need(rule, ['when_any', 'score', 'reason'], '选择评分')
            if (outcome.get('verdict') != 'partial' or type(rule['score']) is not int
                    or not outcome['score'] < rule['score'] < previous_score
                    or not isinstance(rule['when_any'], list) or not set(rule['when_any']) <= valid_events
                    or not isinstance(rule['reason'], str) or not rule['reason'].strip()):
                raise CaseError('选择评分需要有效动作、递减的1至99分以及对应理由')
            previous_score = rule['score']
        for rule in outcome.get('consequence_rules', []):
            need(rule, ['when_any', 'text'], '后果规则')
            if not isinstance(rule['when_any'], list) or not set(rule['when_any']) <= valid_events:
                raise CaseError('后果规则必须引用有效的操作')
    review_ids = set()
    for rule in case['reviews']:
        need(rule, ['id', 'title', 'body', 'mechanism', 'tone', 'when_any'], '复盘规则')
        if rule['id'] in review_ids:
            raise CaseError('复盘规则 id 重复')
        review_ids.add(rule['id'])
        if not set(rule.get('when_any', [])) <= valid_events:
            raise CaseError(f'复盘规则 {rule["id"]} 引用了不存在的动作')


def load_cases(directory: Path) -> dict:
    cases = {}
    for path in sorted(directory.glob('*/case.json')):
        case = json.loads(path.read_text(encoding='utf-8'))
        validate_case(case)
        if case['id'] in cases:
            raise CaseError(f'重复案例编号：{case["id"]}')
        cases[case['id']] = case
    if not cases:
        raise CaseError('未找到案例包')
    return cases


def public_case(case: dict) -> dict:
    return {key: case[key] for key in ['id', 'version', 'title', 'summary', 'duration', 'tags', 'brief']}
