#!/usr/bin/env python3
"""Captures Ahi Flow avant/après — parcours synthétiques et fenêtres clés.

Données synthétiques uniquement : historique fictif, calibration injectée,
landmarks MediaPipe simulés par le même seam que tests/test-fun-rythme-e2e.py
(modes.js intercepté, detect/loadModel court-circuités) et caméra Chromium
fictive. Aucune vidéo ni donnée privée : sortie dans output/ (ignoré Git).

Usage :
  python tools/capture_ahi_flow.py --tag before
  python tools/capture_ahi_flow.py --tag after --profiles 390x844-dark-ahi
"""
import argparse
import hashlib
import json
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tests'))

from _browser_support import launch_chromium, serve_app  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402
from verify_ahi_flow_capture import selected_profiles, validate  # noqa: E402

FAKE_CAMERA = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']

FAKE_JS = r'''
window.__oriFakeModel = true;
window.__oriFakeDetect = (t) => {
  const ms = (typeof t === 'number' && Number.isFinite(t)) ? t : performance.now();
  const w = (ms / 1000) * 2 * Math.PI * 3;
  const hipDX = 0.12 * Math.sin(w);
  const mk = (x, y, v = 0.9) => ({ x, y, z: 0, visibility: v });
  const lm = [];
  for (let i = 0; i < 33; i++) lm.push(mk(0.5, 0.3));
  lm[0] = mk(0.5, 0.18);
  lm[11] = mk(0.42, 0.30); lm[12] = mk(0.58, 0.30);
  lm[13] = mk(0.38, 0.24); lm[14] = mk(0.62, 0.24);
  lm[15] = mk(0.34, 0.36 + 0.05 * Math.sin(w * 1.7));
  lm[16] = mk(0.66, 0.36 - 0.05 * Math.sin(w * 1.7));
  lm[19] = mk(0.34, 0.40); lm[20] = mk(0.66, 0.40);
  lm[23] = mk(0.48 + hipDX, 0.52); lm[24] = mk(0.52 + hipDX, 0.52);
  lm[25] = mk(0.46, 0.72); lm[26] = mk(0.54, 0.72);
  lm[27] = mk(0.46, 0.92); lm[28] = mk(0.54, 0.92);
  return { landmarks: lm, worldLandmarks: lm.map((p, i) => ({ ...p, z: i % 2 ? 0.02 : -0.02 })) };
};
'''

PATCHES = [
    ('function detect(timestamp) {',
     'function detect(timestamp) {\n  if (window.__oriFakeDetect) return window.__oriFakeDetect(timestamp);'),
    ('function loadModel(onProgress) {',
     'function loadModel(onProgress) {\n  if (window.__oriFakeModel) { modelReady = true; return Promise.resolve({ fake: true }); }'),
]

HISTORY = [
    {'id': 's1', 'mode': 'challenge', 'score': 24, 'cadence': 96, 'regularity': 0.82,
     'duration': 15000, 'elapsedDuration': 15000, 'completed': True, 'speed': 'standard',
     'metric': 'count', 'metricVersion': 2, 'date': '2026-12-05T09:00:00.000Z'},
    {'id': 's2', 'mode': 'challenge', 'score': 31, 'cadence': 104, 'regularity': 0.86,
     'duration': 30000, 'elapsedDuration': 30000, 'completed': True, 'speed': 'standard',
     'metric': 'count', 'metricVersion': 2, 'date': '2026-12-06T09:00:00.000Z'},
    {'id': 's3', 'mode': 'fun', 'score': 0, 'pointsFun': 420, 'cadence': 0, 'regularity': 0,
     'duration': 30000, 'elapsedDuration': 30000, 'completed': True,
     'metric': 'points', 'metricVersion': 2, 'date': '2026-12-07T09:00:00.000Z'},
    {'id': 's4', 'mode': 'rythme', 'score': 18, 'cadence': 88, 'regularity': 0.79,
     'duration': 60000, 'elapsedDuration': 41000, 'completed': False, 'tempo': 'pahu',
     'metric': 'count', 'metricVersion': 2, 'date': '2026-12-08T09:00:00.000Z'},
]

METRICS_JS = """() => {
  const s = document.querySelector('.screen.active');
  if (!s) return null;
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const inter = [...document.querySelectorAll('button, a[href], input, select, textarea, [role=button], [role=switch]')].filter(vis);
  // Les interrupteurs .toggle ont une hitbox étendue par pseudo-élément (44 px) :
  // les compter sur leur seule boîte serait un faux positif.
  const under44 = inter.filter((el) => { const r = el.getBoundingClientRect(); return !el.classList.contains('toggle') && (r.height < 44 || r.width < 44); }).length;
  const dialogs = [...document.querySelectorAll('[role=dialog]')].filter((el) => !el.classList.contains('hidden') && vis(el)).length;
  return { screen: s.id, interactive: inter.length, under44, dialogs,
           textChars: s.innerText.length, scrollH: s.scrollHeight, clientH: s.clientHeight };
}"""


def seed_js(theme='dark', onboarding=True, calibration=True, palette='hibiscus'):
    settings = {'sound': True, 'haptics': True, 'loopVideo': False, 'reducedMotion': False,
                'darkMode': theme != 'light', 'name': 'Ahi', 'palette': palette}
    parts = [
        f"localStorage.setItem('ori-settings', JSON.stringify({json.dumps(settings)}));",
        f"localStorage.setItem('faarapu-history', JSON.stringify({json.dumps(HISTORY)}));",
    ]
    if onboarding:
        parts.append("localStorage.setItem('ori-onboarding', 'true');")
    if calibration:
        parts.append("localStorage.setItem('ori-camera-intro-seen', '1');")
        parts.append("localStorage.setItem('faarapu-calibration', JSON.stringify("
                     "{calAmp: 0.5, timestamp: Date.now(), signalVersion: 2}));")
    return '\n'.join(parts)


def active_screen(page):
    return page.evaluate("""() => {
      const el = document.querySelector('.screen.active');
      return el ? el.id.replace('screen-', '') : 'none';
    }""")


def dialog_ids(page):
    return page.evaluate("""() => [...document.querySelectorAll('[role=dialog]')]
      .filter(el => {
        const r = el.getBoundingClientRect(), s = getComputedStyle(el);
        return !el.closest('[hidden], [aria-hidden="true"], .hidden')
          && (!el.classList.contains('sheet') || el.classList.contains('open'))
          && s.visibility !== 'hidden' && s.display !== 'none'
          && r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0
          && r.top < innerHeight && r.left < innerWidth;
      }).map(el => el.id || el.closest('[id]')?.id || 'unknown').sort()""")


def wait_screen(page, expected, timeout_ms=15000):
    deadline = time.time() + timeout_ms / 1000
    while time.time() < deadline:
        if active_screen(page) == expected:
            return True
        page.wait_for_timeout(200)
    return active_screen(page) == expected


def wait_score(page, timeout_ms=25000):
    try:
        page.wait_for_function("""() => {
          const el = document.querySelector('#run-score');
          return el && parseInt(el.textContent, 10) > 0;
        }""", timeout=timeout_ms)
        return True
    except Exception:
        return False


class Session:
    def __init__(self, page, out, prefix, report):
        self.page, self.out, self.prefix, self.report = page, out, prefix, report
        self.errors = report['errors']

    def shot(self, name, wait=350):
        page = self.page
        page.wait_for_timeout(wait)
        path = self.out / f'{self.prefix}-{name}.png'
        # Mesure AVANT la capture : l'écran peut changer pendant la prise.
        screen = active_screen(page)
        metrics = page.evaluate(METRICS_JS)
        dialogs = dialog_ids(page)
        onb_step = page.locator('#onb-count').text_content() if name.startswith('16-onboarding-') else None
        positive_score = False
        if name == '09b-run-scoring':
            positive_score = page.evaluate("""() => parseInt(document.querySelector('#run-score')?.textContent, 10) > 0""")
        digest = None
        try:
            page.screenshot(path=str(path))
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            ok = True
        except Exception as exc:
            ok = False
            self.errors.append(f'screenshot {name}: {exc}')
        self.report['shots'].append({'name': name, 'file': path.name, 'ok': ok,
                                     'screen': screen, 'screenAfter': active_screen(page),
                                     'metrics': metrics, 'dialogIds': dialogs,
                                     'dialogIdsAfter': dialog_ids(page), 'onbStep': onb_step,
                                     'positiveScore': positive_score, 'sha256': digest})
        return ok

    def home(self):
        for _ in range(3):
            try:
                self.page.goto(self.report['base'], wait_until='domcontentloaded', timeout=30000)
                break
            except Exception as exc:
                self.errors.append(f'goto: {exc}')
                self.page.wait_for_timeout(1000)
        return wait_screen(self.page, 'home', 12000)

    def click(self, selector, timeout=8000):
        try:
            self.page.click(selector, timeout=timeout)
            return True
        except Exception as exc:
            self.errors.append(f'click {selector}: {exc}')
            return False


def full_flow(session):
    s = session
    if not s.home():
        s.errors.append('home inatteignable')
        return
    s.shot('02-home', wait=1400)
    for name, sel in (('03-config-challenge', '.mode-card[data-mode="challenge"]'),
                      ('04-config-rythme', '.mode-card[data-mode="rythme"]'),
                      ('05-config-fun', '.mode-card[data-mode="fun"]'),
                      ('12-stats', '[data-action="nav-stats"]'),
                      ('13-history', '[data-action="nav-history"]'),
                      ('15-settings', '[data-action="settings"]')):
        if not s.home():
            continue
        if s.click(sel):
            page = s.page
            page.wait_for_timeout(700)
            s.shot(name)
            if name == '03-config-challenge' and s.click('#config-cta'):
                try:
                    page.wait_for_selector('#launch-sheet.open', timeout=8000)
                    s.shot('17-launch-sheet')
                    page.keyboard.press('Escape')
                    page.wait_for_selector('#launch-sheet.open', state='detached')
                except Exception as exc:
                    s.errors.append(f'launch-sheet: {exc}')
            if name == '13-history':
                try:
                    page.wait_for_selector('.history-item', timeout=5000)
                    page.locator('.history-item').first.click()
                    page.wait_for_timeout(700)
                    s.shot('14-history-detail')
                except Exception as exc:
                    s.errors.append(f'history-detail: {exc}')

    # Parcours direct : fun-config -> compte à rebours -> direct -> résultat.
    if not s.home():
        return
    if not s.click('.mode-card[data-mode="fun"]'):
        return
    s.page.wait_for_timeout(600)
    if not s.click('#fun-cta'):
        return
    s.page.wait_for_timeout(500)
    if wait_screen(s.page, 'countdown', 15000):
        s.shot('08-countdown', wait=250)
    if wait_screen(s.page, 'run', 30000):
        s.shot('09-run', wait=1200)
        if s.click('#magic-packs'):
            s.page.wait_for_selector('#pack-sheet.open', timeout=8000)
            s.page.wait_for_timeout(500)
            s.shot('10-packs')
            s.page.keyboard.press('Escape')
            s.page.wait_for_timeout(300)
        if not wait_score(s.page):
            s.errors.append('positive run score not observed')
        s.shot('09b-run-scoring', wait=0)
        s.click('#run-stop')
        if wait_screen(s.page, 'result', 15000):
            s.shot('11-result', wait=900)


def calibration_flow(session):
    s = session
    if not s.home():
        s.errors.append('home inatteignable (calibration)')
        return
    if not s.click('.mode-card[data-mode="challenge"]'):
        return
    s.page.wait_for_timeout(600)
    if not s.click('#config-cta'):
        return
    try:
        s.page.wait_for_selector('#camera-intro:not(.hidden)', timeout=8000)
        s.shot('07-camera-intro')
        s.click('#camera-intro-accept')
    except Exception as exc:
        s.errors.append(f'camera-intro: {exc}')
    if wait_screen(s.page, 'calibration', 20000):
        s.shot('06-calibration', wait=1500)


def onboarding_flow(session):
    s = session
    for _ in range(3):
        try:
            s.page.goto(session.report['base'], wait_until='domcontentloaded', timeout=30000)
            break
        except Exception as exc:
            s.errors.append(f'goto: {exc}')
            s.page.wait_for_timeout(1000)
    try:
        s.page.wait_for_selector('#onboarding-overlay.open', timeout=12000)
    except Exception as exc:
        s.errors.append(f'onboarding: {exc}')
        return
    if s.page.locator('#onboarding-overlay.open').is_visible():
        s.shot('16-onboarding-1')
        for step in ('2', '3'):
            if s.click('#onb-next'):
                s.shot(f'16-onboarding-{step}')
        s.click('#onb-skip')
    else:
        s.errors.append('onboarding non affiché')


PROFILES = [
    {'name': '390x844-dark', 'w': 390, 'h': 844, 'theme': 'dark', 'palette': 'hibiscus', 'flow': 'full'},
    {'name': '390x844-light', 'w': 390, 'h': 844, 'theme': 'light', 'palette': 'hibiscus', 'flow': 'full'},
    {'name': '320x640-dark', 'w': 320, 'h': 640, 'theme': 'dark', 'palette': 'hibiscus', 'flow': 'full'},
    {'name': '430x932-dark', 'w': 430, 'h': 932, 'theme': 'dark', 'palette': 'hibiscus', 'flow': 'full'},
    {'name': '844x390-landscape-dark', 'w': 844, 'h': 390, 'theme': 'dark', 'palette': 'hibiscus', 'flow': 'full'},
    {'name': '1280x800-desktop-dark', 'w': 1280, 'h': 800, 'theme': 'dark', 'palette': 'hibiscus', 'flow': 'full'},
    {'name': '195x422-zoom200-dark', 'w': 195, 'h': 422, 'theme': 'dark', 'palette': 'hibiscus', 'flow': 'light'},
    {'name': '390x844-dark-moana', 'w': 390, 'h': 844, 'theme': 'dark', 'palette': 'moana', 'flow': 'light'},
    {'name': '390x844-dark-ahi', 'w': 390, 'h': 844, 'theme': 'dark', 'palette': 'ahi', 'flow': 'full'},
    {'name': '390x844-light-ahi', 'w': 390, 'h': 844, 'theme': 'light', 'palette': 'ahi', 'flow': 'full'},
]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--tag', default='before')
    parser.add_argument('--profiles', default='')
    parser.add_argument('--out', default=str(ROOT / 'output' / 'ahi-flow'))
    args = parser.parse_args()

    try:
        names = selected_profiles(args.profiles)
    except ValueError as exc:
        parser.error(str(exc))
    by_name = {profile['name']: profile for profile in PROFILES}
    profiles = [by_name[name] for name in names]
    sha = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=ROOT, capture_output=True,
                         text=True, check=True).stdout.strip()
    dirty = bool(subprocess.run(['git', 'status', '--porcelain'], cwd=ROOT,
                                capture_output=True, text=True, check=True).stdout.strip())
    out = Path(args.out) / args.tag
    out.mkdir(parents=True, exist_ok=True)
    MODES_SRC.clear()
    PATCH_FAILED.clear()
    report = {'schemaVersion': 2, 'tag': args.tag, 'sha': sha, 'dirty': dirty,
              'python': sys.version.split()[0], 'requestedProfiles': list(names),
              'patchErrors': ['Capture not finished'], 'profiles': []}
    (out / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')

    with serve_app('/') as base, sync_playwright() as p:
        browser = launch_chromium(p, args=FAKE_CAMERA)
        for prof in profiles:
            entry = {'name': prof['name'], 'shots': [], 'errors': [], 'base': base}
            report['profiles'].append(entry)
            ctx = browser.new_context(viewport={'width': prof['w'], 'height': prof['h']}, service_workers='block')
            page = ctx.new_page()
            page.set_default_timeout(15000)
            page.on('pageerror', lambda e, entry=entry: entry['errors'].append(f'pageerror: {e}'))
            page.on('console', lambda m, entry=entry: entry['errors'].append(f'console: {m.text}')
                    if m.type == 'error' else None)
            page.add_init_script(seed_js(prof['theme'], True, True, prof['palette']))
            page.add_init_script(FAKE_JS)
            page.route('**/modules/modes.js', modes_handler)
            session = Session(page, out, prof['name'], entry)
            try:
                full_flow(session)
            except Exception as exc:
                entry['errors'].append(f'flow: {exc}')
            ctx.close()

            if prof['flow'] == 'full':
                for kind, fn, onb, cal in (('calibration', calibration_flow, True, False),
                                           ('onboarding', onboarding_flow, False, True)):
                    ctx2 = browser.new_context(viewport={'width': prof['w'], 'height': prof['h']}, service_workers='block')
                    page2 = ctx2.new_page()
                    page2.set_default_timeout(15000)
                    page2.add_init_script(seed_js(prof['theme'], onb, cal, prof['palette']))
                    page2.add_init_script(FAKE_JS)
                    page2.route('**/modules/modes.js', modes_handler)
                    sub = {'name': f"{prof['name']}-{kind}", 'shots': [], 'errors': [], 'base': base}
                    report['profiles'].append(sub)
                    page2.on('pageerror', lambda e, entry=sub: entry['errors'].append(f'pageerror: {e}'))
                    page2.on('console', lambda m, entry=sub: entry['errors'].append(f'console: {m.text}')
                             if m.type == 'error' else None)
                    try:
                        fn(Session(page2, out, prof['name'], sub))
                    except Exception as exc:
                        sub['errors'].append(f'flow: {exc}')
                    ctx2.close()
            (out / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
            print(f"[capture] {prof['name']}: {len(entry['shots'])} captures, {len(entry['errors'])} erreurs",
                  flush=True)
        browser.close()

    report['patchErrors'] = list(PATCH_FAILED) or ([] if MODES_SRC else ['modes.js not intercepted'])
    end_sha = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=ROOT, capture_output=True,
                             text=True, check=True).stdout.strip()
    report['dirty'] = dirty or bool(subprocess.run(['git', 'status', '--porcelain'], cwd=ROOT,
                                                   capture_output=True, text=True, check=True).stdout.strip())
    if end_sha != sha:
        report['patchErrors'].append('Git HEAD changed during capture')
    (out / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f"[capture] rapport : {out / 'report.json'}")
    errors = validate(report, out, names)
    for error in errors:
        print(f'[capture] FAIL: {error}', file=sys.stderr)
    print(f'[capture] {len(errors)} verification issue(s); synthetic capture plan only.')
    return 1 if errors else 0


def modes_handler(route):
    url = route.request.url
    if url not in MODES_SRC:
        resp = route.fetch()
        if not resp.ok:
            PATCH_FAILED.append(f'modes.js HTTP {resp.status}')
            route.fulfill(response=resp)
            return
        body = resp.text()
        for old, new in PATCHES:
            if body.count(old) == 1:
                body = body.replace(old, new, 1)
            else:
                PATCH_FAILED.append(old[:60])
        MODES_SRC[url] = body
    route.fulfill(status=200, content_type='application/javascript', body=MODES_SRC[url])


MODES_SRC = {}
PATCH_FAILED = []

if __name__ == '__main__':
    raise SystemExit(main())
