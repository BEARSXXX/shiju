"""Temporary, process-local sessions. Only the last response is kept for retry."""
from copy import deepcopy
from dataclasses import dataclass
from threading import RLock
from time import monotonic
from uuid import uuid4
from .engine import ActionError, apply_action, new_state, public_state, training_result, tool_details


class Conflict(ValueError):
    pass


@dataclass
class Attempt:
    state: dict | None
    response: dict
    touched: float
    request_id: str = ''
    payload: tuple = ()


class Repository:
    def __init__(self, cases, dialogue, limits):
        self.cases, self.dialogue, self.limits = cases, dialogue, limits
        self.attempts = {}
        self.lock = RLock()

    def expire(self):
        cutoff = monotonic() - 3600
        for sid in [key for key, item in self.attempts.items() if item.touched < cutoff]:
            del self.attempts[sid]

    def create(self, case_id):
        with self.lock:
            self.expire()
            if case_id not in self.cases:
                raise KeyError('案例不存在。')
            case = self.cases[case_id]
            sid, state = str(uuid4()), new_state(case)
            response = public_state(sid, state, case)
            self.attempts[sid] = Attempt(state, response, monotonic())
            return response

    def lookup(self, sid):
        self.expire()
        if sid not in self.attempts:
            raise KeyError('本次体验已结束，请重新开始。')
        attempt = self.attempts[sid]
        attempt.touched = monotonic()
        return attempt

    def get(self, sid):
        with self.lock:
            return self.lookup(sid).response

    def discard(self, sid):
        with self.lock:
            self.attempts.pop(sid, None)

    def perform(self, sid, request):
        with self.lock:
            attempt = self.lookup(sid)
            payload = (request.action_id, request.text, request.expected_revision)
            if request.request_id == attempt.request_id:
                if payload != attempt.payload:
                    raise Conflict('请求编号已用于其他操作。')
                return attempt.response
            if attempt.state is None:
                raise ActionError('本次作答已结束。')
            if request.expected_revision != attempt.state['revision']:
                raise Conflict('作答状态已更新。')
            state = deepcopy(attempt.state)
            case = self.cases[state['case_id']]
            apply_action(state, case, request.action_id, request.text, self.dialogue, self.limits)
            if state['status'] == 'completed':
                response = {'id': sid, 'status': 'completed', 'revision': state['revision'],
                            'outcome': state['outcome'], 'result': training_result(state, case)}
                state = None
            else:
                response = public_state(sid, state, case)
                if request.action_id.startswith('tool:'):
                    response['opened_tool'] = tool_details(state, case, request.action_id.split(':', 1)[1])
            self.attempts[sid] = Attempt(state, response, monotonic(), request.request_id, payload)
            return response
