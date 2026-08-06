"""Smoke test : boot + navigation — garantit qu'aucun export supprimé n'était utilisé.

Parcours : splash → home → settings → back → stats → back → history → back → home.
Échoue (exit 1) si un écran ne s'active pas ou si une erreur console survient.
"""
import sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

from playwright.sync_api import sync_playwright

BASE = 'http://localhost/ori-challenge/'

def active_screen(page):
    return page.evaluate('''() => {
      const el = document.querySelector('.screen.active');
      return el ? el.id.replace('screen-', '') : 'none';
    }''')

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    # Onboarding marqué comme terminé → le splash enchaîne directement sur home
    page.add_init_script("localStorage.setItem('ori-onboarding', 'true')")
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))

    page.set_default_timeout(5000)
    page.goto(BASE, wait_until='domcontentloaded')
    page.wait_for_timeout(3200)  # splash 2400 ms -> home

    steps = []
    def step(name, target):
        screen = active_screen(page)
        steps.append(f'{name}:{screen}')
        ok = screen == target
        print(f'  {name:12} -> {screen:14} {"OK" if ok else "FAIL"}')
        return ok

    all_ok = True
    all_ok &= step('boot', 'home')

    print('  --- navigation ---')

    page.click('[data-action="settings"]')
    page.wait_for_timeout(400)
    all_ok &= step('settings', 'settings')

    page.click('#settings-back')
    page.wait_for_timeout(400)
    all_ok &= step('back->home', 'home')

    page.click('[data-action="nav-stats"]')
    page.wait_for_timeout(400)
    all_ok &= step('stats', 'stats')

    page.click('#stats-back')
    page.wait_for_timeout(400)
    all_ok &= step('back->home', 'home')

    page.click('[data-action="nav-history"]')
    page.wait_for_timeout(400)
    all_ok &= step('history', 'history')

    page.click('#history-back')
    page.wait_for_timeout(400)
    all_ok &= step('back->home', 'home')

    print(f'CONSOLE_ERRORS: {len(errors)}')
    for e in errors[:5]:
        print('  ERR:', e)

    browser.close()
    sys.exit(0 if all_ok and not errors else 1)
