from pathlib import Path
import tomllib
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from .cases import load_cases, public_case
from .dialogue import Dialogue
from .engine import ActionError
from .repository import Repository, Conflict

ROOT = Path(__file__).resolve().parents[1]


class StartRequest(BaseModel):
    case_id: str = Field(min_length=1, max_length=80)


class ActionRequest(BaseModel):
    action_id: str = Field(min_length=1, max_length=100)
    expected_revision: int = Field(ge=0)
    request_id: str = Field(min_length=8, max_length=100)
    text: str = Field(default='', max_length=400)


class ForkRequest(BaseModel):
    event_id: str
    request_id: str = Field(min_length=8, max_length=100)


def create_app(database: Path | None = None, cases_dir: Path | None = None) -> FastAPI:
    settings = tomllib.loads((ROOT / 'config.toml').read_text(encoding='utf-8'))
    cases = load_cases(cases_dir or ROOT / 'cases')
    repo = Repository(database or ROOT / settings['server']['database'], cases, Dialogue(settings['dialogue']), settings['training'])
    app = FastAPI(title='识局 · 情境演练 API', version='0.1.0')
    app.state.repository = repo

    @app.exception_handler(ActionError)
    async def action_error(request, exc):
        return JSONResponse(status_code=400, content={'detail': str(exc)})

    @app.exception_handler(Conflict)
    async def conflict(request, exc):
        return JSONResponse(status_code=409, content={'detail': str(exc)})

    @app.exception_handler(KeyError)
    async def missing(request, exc):
        return JSONResponse(status_code=404, content={'detail': str(exc).strip("'")})

    @app.get('/api/health')
    def health():
        return {'status': 'ok', 'application': 'shiju', 'cases': len(cases), 'dialogue': settings['dialogue']['provider']}

    @app.get('/api/cases')
    def catalogue():
        return [public_case(c) for c in cases.values()]

    @app.post('/api/sessions', status_code=201)
    def start(body: StartRequest):
        return repo.create(body.case_id)

    @app.get('/api/sessions/{sid}')
    def session(sid: str):
        return repo.get(sid)

    @app.post('/api/sessions/{sid}/actions')
    def action(sid: str, body: ActionRequest):
        return repo.perform(sid, body)

    @app.get('/api/sessions/{sid}/review')
    def review(sid: str):
        return repo.review(sid)

    @app.post('/api/sessions/{sid}/fork', status_code=201)
    def fork(sid: str, body: ForkRequest):
        return repo.fork(sid, body.event_id, body.request_id)

    # Authoring metadata is separate from the player API. No answer key in case catalogue.
    @app.get('/api/authoring')
    def authoring():
        return {'cases': [{'id': c['id'], 'version': c['version'], 'title': c['title'],
                           'nodes': len(c['nodes']), 'endings': sum(bool(n.get('outcome')) for n in c['nodes'].values()),
                           'source_count': len(c['sources']), 'valid': True} for c in cases.values()],
                'pack_fields': ['基本信息与来源', '角色与资料', '节点与分支', '独立查证工具', '结局与复盘依据']}

    @app.get('/api/authoring/example')
    def example():
        return JSONResponse(next(iter(cases.values())), headers={
            'Content-Disposition': 'attachment; filename="shiju-example-case.json"'
        })

    dist = ROOT / 'dist'
    if (dist / 'assets').is_dir():
        app.mount('/assets', StaticFiles(directory=dist / 'assets'), name='assets')

    @app.get('/')
    def index():
        if not (dist / 'index.html').is_file():
            raise HTTPException(503, '前端尚未构建，请先运行 npm run build。')
        return FileResponse(dist / 'index.html')

    return app


