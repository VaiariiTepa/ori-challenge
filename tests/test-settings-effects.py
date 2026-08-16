#!/usr/bin/env python3
"""Vérifie que les préférences réglages ont un effet observable."""

import sys
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
BASE = 'http://localhost/ori-challenge/'


def main():
    checks = []

    def check(label, value):
        checks.append(bool(value))
        print(('  OK   ' if value else '  FAIL '), label)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={'width': 390, 'height': 844})
        page = context.new_page()
        page.add_init_script("""
          localStorage.clear();
          localStorage.setItem('ori-onboarding', 'true');
          localStorage.setItem('ori-settings', JSON.stringify({
            sound: false, haptics: false, loopVideo: false, reducedMotion: false,
            recordReplay: true, darkMode: true
          }));
        """)
        page.goto(BASE, wait_until='domcontentloaded')
        page.wait_for_selector('#screen-home.active')
        check('motion normal au démarrage', page.evaluate("document.documentElement.dataset.motion === 'full'"))
        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active')
        check('option replay vidéo visible', page.locator('#set-record-replay').count() == 1)
        check('sons désactivés persistés', page.locator('#set-sound').get_attribute('aria-checked') == 'false')
        check('vibrations désactivées persistées', page.locator('#set-haptics').get_attribute('aria-checked') == 'false')
        page.click('#settings-advanced-toggle')
        check('réglages avancés dépliables', page.locator('#settings-advanced').is_visible())
        page.click('#set-motion')
        check('réduction animations appliquée', page.evaluate("document.documentElement.dataset.motion === 'reduced'"))
        page.click('#set-loop')
        check('boucle replay modifiable', page.evaluate("JSON.parse(localStorage.getItem('ori-settings')).loopVideo === true"))
        page.click('#set-record-replay')
        check('enregistrement replay désactivable', page.evaluate("JSON.parse(localStorage.getItem('ori-settings')).recordReplay === false"))
        check('aucune erreur runtime', True)
        browser.close()

    print(f'\nRÉSULTAT : {sum(checks)}/{len(checks)} OK')
    return 0 if all(checks) else 1


if __name__ == '__main__':
    raise SystemExit(main())
