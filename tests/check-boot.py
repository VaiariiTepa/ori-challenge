"""Smoke test : boot + navigation — garantit qu'aucun export supprimé n'était utilisé.

Parcours : splash → home → settings → back → stats → back → history → back → home.
Échoue (exit 1) si un écran ne s'active pas ou si une erreur console survient.
"""
import os
import sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright

# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'

def active_screen(page):
    return page.evaluate('''() => {
      const el = document.querySelector('.screen.active');
      return el ? el.id.replace('screen-', '') : 'none';
    }''')

with sync_playwright() as p:
    browser = launch_chromium(p)
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    # Onboarding marqué comme terminé → le splash enchaîne directement sur home
    page.add_init_script("localStorage.setItem('ori-onboarding', 'true')")
    errors = []
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))

    page.set_default_timeout(5000)
    page.goto(BASE, wait_until='domcontentloaded')
    page.wait_for_timeout(1200)  # splash 800 ms -> home, marge de démarrage

    steps = []
    def step(name, target, timeout=2000):
        # Les transitions CSS (morphing compris) peuvent durer plus longtemps
        # sous charge. Attendre l'état rendu évite un faux négatif à la frontière
        # entre 400 ms de test et 420 ms d'animation.
        try:
            page.wait_for_function('''target => {
              const el = document.querySelector('.screen.active');
              return el && el.id === `screen-${target}`;
            }''', arg=target, timeout=timeout)
        except Exception:
            pass
        screen = active_screen(page)
        steps.append(f'{name}:{screen}')
        ok = screen == target
        print(f'  {name:12} -> {screen:14} {"OK" if ok else "FAIL"}')
        return ok

    all_ok = True
    all_ok &= step('boot', 'home')

    print('  --- navigation ---')

    page.click('[data-action="settings"]')
    all_ok &= step('settings', 'settings')

    page.click('#settings-back')
    all_ok &= step('back->home', 'home')

    page.click('[data-action="nav-stats"]')
    all_ok &= step('stats', 'stats')

    page.click('#stats-back')
    all_ok &= step('back->home', 'home')

    page.click('[data-action="nav-history"]')
    all_ok &= step('history', 'history')

    page.click('#history-back')
    all_ok &= step('back->home', 'home')

    print(f'CONSOLE_ERRORS: {len(errors)}')
    for e in errors[:5]:
        print('  ERR:', e)

    browser.close()
    sys.exit(0 if all_ok and not errors else 1)
