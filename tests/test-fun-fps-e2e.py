"""test-fun-fps-e2e.py — score Fun indépendant du FPS (15/30/60 fps).

Objectif (CDC P1.C / AUDIT-CLOSURE « test Fun multi-FPS ») :
  Une trajectoire synthétique IDENTIQUE doit produire un score quasi identique
  à 15, 30 et 60 fps, avec une tolérance définie (≤ 1 %).

Pourquoi headless navigateur (pas Node) :
  fun.js importe modes.js qui importe MediaPipe depuis un CDN → impossible à
  charger sous Node. Ce test exécute donc le VRAI code (detectMoveTypes,
  scoreEvent, advanceChallenge, maybeSpawnChallenge, tickFun) dans un navigateur
  où l'on contrôle entièrement l'horloge de frames :
    - modes.js est intercepté (page.route) → detect() renvoie une trajectoire
      synthétique DÉTERMINISTE (hanches 3 Hz, mains mobiles, nez fixe) ;
    - requestVideoFrameCallback est stubé → la boucle run est pilotée frame par
      frame aux timestamps exacts du FPS choisi (une seule frame à la fois) ;
    - Date.now() ET performance.now() avancent avec le temps de trajectoire →
      les échantillons, le départ, le timer et les fenêtres de score utilisent
      la même horloge (aucune portion rejetée selon la durée du démarrage) ;
    - Math.random = constante → spawn de défi déterministe.

Les créneaux de 150 ms bornent le nombre d'événements. Les types de mouvement
sont stabilisés sur 500 ms : un sommet d'oscillation ne doit pas fabriquer
une alternance « bassin / combiné » et un bonus de riff selon le FPS.
Le seuil reste à 1 % sur cette trajectoire déterministe ; il ne prétend pas
garantir cette précision pour toutes les danses ou fréquences de caméra.

Usage : python tests/test-fun-fps-e2e.py   (exit 0 = score FPS-indépendant)
Caméra : Chromium --use-fake-device-for-media-stream (flux synthétique).
"""
import os
import sys
import time

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright
from playwright._impl._errors import TimeoutError as PWTimeout

# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'
FAKE_CAMERA = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']

TRAJ_SECONDS = 6     # durée de trajectoire simulée (s)
TOLERANCE = 0.01     # tolérance définie : écart relatif max 1 % entre les 3 FPS

# Hooks injectés dans modes.js (seam de test — code réel intact ailleurs).
FAKE_JS = r'''
window.__oriFakeModel = true;
window.__oriFakeDetect = (t) => {
  const ms = (typeof t === 'number' && Number.isFinite(t)) ? t : 0;
  const s = ms / 1000;
  const w = s * 2 * Math.PI * 3;              // hanches ~3 Hz (identique aux 3 FPS)
  const hipDX = 0.12 * Math.sin(w);
  const mk = (x, y, v = 0.9) => ({ x, y, z: 0, visibility: v });
  const lm = [];
  for (let i = 0; i < 33; i++) lm.push(mk(0.5, 0.3));
  lm[0]  = mk(0.5, 0.18);                     // nez (fixe → pas de type 'tete')
  lm[11] = mk(0.42, 0.30); lm[12] = mk(0.58, 0.30);   // épaules
  lm[13] = mk(0.38, 0.24); lm[14] = mk(0.62, 0.24);   // coudes
  // Mains mobiles → 'bras'. Fréquence DANS la bande de détection : 3 Hz
  // (même fréquence que les hanches) ≪ Nyquist 7,5 Hz à 15 fps. Une main à
  // 5,1 Hz aliasait à 15/30 fps (corde entre frames < tangente près des pics)
  // → 'bras' détecté par intermittence → types ≠ selon le FPS → score faux.
  lm[15] = mk(0.34, 0.36 + 0.05 * Math.sin(w));
  lm[16] = mk(0.66, 0.36 - 0.05 * Math.sin(w));
  lm[19] = mk(0.34, 0.40); lm[20] = mk(0.66, 0.40);   // pouces
  lm[23] = mk(0.48 + hipDX, 0.52); lm[24] = mk(0.52 + hipDX, 0.52); // hanches → 'bassin'
  lm[25] = mk(0.46, 0.72); lm[26] = mk(0.54, 0.72);   // genoux
  lm[27] = mk(0.46, 0.92); lm[28] = mk(0.54, 0.92);   // chevilles
  const worldLandmarks = lm.map((p, i) => ({ ...p, z: i % 2 ? 0.02 : -0.02 }));
  return { landmarks: lm, worldLandmarks };
};
'''

# Horloges du même run : rVFC, performance.now et Date.now en lockstep.
CLOCK_JS = r'''
window.__oriVfcQueue = [];
window.__oriT = 0;
const __realNow = Date.now.bind(Date);
window.__oriBase = __realNow();
Date.now = () => window.__oriBase + window.__oriT;
Object.defineProperty(performance, 'now', { value: () => window.__oriT });
Math.random = () => 0.01;               // défi déterministe (force 1er à 2 s)
HTMLVideoElement.prototype.requestVideoFrameCallback = function (cb) {
  window.__oriVfcQueue.push(cb);
  return window.__oriVfcQueue.length;
};
HTMLVideoElement.prototype.cancelVideoFrameCallback = function () {};
window.__oriDrive = (fps, seconds) => {
  const n = Math.round(seconds * fps);
  const dt = 1000 / fps;
  let frames = 0;
  // Pose initiale identique à t=0, puis exactement `seconds` de mouvement.
  // La première pose établit la base de vitesse : elle ne rapporte rien.
  for (let i = 0; i <= n; i++) {
    window.__oriT = i * dt;             // temps de trajectoire = temps Date.now
    const cb = window.__oriVfcQueue.shift();
    if (!cb) throw new Error('Boucle Fun interrompue avant la fin de la trajectoire');
    cb(window.__oriT);                 // tickFun(t) réel, puis re-enregistre
    frames++;
  }
  return { frames, pending: window.__oriVfcQueue.length, now: performance.now() };
};
'''

# Patchs appliqués au code RÉEL de modes.js (échec bruyant si le source change).
PATCHES = [
    (
        # Ancrage : signature seule (stable à travers les évolutions internes
        # de detect(), ex. circuit breaker P0.4).
        'function detect(timestamp) {',
        'function detect(timestamp) {\n'
        '  if (window.__oriFakeDetect) return window.__oriFakeDetect(timestamp);'
    ),
    (
        # Ancrage : signature seule — la garde réelle (|| workerClient) reste en place.
        'function loadModel(onProgress) {',
        'function loadModel(onProgress) {\n'
        '  if (window.__oriFakeModel) { modelReady = true; return Promise.resolve({ fake: true }); }'
    ),
]

MODES_SRC = {}
PATCH_FAILED = []


def modes_handler(route):
    url = route.request.url
    if url not in MODES_SRC:
        resp = route.fetch()
        body = resp.text()
        applied = 0
        for old, new in PATCHES:
            if old in body:
                body = body.replace(old, new, 1)
                applied += 1
            else:
                PATCH_FAILED.append(old[:60])
        MODES_SRC[url] = body
    route.fulfill(status=200, content_type='application/javascript', body=MODES_SRC[url])


def active_screen(page):
    return page.evaluate('''() => {
      const el = document.querySelector('.screen.active');
      return el ? el.id.replace('screen-', '') : 'none';
    }''')


def wait_screen(page, expected, timeout_ms=15000):
    deadline = time.time() + timeout_ms / 1000
    while time.time() < deadline:
        if active_screen(page) == expected:
            return True
        time.sleep(0.2)
    return active_screen(page) == expected


def click_robust(page, selector, retries=2):
    last = None
    for i in range(retries + 1):
        try:
            page.click(selector, timeout=10000, force=(i >= retries))
            return True
        except Exception as e:
            last = e
            page.wait_for_timeout(500)
    raise last


def run_fun_score(browser, fps):
    """Pilote une session Fun de TRAJ_SECONDS secondes à `fps` fps dans un
    CONTEXTE NAVIGATEUR FRAIS (pas de reload : le reload casse l'interception
    du module — le SW/cache sert alors modes.js non patché → detect null →
    score 0 ; un contexte neuf = module vierge, pas de fuite d'état Fun).
    Retourne (pointsFun persistés, détail)."""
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
        JSON.stringify({ sound: true, haptics: true, loopVideo: false,
                         reducedMotion: false, darkMode: false, name: 'FPS' }));
      localStorage.setItem('fun_total_points', '0');   // boost neutre (×1)
    """)
    page.add_init_script(FAKE_JS)
    page.add_init_script(CLOCK_JS)
    page.route('**/modules/modes.js', modes_handler)

    try:
        page.goto(BASE, wait_until='domcontentloaded')
        if not wait_screen(page, 'home', 8000):
            return None, f'boot: {active_screen(page)}'
        page.click('.mode-card[data-mode="fun"]')
        if not wait_screen(page, 'fun-config'):
            return None, f'fun-config: {active_screen(page)}'
        page.click('#fun-cta')                       # départ direct (calibré)
        ok_cd = wait_screen(page, 'countdown', 15000)
        ok_run = wait_screen(page, 'run', 30000)
        if not (ok_cd and ok_run):
            return None, f'cd={ok_cd} run={ok_run}'
        driven = page.evaluate('window.__oriDrive(%d, %d)' % (fps, TRAJ_SECONDS))
        if driven != {'frames': fps * TRAJ_SECONDS + 1, 'pending': 1, 'now': TRAJ_SECONDS * 1000}:
            return None, f'horloge ou boucle incohérente : {driven}'
        click_robust(page, '#run-stop')
        if not wait_screen(page, 'result', 12000):
            return None, 'résultat non atteint après stop'
        sessions = page.evaluate('''() => {
          try { return JSON.parse(localStorage.getItem('faarapu-history')) || []; }
          catch { return []; }
        }''')
        fun = next((x for x in sessions if x.get('mode') == 'fun'), None)
        if not fun:
            return None, 'session fun absente de l’historique'
        if fun.get('elapsedDuration') != TRAJ_SECONDS * 1000 or fun.get('completed') is not False:
            return None, f'durée active incorrecte : {fun.get("elapsedDuration")}, completed={fun.get("completed")}'
        return fun.get('pointsFun'), f'pointsFun={fun.get("pointsFun")}, durée active={fun.get("elapsedDuration")}ms'
    finally:
        ctx.close()


results = []


def step(name, ok, detail=''):
    status = 'OK' if ok else 'FAIL'
    print(f'  {status:4} {name}' + (f'  [{detail}]' if detail else ''))
    results.append((name, status))
    return ok


def run():
    with sync_playwright() as p:
        browser = launch_chromium(p, args=FAKE_CAMERA)

        # ---------- Une session Fun par FPS, même trajectoire, contexte neuf ----------
        scores = {}
        details = {}
        for fps in (15, 30, 60):
            sc, detail = run_fun_score(browser, fps)
            scores[fps] = sc
            details[fps] = detail
            step(f'fun @ {fps} fps (trajectoire {TRAJ_SECONDS}s)',
                 sc is not None and sc > 0, str(detail))

        # ---------- Indépendance au FPS (tolérance définie) ----------
        vals = [scores[f] for f in (15, 30, 60)]
        if all(isinstance(v, (int, float)) for v in vals):
            mean = sum(vals) / len(vals)
            spread = max(vals) - min(vals)
            rel = spread / mean if mean else float('inf')
            ok = rel <= TOLERANCE
            step(f'indépendance FPS : écart relatif {rel*100:.2f}% ≤ {TOLERANCE*100:.1f}%',
                 ok,
                 f'scores 15/30/60 = {vals[0]}/{vals[1]}/{vals[2]} '
                 f'(min={min(vals)}, max={max(vals)})')
        else:
            step('indépendance FPS', False, f'scores invalides: {scores}')

        browser.close()

        fails = [r for r in results if r[1] == 'FAIL']
        print()
        print(f'RÉSULTAT : {len(results) - len(fails)}/{len(results)} OK'
              + (f' — ÉCHECS : {[r[0] for r in fails]}' if fails else ' — AUCUNE RÉGRESSION'))
        return 1 if fails or PATCH_FAILED else 0


if __name__ == '__main__':
    sys.exit(run())
