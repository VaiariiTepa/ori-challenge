#!/usr/bin/env python3
"""Prompt PWA : mémorisé, déclenché uniquement après clic utilisateur."""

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
        page.click('[data-action="settings"]')
        page.wait_for_selector('#screen-settings.active')
        check('installation indisponible par défaut', page.locator('#set-install').is_hidden())
        page.evaluate("""() => {
          const e = new Event('beforeinstallprompt');
          e.prompt = () => { window.__installPromptCalls = (window.__installPromptCalls || 0) + 1; return Promise.resolve(); };
          e.userChoice = Promise.resolve({outcome: 'accepted'});
          window.dispatchEvent(e);
        }""")
        page.wait_for_function("!document.querySelector('#set-install').classList.contains('hidden')")
        check('action installer visible quand prompt disponible', not page.locator('#set-install').is_hidden())
        check('prompt non déclenché automatiquement', page.evaluate("window.__installPromptCalls || 0") == 0)
        page.click('#set-install')
        page.wait_for_timeout(100)
        check('prompt déclenché après clic', page.evaluate("window.__installPromptCalls || 0") == 1)
        browser.close()

    print(f'\nRÉSULTAT : {sum(checks)}/{len(checks)} OK')
    return 0 if all(checks) else 1


if __name__ == '__main__':
    raise SystemExit(main())
