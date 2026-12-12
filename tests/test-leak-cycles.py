"""test-leak-cycles.py — test fuite 10 cycles (§16 critère 12).

Objectif : après 10 cycles complets de navigation (config → calibration →
countdown → run → stop → result → home, pour les 3 modes), ZÉRO ressource
orpheline :
  - RAF / VFC (requestAnimationFrame / requestVideoFrameCallback) actifs ;
  - timers (setTimeout / setInterval) de session pendants ;
  - Object URL créées non révoquées ;
  - tracks caméra 'live' (stream jamais fermé) ;
  - sources audio AudioBufferSourceNode démarrées jamais stoppées.

Méthode : un init script patche ces API AVANT le chargement de l'app (sans
modifier le code réel) et expose window.__leak.snapshot(). Après chaque retour
home + stabilisation, on vérifie que tous les compteurs retombent à 0.
Le socle de repos est capturé AVANT la première session : seul le timeout
refreshDay de main.js (défi quotidien à minuit Tahiti) est admis, par identité
de callback et provenance observées. Aucun nouveau timer ni croissance du
socle n'est autorisé ; RAF, VFC, URL, caméra et audio restent tous à zéro.
Toute erreur console fait échouer le test (critère 13).

Note design : le singleton AudioContext est LAZY et réutilisé par design
(ensureCtx) — il n'est PAS compté comme fuite ; seules les sources de lecture
créées et jamais stoppées le sont (le vrai « source audio orpheline »).

Usage : python tests/test-leak-cycles.py   (exit 0 = aucune fuite)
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

# Hooks de détection synthétique (mêmes seams que test-fun-rythme-e2e.py)
FAKE_JS = r'''
window.__oriFakeModel = true;
window.__oriFakeDetect = (t) => {
  const ms = (typeof t === 'number' && Number.isFinite(t)) ? t : performance.now();
  const s = ms / 1000;
  const w = s * 2 * Math.PI * 3;
  const hipDX = 0.12 * Math.sin(w);
  const mk = (x, y, v = 0.9) => ({ x, y, z: 0, visibility: v });
  const lm = [];
  for (let i = 0; i < 33; i++) lm.push(mk(0.5, 0.3));
  lm[0]  = mk(0.5, 0.18);
  lm[11] = mk(0.42, 0.30); lm[12] = mk(0.58, 0.30);
  lm[13] = mk(0.38, 0.24); lm[14] = mk(0.62, 0.24);
  lm[15] = mk(0.34, 0.36 + 0.05 * Math.sin(w * 1.7));
  lm[16] = mk(0.66, 0.36 - 0.05 * Math.sin(w * 1.7));
  lm[19] = mk(0.34, 0.40); lm[20] = mk(0.66, 0.40);
  lm[23] = mk(0.48 + hipDX, 0.52); lm[24] = mk(0.52 + hipDX, 0.52);
  lm[25] = mk(0.46, 0.72); lm[26] = mk(0.54, 0.72);
  lm[27] = mk(0.46, 0.92); lm[28] = mk(0.54, 0.92);
  const worldLandmarks = lm.map((p, i) => ({ ...p, z: i % 2 ? 0.02 : -0.02 }));
  return { landmarks: lm, worldLandmarks };
};
'''

# Instrumentation des fuites — s'exécute AVANT tout script de l'app.
LEAK_PATCH = r'''
(() => {
  const raf = new Set(), timers = new Map(), urls = new Set();
  const vfc = new Set(), streams = [], audioSrc = new Set();
  const baselineTimers = new Map();
  let baselineTimerCount = 0;
  const extraTimers = () => {
    let rest = 0, extra = 0;
    for (const timer of timers.values()) {
      if (baselineTimers.get(timer.fn) === timer.kind) rest++;
      else extra++;
    }
    return extra + Math.max(0, rest - baselineTimerCount);
  };
  const timerDetails = () => [...timers.values()].map(({ kind, ms, fn, stack }) =>
    ({ kind, ms, callback: fn.name || '(anonyme)', stack }));
  const knownRest = () => timers.size === 1 && [...timers.values()].every((timer) =>
    timer.kind === 'timeout' && timer.fn.name === 'refreshDay'
    && timer.stack.includes('/modules/main.js:'));
  window.__leak = {
    snapshot: () => ({
      raf: raf.size,
      vfc: vfc.size,
      timers: extraTimers(),
      urls: urls.size,
      tracks: streams.reduce((n, s) => {
        try { return n + s.getTracks().filter(t => t.readyState === 'live').length; }
        catch { return n; }
      }, 0),
      audioSrc: audioSrc.size
    }),
    timerDetails,
    baselineReady: () => knownRest() && Object.entries(window.__leak.snapshot())
      .every(([key, value]) => key === 'timers' || value === 0),
    captureBaseline: () => {
      if (!window.__leak.baselineReady()) throw new Error('Socle de repos inattendu');
      for (const timer of timers.values()) baselineTimers.set(timer.fn, timer.kind);
      baselineTimerCount = timers.size;
      return timerDetails();
    }
  };
  const _raf = window.requestAnimationFrame.bind(window);
  const _caf = window.cancelAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => {
    const id = _raf((ts) => { raf.delete(id); return cb(ts); });
    raf.add(id); return id;
  };
  window.cancelAnimationFrame = (id) => { raf.delete(id); _caf(id); };

  const _st = window.setTimeout.bind(window);
  const _si = window.setInterval.bind(window);
  const _ct = window.clearTimeout.bind(window);
  const _ci = window.clearInterval.bind(window);
  window.setTimeout = (fn, ms, ...a) => {
    const stack = new Error().stack || '';
    const id = _st(() => { timers.delete(id); fn(...a); }, ms);
    timers.set(id, { fn, ms, kind: 'timeout', stack }); return id;
  };
  window.setInterval = (fn, ms, ...a) => {
    const id = _si(fn, ms, ...a);
    timers.set(id, { fn, ms, kind: 'interval', stack: new Error().stack || '' });
    return id;
  };
  window.clearTimeout = (id) => { timers.delete(id); return _ct(id); };
  window.clearInterval = (id) => { timers.delete(id); return _ci(id); };

  const _c = URL.createObjectURL.bind(URL);
  const _r = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (o) => { const u = _c(o); urls.add(u); return u; };
  URL.revokeObjectURL = (u) => { urls.delete(u); return _r(u); };

  const _gum = navigator.mediaDevices && navigator.mediaDevices.getUserMedia
    && navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  if (_gum) {
    navigator.mediaDevices.getUserMedia = async (c) => {
      const s = await _gum(c);
      streams.push(s);
      return s;
    };
  }

  if (HTMLVideoElement.prototype.requestVideoFrameCallback) {
    const _rq = HTMLVideoElement.prototype.requestVideoFrameCallback;
    const _cx = HTMLVideoElement.prototype.cancelVideoFrameCallback;
    HTMLVideoElement.prototype.requestVideoFrameCallback = function (cb) {
      const id = _rq.call(this, (now, meta) => { vfc.delete(id); cb(now, meta); });
      vfc.add(id); return id;
    };
    HTMLVideoElement.prototype.cancelVideoFrameCallback = function (id) {
      vfc.delete(id); return _cx.call(this, id);
    };
  }

  if (window.AudioBufferSourceNode) {
    const _st0 = AudioBufferSourceNode.prototype.start;
    const _sp = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.start = function (...a) {
      audioSrc.add(this);
      return _st0.apply(this, a);
    };
    AudioBufferSourceNode.prototype.stop = function (...a) {
      audioSrc.delete(this);
      return _sp.apply(this, a);
    };
  }
})();
'''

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


def wait_screen(page, expected, timeout_ms=20000):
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


def leak_snapshot(page):
    return page.evaluate('window.__leak.snapshot()')


def wait_clean(page, label, timeout_s=8):
    """Zéro ressource de session, sans croissance du socle identifié au boot."""
    deadline = time.time() + timeout_s
    last = None
    while time.time() < deadline:
        last = leak_snapshot(page)
        if all(v == 0 for v in last.values()):
            return True, last
        time.sleep(0.25)
    return False, last


results = []


def step(name, ok, detail=''):
    status = 'OK' if ok else 'FAIL'
    print(f'  {status:4} {name}' + (f'  [{detail}]' if detail else ''))
    results.append((name, status))
    return ok


def run_cycle(page, mode, full_run):
    """Un cycle complet : home → config → départ → [run → stop → result] → home."""
    sel = {'challenge': '.mode-card[data-mode="challenge"]',
           'fun': '.mode-card[data-mode="fun"]',
           'rythme': '.mode-card[data-mode="rythme"]'}[mode]
    cta = {'challenge': '#config-cta', 'fun': '#fun-cta', 'rythme': '#rythme-cta'}[mode]
    click_robust(page, sel)
    config = {'challenge': 'config', 'fun': 'fun-config', 'rythme': 'rythme-config'}[mode]
    if not wait_screen(page, config):
        return False, f'{mode}: config introuvable ({active_screen(page)})'
    click_robust(page, cta)
    if mode == 'challenge':
        # Launch-sheet (calibré) → départ direct
        if wait_screen(page, 'config', 3000):
            click_robust(page, '#launch-direct')
    if not wait_screen(page, 'countdown', 20000):
        return False, f'{mode}: pas de countdown ({active_screen(page)})'
    if not wait_screen(page, 'run', 30000):
        return False, f'{mode}: pas de run ({active_screen(page)})'
    page.wait_for_timeout(2500)          # laisse tourner : watchdog, recorder, magic, audio
    click_robust(page, '#run-stop')
    if not wait_screen(page, 'result', 15000):
        return False, f'{mode}: pas de résultat ({active_screen(page)})'
    page.wait_for_timeout(2200)          # laisse les fades/stopPlayback se terminer
    click_robust(page, '#result-home')
    if not wait_screen(page, 'home', 10000):
        return False, f'{mode}: retour home raté ({active_screen(page)})'
    ok, snap = wait_clean(page, f'{mode} cycle')
    return ok, f'{mode}: {snap}'


def run():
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
            JSON.stringify({ sound: true, haptics: true, loopVideo: false,
                             reducedMotion: false, darkMode: false, name: 'LEAK' }));
        """)
        page.add_init_script(FAKE_JS)
        page.add_init_script(LEAK_PATCH)

        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))

        page.route('**/modules/modes.js', modes_handler)

        page.goto(BASE, wait_until='domcontentloaded')
        assert wait_screen(page, 'home', 8000), f'boot raté, écran={active_screen(page)}'
        step('boot -> home + instrumentation active', True,
             f'patchs={not PATCH_FAILED}')
        if PATCH_FAILED:
            step('patchs modes.js appliqués', False, str(PATCH_FAILED))

        page.wait_for_function('window.__leak.baselineReady()', timeout=8000)
        baseline = page.evaluate('window.__leak.captureBaseline()')
        step('socle identifié avant session : timer quotidien de main.js',
             len(baseline) == 1 and baseline[0]['callback'] == 'refreshDay',
             str(baseline))
        # Contrôles négatifs : un timeout ou intervalle supplémentaire doit
        # toujours être signalé même si le timer quotidien est déjà présent.
        probe = page.evaluate('''() => {
          const timeout = setTimeout(() => {}, 60000);
          const withTimeout = window.__leak.snapshot().timers;
          clearTimeout(timeout);
          const interval = setInterval(() => {}, 60000);
          const withInterval = window.__leak.snapshot().timers;
          clearInterval(interval);
          return { withTimeout, withInterval, clean: window.__leak.snapshot().timers };
        }''')
        step('contrôle anti-faux vert : timeout/intervalle supplémentaires détectés',
             probe == {'withTimeout': 1, 'withInterval': 1, 'clean': 0}, str(probe))

        # --- 10 cycles : 3× challenge, 4× fun (dont audio), 3× rythme (audio) ---
        plan = ['challenge', 'fun', 'rythme'] * 3 + ['fun']
        all_ok = True
        for i, mode in enumerate(plan, 1):
            ok, detail = run_cycle(page, mode, full_run=True)
            all_ok &= step(f'cycle {i:2}/10 ({mode}) : zéro fuite', ok, detail)
            if not ok:
                # Diagnostic complet pour aider à la correction
                print('    snapshot:', leak_snapshot(page))
                print('    timers:', page.evaluate('window.__leak.timerDetails()'))

        # Un dernier tour sur home pour la stabilisation finale
        ok, snap = wait_clean(page, 'final', timeout_s=6)
        all_ok &= step('stabilisation finale : zéro fuite', ok, str(snap))

        n_err = len(errors)
        print(f'CONSOLE_ERRORS: {n_err}')
        for e in errors[:8]:
            print('  ERR:', e[:160])

        browser.close()

        fails = [r for r in results if r[1] == 'FAIL']
        print()
        print(f'RÉSULTAT : {len(results) - len(fails)}/{len(results)} OK'
              + (f' — ÉCHECS : {[r[0] for r in fails]}' if fails else ' — AUCUNE FUITE'))
        return 1 if fails or n_err or PATCH_FAILED else 0


if __name__ == '__main__':
    sys.exit(run())
