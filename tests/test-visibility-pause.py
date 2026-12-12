#!/usr/bin/env python3
"""Vérifie le cycle pause/reprise/abandon en arrière-plan."""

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
        page.goto(BASE, wait_until='networkidle')
        page.wait_for_selector('#screen-home.active')
        page.evaluate("import('./modules/visibility-pause.js').then(({ setVisibilityActive }) => setVisibilityActive(true))")

        page.evaluate("Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
        check('passage caché → état pause', page.evaluate("import('./modules/visibility-pause.js').then(({ isVisibilityPaused }) => isVisibilityPaused())"))

        page.evaluate("Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_selector('#visibility-pause:not(.hidden)')
        check('retour visible → dialogue pause', page.locator('#visibility-pause').is_visible())
        page.evaluate("HTMLMediaElement.prototype.play = () => Promise.resolve()")
        page.click('#visibility-resume')
        page.wait_for_timeout(100)
        check('reprendre → état actif', not page.evaluate("import('./modules/visibility-pause.js').then(({ isVisibilityPaused }) => isVisibilityPaused())"))

        page.evaluate("Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_selector('#visibility-pause:not(.hidden)')
        page.click('#visibility-abandon')
        check('abandonner → état actif nettoyé', not page.evaluate("import('./modules/visibility-pause.js').then(({ isVisibilityPaused }) => isVisibilityPaused())"))

        page.evaluate("window.__pauseAbortReason = null; document.addEventListener('ori-visibility-abort', e => { window.__pauseAbortReason = e.detail?.reason || null; }, { once: true }); HTMLMediaElement.prototype.play = () => Promise.reject(new Error('resume blocked')); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_selector('#visibility-pause:not(.hidden)')
        page.click('#visibility-resume')
        page.wait_for_timeout(100)
        check('reprise caméra refusée → session interrompue', page.evaluate("window.__pauseAbortReason === 'resume-failed'"))
        browser.close()

    print(f'\nRÉSULTAT : {sum(checks)}/{len(checks)} OK')
    return 0 if all(checks) else 1


if __name__ == '__main__':
    raise SystemExit(main())
