#!/usr/bin/env python3
"""Vérifie que les préférences réglages ont un effet observable."""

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
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))

        def loop_matches(expected):
            # Les valeurs par défaut sont omises du JSON compact. Vérifier
            # le réglage effectif, son état accessible et les deux replays.
            return page.evaluate("""async expected => {
              const {getSettings} = await import('./modules/storage.js');
              const videos = ['replay-video', 'detail-video-el'].map(id => document.getElementById(id));
              return getSettings().loopVideo === expected
                && document.querySelector('#set-loop').getAttribute('aria-checked') === String(expected)
                && videos.every(video => video && video.loop === expected);
            }""", expected)

        page.add_init_script("""
          // Seed une seule fois : le init script rejoue à CHAQUE rechargement —
          // sans ce garde, il écraserait les réglages et rendrait la
          // persistance (palette, toggles) intestable.
          if (!localStorage.getItem('ori-seeded')) {
            localStorage.clear();
            localStorage.setItem('ori-onboarding', 'true');
            localStorage.setItem('ori-settings', JSON.stringify({
              sound: false, haptics: false, loopVideo: false, reducedMotion: false,
              recordReplay: true, darkMode: true
            }));
            localStorage.setItem('ori-seeded', '1');
          }
        """)
        page.goto(BASE, wait_until='domcontentloaded')
        page.wait_for_selector('#screen-home.active')
        check('motion normal au démarrage', page.evaluate("document.documentElement.dataset.motion === 'full'"))
        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active')
        check('option replay vidéo visible', page.locator('#set-record-replay').count() == 1)
        check('sons désactivés persistés', page.locator('#set-sound').get_attribute('aria-checked') == 'false')
        check('vibrations désactivées persistées', page.locator('#set-haptics').get_attribute('aria-checked') == 'false')
        check('boucle replay désactivée appliquée aux deux vidéos', loop_matches(False))
        page.click('#settings-advanced-toggle')
        check('réglages avancés dépliables', page.locator('#settings-advanced').is_visible())
        page.click('#set-motion')
        check('réduction animations appliquée', page.evaluate("document.documentElement.dataset.motion === 'reduced'"))
        page.click('#set-loop')
        check('boucle replay activable et appliquée aux deux vidéos', loop_matches(True))
        page.click('#set-record-replay')
        check('enregistrement replay désactivable', page.evaluate("JSON.parse(localStorage.getItem('ori-settings')).recordReplay === false"))

        # --- Palettes (2026-08-16) : sélecteur visible hors panneau avancé ---
        check('sélecteur de palette présent (5 pastilles, dont Ahi Flow)',
              page.locator('.palette-swatch').count() == 5
              and page.locator('.palette-swatch[data-palette="ahi"]').count() == 1)
        check('hibiscus actif par défaut',
              page.locator('.palette-swatch[data-palette="hibiscus"]').get_attribute('aria-checked') == 'true')
        page.click('.palette-swatch[data-palette="fetia"]')
        page.wait_for_timeout(200)
        check('fetia appliquée sur <html>',
              page.evaluate("document.documentElement.dataset.palette === 'fetia'"))
        check('token --primary de fetia appliqué',
              page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() === '#6D28D9'"))
        check('pastille fetia seule cochée',
              page.locator('.palette-swatch[aria-checked="true"]').count() == 1)
        page.reload(wait_until='domcontentloaded')
        page.wait_for_selector('#screen-home.active')
        # data-palette est appliqué par l'init JS (l'attribut initial vaut
        # « hibiscus » dans le HTML) : attendre la bascule réelle, pas la lire.
        try:
            page.wait_for_function("document.documentElement.dataset.palette === 'fetia'", timeout=3000)
            persisted = True
        except Exception:
            persisted = False
        check('palette persistée après rechargement', persisted)
        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active')
        check('boucle replay active après rechargement', loop_matches(True))
        page.click('#set-loop')
        check('boucle replay désactivable et appliquée aux deux vidéos', loop_matches(False))
        # Palette inconnue dans le storage → repli propre sur hibiscus
        # (l'assainissement se fait à la LECTURE dans getSettings : le storage
        # brut garde sa valeur, seul l'état appliqué/UI est corrigé)
        page.evaluate("const s = JSON.parse(localStorage.getItem('ori-settings')); s.palette = 'pouet'; localStorage.setItem('ori-settings', JSON.stringify(s))")
        page.reload(wait_until='domcontentloaded')
        page.wait_for_selector('#screen-home.active')
        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active')
        check('palette invalide → repli hibiscus',
              page.evaluate("document.documentElement.dataset.palette === 'hibiscus'")
              and page.locator('.palette-swatch[data-palette="hibiscus"]').get_attribute('aria-checked') == 'true')
        check('boucle replay désactivée après rechargement', loop_matches(False))
        check('aucune erreur runtime', not errors)
        browser.close()

    print(f'\nRÉSULTAT : {sum(checks)}/{len(checks)} OK')
    return 0 if all(checks) else 1


if __name__ == '__main__':
    raise SystemExit(main())
