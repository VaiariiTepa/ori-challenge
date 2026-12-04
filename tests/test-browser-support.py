# ori-test: static
"""Check that the browser fixture serves the same app at root and a subpath."""
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
from urllib.request import urlopen
from _browser_support import serve_app


def main():
    checks = 0
    with TemporaryDirectory(prefix='ori-server-') as name:
        root = Path(name)
        (root / 'index.html').write_text('<h1>fixture</h1>', encoding='utf-8')
        (root / 'test.wasm').write_bytes(b'wasm-fixture')
        for prefix in ['/', '/ori-challenge/']:
            with serve_app(prefix, root) as base:
                with urlopen(base) as response:
                    assert b'fixture' in response.read()
                    checks += 1
                with urlopen(base + 'test.wasm') as response:
                    assert response.headers.get_content_type() == 'application/wasm'
                    checks += 1
                if prefix != '/':
                    try:
                        urlopen(base.replace(prefix, '/') + 'index.html')
                        raise AssertionError('The fixture leaked its deployment prefix')
                    except HTTPError as error:
                        assert error.code == 404
                        checks += 1
    print(f'RESULT: {checks} PASS, 0 FAIL')


if __name__ == '__main__':
    main()
