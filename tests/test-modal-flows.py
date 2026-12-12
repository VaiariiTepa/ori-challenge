#!/usr/bin/env python3
"""Parcours modaux : focus, Escape et retour matériel."""

import os
import sys
from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'


def inside(page, selector):
    return page.evaluate("selector => Boolean(document.querySelector(selector)?.contains(document.activeElement))", selector)


def main():
    checks = []

    def check(label, value):
        checks.append(bool(value))
        print(('  OK   ' if value else '  FAIL '), label)

    with sync_playwright() as p:
        browser = launch_chromium(p, headless=True)

        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        page = ctx.new_page()
        page.add_init_script("localStorage.clear()")
        page.goto(BASE, wait_until='domcontentloaded')
        page.wait_for_selector('#onboarding-overlay.open', timeout=5000)
        check('onboarding avec rôle dialog', page.locator('#onboarding-overlay').get_attribute('role') == 'dialog')
        check('onboarding aria-modal', page.locator('#onboarding-overlay').get_attribute('aria-modal') == 'true')
        check('focus initial dans onboarding', inside(page, '#onboarding-overlay'))
        page.keyboard.press('Tab')
        check('Tab reste dans onboarding', inside(page, '#onboarding-overlay'))
        page.keyboard.press('Escape')
        check('Escape ferme onboarding', not page.locator('#onboarding-overlay.open').is_visible())
        # Les contextes restent ouverts jusqu'à la fin pour éviter de bloquer
        # sur un service worker en cours d'initialisation.

        init = """
          localStorage.clear();
          localStorage.setItem('ori-onboarding', 'true');
          localStorage.setItem('ori-camera-intro-seen', '1');
          localStorage.setItem('faarapu-calibration', JSON.stringify({calAmp: .5, timestamp: Date.now(), signalVersion: 2}));
          navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('blocked', 'NotAllowedError'));
        """

        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        page = ctx.new_page(); page.add_init_script(init)
        page.goto(BASE, wait_until='domcontentloaded')
        page.wait_for_selector('#screen-home.active')
        page.click('.mode-card[data-mode="challenge"]'); page.click('#config-cta')
        page.wait_for_selector('#launch-sheet.open')
        check('focus initial dans launch sheet', inside(page, '#launch-sheet'))
        page.keyboard.press('Escape')
        check('Escape ferme launch sheet', not page.locator('#launch-sheet.open').is_visible())
        if page.locator('#launch-sheet.open').is_visible(): page.locator('#sheet-overlay').click(force=True)
        page.click('#config-cta'); page.wait_for_selector('#launch-sheet.open')
        page.evaluate("history.back()"); page.wait_for_timeout(300)
        check('retour matériel ferme launch sheet', not page.locator('#launch-sheet.open').is_visible())
        page.evaluate("import('./modules/router.js').then(({ router }) => router.show('home', {replace:true}))")
        page.click('[data-action="nav-magic"]')
        page.wait_for_selector('#pack-sheet.open')
        page.keyboard.press('Escape')
        check('Escape ferme pack sheet', not page.locator('#pack-sheet.open').is_visible())
        page.evaluate("localStorage.removeItem('ori-camera-intro-seen')")
        if page.locator('#launch-sheet.open').is_visible(): page.locator('#sheet-overlay').click(force=True)
        page.click('.mode-card[data-mode="challenge"]'); page.click('#config-cta')
        page.wait_for_selector('#launch-sheet.open')
        page.click('#launch-recal')
        page.wait_for_selector('#camera-intro:not(.hidden)')
        check('focus initial dans intro caméra', inside(page, '#camera-intro'))
        page.keyboard.press('Tab')
        check('Tab reste dans intro caméra', inside(page, '#camera-intro'))
        page.keyboard.press('Escape')
        check('Escape ferme intro caméra', page.locator('#camera-intro.hidden').count() == 1)
        browser.close()

    print(f'\nRÉSULTAT : {sum(checks)}/{len(checks)} OK')
    return 0 if all(checks) else 1


if __name__ == '__main__':
    raise SystemExit(main())
