"""Atomic state updates + idempotent requests. Each session pins its case version."""
import copy
import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4
from .engine import new_state, apply_action, public_state, debrief, now


class Conflict(ValueError):
    pass


class Repository:
    def __init__(self, path: Path, cases: dict, dialogue, limits: dict):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.path, self.cases, self.dialogue, self.limits = path, cases, dialogue, limits
        with self.connection() as db:
            db.execute('PRAGMA journal_mode=WAL')
            db.executescript('''
                CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, state TEXT NOT NULL, case_data TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS requests(session_id TEXT, request_id TEXT, payload TEXT NOT NULL, response TEXT NOT NULL,
                    PRIMARY KEY(session_id, request_id));
            ''')

    @contextmanager
    def connection(self):
        db = sqlite3.connect(self.path, timeout=15)
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    @staticmethod
    def dump(value):
        # Preserve author-defined display order through database round trips.
        return json.dumps(value, ensure_ascii=False)

    def read(self, db, session_id):
        row = db.execute('SELECT state,case_data FROM sessions WHERE id=?', (session_id,)).fetchone()
        if not row:
            raise KeyError('演练记录不存在。')
        return json.loads(row[0]), json.loads(row[1])

    def create(self, case_id):
        if case_id not in self.cases:
            raise KeyError('案例不存在。')
        case = self.cases[case_id]
        sid, state = str(uuid4()), new_state(case)
        with self.connection() as db:
            db.execute('INSERT INTO sessions VALUES(?,?,?)', (sid, self.dump(state), self.dump(case)))
        return public_state(sid, state, case)

    def get(self, sid):
        with self.connection() as db:
            state, case = self.read(db, sid)
        return public_state(sid, state, case)

    def perform(self, sid, request):
        payload = self.dump(request.model_dump(exclude={'request_id'}))
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            state, case = self.read(db, sid)
            previous = db.execute('SELECT payload,response FROM requests WHERE session_id=? AND request_id=?',
                                  (sid, request.request_id)).fetchone()
            if previous:
                if previous[0] != payload:
                    raise Conflict('同一请求编号对应了不同操作。')
                return json.loads(previous[1])
            if request.expected_revision != state['revision']:
                raise Conflict('演练状态已更新，请使用最新页面继续。')
            state = apply_action(state, case, request.action_id, request.text, self.dialogue, self.limits)
            result = public_state(sid, state, case)
            if request.action_id.startswith('tool:'):
                result['opened_tool'] = case['tools'][request.action_id.split(':', 1)[1]]
            db.execute('UPDATE sessions SET state=? WHERE id=?', (self.dump(state), sid))
            db.execute('INSERT INTO requests VALUES(?,?,?,?)', (sid, request.request_id, payload, self.dump(result)))
            return result

    def review(self, sid):
        with self.connection() as db:
            state, case = self.read(db, sid)
        current = self.cases.get(state['case_id'], {})
        notes = current if state['case_version'] in current.get('review_compatible_versions', []) else case
        return debrief(sid, state, case, notes)

    def fork(self, sid, event_id, request_id):
        key, payload = 'fork:' + request_id, self.dump({'event_id': event_id})
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            state, case = self.read(db, sid)
            if state['status'] != 'completed':
                raise Conflict('请先结束演练，再返回关键节点。')
            previous = db.execute('SELECT payload,response FROM requests WHERE session_id=? AND request_id=?', (sid, key)).fetchone()
            if previous:
                if previous[0] != payload:
                    raise Conflict('请求编号已用于其他节点。')
                return json.loads(previous[1])
            index = next((i for i, e in enumerate(state['events']) if e['id'] == event_id and e['kind'] == 'choice'), None)
            if index is None:
                raise KeyError('只能从有效的决策节点创建分支。')
            branch = copy.deepcopy(state['events'][index]['before'])
            branch['events'] = copy.deepcopy(state['events'][:index])
            branch.update(parent_id=sid, created_at=now(), revision=0)
            new_id = str(uuid4())
            db.execute('INSERT INTO sessions VALUES(?,?,?)', (new_id, self.dump(branch), self.dump(case)))
            response = public_state(new_id, branch, case)
            db.execute('INSERT INTO requests VALUES(?,?,?,?)', (sid, key, payload, self.dump(response)))
        return response
