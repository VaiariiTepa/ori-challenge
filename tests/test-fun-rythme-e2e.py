"""test-fun-rythme-e2e.py — parcours complets Fun et Rythmé en headless.

Objectif (A-01 / A-02 de la passe audit) : les bugs des modes Fun/Rythmé
avaient survécu parce qu'aucun E2E ne les couvrait :
  A-01 : magic.trigger() inexistante → TypeError en plein run (Mode Magique ON)
  A-02 : startRec() jamais appelé en Rythmé → aucun replay/vidéo sauvegardé

Seam headless : la détection MediaPipe réelle ne produit aucune pose sans
personne devant la caméra. Le test intercepte donc modules/modes.js
(page.route) et y injecte deux hooks de test :
  window.__oriFakeModel  → loadModel() résout instantanément (pas de CDN/WASM)
  window.__oriFakeDetect → detect(t) renvoie des landmarks synthétiques
    oscillants (hanches ±0.12 à 3 Hz, mains mobiles) — assez pour :
    - le counter (hits à ~3/s → score Rythmé > 0, cadence → BPM live) ;
    - detectMoveTypes Fun (bassin + bras → combine, points > 0) ;
    - magic.processLandmarks + magic.trigger (A-01) ;
    - startRec + blob replay (A-02).

Le code réel (counter, fun, rythme, magic, video, storage) n'est PAS modifié :
seuls detect/loadModel sont court-circuités. Toute erreur console/pageerror
(comme un TypeError magic.trigger) fait échouer le test.

Usage : python tests/test-fun-rythme-e2e.py   (exit 0 = aucune régression)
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

# Hooks injectés dans le module modes.js (seam de test, code réel intact ailleurs).
FAKE_JS = r'''
window.__oriFakeModel = true;
window.__oriFakeDetect = (t) => {
  const ms = (typeof t === 'number' && Number.isFinite(t)) ? t : performance.now();
  const s = ms / 1000;
  const w = s * 2 * Math.PI * 3;              // oscillation hanches ~3 Hz
  const hipDX = 0.12 * Math.sin(w);
  const mk = (x, y, v = 0.9) => ({ x, y, z: 0, visibility: v });
  const lm = [];
  for (let i = 0; i < 33; i++) lm.push(mk(0.5, 0.3));
  lm[0]  = mk(0.5, 0.18);                     // nez
  lm[11] = mk(0.42, 0.30); lm[12] = mk(0.58, 0.30);   // épaules
  lm[13] = mk(0.38, 0.24); lm[14] = mk(0.62, 0.24);   // coudes
  lm[15] = mk(0.34, 0.36 + 0.05 * Math.sin(w * 1.7)); // mains mobiles (Fun)
  lm[16] = mk(0.66, 0.36 - 0.05 * Math.sin(w * 1.7));
  lm[19] = mk(0.34, 0.40); lm[20] = mk(0.66, 0.40);   // pouces
  lm[23] = mk(0.48 + hipDX, 0.52); lm[24] = mk(0.52 + hipDX, 0.52); // hanches
  lm[25] = mk(0.46, 0.72); lm[26] = mk(0.54, 0.72);   // genoux
  lm[27] = mk(0.46, 0.92); lm[28] = mk(0.54, 0.92);   // chevilles
  const worldLandmarks = lm.map((p, i) => ({ ...p, z: i % 2 ? 0.02 : -0.02 }));
  return { landmarks: lm, worldLandmarks };
};
'''

# Patchs chaîne appliqués au code RÉEL de modes.js (doivent matcher exactement,
# sinon le test échoue bruyamment — pas de faux vert silencieux).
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

MODES_SRC = {}        # cache du source réel (route.fetch → patch → fulfill)
PATCH_FAILED = []


def modes_handler(route):
    """Remplace detect/loadModel dans modes.js par les hooks de test."""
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


def wait_text_num(page, selector, op, timeout_ms=20000):
    """Attend que parseInt(texte de `selector`) satisfasse op(n) (> 0, >= 1...)."""
    try:
        page.wait_for_function(
            '''(sel, opStr) => {
              const el = document.querySelector(sel);
              if (!el) return false;
              const n = parseInt(el.textContent, 10);
              if (!Number.isFinite(n)) return false;
              if (opStr === 'gt0') return n > 0;
              if (opStr === 'ge1') return n >= 1;
              return true;
            }''',
            arg=[selector, op], timeout=timeout_ms)
        return True
    except PWTimeout:
        return False


results = []


def step(name, ok, detail=''):
    status = 'OK' if ok else 'FAIL'
    print(f'  {status:4} {name}' + (f'  [{detail}]' if detail else ''))
    results.append((name, status))
    return ok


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


def history_sessions(page):
    return page.evaluate('''() => {
      try {
        return JSON.parse(localStorage.getItem('faarapu-history')) || [];
      } catch { return []; }
    }''')


def run():
    with sync_playwright() as p:
        browser = launch_chromium(p, args=FAKE_CAMERA)
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        page = ctx.new_page()
        page.set_default_timeout(5000)

        # État initial : onboarding fait, calibration présente (départ direct).
        page.add_init_script("""
          localStorage.setItem('ori-onboarding', 'true');
          localStorage.setItem('ori-camera-intro-seen', '1');
          localStorage.setItem('faarapu-calibration',
            JSON.stringify({ calAmp: 0.5, timestamp: Date.now(), signalVersion: 2 }));
          localStorage.setItem('faarapu-history', JSON.stringify([]));
          localStorage.setItem('ori-settings',
            JSON.stringify({ sound: true, haptics: true, loopVideo: false,
                             reducedMotion: false, darkMode: false, name: 'E2E' }));
        """)
        page.add_init_script(FAKE_JS)

        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))

        page.route('**/modules/modes.js', modes_handler)

        page.goto(BASE, wait_until='domcontentloaded')
        assert wait_screen(page, 'home', 8000), f'boot raté, écran={active_screen(page)}'
        step('boot -> home', True)
        step('hooks injectés dans modes.js', not PATCH_FAILED,
             f'patchs manquants: {PATCH_FAILED}' if PATCH_FAILED else 'detect + loadModel patchés')

        # ================= FUN =================
        page.click('.mode-card[data-mode="fun"]')
        assert wait_screen(page, 'fun-config')
        page.click('#fun-cta')                      # départ direct (calibré)
        ok_cd = wait_screen(page, 'countdown', 15000)
        ok_run = wait_screen(page, 'run', 30000)
        if ok_run:
            # A-01 : avec les landmarks synthétiques, detectMoveTypes + scoreEvent
            # s'exécutent → magic.trigger() doit exister (sinon TypeError → pageerror).
            ok_score = wait_text_num(page, '#run-score', 'gt0', 25000)
            if ok_score:
                page.wait_for_timeout(600)          # laisse l'enregistrement produire un blob
                click_robust(page, '#run-stop')
                ok_res = wait_screen(page, 'result', 12000)
                if ok_res:
                    label = page.evaluate("document.getElementById('result-label').textContent")
                    replay_hidden = page.evaluate(
                        "document.getElementById('result-replay').classList.contains('hidden')")
                    s = history_sessions(page)
                    fun_session = next((x for x in s if x.get('mode') == 'fun'), None)
                    ok_hist = bool(fun_session) and (fun_session.get('pointsFun') or 0) > 0
                    ok = ok_score and ok_res and label == 'points Fun' \
                        and not replay_hidden and ok_hist
                    score_now = page.evaluate("document.getElementById('run-score').textContent")
                    pts = fun_session.get('pointsFun') if fun_session else '-'
                    step('fun : run score>0 + stop -> résultat (points Fun) + replay + historique',
                         ok,
                         f'score={score_now} label="{label}" replay={not replay_hidden} ptsFun={pts}')
                    # Retour accueil via l'UI (pas de reload → pas de re-fetch SW)
                    page.click('#result-home')
                    ok = ok and wait_screen(page, 'home', 8000)
                    step('fun : result-home -> accueil', ok)
                else:
                    step('fun : countdown -> run -> stop -> résultat', False,
                         f'cd={ok_cd} run={ok_run} res={ok_res}')
            else:
                step('fun : countdown -> run -> score', False,
                     f'cd={ok_cd} run={ok_run} score>0={ok_score}')
        else:
            step('fun : countdown -> run', False, f'cd={ok_cd} run={ok_run}')

        # ================= RYTHMÉ =================
        page.click('.mode-card[data-mode="rythme"]')
        assert wait_screen(page, 'rythme-config')
        page.click('#rythme-cta')                   # départ direct (calibré)
        ok_cd = wait_screen(page, 'countdown', 15000)
        ok_run = wait_screen(page, 'run', 30000)
        if ok_run:
            # Cadence → counter hits → score Rythmé > 0 (chemin A-01 via rythme.tick)
            ok_score = wait_text_num(page, '#run-score', 'gt0', 25000)
            # BPM live visible (cadence → rateToBpm, §8)
            bpm_visible = False
            if ok_score:
                try:
                    page.wait_for_function(
                        '''() => {
                          const el = document.getElementById('run-bpm');
                          return el && !el.classList.contains('hidden')
                                 && el.textContent.includes('BPM');
                        }''', timeout=8000)
                    bpm_visible = True
                except PWTimeout:
                    bpm_visible = False
            if ok_score:
                page.wait_for_timeout(600)          # blob d'enregistrement (A-02)
                click_robust(page, '#run-stop')
                ok_res = wait_screen(page, 'result', 12000)
                if ok_res:
                    # A-02 : le replay n'est visible QUE si startRec a été appelé
                    # et a produit un blob (avant le fix : jamais appelé → replay caché).
                    replay_hidden = page.evaluate(
                        "document.getElementById('result-replay').classList.contains('hidden')")
                    mode_txt = page.evaluate("document.getElementById('result-mode').textContent")
                    s = history_sessions(page)
                    ryt_session = next((x for x in s if x.get('mode') == 'rythme'), None)
                    ok_hist = bool(ryt_session) and (ryt_session.get('count') or 0) >= 1
                    ok = ok_score and ok_res and not replay_hidden and ok_hist
                    step('rythmé : run score>0 + BPM live + stop -> résultat (replay = A-02) + historique',
                         ok,
                         f'BPM={bpm_visible} replay={not replay_hidden} mode="{mode_txt}"'
                         f' count={ryt_session.get("count") if ryt_session else "-"}')
                    page.click('#result-home')
                    ok = ok and wait_screen(page, 'home', 8000)
                    step('rythmé : result-home -> accueil', ok)
                else:
                    step('rythmé : countdown -> run -> stop -> résultat', False,
                         f'cd={ok_cd} run={ok_run} res={ok_res}')
            else:
                step('rythmé : countdown -> run -> score', False,
                     f'cd={ok_cd} run={ok_run} score>0={ok_score} BPM={bpm_visible}')
        else:
            step('rythmé : countdown -> run', False, f'cd={ok_cd} run={ok_run}')

        # ---------- Synthèse ----------
        n_err = len(errors)
        print(f'CONSOLE_ERRORS: {n_err}')
        for e in errors[:8]:
            print('  ERR:', e[:140])

        browser.close()

        fails = [r for r in results if r[1] == 'FAIL']
        print()
        print(f'RÉSULTAT : {len(results) - len(fails)}/{len(results)} OK'
              + (f' — ÉCHECS : {[r[0] for r in fails]}' if fails else ' — AUCUNE RÉGRESSION'))
        return 1 if fails or n_err or PATCH_FAILED else 0


if __name__ == '__main__':
    sys.exit(run())
