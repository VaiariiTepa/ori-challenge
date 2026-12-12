#!/usr/bin/env python3
"""Boot and model readiness offline, at any configured deployment prefix."""
import sys
from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright
from _browser_support import app_base, app_url

sys.stdout.reconfigure(encoding='utf-8', errors='replace')


def main():
    with sync_playwright() as p:
        browser = launch_chromium(p, headless=True)
        context = browser.new_context()
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('ori-onboarding','true')")
        page.goto(app_url('index.html'), wait_until='networkidle', timeout=60000)
        page.wait_for_function('navigator.serviceWorker.controller !== null', timeout=60000)
        page.evaluate('navigator.serviceWorker.ready')
        cached = page.evaluate('''async base => {
          const required = ['index.html', 'modules/main.js', 'modules/storage.js',
            'modules/router.js', 'modules/camera-controller.js',
            'vendor/mediapipe/1.0.1/pose_landmarker_lite.task'];
          const result = {};
          for (const rel of required) {
            const hit = await caches.match(new URL(rel, base).href);
            result[rel] = Boolean(hit?.ok);
          }
          return result;
        }''', app_base())
        print('Required cached assets:', cached)
        context.set_offline(True)
        page.reload(wait_until='domcontentloaded', timeout=30000)
        page.wait_for_selector('#screen-home.active', timeout=15000)
        wasm = page.evaluate('''async base => {
          const files = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm',
            'vision_wasm_nosimd_internal.js', 'vision_wasm_nosimd_internal.wasm'];
          return Promise.all(files.map(async file => {
            const response = await fetch(new URL('vendor/mediapipe/1.0.1/wasm/' + file, base));
            return response.ok;
          }));
        }''', app_base())
        model = page.evaluate('''async base => {
          const modes = await import(new URL('modules/modes.js', base).href);
          try {
            const model = await modes.loadModel();
            const worker = typeof model?.request === 'function';
            const main = typeof model?.detectForVideo === 'function';
            return { ready: worker || main, backend: worker ? 'worker' : main ? 'main' : 'unknown' };
          } catch (error) {
            return { ready: false, error: String(error) };
          }
        }''', app_base())
        print('Offline WASM:', wasm, 'Offline model:', model)
        print('Unhandled browser errors:', errors)
        ok = all(cached.values()) and all(wasm) and model['ready'] and not errors
        browser.close()
        print('RESULT:', 'PASS' if ok else 'FAIL')
        return 0 if ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
