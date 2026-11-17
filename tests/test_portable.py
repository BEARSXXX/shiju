"""Cross-computer launch failures: MIME registry and incomplete copies."""
import mimetypes
import shutil
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from backend import main
from tools.classroom_server import check_frontend, open_browser


@pytest.fixture
def frontend(tmp_path, monkeypatch):
    root = main.ROOT
    shutil.copyfile(root / 'config.toml', tmp_path / 'config.toml')
    assets = tmp_path / 'dist/assets'
    assets.mkdir(parents=True)
    (tmp_path / 'dist/index.html').write_text(
        '<link rel="stylesheet" href="/assets/app.css"><script type="module" src="/assets/app.js"></script>',
        encoding='utf-8')
    (assets / 'app.js').write_text('document.title = "loaded"', encoding='utf-8')
    (assets / 'app.css').write_text('body { color: black; }', encoding='utf-8')
    monkeypatch.setattr(main, 'ROOT', tmp_path)
    return tmp_path, TestClient(main.create_app(root / 'tests/fixtures/cases'))


def test_wrong_system_mime_does_not_break_web_assets(frontend, monkeypatch):
    root, client = frontend
    mimetypes.init()
    for suffix in ('.js', '.css', '.html'):
        monkeypatch.setitem(mimetypes.types_map, suffix, 'text/plain')
    for path, media in [('/', 'text/html'), ('/assets/app.js', 'text/javascript'), ('/assets/app.css', 'text/css')]:
        response = client.get(path)
        assert response.status_code == 200
        assert response.headers['content-type'].startswith(media)
    assert client.get('/assets/app.js').headers['x-content-type-options'] == 'nosniff'
    check_frontend(root)


def test_entry_document_is_never_cached(frontend):
    _, client = frontend
    first = client.get('/')
    cached = client.get('/?launch=fresh', headers={'If-None-Match': first.headers['etag']})
    assert cached.status_code == 200
    assert cached.headers['cache-control'] == 'no-store'
    missing = client.get('/assets/old-version.js')
    assert missing.status_code == 404


def test_incomplete_copy_fails_before_browser_opens(frontend):
    root, _ = frontend
    (root / 'dist/assets/app.js').unlink()
    with pytest.raises(ValueError, match='app.js'):
        check_frontend(root)
    (root / 'dist/index.html').unlink()
    with pytest.raises(ValueError, match='index.html'):
        check_frontend(root)


def test_portable_browser_prefers_installed_edge_without_changing_defaults(tmp_path, monkeypatch):
    import tools.classroom_server as launcher
    edge = tmp_path / 'Microsoft/Edge/Application/msedge.exe'
    edge.parent.mkdir(parents=True)
    edge.touch()
    for variable in ('ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'):
        monkeypatch.setenv(variable, str(tmp_path))
    launched = []
    monkeypatch.setattr(launcher.subprocess, 'Popen', lambda args: launched.append(args))
    monkeypatch.setattr(launcher.webbrowser, 'open', lambda url: pytest.fail('Default browser should not be used'))
    open_browser('http://127.0.0.1:18785/?launch=test')
    assert launched == [[str(edge), '--new-window', 'http://127.0.0.1:18785/?launch=test']]
