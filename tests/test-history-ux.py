#!/usr/bin/env python3
"""Historique vide, navigation clavier et replay absent."""

import os
import sys
from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'


def main():
    checks = []

    def check(label, value):
        checks.append(bool(value))
        print(('  OK   ' if value else '  FAIL '), label)

    with sync_playwright() as p:
        browser = launch_chromium(p, headless=True)
        context = browser.new_context(viewport={'width': 390, 'height': 844})
        page = context.new_page()
        page.add_init_script("localStorage.clear(); localStorage.setItem('ori-onboarding', 'true')")
        page.goto(BASE, wait_until='domcontentloaded')
        page.wait_for_selector('#screen-home.active')
        page.click('[data-action="nav-history"]')
        page.wait_for_selector('#screen-history.active')
        page.wait_for_selector('#history-empty-start')
        check('CTA historique vide', page.locator('#history-empty-start').count() == 1)
        page.click('#history-empty-start')
        check('CTA historique vide vers Challenge', page.locator('#screen-config.active').is_visible())

        page.evaluate("""() => {
          localStorage.setItem('faarapu-history', JSON.stringify([{id:'h1', mode:'challenge', score:12, duration:15000, date:new Date().toISOString()}]));
          return import('./modules/router.js').then(({ router }) => router.show('home', {replace:true}));
        }""")
        page.click('[data-action="nav-history"]')
        page.wait_for_selector('.history-item')
        # Bouton natif .history-main (structure sans imbrication interactive) :
        # focus clavier natif + Enter déclenchent le clic → détail.
        main = page.locator('.history-item .history-main').first
        check('session historique bouton natif',
              main.evaluate('el => el.tagName === "BUTTON"')
              and main.get_attribute('aria-label') is not None)
        main.focus(); page.keyboard.press('Enter')
        check('Entrée ouvre détail', page.locator('#screen-history-detail.active').is_visible())
        check('replay absent expliqué', page.locator('#detail-video-empty').is_visible())
        browser.close()

    print(f'\nRÉSULTAT : {sum(checks)}/{len(checks)} OK')
    return 0 if all(checks) else 1


if __name__ == '__main__':
    raise SystemExit(main())
