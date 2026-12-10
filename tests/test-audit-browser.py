#!/usr/bin/env python3
"""Audit regressions through real Chromium DOM, storage and input handlers.

No simulated dance is claimed as a physical-device validation.
"""
import json
from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright
from _browser_support import app_base


def main():
    passed = []

    def check(label, condition):
        if not condition:
            raise AssertionError(label)
        passed.append(label)
        print('PASS:', label)

    with sync_playwright() as p:
        browser = launch_chromium(p, headless=True)
        context = browser.new_context(viewport={'width': 390, 'height': 844},
                                      is_mobile=True, has_touch=True)
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("""localStorage.setItem('ori-onboarding', 'true');
          window.__haptics = [];
          Object.defineProperty(navigator, 'vibrate', {configurable: true,
            value: pattern => { window.__haptics.push(pattern); return true; }});
        """)
        page.goto(app_base(), wait_until='domcontentloaded')
        page.wait_for_selector('#screen-home.active')
        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active')
        page.locator('#screen-home').wait_for(state='hidden')
        check('Inactive home is excluded from interaction', page.locator('#screen-home').evaluate(
            'el => el.inert && el.getAttribute("aria-hidden") === "true"'))

        # First visit to configuration must work even from Settings.
        page.click('#set-recal')
        page.wait_for_selector('#screen-config.active')
        check('Recalibration prepares configuration controls',
              page.locator('#config-duration button').count() == 3)
        await_home = "import('./modules/router.js').then(({router}) => router.show('home', {replace:true}))"
        page.evaluate(await_home)
        page.wait_for_selector('#screen-home.active')
        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active')

        # La pastille cochée dépend du profil (hibiscus historique, Ahi Flow pour
        # un profil neuf) : on vérifie le passage à la pastille SUIVANTE, pas un nom.
        before = page.evaluate("() => document.querySelector('.palette-swatch[aria-checked=\"true\"]')?.dataset.palette")
        page.locator('.palette-swatch[aria-checked="true"]').focus()
        page.keyboard.press('ArrowRight')
        check('Palette radios support arrow keys and focus', page.evaluate("""(before) => {
          const all = [...document.querySelectorAll('.palette-swatch')];
          const i = all.findIndex((b) => b.dataset.palette === before);
          const expected = all[(i + 1) % all.length]?.dataset.palette;
          const chosen = document.querySelector('.palette-swatch[aria-checked="true"]');
          return chosen?.dataset.palette === expected && chosen === document.activeElement;
        }""", before))

        haptics = page.evaluate("""async () => {
          const storage = await import('./modules/storage.js');
          storage.trySaveSettings({haptics:false});
          window.__haptics.length = 0;
          const effects = await import('./modules/result-effects.js');
          effects.animateScore(12);
          effects.updateLiveCombo({count:12,cadence:2.1});
          return window.__haptics;
        }""")
        check('Disabled haptics suppress score and combo effects', haptics == [])

        # Build a valid backup using the same serialization as the application.
        payload = page.evaluate("""async () => {
          const s = await import('./modules/storage.js');
          await s.saveSession({id:'audit-existing', mode:'challenge', score:12,
            duration:15000, date:new Date().toISOString()});
          const exported = await s.exportStatsPayload();
          const existing = s.getHistory().find(row => row.id === 'audit-existing');
          exported.history = [{...existing, id:'audit-incoming', score:20}];
          return exported;
        }""")
        check('Import fixture contains a new session',
              len(payload['history']) == 1 and payload['history'][0]['id'] == 'audit-incoming')
        original = page.evaluate("import('./modules/storage.js').then(s => s.getHistory())")
        for action in ['cancel', 'escape']:
            page.locator('#set-import-stats-file').set_input_files({
                'name': 'audit-backup.json', 'mimeType': 'application/json',
                'buffer': json.dumps(payload).encode('utf-8')})
            page.locator('#confirm-overlay').wait_for(state='visible')
            if action == 'cancel':
                page.click('#confirm-cancel')
            else:
                page.keyboard.press('Escape')
            page.locator('#confirm-overlay').wait_for(state='hidden')
            page.wait_for_function('!document.querySelector("#set-import-stats").disabled')
            current = page.evaluate("import('./modules/storage.js').then(s => s.getHistory())")
            check(f'Import {action} leaves history unchanged', current == original)

        page.click('#settings-back')
        page.wait_for_selector('#screen-home.active')
        page.click('[data-action="nav-stats"]')
        page.wait_for_selector('#screen-stats.active')
        check('Progress chart identifies its metric', page.locator('#stats-metric option').count() >= 1)
        check('Progress chart has a text summary',
              bool(page.locator('#stats-chart-summary').inner_text().strip()))
        page.locator('#stats-data-details summary').click()
        check('Progress chart exposes the same data as a readable table',
              page.locator('#stats-data-table').is_visible()
              and page.locator('#stats-data-table tbody tr').count() >= 1)
        page.click('#stats-back')
        page.wait_for_selector('#screen-home.active')
        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active')

        # Touch landscape is deliberately used: a desktop viewport misses the old mask.
        page.set_viewport_size({'width': 844, 'height': 390})
        check('Touch landscape media query is active', page.evaluate(
            "matchMedia('(orientation: landscape) and (pointer: coarse)').matches"))
        page.click('#settings-back', timeout=5000)
        page.wait_for_selector('#screen-home.active')
        check('Settings remain operable in touch landscape', True)
        check('No unhandled JavaScript errors', not errors)
        browser.close()
    print(f'RESULT: {len(passed)} PASS, 0 FAIL, 0 SKIP')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
