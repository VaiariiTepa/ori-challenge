#!/usr/bin/env python3
"""Anti-régression version (SV-05) — tests/test-version.py

Vérifie que la version affichée est TOUJOURS celle de la source unique
`version` dans package.json :
  1. Splashscreen  →  `v{VERSION}`  (surchargé par main.js)
  2. Réglages      →  `v{VERSION}`  (renderSettings)
  3. Fallback statique du splash dans index.html  →  doit matcher `VERSION`
  4. La meta application-version générée par le build porte la même valeur.

Usage (serveur XAMPP actif) :
    python tests/test-version.py
Exit code 0 = cohérent, 1 = incohérence/erreur console.
"""

import json
import re
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright  # noqa: E402
from _browser_support import app_url

ROOT = Path(__file__).resolve().parent.parent
# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
APP_URL = app_url('index.html')


def expected_version():
    return json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))['version']


def html_fallback():
    html = (ROOT / 'index.html').read_text(encoding='utf-8')
    m = re.search(r'class="splash-version">v?([^<]+)<', html)
    return m.group(1).strip() if m else None


def main():
    version = expected_version()
    fallback = html_fallback()
    print(f'VERSION (package.json) = {version}')
    print(f'Fallback (index.html) = {fallback}')

    if fallback != version:
        print(f'FAIL: le fallback index.html affiche "{fallback}" mais VERSION vaut "{version}". '
              'Lance npm run build.')
        return 1

    with sync_playwright() as p:
        browser = launch_chromium(p, headless=True)
        page = browser.new_page(viewport={'width': 390, 'height': 844})
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script("localStorage.setItem('ori-onboarding','true');")
        try:
            page.goto(APP_URL, wait_until='networkidle')
        except Exception:
            browser.close()
            print(f'FAIL: impossible de charger {APP_URL} — démarre XAMPP (Apache) puis relance.')
            return 1

        # 1. Splash (surchargé par main.js → v{VERSION})
        splash = page.evaluate("document.querySelector('.splash-version').textContent")
        meta = page.locator('meta[name="application-version"]').get_attribute('content')
        ok_splash = splash == f'v{version}' and meta == version
        print(f'Splash      = "{splash}" (attendu "v{version}") →', 'OK' if ok_splash else 'FAIL')

        # 2. Réglages (renderSettings → v{VERSION})
        page.wait_for_timeout(3400)
        page.click('[data-action="settings"]')
        page.wait_for_function(
            "() => document.querySelector('.screen.active')?.id === 'screen-settings'",
            timeout=2000)
        set_v = page.evaluate("document.querySelector('#set-version').textContent")
        ok_settings = set_v == f'v{version}'
        print(f'Réglages    = "{set_v}" (attendu "v{version}") →', 'OK' if ok_settings else 'FAIL')

        ok_console = not errors
        print('Erreurs console :', 'aucune' if ok_console else errors)

        browser.close()

        if ok_splash and ok_settings and ok_console:
            print('\n✅ Version cohérente partout (SV-05) — anti-régression OK.')
            return 0
        print('\n❌ Version incohérente — voir ci-dessus.')
        return 1


if __name__ == '__main__':
    sys.exit(main())
