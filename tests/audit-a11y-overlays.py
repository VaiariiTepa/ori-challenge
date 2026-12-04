#!/usr/bin/env python3
"""Audit WCAG des overlays et de l'état vide statistiques."""

import os
import sys
from pathlib import Path
from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'
AXE_SRC = Path('tests/vendor/axe-core/axe.min.js').read_text(encoding='utf-8')
AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']


def axe_violations(page):
    return page.evaluate('''(tags) => window.axe.run(document, {
      resultTypes: ['violations'],
      runOnly: { type: 'tag', values: tags }
    }).then(r => r.violations.map(v => ({id: v.id, nodes: v.nodes.length})))''', AXE_TAGS)


def dialog_interactive_ok(page, selector):
    return page.evaluate('''(selector) => {
      const dialog = document.querySelector(selector);
      if (!dialog) return false;
      return [...dialog.querySelectorAll('button, [role="button"]')].every((el) => {
        const r = el.getBoundingClientRect();
        return r.width >= 44 && r.height >= 44 && Boolean(el.getAttribute('aria-label') || el.textContent.trim());
      });
    }''', selector)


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
        # 2026-08-15 : polices vendored — plus d'exception fonts.googleapis.com,
        # toute erreur console est désormais un échec.
        page.on('console', lambda m: errors.append(m.text)
                 if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script("""
          localStorage.clear();
          localStorage.setItem('ori-onboarding', 'true');
          localStorage.removeItem('ori-camera-intro-seen');
          navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('blocked', 'NotAllowedError'));
        """)
        page.goto(BASE, wait_until='networkidle')
        page.evaluate(AXE_SRC)
        page.click('.mode-card[data-mode="challenge"]')
        page.click('#config-cta')
        page.wait_for_selector('#camera-intro:not(.hidden)')
        check('axe caméra intro', not axe_violations(page))
        check('noms et tailles caméra intro', dialog_interactive_ok(page, '#camera-intro'))

        page.evaluate("document.querySelector('#visibility-pause').classList.remove('hidden'); document.querySelector('#visibility-pause').setAttribute('aria-hidden', 'false')")
        check('axe pause arrière-plan', not axe_violations(page))
        check('noms et tailles pause arrière-plan', dialog_interactive_ok(page, '#visibility-pause'))
        page.evaluate("document.querySelector('#visibility-pause').classList.add('hidden')")

        page.click('#camera-intro-cancel')
        page.evaluate("import('./modules/router.js').then(({ router }) => router.show('home', { replace: true }))")
        page.wait_for_selector('#screen-home.active')
        page.click('[data-action="nav-stats"]')
        page.wait_for_selector('#screen-stats.active')
        check('état vide statistiques visible', page.locator('#stats-empty').is_visible())
        check('axe état vide statistiques', not axe_violations(page))
        check('CTA première session nommé', page.locator('#stats-empty-start').get_attribute('aria-label') is not None or page.locator('#stats-empty-start').inner_text().strip() != '')
        check('aucune erreur console overlays', not errors)
        if errors:
            print('      ERREURS:', '; '.join(errors[:4]))
        browser.close()

    print(f'\nRÉSULTAT : {sum(checks)}/{len(checks)} OK')
    return 0 if all(checks) else 1


if __name__ == '__main__':
    raise SystemExit(main())
