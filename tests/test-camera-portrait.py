"""Vérifie que l'ouverture caméra demande le plein écran portrait."""

import os
import sys

from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')


# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'
FAKE_CAMERA = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']


def test_camera_requests_portrait_fullscreen_and_lock(browser):
    context = browser.new_context(
        service_workers='block',
        permissions=['camera', 'microphone'],
        viewport={'width': 390, 'height': 844},
        has_touch=True,
    )
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script("""(() => {
      localStorage.setItem('ori-onboarding', 'true');
      localStorage.setItem('ori-camera-intro-seen', '1');
      window.__portraitCalls = [];
      window.__cameraConstraints = [];
      try {
        const media = navigator.mediaDevices;
        const originalGetUserMedia = media.getUserMedia.bind(media);
        media.getUserMedia = async (constraints) => {
          window.__cameraConstraints.push(constraints);
          return originalGetUserMedia(constraints);
        };
      } catch (_) {}
      try {
        Object.defineProperty(Element.prototype, 'requestFullscreen', {
          configurable: true,
          value: async () => { window.__portraitCalls.push('fullscreen'); }
        });
      } catch (_) {}
      try {
        Object.defineProperty(screen.orientation, 'lock', {
          configurable: true,
          value: (value) => {
            window.__portraitCalls.push(`lock:${value}`);
            return Promise.resolve();
          }
        });
      } catch (_) {}
    })();""")
    page.goto(BASE, wait_until='domcontentloaded')
    page.wait_for_selector('#screen-home.active', timeout=10000)
    page.locator('.mode-card[data-mode="challenge"]').click()
    page.locator('#config-cta').click()
    page.wait_for_selector('#screen-calibration.active', timeout=15000)
    page.wait_for_function("() => document.querySelector('#cal-status')?.textContent")

    calls = page.evaluate('window.__portraitCalls')
    constraints = page.evaluate('window.__cameraConstraints')
    capabilities = page.evaluate("""() => ({
      requestFullscreen: typeof document.documentElement.requestFullscreen,
      orientationLock: typeof screen.orientation?.lock,
      errors: window.__portraitCalls,
    })""")
    assert 'fullscreen' in calls, {'calls': calls, 'capabilities': capabilities, 'errors': errors}
    assert 'lock:portrait' in calls, {'calls': calls, 'capabilities': capabilities, 'errors': errors}
    # Contrat caméra « champ large natif » (P0-2, docs/AUDIT-CAMERA-POSE.md) :
    # - toujours pas d'aspectRatio imposé au capteur : la composition portrait
    #   reste gérée par la CSS/canvas ;
    # - resizeMode 'none' (idéal, non bloquant) : interdit à l'agent utilisateur
    #   de recadrer la sortie du capteur pour satisfaire les autres contraintes
    #   (crop-and-scale = cause documentée du « preview zoomé ») ;
    # - préférence portrait 720×1280 (et non plus le biais paysage 1280×720)
    #   pour ne pas pousser le capteur vers un mode paysage dans une app portrait.
    videos = [item.get('video', {}) for item in constraints if isinstance(item.get('video'), dict)]
    assert videos, {'constraints': constraints, 'errors': errors}
    first = videos[0]
    assert 'aspectRatio' not in first, {'first': first, 'constraints': constraints}
    assert first.get('resizeMode') == 'none', {'first': first, 'constraints': constraints}
    assert (first.get('width') or {}).get('ideal') == 720, {'first': first}
    assert (first.get('height') or {}).get('ideal') == 1280, {'first': first}
    assert (first.get('frameRate') or {}).get('ideal') == 30, {'first': first}
    context.close()


def test_camera_surfaces_keep_a_portrait_mobile_frame(browser):
    context = browser.new_context(
        service_workers='block',
        viewport={'width': 1280, 'height': 720},
    )
    page = context.new_page()
    page.add_init_script("localStorage.setItem('ori-onboarding', 'true');")
    page.goto(BASE, wait_until='domcontentloaded')
    page.wait_for_selector('#screen-home.active', timeout=10000)
    page.evaluate("import('./modules/router.js').then(({ router }) => router.show('calibration', { replace: true }))")

    frames = page.evaluate("""() => {
      const read = (selector) => {
        const rect = document.querySelector(selector)?.getBoundingClientRect();
        return rect ? {selector, width: rect.width, height: rect.height, ratio: rect.width / rect.height} : null;
      };
      const calibration = read('#cal-frame');
      return import('./modules/router.js').then(({ router }) => {
        router.show('run', { replace: true });
        return [calibration, read('#run-stage')];
      });
    }""")
    for frame in frames:
        assert frame and abs(frame['ratio'] - (9 / 16)) < 0.03, frames
        assert frame['height'] >= 719, frames
    context.close()


def run():
    with sync_playwright() as p:
        browser = launch_chromium(p, args=FAKE_CAMERA)
        results = []
        try:
            try:
                test_camera_requests_portrait_fullscreen_and_lock(browser)
                print('  OK   caméra → plein écran + verrouillage portrait')
                results.append(True)
            except Exception as exc:
                print(f'  FAIL caméra → plein écran + verrouillage portrait: {exc}')
                results.append(False)
            try:
                test_camera_surfaces_keep_a_portrait_mobile_frame(browser)
                print('  OK   surfaces caméra → cadre portrait mobile')
                results.append(True)
            except Exception as exc:
                print(f'  FAIL surfaces caméra → cadre portrait mobile: {exc}')
                results.append(False)
            ok = sum(results)
            total = len(results)
            print(f'RÉSULTAT : {ok}/{total} OK')
            return 0 if ok == total else 1
        finally:
            browser.close()


if __name__ == '__main__':
    sys.exit(run())
