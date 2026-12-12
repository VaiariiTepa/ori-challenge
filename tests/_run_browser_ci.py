"""Run required browser scenarios against a self-contained local server.

python tests/_run_browser_ci.py --prefix /ori-challenge/
python tests/_run_browser_ci.py --all
Exit 77 from an individual test means incomplete, never passed.
"""
import argparse
import os
from pathlib import Path
import subprocess
import sys

from _browser_support import ROOT, serve_app
from run_py import discover

CORE = (
    'check-boot.py', 'test-audit-browser.py', 'test-modal-flows.py',
    'test-history-ux.py', 'test-settings-effects.py', 'test-pwa-install.py',
    'test-version.py', 'test-offline-first-launch.py',
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--prefix', default='/')
    parser.add_argument('--all', action='store_true')
    parser.add_argument('--list', action='store_true')
    args = parser.parse_args()
    directory = Path(__file__).resolve().parent
    runs = [(name, extra) for kind, name, extra in discover(directory)
            if kind == 'e2e' and (args.all or name in CORE)]
    if not args.all and set(CORE) != {name for name, _ in runs}:
        print('Missing required browser tests:', sorted(set(CORE) - {name for name, _ in runs}))
        return 1
    if args.list:
        for name, extra in runs:
            print(name, *extra)
        return 0
    passed, failed, skipped = [], [], []
    with serve_app(args.prefix) as base:
        env = {**os.environ, 'ORI_BASE': base, 'PYTHONIOENCODING': 'utf-8'}
        print(f'[browser-ci] {len(runs)} required scenarios at {base}', flush=True)
        for name, extra in runs:
            print(f'\n[browser-ci] {name}', flush=True)
            try:
                result = subprocess.run([sys.executable, str(directory / name), *extra],
                                        cwd=ROOT, env=env, timeout=900)
                code = result.returncode
            except subprocess.TimeoutExpired:
                code = 1
                print('Test timed out', flush=True)
            (passed if code == 0 else skipped if code == 77 else failed).append(name)
    print(f'\nBROWSER RESULT: {len(passed)} PASS, {len(failed)} FAIL, {len(skipped)} SKIP')
    if failed:
        print('Failed:', ', '.join(failed))
    if skipped:
        print('Incomplete:', ', '.join(skipped))
    return 1 if failed or skipped else 0


if __name__ == '__main__':
    raise SystemExit(main())
