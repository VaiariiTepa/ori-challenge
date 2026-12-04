#!/usr/bin/env python3
"""P4 — Cap Hz du chemin worker + métriques.

Sans le cap, detectWithWorker() envoie createImageBitmap + postMessage à
CHAQUE frame vidéo (~30 Hz+), saturant le main thread et le worker. Ce test
stube le worker réel (pose-worker.js) par une route : le pipeline complet
(modes.js → PoseWorkerClient → scheduler) tourne, et on vérifie que :
  - les requêtes worker sont CAPÉES en moyenne : environ 24 Hz maximum, sans
    rafale de rattrapage ; une frame rapprochée peut préserver le reliquat ;
  - le scheduler alimente ses métriques en mode worker (rejets > 0, p95 > 0) ;
  - l'inférence tourne (inferFps > 0) sans course (> 32) ;
  - zéro erreur console.

Le worker est un stub (latence 20 ms) — le modèle MediaPipe réel n'est pas
chargé : seul le contrat de cadence est testé.
"""

import os
import sys
import time

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright

# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'
FAKE_CAMERA = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']

# Worker stub : ACK ready, répond aux frames après une latence simulée.
WORKER_STUB = r"""
self.onmessage = async (event) => {
  const data = event.data || {};
  if (data.type === 'init') { self.postMessage({ type: 'ready' }); return; }
  if (data.type === 'close') { self.postMessage({ type: 'closed' }); return; }
  if (data.type !== 'frame') return;
  const mk = (x, y, v = 0.9) => ({ x, y, z: 0, visibility: v });
  const lm = [];
  for (let i = 0; i < 33; i++) lm.push(mk(0.5, 0.3));
  lm[0]  = mk(0.5, 0.18);
  lm[11] = mk(0.42, 0.30); lm[12] = mk(0.58, 0.30);
  lm[13] = mk(0.38, 0.24); lm[14] = mk(0.62, 0.24);
  lm[15] = mk(0.34, 0.36); lm[16] = mk(0.66, 0.36);
  lm[19] = mk(0.34, 0.40); lm[20] = mk(0.66, 0.40);
  lm[23] = mk(0.48, 0.52); lm[24] = mk(0.52, 0.52);
  lm[25] = mk(0.46, 0.72); lm[26] = mk(0.54, 0.72);
  lm[27] = mk(0.46, 0.92); lm[28] = mk(0.54, 0.92);
  const worldLandmarks = lm.map((p, i) => ({ ...p, z: i % 2 ? 0.02 : -0.02 }));
  await new Promise((r) => setTimeout(r, 20)); // latence inférence simulée
  self.postMessage({
    type: 'result', token: data.token, timestamp: data.timestamp,
    landmarks: lm, worldLandmarks
  });
};
"""

# Seam du scheduler (même que test-perf-render) : expose l'instance réelle.
SCHED_PATCH = (
    'export const scheduler = new PoseScheduler();',
    'export const scheduler = new PoseScheduler();\n'
    'if (typeof window !== "undefined") window.__oriScheduler = scheduler;'
)

# Seam du client : compte les requêtes + timestamps (mesure du cap).
CLIENT_OLD = '  async request(video, timestamp) {'
CLIENT_NEW = (
    '  async request(video, timestamp) {\n'
    '    window.__workerReq = (window.__workerReq || 0) + 1;\n'
    '    (window.__workerReqT = window.__workerReqT || []).push(performance.now());\n'
)

PATCH_FAILED = []


def sched_handler(route):
    url = route.request.url
    body = route.fetch().text()
    old, new = SCHED_PATCH
    if old in body:
        body = body.replace(old, new, 1)
    else:
        PATCH_FAILED.append('scheduler export')
    route.fulfill(status=200, content_type='application/javascript', body=body)


def client_handler(route):
    body = route.fetch().text()
    if CLIENT_OLD in body:
        body = body.replace(CLIENT_OLD, CLIENT_NEW, 1)
    else:
        PATCH_FAILED.append('client request seam')
    route.fulfill(status=200, content_type='application/javascript', body=body)


def worker_handler(route):
    route.fulfill(status=200, content_type='application/javascript', body=WORKER_STUB)


def sw_handler(route):
    # SW neutralisé : empêche le cache de servir les modules patchés par route.
    route.fulfill(status=200, content_type='application/javascript', body='')


def active_screen(page):
    return page.evaluate('''() => {
      const el = document.querySelector('.screen.active');
      return el ? el.id.replace('screen-', '') : 'none';
    }''')


def wait_screen(page, expected, timeout_ms=20000):
    deadline = time.time() + timeout_ms / 1000
    while time.time() < deadline:
        if active_screen(page) == expected:
            return True
        time.sleep(0.2)
    return active_screen(page) == expected


def run():
    checks = []

    def check(name, ok, detail=''):
        checks.append(bool(ok))
        print(('  OK   ' if ok else '  FAIL '), name + (f'  [{detail}]' if detail else ''))

    with sync_playwright() as p:
        browser = launch_chromium(p, args=FAKE_CAMERA)
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        page = ctx.new_page()
        page.set_default_timeout(5000)

        page.add_init_script("""
          localStorage.setItem('ori-onboarding', 'true');
          localStorage.setItem('ori-camera-intro-seen', '1');
          localStorage.setItem('faarapu-calibration',
            JSON.stringify({ calAmp: 0.5, timestamp: Date.now(), signalVersion: 2 }));
          localStorage.setItem('faarapu-history', JSON.stringify([]));
          localStorage.setItem('ori-settings',
            JSON.stringify({ sound: false, haptics: false, loopVideo: false,
                             reducedMotion: false, darkMode: false }));
        """)

        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))

        page.route('**/sw.js', sw_handler)
        page.route('**/modules/pose-worker.js', worker_handler)
        page.route('**/modules/pose-scheduler.js', sched_handler)
        page.route('**/modules/pose-worker-client.js', client_handler)

        page.goto(BASE, wait_until='domcontentloaded')
        # Anti-flake : sous charge, le boot (caméra fake + stub worker) peut
        # dépasser 20 s — un reload suffit en général.
        if not wait_screen(page, 'home', 20000):
            page.reload(wait_until='domcontentloaded')
            if not wait_screen(page, 'home', 20000):
                print('BOOT FAIL — écran:', active_screen(page))
                print('ERREURS:', errors[:8])
                raise SystemExit('boot raté')
        check('boot -> home (worker stub + seams posés)', not PATCH_FAILED,
              ', '.join(PATCH_FAILED) if PATCH_FAILED else 'ok')

        # Lancement Fun (magic ON) → run complet
        page.click('.mode-card[data-mode="fun"]')
        assert wait_screen(page, 'fun-config')
        page.click('#fun-cta')
        check('countdown atteint', wait_screen(page, 'countdown', 15000))
        ok_run = wait_screen(page, 'run', 30000)
        check('run atteint (chemin worker réel)', ok_run)
        if not ok_run:
            browser.close()
            print(f'\nRÉSULTAT : {sum(checks)}/{len(checks)} OK')
            return 1

        # Mesure sur 5 s de run
        page.evaluate('window.__workerReq = 0; window.__workerReqT = []')
        page.wait_for_timeout(5000)

        snap = page.evaluate('''() => {
          const s = window.__oriScheduler;
          const now = performance.now();
          return {
            requests: window.__workerReq || 0,
            times: window.__workerReqT || [],
            inferFps: s ? s.inferFps(now) : 0,
            pct: s ? s.durationPercentiles() : { p50: 0, p95: 0 },
            rejected: s ? s.rejectedSamples : 0
          };
        }''')
        req = snap['requests']
        times = snap['times']
        fps = snap['inferFps']
        p50, p95 = snap['pct']['p50'], snap['pct']['p95']
        rej = snap['rejected']
        min_gap = 0
        if len(times) >= 2:
            gaps = [times[i + 1] - times[i] for i in range(len(times) - 1)]
            min_gap = min(gaps)

        rate = req / 5.0
        print(f'  --- 5 s de run : requêtes={req} ({rate:.1f}/s) · inferFps={fps:.1f} '
              f'· p50={p50:.1f}ms p95={p95:.1f}ms · rejets={rej} · écart min={min_gap:.1f}ms ---')

        # Le cap est une fréquence moyenne : sur une vidéo 30 fps, certains
        # intervalles de 33 ms sont nécessaires pour éviter une chute à 15 Hz.
        # Les fenêtres glissantes détectent les rafales ; la marge de 2 couvre
        # les bords de fenêtre et le retard des callbacks headless.
        check('cap : taux de requêtes ≤ 24/s + marge',
              req > 0 and rate <= 25.5, f'{rate:.1f}/s')
        max_window = max((sum(0 <= t - start < 1000 for t in times) for start in times), default=0)
        check('cap : pas de rafale sur une fenêtre glissante de 1 s',
              req > 1 and max_window <= 26, f'{max_window}/s')
        # Sans cap, aucune frame ne serait rejetée par le scheduler
        check('métriques : frames rejetées par le cap > 0', rej > 0, f'{rej}')
        # Métriques p50/p95 alimentées par le round-trip worker
        check('métriques : p95 durée round-trip > 0', p95 > 0, f'{p95:.1f}ms')
        # Inférence réelle sans course
        check('inférence active sans course (0 < fps ≤ 32)', fps > 0 and fps <= 32,
              f'{fps:.1f}')
        # L'UI tourne (le run ticke)
        ui_ok = page.evaluate('''() => {
          const el = document.getElementById('run-score');
          return !!el && el.textContent.trim() !== '';
        }''')
        check('UI run vivante', ui_ok)

        # Fermeture propre
        page.click('#run-stop')
        ok_res = wait_screen(page, 'result', 12000)
        check('stop -> résultat', ok_res)
        if ok_res:
            page.click('#result-home')
            check('résultat -> accueil', wait_screen(page, 'home', 8000))

        n_err = len(errors)
        print(f'CONSOLE_ERRORS: {n_err}')
        for e in errors[:4]:
            print('  ERR:', e[:120])
        browser.close()

    ok = all(checks) and n_err == 0 and not PATCH_FAILED
    print(f'\nRÉSULTAT : {sum(checks)}/{len(checks)} OK')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(run())
