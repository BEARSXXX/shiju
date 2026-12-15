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
from .message_analysis import AnalysisError, check_channel, check_screenshot, check_screenshots, check_text
from .sensitive_text import detect as detect_sensitive
from .ai_media_detect import detect_ai_images
from .safe_preview import fetch_safe_preview, render_pdf_pages
from .threatbook import (
    get_status as threatbook_get_status,
    query_file_hash as threatbook_query_hash,
    query_host_intel as threatbook_query_host,
    upload_file_to_sandbox as threatbook_upload_file,
)

ROOT = Path(__file__).resolve().parents[1]


class WebAssets(StaticFiles):
    """Do not let a different computer's MIME registry break module loading."""
    CONTENT_TYPES = {
        '.js': 'text/javascript; charset=utf-8',
        '.mjs': 'text/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.svg': 'image/svg+xml',
    }

    def file_response(self, full_path, stat_result, scope, status_code=200):
        response = super().file_response(full_path, stat_result, scope, status_code)
        content_type = self.CONTENT_TYPES.get(Path(full_path).suffix.lower())
        if content_type:
            response.headers['Content-Type'] = content_type
        response.headers['X-Content-Type-Options'] = 'nosniff'
        return response


class StartRequest(BaseModel):
    case_id: str = Field(min_length=1, max_length=80)


class ActionRequest(BaseModel):
    action_id: str = Field(min_length=1, max_length=100)
    expected_revision: int = Field(ge=0)
    request_id: str = Field(min_length=8, max_length=100)
    text: str = Field(default='', max_length=400)


class ScreenshotRequest(BaseModel):
    # data URL 形式的图片；base64 会比原图大三分之一，所以上限比 8 MB 宽一些。
    image: str = Field(min_length=20, max_length=12_000_000)


class MultiScreenshotRequest(BaseModel):
    # 兼容单张 image 与多张连续截图 images（最多 5 张）
    image: str = Field(default='', max_length=12_000_000)
    images: list[str] = Field(default_factory=list, max_length=5)


class AiDetectRequest(BaseModel):
    images: list[str] = Field(min_length=1, max_length=8)


class MessageTextRequest(BaseModel):
    text: str = Field(min_length=1, max_length=8000)


class ChannelRequest(BaseModel):
    claimed: str = Field(default='', max_length=60)
    number: str = Field(default='', max_length=40)
    app: str = Field(default='', max_length=40)
    rule: str = Field(default='', max_length=2400)


class SafePreviewRequest(BaseModel):
    url: str = Field(min_length=3, max_length=4096)


class PdfPreviewRequest(BaseModel):
    pdf: str = Field(min_length=20, max_length=16_500_000)


class ThreatBookHashRequest(BaseModel):
    sha256: str = Field(min_length=64, max_length=64)
    force_refresh: bool = False


class ThreatBookUploadRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    file_b64: str = Field(min_length=4, max_length=28_000_000)


class ThreatBookHostRequest(BaseModel):
    target: str = Field(min_length=1, max_length=1024)


def create_app(cases_dir: Path | None = None) -> FastAPI:
    settings = tomllib.loads((ROOT / 'config.toml').read_text(encoding='utf-8'))
    cases = load_cases(cases_dir or ROOT / 'cases')
    repo = Repository(cases, Dialogue(settings['dialogue']), settings['training'])
    app = FastAPI(title='识局 · 情境演练 API', version='0.1.0')
    app.state.repository = repo

    @app.middleware('http')
    async def prevent_session_cache(request, call_next):
        response = await call_next(request)
        if request.url.path.startswith('/api/sessions'):
            response.headers['Cache-Control'] = 'no-store'
        return response

    @app.exception_handler(ActionError)
    async def action_error(request, exc):
        return JSONResponse(status_code=400, content={'detail': str(exc)})

    @app.exception_handler(Conflict)
    async def conflict(request, exc):
        return JSONResponse(status_code=409, content={'detail': str(exc)})

    @app.exception_handler(AnalysisError)
    async def analysis_error(request, exc):
        return JSONResponse(status_code=exc.status, content={'detail': str(exc)})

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

    @app.delete('/api/sessions/{sid}', status_code=204)
    def discard(sid: str):
        repo.discard(sid)

    # 反诈工具箱：消息疑点检查，支持单张或多张连续聊天截图及文字分析。配置写在 config.toml 的 [vision]。
    @app.post('/api/tools/screenshot-check')
    def screenshot_check(body: MultiScreenshotRequest):
        if body.images:
            return check_screenshots(settings.get('vision', {}), body.images)
        return check_screenshot(settings.get('vision', {}), body.image)

    @app.post('/api/tools/message-check')
    def message_check(body: MessageTextRequest):
        return check_text(settings.get('vision', {}), body.text)

    # 反诈工具箱：截图隐私处理的自动识别，本机 OCR，截图不发往外部
    @app.post('/api/tools/sensitive-text')
    def sensitive_text(body: ScreenshotRequest):
        return detect_sensitive(body.image)

    # 反诈工具箱：材料真实性核查的本机 AI 画面检测（离线 ONNX 模型，零 API 费用）
    @app.post('/api/tools/ai-detect')
    def ai_detect(body: AiDetectRequest):
        return detect_ai_images(body.images)

    # 反诈工具箱：官方渠道核验的模型综合判断，本地号码规则在前端完成
    @app.post('/api/tools/channel-check')
    def channel_check(body: ChannelRequest):
        return check_channel(settings.get('vision', {}), body.claimed, body.number, body.app, body.rule)

    # 反诈工具箱：陌生内容安全预检——服务端防 SSRF 隔离抓取网页与去脚本消毒，以及 PDF 静态图片渲染
    @app.post('/api/tools/safe-preview')
    def safe_preview(body: SafePreviewRequest):
        return fetch_safe_preview(body.url)

    @app.post('/api/tools/pdf-preview')
    def pdf_preview(body: PdfPreviewRequest):
        return render_pdf_pages(body.pdf)

    # 反诈工具箱：微步在线威胁情报（文件指纹/云沙箱/域名失陷/IP信誉，带本机缓存与配额统计）
    @app.get('/api/tools/threatbook/status')
    def threatbook_status():
        return threatbook_get_status()

    @app.post('/api/tools/threatbook/hash')
    def threatbook_hash(body: ThreatBookHashRequest):
        return threatbook_query_hash(body.sha256, force_refresh=body.force_refresh)

    @app.post('/api/tools/threatbook/upload')
    def threatbook_upload(body: ThreatBookUploadRequest):
        return threatbook_upload_file(body.filename, body.file_b64)

    @app.post('/api/tools/threatbook/host')
    def threatbook_host(body: ThreatBookHostRequest):
        return threatbook_query_host(body.target)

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
        app.mount('/assets', WebAssets(directory=dist / 'assets'), name='assets')

    @app.get('/')
    def index():
        if not (dist / 'index.html').is_file():
            raise HTTPException(503, '前端尚未构建，请先运行 npm run build。')
        return FileResponse(dist / 'index.html', media_type='text/html', headers={'Cache-Control': 'no-store'})

    return app


