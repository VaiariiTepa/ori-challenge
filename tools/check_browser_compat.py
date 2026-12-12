"""Manual cross-engine navigation smoke test of a verified public release.

No camera, permission prompt, synthetic dance or physical-device claim.
Unavailable engines and failed scenarios cause a nonzero exit.
"""
import argparse
from pathlib import Path
import sys

from verify_release import verify

ROOT = Path(__file__).resolve().parents[1]
ENGINES = ("chromium", "firefox", "webkit")
PREFIXES = ("/", "/ori-challenge/")
NAVIGATION = (
    ('[data-action="settings"]', 'settings'), ('#settings-back', 'home'),
    ('[data-action="nav-stats"]', 'stats'), ('#stats-back', 'home'),
    ('[data-action="nav-history"]', 'history'), ('#history-back', 'home'),
    ('[data-action="start"]', 'config'), ('#config-back', 'home'),
)


def matrix(engines=None, prefixes=None):
    return [(engine, prefix) for engine in dict.fromkeys(engines or ENGINES)
            for prefix in dict.fromkeys(prefixes or PREFIXES)]


def run_matrix(plan, scenario):
    results = []
    for engine, prefix in plan:
        try:
            scenario(engine, prefix)
        except Exception as error:
            results.append((engine, prefix, 'FAIL'))
            print(f'FAIL {engine} {prefix}: {type(error).__name__}: {error}', flush=True)
        else:
            results.append((engine, prefix, 'PASS'))
            print(f'PASS {engine} {prefix}', flush=True)
    return results


def smoke(playwright, engine, base):
    browser = getattr(playwright, engine).launch(headless=True)
    try:
        context = browser.new_context(viewport={'width': 390, 'height': 844},
                                      reduced_motion='reduce')
        page = context.new_page()
        page.set_default_timeout(15000)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('ori-onboarding', 'true')")
        page.goto(base, wait_until='domcontentloaded')

        def screen(name):
            # Morph transitions temporarily keep the previous screen active.
            page.wait_for_function("""name => {
              const screens = Array.from(document.querySelectorAll('.screen'));
              const current = document.getElementById('screen-' + name);
              return current?.classList.contains('active') && !current.hidden && !current.inert
                && screens.every(el => el === current ||
                  (!el.classList.contains('active') && el.hidden && el.inert));
            }""", arg=name)
            if not page.locator(f'#screen-{name}').is_visible():
                raise AssertionError(f'Active screen is hidden: {name}')

        screen('home')
        for selector, destination in NAVIGATION:
            page.locator(selector).click()
            screen(destination)
        if errors:
            raise AssertionError(f'Unhandled JavaScript errors: {errors[:3]}')
        context.close()
    finally:
        browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', nargs='?', type=Path, help='Prepared release directory')
    parser.add_argument('--engine', action='append', choices=ENGINES)
    parser.add_argument('--prefix', action='append', choices=PREFIXES)
    parser.add_argument('--list', action='store_true')
    parser.add_argument('--expected-commit')
    args = parser.parse_args()
    plan = matrix(args.engine, args.prefix)
    if args.list:
        for engine, prefix in plan:
            print(engine, prefix)
        return 0
    if args.directory is None:
        parser.error('directory is required unless --list is used')
    try:
        info = verify(args.directory, args.expected_commit)
        sys.path.insert(0, str(ROOT / 'tests'))
        from _browser_support import serve_app
        from playwright.sync_api import sync_playwright
    except (OSError, ValueError, ImportError) as error:
        print(f'NOT RUN: {error}', file=sys.stderr)
        return 1
    print(f"Testing release {info['version']} at {info['commit']}", flush=True)
    with sync_playwright() as playwright:
        def scenario(engine, prefix):
            with serve_app(prefix, args.directory.resolve() / 'public') as base:
                smoke(playwright, engine, base)
        results = run_matrix(plan, scenario)
    passed = sum(status == 'PASS' for _, _, status in results)
    print(f'CROSS-BROWSER RESULT: {passed} PASS, {len(results) - passed} FAIL')
    return 0 if passed == len(plan) and plan else 1


if __name__ == '__main__':
    raise SystemExit(main())
