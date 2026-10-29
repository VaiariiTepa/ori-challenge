#!/usr/bin/env python3
"""Vérifie que le shell et le modèle MediaPipe sont utilisables après précache, hors réseau."""

import os
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
from playwright.sync_api import sync_playwright  # noqa: E402

# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
APP_URL = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/index.html'


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context()
        page = context.new_page()
        page.add_init_script("localStorage.setItem('ori-onboarding','true')")
        page.goto(APP_URL, wait_until='networkidle', timeout=30000)
        page.wait_for_function("() => navigator.serviceWorker.controller !== null", timeout=20000)
        page.evaluate("navigator.serviceWorker.ready")
        cached = page.evaluate("""async () => {
          const cacheNames = await caches.keys();
          const cacheName = cacheNames.find((name) => name.startsWith('ori-challenge-v'));
          if (!cacheName) throw new Error('Cache Ori Challenge introuvable');
          const cache = await caches.open(cacheName);
          const urls = await cache.keys();
          const paths = urls.map((request) => new URL(request.url).pathname);
          return {
            shell: paths.includes('/ori-challenge/index.html'),
            controller: Boolean(navigator.serviceWorker.controller),
            model: paths.some((path) => path.endsWith('/pose_landmarker_lite.task')),
            controllerModule: paths.some((path) => path.endsWith('/camera-controller.js'))
          };
        }""")
        print('  précache shell/modèle/contrôleur :', cached)
        context.set_offline(True)
        page.reload(wait_until='domcontentloaded', timeout=20000)
        page.wait_for_selector('#screen-home.active', timeout=15000)
        requested = []
        page.on('request', lambda request: requested.append(request.url) if ('wasm' in request.url or 'vision_wasm' in request.url) else None)
        fetch_state = page.evaluate("""async () => {
          const urls = [
            '/ori-challenge/vendor/mediapipe/1.0.1/wasm/vision_wasm_internal.js',
            '/ori-challenge/vendor/mediapipe/1.0.1/wasm/vision_wasm_internal.wasm',
            '/ori-challenge/vendor/mediapipe/1.0.1/wasm/vision_wasm_nosimd_internal.wasm'
          ];
          const results = {};
          for (const url of urls) {
            try { const response = await fetch(url); results[url] = [response.status, response.headers.get('content-type')]; }
            catch (error) { results[url] = String(error); }
          }
          return results;
        }""")
        print('  ressources WASM hors ligne :', fetch_state)
        model_ok = page.evaluate("""async () => {
          try {
            const modes = await import('/ori-challenge/modules/modes.js');
            const model = await modes.loadModel();
            return Boolean(model && typeof model.detectForVideo === 'function');
          } catch (error) {
            return String(error);
          }
        }""")
        print('  lancement hors ligne : home OK · modèle =', model_ok)
        print('  requêtes WASM modèle :', requested)
        errors = page.evaluate("window.__offlineTestErrors || []")
        browser.close()
        wasm_ok = all(isinstance(value, list) and value[0] == 200 for value in fetch_state.values())
        ok = all(cached.values()) and wasm_ok and model_ok is True and not errors
        print('  erreurs JS hors ligne :', errors or 'aucune')
        print('\nRÉSULTAT :', 'OK' if ok else 'FAIL')
        return 0 if ok else 1


if __name__ == '__main__':
    raise SystemExit(main())
