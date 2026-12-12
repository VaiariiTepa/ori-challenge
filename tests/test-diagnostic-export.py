#!/usr/bin/env python3
"""L8 — diagnostic technique : action réelle dans Réglages.

Données fictives : un nom et un historique sentinelles sont injectés ; ils ne
doivent jamais apparaître dans l'aperçu, la copie ou le fichier. Vérifie aussi
qu'aucune requête ne part hors de l'origine, que la caméra n'est pas demandée,
que le JSON est valide (schéma v1) et que le clavier suffit.
"""

import json
import os
import sys
from urllib.parse import urlsplit
from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'
SENTINEL = 'SENTINELLE-L8-91c2'
TOP_KEYS = ['appVersion', 'camera', 'engine', 'environment', 'model', 'schema', 'schemaVersion']


def main():
    results = []

    def check(label, value, detail=''):
        results.append(bool(value))
        print(('  OK   ' if value else '  FAIL '), label, f'[{detail}]' if detail and not value else '')

    origin = urlsplit(BASE)
    foreign = []
    with sync_playwright() as p:
        browser = launch_chromium(p, headless=True)
        context = browser.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)
        context.grant_permissions(['clipboard-read', 'clipboard-write'], origin=f'{origin.scheme}://{origin.netloc}')
        context.add_init_script(f"""
          localStorage.setItem('ori-onboarding', 'true');
          localStorage.setItem('ori-name', JSON.stringify('{SENTINEL}'));
          localStorage.setItem('faarapu-history', JSON.stringify([{{id:'{SENTINEL}', mode:'challenge', score:4242, duration:15000, date:new Date().toISOString()}}]));
          window.__gum = 0;
          const md = navigator.mediaDevices;
          if (md && md.getUserMedia) {{
            const orig = md.getUserMedia.bind(md);
            md.getUserMedia = (...a) => {{ window.__gum++; return orig(...a); }};
          }}
        """)
        page = context.new_page()
        page.on('request', lambda r: foreign.append(r.url)
                if urlsplit(r.url).netloc not in ('', origin.netloc) and not r.url.startswith(('data:', 'blob:')) else None)
        page.goto(BASE, wait_until='domcontentloaded')
        page.wait_for_selector('#screen-home.active')
        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active')

        summary = page.locator('#set-diagnostic summary')
        check('section diagnostic présente et repliée', summary.count() == 1
              and page.locator('#set-diagnostic').get_attribute('open') is None)
        summary.focus()
        page.keyboard.press('Enter')
        check('ouverture au clavier', page.locator('#set-diagnostic').get_attribute('open') is not None)
        check('aperçu caché avant la demande', page.locator('#set-diagnostic-preview').is_hidden())

        page.locator('#set-diagnostic-prepare').focus()
        page.keyboard.press('Enter')
        page.wait_for_selector('#set-diagnostic-preview:not([hidden])')
        text = page.locator('#set-diagnostic-preview').text_content()
        try:
            data = json.loads(text)
        except ValueError:
            data = None
        check('aperçu : JSON valide', isinstance(data, dict), text[:80])
        data = data or {}
        check('schéma ori-diagnostic v1', data.get('schema') == 'ori-diagnostic' and data.get('schemaVersion') == 1)
        check('clés de premier niveau exactes', sorted(data) == TOP_KEYS, str(sorted(data)))
        check('version applicative renseignée', isinstance(data.get('appVersion'), str))
        check('caméra inactive signalée sans dimensions', data.get('camera', {}).get('active') is False
              and data['camera'].get('width') is None)
        check('aucune donnée privée dans l’aperçu', SENTINEL not in text and '4242' not in text)
        check('état annoncé', 'prêt' in (page.locator('#set-diagnostic-status').text_content() or ''))

        page.click('#set-diagnostic-copy')
        page.wait_for_function("() => /copié|impossible/.test(document.querySelector('#set-diagnostic-status').textContent)")
        copied = page.evaluate('navigator.clipboard.readText().catch(() => null)')
        check('copie = aperçu', copied == text, (copied or '')[:60])

        with page.expect_download() as info:
            page.click('#set-diagnostic-download')
        download = info.value
        path = download.path()
        content = open(path, encoding='utf-8').read() if path else ''
        check('fichier .json local proposé', download.suggested_filename.endswith('.json')
              and 'diagnostic' in download.suggested_filename, download.suggested_filename)
        check('fichier = aperçu, sans donnée privée', content == text and SENTINEL not in content)

        page.click('#set-diagnostic-prepare')
        page.wait_for_function("() => !document.querySelector('#set-diagnostic-prepare').disabled")
        check('préparation répétable', json.loads(page.locator('#set-diagnostic-preview').text_content()).get('schema') == 'ori-diagnostic')
        check('caméra jamais demandée', page.evaluate('window.__gum') == 0)
        check('aucune requête hors origine', not foreign, ', '.join(foreign[:3]))
        browser.close()

    passed = sum(results)
    print(f'\nRÉSULTAT : {passed}/{len(results)} OK')
    return 0 if passed == len(results) else 1


if __name__ == '__main__':
    sys.exit(main())
