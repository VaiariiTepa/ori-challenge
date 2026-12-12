#!/usr/bin/env python3
"""Parcours caméra interrompue : l'utilisateur garde la main."""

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
        page.add_init_script("localStorage.setItem('ori-onboarding', 'true')")
        page.goto(BASE, wait_until='domcontentloaded')
        page.wait_for_selector('#screen-home.active')
        page.evaluate("document.dispatchEvent(new CustomEvent('ori-camera-interrupted', {detail: {reason: 'ended'}}))")
        page.wait_for_selector('#camera-failure:not(.hidden)')
        check('dialog caméra interrompue visible', page.locator('#camera-failure').is_visible())
        check('bouton réessayer présent', page.locator('#camera-retry').count() == 1)
        check('bouton abandonner présent', page.locator('#camera-abandon').count() == 1)
        page.click('#camera-abandon')
        check('abandon ferme le dialogue', page.locator('#camera-failure.hidden').count() == 1)
        browser.close()

    print(f'\nRÉSULTAT : {sum(checks)}/{len(checks)} OK')
    return 0 if all(checks) else 1


if __name__ == '__main__':
    raise SystemExit(main())
