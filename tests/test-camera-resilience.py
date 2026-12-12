"""Régressions caméra / MediaPipe.

Ces tests couvrent les chemins qui ne sont pas visibles dans le parcours
nominal : échec du modèle après ouverture de la caméra et échec d'un flip.
La caméra Chromium est simulée ; le modèle local est utilisé pour le test de
flip et le fichier .task est volontairement interrompu pour le test d'erreur.
"""

import os
import sys

from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

sys.stdout.reconfigure(encoding='utf-8', errors='replace')


# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'
FAKE_CAMERA = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']


def active_screen(page):
    return page.evaluate("""() => document.querySelector('.screen.active')?.id || ''""")


def wait_screen(page, screen, timeout=12000):
    try:
        page.wait_for_function(
            "screen => document.querySelector('.screen.active')?.id === `screen-${screen}`",
            arg=screen,
            timeout=timeout,
        )
        return True
    except PWTimeout:
        return active_screen(page) == f'screen-{screen}'


def open_challenge(page):
    page.locator('.mode-card[data-mode="challenge"]').click()
    assert wait_screen(page, 'config'), active_screen(page)
    page.locator('#config-cta').click()
    intro = page.locator('#camera-intro')
    if intro.is_visible():
        page.locator('#camera-intro-accept').click()


def test_model_failure_closes_camera_and_exposes_retry(browser):
    context = browser.new_context(
        service_workers='block',
        permissions=['camera', 'microphone'],
        viewport={'width': 390, 'height': 844},
    )
    page = context.new_page()
    page.add_init_script("localStorage.setItem('ori-onboarding', 'true'); localStorage.setItem('ori-camera-intro-seen', '1');")
    page.route('**/pose_landmarker_lite.task', lambda route: route.abort('failed'))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE, wait_until='domcontentloaded')
    assert wait_screen(page, 'home', 10000)

    open_challenge(page)
    assert wait_screen(page, 'calibration', 10000)
    page.wait_for_function("() => (document.querySelector('#cal-status')?.textContent || '').length > 0")
    page.wait_for_timeout(1800)

    state = page.evaluate("""() => ({
      status: document.querySelector('#cal-status')?.textContent || '',
      retryHidden: document.querySelector('#cal-retry')?.classList.contains('hidden'),
      tracks: [...(document.querySelector('video')?.srcObject?.getTracks?.() || [])]
        .map(track => ({kind: track.kind, state: track.readyState})),
    })""")
    assert 'modèle' in state['status'].lower(), state
    assert state['retryHidden'] is False, state
    assert state['tracks'] == [], state
    assert not errors, errors
    context.close()


def test_flip_failure_is_caught_without_uncaught_error(browser):
    context = browser.new_context(
        service_workers='block',
        permissions=['camera', 'microphone'],
        viewport={'width': 390, 'height': 844},
    )
    page = context.new_page()
    page.add_init_script("""(() => {
      localStorage.setItem('ori-onboarding', 'true');
      localStorage.setItem('ori-camera-intro-seen', '1');
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      let calls = 0;
      navigator.mediaDevices.getUserMedia = async (constraints) => {
        calls += 1;
        if (calls >= 2) throw new DOMException('flip failed', 'NotReadableError');
        return original(constraints);
      };
    })();""")
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE, wait_until='domcontentloaded')
    assert wait_screen(page, 'home', 10000)

    open_challenge(page)
    assert wait_screen(page, 'calibration', 10000)
    page.wait_for_function("() => (document.querySelector('#cal-status')?.textContent || '').includes('Attends le signal')", timeout=20000)
    page.locator('#cal-flip').click()
    page.wait_for_timeout(800)

    state = page.evaluate("""() => ({
      status: document.querySelector('#cal-status')?.textContent || '',
      retryHidden: document.querySelector('#cal-retry')?.classList.contains('hidden'),
      tracks: [...(document.querySelector('video')?.srcObject?.getTracks?.() || [])]
        .map(track => ({kind: track.kind, state: track.readyState})),
    })""")
    assert 'occupée' in state['status'].lower() or 'erreur' in state['status'].lower(), state
    assert state['retryHidden'] is False, state
    assert not errors, errors
    context.close()


def test_running_flip_forces_recalibration(browser):
    context = browser.new_context(
        service_workers='block',
        permissions=['camera', 'microphone'],
        viewport={'width': 390, 'height': 844},
    )
    page = context.new_page()
    page.add_init_script("""(() => {
      localStorage.setItem('ori-onboarding', 'true');
      localStorage.setItem('ori-camera-intro-seen', '1');
      localStorage.setItem('faarapu-calibration', JSON.stringify({
        calAmp: 0.5, timestamp: Date.now(), signalVersion: 2, facingMode: 'user'
      }));
    })();""")
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE, wait_until='domcontentloaded')
    assert wait_screen(page, 'home', 10000)

    open_challenge(page)
    page.locator('#launch-direct').click()
    assert wait_screen(page, 'run', 30000)
    page.locator('#run-flip').click()
    assert wait_screen(page, 'calibration', 15000)
    assert page.locator('#screen-run').get_attribute('class').find('active') < 0
    assert not errors, errors
    context.close()


def run():
    with sync_playwright() as p:
        browser = launch_chromium(p, args=FAKE_CAMERA)
        results = []
        for name, test in [
            ('échec MediaPipe → caméra arrêtée + retry visible', test_model_failure_closes_camera_and_exposes_retry),
            ('échec flip → erreur gérée sans exception globale', test_flip_failure_is_caught_without_uncaught_error),
            ('flip pendant run → abandon propre + recalibration', test_running_flip_forces_recalibration),
        ]:
            try:
                test(browser)
                print(f'  OK   {name}')
                results.append(True)
            except Exception as exc:
                print(f'  FAIL {name}: {exc}')
                results.append(False)
        browser.close()
    print(f'RÉSULTAT : {sum(results)}/{len(results)} OK')
    return 0 if all(results) else 1


if __name__ == '__main__':
    sys.exit(run())
