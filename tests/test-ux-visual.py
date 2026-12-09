#!/usr/bin/env python3
"""Parcours UX ciblés : intro caméra, confirmation d'abandon et responsive visuel."""

import os
import sys
import tempfile
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright  # noqa: E402

# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
APP_URL = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/index.html'


def main():
    checks = []

    def check(label, value):
        checks.append(bool(value))
        print(('  OK   ' if value else '  FAIL '), label)

    with sync_playwright() as p:
        browser = launch_chromium(p, headless=True)
        context = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1)
        page = context.new_page()
        page.add_init_script("""
          localStorage.clear();
          localStorage.setItem('ori-onboarding', 'true');
          localStorage.removeItem('ori-camera-intro-seen');
          window.__cameraCalls = 0;
          window.__cameraConstraints = [];
          const deny = (constraints) => { window.__cameraCalls++; window.__cameraConstraints.push(constraints); return Promise.reject(new DOMException('blocked', 'NotAllowedError')); };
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
        check('automatique privilégie la caméra frontale', page.locator('[data-camera-preference="auto"].is-selected').count() == 1)
        page.click('[data-camera-preference="environment"]')
        check('choix arrière rectifiable avant permission', page.locator('[data-camera-preference="environment"].is-selected').count() == 1)
        page.click('[data-camera-preference="auto"]')
        page.click('#camera-intro-accept')
        page.wait_for_selector('#cal-status')
        check('permission caméra débloquée après accord', page.locator('#camera-intro').is_hidden())
        check('caméra demandée en frontale par défaut', page.evaluate("window.__cameraConstraints[0]?.video?.facingMode?.ideal === 'user'"))
        check('guide calibration détaillé affiché', page.locator('#cal-guide-list li').count() == 4)
        check('repère immobilité avant mouvement', 'immobile' in page.locator('#cal-guide-list li').nth(2).inner_text())
        check('repère calibration vise 5 cycles', '5 cycles' in page.locator('#cal-guide-list li').nth(3).inner_text())
        check('note guide : repère appareil, pas un jugement', 'ne juge pas ta danse' in page.locator('#cal-guide-note').inner_text())
        check('indicateur caméra live présent', page.locator('#run-camera-state').count() == 1)
        check('refus caméra expliqué', 'Caméra refusée' in page.locator('#cal-status').inner_text())

        page.click('#cal-back')
        page.click('#config-back')

        # Réentrée : le guide doit rester rendu exactement une fois.
        page.click('.mode-card[data-mode="challenge"]')
        page.click('#config-cta')
        page.wait_for_selector('#cal-status')
        check('guide toujours rendu une seule fois après réentrée', page.locator('#cal-guide-list li').count() == 4)
        page.click('#cal-back')
        page.click('#config-back')

        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active')
        check('contrôles audio présents', page.locator('#set-music-volume').count() == 1 and page.locator('#set-effects-volume').count() == 1)
        page.locator('#set-music-volume').fill('40')
        page.wait_for_timeout(100)
        check('volume musique persisté', page.evaluate("JSON.parse(localStorage.getItem('ori-settings')).musicVolume === 0.4"))
        check('gestion stockage vidéo visible', 'Vidéos :' in page.locator('#set-storage-usage').inner_text())
        check('action installation PWA présente', page.locator('#set-install').count() == 1 and page.locator('#set-install-help').count() == 1)

        page.evaluate("import('./modules/router.js').then(({ router }) => router.show('run', { replace: true }))")
        page.evaluate("import('./modules/router.js').then(({ router }) => router.back())")
        page.wait_for_selector('#confirm-overlay:not(.hidden)')
        check('confirmation avant abandon', page.locator('#confirm-overlay').is_visible())
        page.click('#confirm-cancel')
        check('annulation conserve la session', page.evaluate("import('./modules/router.js').then(({ router }) => router.current === 'run')"))
        page.evaluate("import('./modules/router.js').then(({ router }) => router.back())")
        page.click('#confirm-accept')
        page.wait_for_selector('#screen-home.active')
        check('abandon confirmé retourne à l’accueil', page.evaluate("import('./modules/router.js').then(({ router }) => router.current === 'home')"))

        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active')
        page.click('#settings-advanced-toggle')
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

        # L’introduction caméra doit rester utilisable sur les petits téléphones.
        for width, height in [(320, 568), (375, 667), (390, 844), (844, 390)]:
            small = browser.new_context(viewport={'width': width, 'height': height}, device_scale_factor=1)
            small_page = small.new_page()
            small_page.add_init_script("""
              localStorage.clear();
              localStorage.setItem('ori-onboarding', 'true');
              localStorage.removeItem('ori-camera-intro-seen');
            """)
            small_page.goto(APP_URL, wait_until='networkidle')
            small_page.wait_for_selector('#screen-home.active', timeout=5000)
            small_page.click('.mode-card[data-mode="challenge"]')
            small_page.click('#config-cta')
            small_page.wait_for_selector('#camera-intro:not(.hidden)', timeout=5000)
            small_page.locator('.camera-intro-card').evaluate('(el) => { el.scrollTop = el.scrollHeight; }')
            action_box = small_page.locator('#camera-intro-accept').bounding_box()
            viewport_ok = action_box and action_box['y'] + action_box['height'] <= height + 2 and action_box['y'] >= -2
            no_horizontal_overflow = small_page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2")
            check(f'intro caméra accessible en {width}×{height}', bool(viewport_ok and no_horizontal_overflow))
            small.close()
        browser.close()

    print(f'\nRÉSULTAT : {sum(checks)}/{len(checks)} OK')
    return 0 if all(checks) else 1


if __name__ == '__main__':
    raise SystemExit(main())
