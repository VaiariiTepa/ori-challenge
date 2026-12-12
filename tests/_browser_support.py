"""Shared browser-test URL and a temporary loopback static server.

This server exercises the application at / and under a deployment prefix.
It does not certify production HTTP headers or replace a device test.
"""
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
from threading import Thread
from urllib.parse import urljoin, urlsplit

ROOT = Path(__file__).resolve().parent.parent


def app_base():
    return os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'


def app_url(relative=''):
    return urljoin(app_base(), relative)


def launch_chromium(playwright, **options):
    """Use Playwright's bundle by default, or an explicitly supplied browser."""
    executable = os.environ.get('ORI_CHROMIUM_EXECUTABLE')
    if executable:
        options.setdefault('executable_path', executable)
    return playwright.chromium.launch(**options)


@contextmanager
def serve_app(prefix='/', root=ROOT):
    if not prefix.startswith('/') or '?' in prefix or '#' in prefix or '..' in prefix.split('/'):
        raise ValueError('Expected an absolute URL path prefix')
    prefix = '/' + prefix.strip('/') + '/' if prefix != '/' else '/'

    class Handler(SimpleHTTPRequestHandler):
        extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                          '.wasm': 'application/wasm', '.mjs': 'text/javascript',
                          '.js': 'text/javascript', '.task': 'application/octet-stream'}

        def do_GET(self):
            if not urlsplit(self.path).path.startswith(prefix):
                self.send_error(404)
                return
            self.path = '/' + self.path[len(prefix):]
            super().do_GET()

        def log_message(self, fmt, *args):
            # Child test output carries the browser errors and assertion names.
            pass

    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=str(root)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f'http://127.0.0.1:{server.server_port}{prefix}'
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)
