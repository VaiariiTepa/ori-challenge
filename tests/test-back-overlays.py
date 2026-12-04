#!/usr/bin/env python3
"""P3b — Back matériel pendant les overlays.

Régression du correctif : le back Android/iOS (popstate) doit FERMER l'overlay
actif (onboarding, sheet packs, launch sheet, dialog de confirmation) au lieu
de naviguer derrière — et un second back doit ensuite naviguer normalement.

Le back matériel est simulé par history.back() (mécanisme identique au geste
système : popstate → handler du router).
"""

import os
import sys
from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'

# Préconditions pour naviguer jusqu'à la config + launch sheet sans caméra.
SEED = """
  localStorage.clear();
  localStorage.setItem('ori-onboarding', 'true');
  localStorage.setItem('ori-camera-intro-seen', '1');
  localStorage.setItem('faarapu-calibration', JSON.stringify({calAmp: .5, timestamp: Date.now(), signalVersion: 2}));
  navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('blocked', 'NotAllowedError'));
"""


def main():
    checks = []

    def check(label, value):
        checks.append(bool(value))
        print(('  OK   ' if value else '  FAIL '), label)

    with sync_playwright() as p:
        browser = launch_chromium(p, headless=True)
        errors = []

        # ---------- 1. Back pendant l'onboarding du 1er lancement ----------
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        page = ctx.new_page()
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.goto(BASE, wait_until='domcontentloaded')
        page.wait_for_selector('#onboarding-overlay.open', timeout=5000)
        check('1. onboarding visible au 1er lancement',
              page.locator('#onboarding-overlay.open').count() == 1)
        page.evaluate('history.back()')  # back matériel Android
        page.wait_for_timeout(400)
        check('1. back ferme l’onboarding',
              page.locator('#onboarding-overlay.open').count() == 0)
        check('1. l’app reste dans la page (pas de sortie)',
              page.evaluate('Boolean(document.querySelector("#screen-home"))'))
        # skip = fin de l'onboarding → marqué fait → accueil visible
        page.wait_for_selector('#screen-home.active', timeout=5000)
        check('1. back = skip → accueil actif',
              page.evaluate('Boolean(document.querySelector("#screen-home.active"))'))
        # Le 2e back (racine, aucun écran derrière) ne quitte pas la page
        page.evaluate('history.back()')
        page.wait_for_timeout(300)
        check('1. 2e back à la racine : on reste dans l’app',
              page.evaluate('Boolean(document.querySelector("#screen-home"))'))
        ctx.close()

        # ---------- 2. Back pendant la sheet packs (depuis la home) ----------
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        page = ctx.new_page(); page.add_init_script(SEED)
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.goto(BASE, wait_until='domcontentloaded')
        page.wait_for_selector('#screen-home.active', timeout=5000)
        page.click('[data-action="nav-magic"]')
        page.wait_for_selector('#pack-sheet.open', timeout=3000)
        page.evaluate('history.back()')
        page.wait_for_timeout(300)
        check('2. back ferme la sheet packs',
              page.locator('#pack-sheet.open').count() == 0)
        check('2. on reste sur la home (pas de navigation derrière)',
              page.evaluate('Boolean(document.querySelector("#screen-home.active"))'))
        ctx.close()

        # ---------- 3. Back pendant la launch sheet (config) ----------
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        page = ctx.new_page(); page.add_init_script(SEED)
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.goto(BASE, wait_until='domcontentloaded')
        page.wait_for_selector('#screen-home.active', timeout=5000)
        page.click('.mode-card[data-mode="challenge"]')
        page.wait_for_selector('#screen-config.active', timeout=3000)
        page.click('#config-cta')
        page.wait_for_selector('#launch-sheet.open', timeout=3000)
        page.evaluate('history.back()')
        page.wait_for_timeout(300)
        check('3. back ferme la launch sheet',
              page.locator('#launch-sheet.open').count() == 0)
        check('3. on reste sur la config', page.evaluate(
            'Boolean(document.querySelector("#screen-config.active"))'))
        # Un 2e back (plus d'overlay) doit naviguer normalement : config → home
        page.evaluate('history.back()')
        page.wait_for_timeout(400)
        check('3. 2e back : navigation normale config → home',
              page.evaluate('Boolean(document.querySelector("#screen-home.active"))'))
        ctx.close()

        # ---------- 4. Back pendant le dialog de confirmation (settings) ----------
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        page = ctx.new_page(); page.add_init_script(SEED)
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.goto(BASE, wait_until='domcontentloaded')
        page.wait_for_selector('#screen-home.active', timeout=5000)
        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active', timeout=3000)
        page.click('#set-cal-reset')
        page.wait_for_selector('#confirm-overlay:not(.hidden)', timeout=3000)
        page.evaluate('history.back()')
        page.wait_for_timeout(300)
        check('4. back ferme le dialog de confirmation',
              page.locator('#confirm-overlay.hidden').count() == 1)
        check('4. back = annulation : calibration conservée', page.evaluate(
            'Boolean(localStorage.getItem("faarapu-calibration"))'))
        check('4. on reste sur les réglages', page.evaluate(
            'Boolean(document.querySelector("#screen-settings.active"))'))
        # 2e back : réglages → home (navigation normale)
        page.evaluate('history.back()')
        page.wait_for_timeout(400)
        check('4. 2e back : réglages → home',
              page.evaluate('Boolean(document.querySelector("#screen-home.active"))'))
        ctx.close()

        # ---------- 5. Back pendant l'onboarding rejoué depuis les réglages ----------
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        page = ctx.new_page(); page.add_init_script(SEED)
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.goto(BASE, wait_until='domcontentloaded')
        page.wait_for_selector('#screen-home.active', timeout=5000)
        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active', timeout=3000)
        page.click('#settings-advanced-toggle')
        page.click('#set-onboarding')
        page.wait_for_selector('#onboarding-overlay.open', timeout=3000)
        page.evaluate('history.back()')
        page.wait_for_timeout(400)
        check('5. back ferme l’onboarding rejoué',
              page.locator('#onboarding-overlay.open').count() == 0)
        # skip → retour home (callback showOnboarding) — aucun overlay restant
        page.wait_for_selector('#screen-home.active', timeout=5000)
        check('5. skip → accueil, aucun overlay restant',
              page.evaluate('Boolean(document.querySelector("#screen-home.active"))'))
        ctx.close()

        # ---------- Synthèse ----------
        n_err = len(errors)
        print(f'CONSOLE_ERRORS: {n_err}')
        for e in errors[:5]:
            print('  ERR:', e[:120])
        browser.close()

    print(f'\nRÉSULTAT : {sum(checks)}/{len(checks)} OK')
    return 0 if all(checks) and n_err == 0 else 1


if __name__ == '__main__':
    raise SystemExit(main())
