#!/usr/bin/env python3
"""Scroll tactile de la grille 9 packs + swipe-down de fermeture.

Régression du fix « pack sheet scroll » : #pack-sheet avait touch-action:
none (aucun geste tactile autorisé → la grille ne scrollait pas sur petits
écrans). Corrigé en pan-y + touchmove non-passif preventDefault uniquement
vers le bas en haut de sheet. Ce test protège les DEUX comportements :
  - swipe vers le haut → scrollTop > 0, sheet reste ouverte ;
  - swipe vers le bas (en haut) → sheet se ferme.
"""

import os
import sys
from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'
VIEWPORT = {'width': 320, 'height': 480}  # petit écran → grille déborde


def touch_swipe(cdp, cx, cy, dx, dy, steps=10):
    """Glissement tactile via CDP (Input.dispatchTouchEvent)."""
    cdp.send('Input.dispatchTouchEvent', {
        'type': 'touchStart',
        'touchPoints': [{'x': cx, 'y': cy, 'radiusX': 2, 'radiusY': 2}],
    })
    for i in range(1, steps + 1):
        cdp.send('Input.dispatchTouchEvent', {
            'type': 'touchMove',
            'touchPoints': [{'x': cx + dx * i / steps,
                             'y': cy + dy * i / steps,
                             'radiusX': 2, 'radiusY': 2}],
        })
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})


def main():
    checks = []

    def check(label, value):
        checks.append(bool(value))
        print(('  OK   ' if value else '  FAIL '), label)

    with sync_playwright() as p:
        browser = launch_chromium(p, headless=True)
        ctx = browser.new_context(viewport=VIEWPORT, has_touch=True, is_mobile=True)
        page = ctx.new_page()
        page.add_init_script("localStorage.clear(); localStorage.setItem('ori-onboarding', 'true')")
        page.goto(BASE, wait_until='domcontentloaded')
        page.wait_for_selector('#screen-home.active', timeout=5000)
        page.click('[data-action="nav-magic"]')
        page.wait_for_timeout(400)
        page.evaluate("document.querySelector('[data-pack-open]')?.click()")
        page.wait_for_selector('#pack-sheet.open', timeout=5000)

        info = page.evaluate("""() => {
          const sheet = document.getElementById('pack-sheet');
          return {
            overflow: sheet.scrollHeight > sheet.clientHeight,
            touchAction: getComputedStyle(sheet).touchAction,
            items: document.querySelectorAll('.pack-item').length
          };
        }""")
        check('grille 9 packs rendue', info['items'] == 9)
        check('touch-action autorise le pan vertical (pan-y)',
              info['touchAction'] == 'pan-y')
        check('contenu déborde sur petit écran (scroll possible)', info['overflow'])

        box = page.locator('#pack-sheet').bounding_box()
        cx = box['x'] + box['width'] / 2
        cy = box['y'] + box['height'] / 2
        cdp = ctx.new_cdp_session(page)

        # --- Scroll vers le haut : la grille défile, la sheet reste ouverte ---
        touch_swipe(cdp, cx, cy + 80, 0, -120)
        page.wait_for_timeout(600)
        scroll_top = page.evaluate('document.getElementById("pack-sheet").scrollTop')
        still_open = page.locator('#pack-sheet.open').count() == 1
        check('swipe haut → scrollTop > 0', scroll_top > 0)
        check('swipe haut → sheet toujours ouverte', still_open)

        # --- Swipe vers le bas (en haut) : la sheet se ferme ---
        page.evaluate('document.getElementById("pack-sheet").scrollTop = 0')
        page.wait_for_timeout(200)
        touch_swipe(cdp, cx, cy - 60, 0, +140)
        page.wait_for_timeout(800)
        check('swipe bas (en haut) → sheet fermée',
              page.locator('#pack-sheet.open').count() == 0)

        # --- Overlay reste fonctionnel (fermeture par l'overlay) ---
        page.evaluate("document.querySelector('[data-pack-open]')?.click()")
        page.wait_for_selector('#pack-sheet.open', timeout=5000)
        page.evaluate("document.getElementById('pack-overlay').click()")
        page.wait_for_timeout(400)
        check('overlay ferme la sheet', page.locator('#pack-sheet.open').count() == 0)

        browser.close()

    print(f'\nRÉSULTAT : {sum(checks)}/{len(checks)} OK')
    return 0 if all(checks) else 1


if __name__ == '__main__':
    raise SystemExit(main())
