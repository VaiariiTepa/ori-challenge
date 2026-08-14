#!/usr/bin/env python3
"""Parcours UX ciblés : intro caméra, confirmation d'abandon et responsive visuel."""

import sys
import tempfile
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
from playwright.sync_api import sync_playwright  # noqa: E402

APP_URL = 'http://localhost/ori-challenge/index.html'


def main():
    checks = []

    def check(label, value):
        checks.append(bool(value))
        print(('  OK   ' if value else '  FAIL '), label)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1)
        page = context.new_page()
        page.add_init_script("""
          localStorage.clear();
          localStorage.setItem('ori-onboarding', 'true');
          localStorage.removeItem('ori-camera-intro-seen');
          window.__cameraCalls = 0;
          const deny = () => { window.__cameraCalls++; return Promise.reject(new DOMException('blocked', 'NotAllowedError')); };
          try { Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: deny, configurable: true }); } catch (_) {}
        """)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(APP_URL, wait_until='networkidle')
        page.wait_for_selector('#screen-home.active', timeout=5000)

        page.click('.mode-card[data-mode="challenge"]')
        page.click('#config-cta')
        page.wait_for_selector('#camera-intro:not(.hidden)', timeout=5000)
        check('explication caméra avant permission', page.locator('#camera-intro').is_visible())
        check('aucun getUserMedia avant accord', page.evaluate('window.__cameraCalls === 0'))
        check('étapes distance/lumière/cadrage affichées', page.locator('#camera-intro li').count() == 3)
        page.click('#camera-intro-accept')
        page.wait_for_selector('#cal-status')
        check('permission caméra débloquée après accord', page.locator('#camera-intro').is_hidden())
        check('guide calibration détaillé affiché', page.locator('#cal-guide-list li').count() == 4)
        check('refus caméra expliqué', 'Caméra refusée' in page.locator('#cal-status').inner_text())

        page.click('#cal-back')
        page.click('#config-back')
        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active')
        check('contrôles audio présents', page.locator('#set-music-volume').count() == 1 and page.locator('#set-effects-volume').count() == 1)
        page.locator('#set-music-volume').fill('40')
        page.wait_for_timeout(100)
        check('volume musique persisté', page.evaluate("JSON.parse(localStorage.getItem('ori-settings')).musicVolume === 0.4"))
        check('gestion stockage vidéo visible', 'Vidéos :' in page.locator('#set-storage-usage').inner_text())

        page.evaluate("window.__router.show('run', { replace: true })")
        page.evaluate("window.__router.back()")
        page.wait_for_selector('#confirm-overlay:not(.hidden)')
        check('confirmation avant abandon', page.locator('#confirm-overlay').is_visible())
        page.click('#confirm-cancel')
        check('annulation conserve la session', page.evaluate("window.__router.current === 'run'"))
        page.evaluate("window.__router.back()")
        page.click('#confirm-accept')
        page.wait_for_selector('#screen-home.active')
        check('abandon confirmé retourne à l’accueil', page.evaluate("window.__router.current === 'home'"))

        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active')
        page.click('#set-dark')
        check('mode clair fonctionnel', page.evaluate("document.documentElement.dataset.theme === 'light'"))
        with tempfile.TemporaryDirectory() as temp:
            dark = Path(temp) / 'light.png'
            page.screenshot(path=str(dark), animations='disabled')
            check('capture visuelle mode clair non vide', dark.stat().st_size > 1000)
        page.click('#set-dark')
        check('mode sombre fonctionnel', page.evaluate("document.documentElement.dataset.theme === 'dark'"))

        page.set_viewport_size({'width': 195, 'height': 844})
        page.wait_for_timeout(150)
        overflow = page.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth + 2 || document.body.scrollWidth > document.body.clientWidth + 2")
        check('zoom 200 % sans débordement horizontal', not overflow)
        check('aucune erreur JS UX', not errors)
        browser.close()

    print(f'\nRÉSULTAT : {sum(checks)}/{len(checks)} OK')
    return 0 if all(checks) else 1


if __name__ == '__main__':
    raise SystemExit(main())
