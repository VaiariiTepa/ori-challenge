"""test-back-full.py — régression navigation complète (anti-régression).

Couvre :
  A. Tous les boutons de la home (réglages, défi du jour, stats, historique, magique)
  B. Les 3 cartes mode → écrans config + back
  C. Launch sheet (ouverture/fermeture), calibration + cal-back
  D. Parcours complet : countdown → run → stop → résultat → accueil (caméra simulée)
     + téléchargement carte PNG / vidéo (sans faux flag shared) + result-retry
  E. Back matériel (popstate) pendant le run → accueil
  F. Détail historique : ouverture + detail-back
  H. Toggles des réglages (sound/haptics/loop/motion/dark, aller-retour + persistance)
  I. Suppression de session depuis le détail (#detail-delete)
  J. Purge complète, rechargement sans résurrection et tutoriel immédiat
  G. Retours UI bornés ; retour navigateur vers la page précédente ; PWA bornée

Usage : python tests/test-back-full.py   (exit 0 = aucune régression)
Caméra : Chromium lancé avec --use-fake-device-for-media-stream (flux synthétique).
"""
import json
import os
import sys
import time
from urllib.parse import quote

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright
from playwright._impl._errors import TimeoutError as PWTimeout

# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'
FAKE_CAMERA = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
PREVIOUS_PAGE = 'data:text/html,' + quote('<title>Avant Ori</title><p id=before-ori>Page precedente</p>', safe='')

# La fixture est limitée au document de l'app et au premier chargement de la
# session. Un reload après purge ne doit jamais réensemencer le profil.
SEED = ("""(() => {
  if (location.href !== __APP_BASE__) return;
  // Cette branche teste le téléchargement de secours, pas une feuille OS.
  Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
  if (sessionStorage.getItem('__oriBackFullSeeded') === '1') return;
  sessionStorage.setItem('__oriBackFullSeeded', '1');

  localStorage.setItem('ori-onboarding', 'true');
  localStorage.setItem('ori-camera-intro-seen', '1');
  localStorage.setItem('faarapu-calibration',
    JSON.stringify({ calAmp: 0.5, timestamp: Date.now(), signalVersion: 2 }));
  localStorage.setItem('faarapu-history', JSON.stringify([
    { id: 's1', mode: 'challenge', score: 42, pointsFun: 0, cadence: 2.4,
      regularity: 0.8, count: 42, peak: 6, shared: false, corrected: false,
      challengesWon: 0, duration: 15000, date: '2026-08-01T10:00:00.000Z',
      recordBreak: false },
    { id: 's2', mode: 'fun', score: 0, pointsFun: 120, cadence: 1.8,
      regularity: 0.6, count: 0, peak: 0, shared: false, corrected: false,
      challengesWon: 1, duration: 20000, date: '2026-08-02T10:00:00.000Z',
      recordBreak: false }
  ]));

})()""").replace('__APP_BASE__', json.dumps(BASE))


PURGE_STATE = """async () => {
  const S = await import('./modules/storage.js');
  await S.ensureMigration();
  const payload = await S.exportStatsPayload();
  const raw = JSON.parse(localStorage.getItem(S.KEYS.history) || '[]');
  const privateKeys = [S.KEYS.calibration, S.KEYS.calibrations, S.KEYS.settings,
    S.KEYS.onboarding, S.KEYS.name, S.KEYS.funTotal, S.KEYS.cameraPreference,
    S.KEYS.cameraIntroSeen];
  return { history: payload.history.length, rawHistory: Array.isArray(raw) ? raw.length : -1,
    videos: (await S.listVideos()).length, name: payload.name,
    calibration: payload.calibration, cameras: Object.keys(payload.calibrations).length,
    xp: payload.progress.xp, sessions: payload.progress.totalSessions,
    duration: payload.progress.totalDuration, records: Object.keys(payload.progress.records).length,
    achievements: payload.progress.achievements.length, funTotal: payload.funTotal,
    remainingKeys: privateKeys.filter((key) => localStorage.getItem(key) !== null) };
}"""


def purged(snapshot):
    return (all(snapshot[key] == 0 for key in ('history', 'rawHistory', 'videos', 'cameras',
                'xp', 'sessions', 'duration', 'records', 'achievements', 'funTotal'))
            and snapshot['name'] is None and snapshot['calibration'] is None
            and not snapshot['remainingKeys'])


def wait_purged(page, timeout_ms=5000):
    deadline = time.monotonic() + timeout_ms / 1000
    while True:
        snapshot = page.evaluate(PURGE_STATE)
        if purged(snapshot) or time.monotonic() >= deadline:
            return snapshot
        page.wait_for_timeout(100)


def active_screen(page):
    return page.evaluate('''() => {
      const el = document.querySelector('.screen.active');
      return el ? el.id.replace('screen-', '') : 'none';
    }''')


def wait_screen(page, expected, timeout_ms=10000):
    deadline = time.time() + timeout_ms / 1000
    while time.time() < deadline:
        if active_screen(page) == expected:
            return True
        time.sleep(0.2)
    return active_screen(page) == expected


results = []


def step(name, ok, detail=''):
    status = 'OK' if ok else 'FAIL'
    print(f'  {status:4} {name}' + (f'  [{detail}]' if detail else ''))
    results.append((name, status))
    return ok


def ensure_home(page):
    """Ramène à l’accueil après avoir enregistré un échec de parcours."""
    if active_screen(page) == 'home':
        return
    page.reload(wait_until='domcontentloaded')
    wait_screen(page, 'home', 8000)


def shared_count(page):
    """Lire la vue réconciliée : le téléchargement ne doit pas marquer partagé."""
    return page.evaluate("""async () => {
      const S = await import('./modules/storage.js');
      await S.ensureMigration();
      return S.getHistory().filter((session) => session.shared).length;
    }""")


def click_robust(page, selector, retries=2):
    """Clics ordinaires : on attend l'actionabilité sans contourner un overlay."""
    for attempt in range(retries + 1):
        try:
            page.click(selector, timeout=10000)
            return
        except PWTimeout:
            if attempt == retries:
                raise
            page.wait_for_timeout(150)


def check_download(page, selector, extensions):
    """Le repli produit un fichier non vide et ne prétend pas l'avoir partagé."""
    shared0 = shared_count(page)
    try:
        with page.expect_download(timeout=15000) as download_event:
            page.click(selector)
        download = download_event.value
        failure = download.failure()
        path = download.path()
        size = os.path.getsize(path) if path else 0
        filename = download.suggested_filename
        shared1 = shared_count(page)
        ok = (failure is None and size > 0 and filename.endswith(extensions)
              and shared1 == shared0)
        return ok, f'{filename} · {size} octets · shared={shared0}->{shared1}'
    except PWTimeout as error:
        return False, str(error)


def run():
    with sync_playwright() as p:
        browser = launch_chromium(p, args=FAKE_CAMERA)
        # La navigation est vérifiée avec la préférence système de réduction
        # des animations : un bouton animé à l'infini ne devient jamais
        # « stable » au sens Playwright, même quand un tap utilisateur fonctionne.
        ctx = browser.new_context(viewport={'width': 390, 'height': 844},
                                  reduced_motion='reduce', accept_downloads=True)
        page = ctx.new_page()
        page.set_default_timeout(5000)

        # État initial : onboarding fait, calibration enregistrée, historique 2 sessions
        page.add_init_script(SEED)
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))

        page.goto(PREVIOUS_PAGE, wait_until='domcontentloaded')
        page.goto(BASE, wait_until='domcontentloaded')
        assert wait_screen(page, 'home', 8000), f'boot raté, écran={active_screen(page)}'
        step('boot -> home', True)

        # ---------- A. Boutons de la home ----------
        page.click('[data-action="settings"]')
        step('home -> réglages', wait_screen(page, 'settings'))
        # L'état actif peut précéder la fin du rendu ; attendre puis utiliser
        # un clic ordinaire qui respecte les contrôles d'actionabilité.
        page.wait_for_timeout(250)
        click_robust(page, '#settings-back')
        step('réglages -> home (back)', wait_screen(page, 'home'))

        # P3a : le CTA défi du jour LANCE réellement le mode Challenge (config
        # sprint/15s) avec un seed déterministe par date — plus de simple toast.
        page.click('[data-action="daily"]')
        ok_daily = wait_screen(page, 'config')
        title = page.evaluate("document.getElementById('daily-title')?.textContent || ''")
        step('défi du jour → config Challenge', ok_daily, f'écran={active_screen(page)}')
        step('défi du jour (titre seed stable)', 'en 15s' in title, f'title="{title}"')
        page.click('#config-back')
        step('config -> home (back)', wait_screen(page, 'home'))

        page.click('[data-action="nav-stats"]')
        step('home -> stats', wait_screen(page, 'stats'))
        page.click('#stats-back')
        step('stats -> home (back)', wait_screen(page, 'home'))

        page.click('[data-action="nav-history"]')
        step('home -> historique', wait_screen(page, 'history'))
        page.click('#history-back')
        step('historique -> home (back)', wait_screen(page, 'home'))

        page.click('[data-action="nav-magic"]')
        sheet_open = page.evaluate('''() => {
          const overlay = document.getElementById('pack-overlay');
          return overlay ? overlay.classList.contains('open') : false;
        }''')
        step('magique (pack sheet)', sheet_open and active_screen(page) == 'home')
        page.click('#pack-overlay')

        # ---------- B. Cartes mode -> config + back ----------
        for mode_id, screen, back_id in [
            ('challenge', 'config', '#config-back'),
            ('rythme', 'rythme-config', '#rythme-back'),
            ('fun', 'fun-config', '#fun-back'),
        ]:
            page.click(f'.mode-card[data-mode="{mode_id}"]')
            ok = wait_screen(page, screen)
            if ok:
                page.click(back_id)
            step(f'mode {mode_id} -> {screen} + back', ok and wait_screen(page, 'home'))

        # ---------- C. Launch sheet (sans caméra) ----------
        page.click('.mode-card[data-mode="challenge"]')
        assert wait_screen(page, 'config')
        page.click('#config-cta')
        sheet_open = page.evaluate('''() =>
          document.getElementById('launch-sheet').classList.contains('open')''')
        page.click('#sheet-overlay')
        sheet_closed = page.evaluate('''() =>
          !document.getElementById('launch-sheet').classList.contains('open')''')
        step('launch sheet ouvre/ferme (overlay)', sheet_open and sheet_closed)

        # ---------- C2. Re-calibrer -> cal-back (caméra simulée) ----------
        try:
            page.click('#config-cta')
            page.click('#launch-recal')
            ok_cal = wait_screen(page, 'calibration', 12000)
            page.click('#cal-back')
            ok_back = wait_screen(page, 'config')
            page.click('#config-back')
            ok_home = wait_screen(page, 'home')
            step('re-calibrer -> calibration -> cal-back -> config -> home',
                 ok_cal and ok_back and ok_home)
        except Exception as e:
            step('parcours calibration (caméra)', False, str(e))

        # ---------- D. Parcours complet run (caméra simulée) ----------
        try:
            page.click('.mode-card[data-mode="challenge"]')
            assert wait_screen(page, 'config')
            page.click('#config-cta')
            page.click('#launch-direct')
            ok_cd = wait_screen(page, 'countdown', 15000)
            ok_run = wait_screen(page, 'run', 30000)
            if ok_run:
                page.wait_for_timeout(600)  # laisse l'enregistrement produire un blob
                click_robust(page, '#run-stop')
                ok_res = wait_screen(page, 'result', 10000)
                if ok_res:
                    # Les téléchargements ne comptent pas comme des partages OS.
                    s1, d1 = check_download(page, '#share-card', ('.png',))
                    step('carte PNG téléchargée, sans faux partage', s1, d1)
                    s2, d2 = check_download(page, '#share-video', ('.webm', '.mp4'))
                    step('vidéo téléchargée, sans faux partage', s2, d2)
                    # Rejouer -> calibration (replace) -> cal-back -> home
                    # NB : le flux run utilise des replace (pile bornée) — le back
                    # depuis la calibration revient directement à l'accueil.
                    page.click('#result-retry')
                    ok_rc = wait_screen(page, 'calibration', 12000)
                    # Garde : un flux retry cassé doit produire FAIL, pas SKIP.
                    if ok_rc:
                        page.click('#cal-back')
                    ok_end = wait_screen(page, 'home')
                    step('result-retry -> calibration -> cal-back -> home (pile bornée)',
                         ok_rc and ok_end, f'cal={ok_rc} home={ok_end}')
                else:
                    ok_end = False
            else:
                ok_res = ok_end = False
            step('countdown -> run -> stop -> résultat', ok_cd and ok_run and ok_res,
                 f'cd={ok_cd} run={ok_run} res={ok_res}')
        except Exception as e:
            step('parcours run complet (caméra)', False, str(e))
        finally:
            ensure_home(page)

        # ---------- E. Back matériel (popstate) pendant le run -> accueil ----------
        try:
            page.click('.mode-card[data-mode="challenge"]')
            assert wait_screen(page, 'config')
            page.click('#config-cta')
            page.click('#launch-direct')
            assert wait_screen(page, 'run', 35000)
            page.go_back()  # geste/back matériel pendant le run
            page.wait_for_selector('#confirm-overlay:not(.hidden)', timeout=3000)
            page.click('#confirm-accept')
            ok = wait_screen(page, 'home', 8000)
            step('back matériel pendant run -> accueil', ok,
                 f'écran={active_screen(page)}')
        except Exception as e:
            step('back matériel pendant run (caméra)', False, str(e))
        finally:
            ensure_home(page)

        # ---------- F. Détail historique + back ----------
        page.click('[data-action="nav-history"]')
        assert wait_screen(page, 'history')
        # renderHistory est asynchrone (await IndexedDB) : attendre le rendu
        page.wait_for_selector('.history-item, .empty-state', timeout=5000)
        rows = page.locator('.history-item').count()
        ok = rows >= 1
        if ok:
            page.locator('.history-item').first.click()
            ok = wait_screen(page, 'history-detail')
            page.click('#detail-back')
            ok = ok and wait_screen(page, 'history')
            page.click('#history-back')
            ok = ok and wait_screen(page, 'home')
        step('détail historique + back', ok, f'{rows} session(s) listée(s)')

        # ---------- H. Toggles des réglages (aller-retour + persistance) ----------
        page.click('[data-action="settings"]')
        assert wait_screen(page, 'settings')
        page.click('#settings-advanced-toggle')
        toggles = [
            ('#set-sound', 'sound', False),
            ('#set-haptics', 'haptics', False),
            ('#set-loop', 'loopVideo', False),
            ('#set-motion', 'reducedMotion', False),
            ('#set-dark', 'darkMode', True),  # change aussi le thème (data-theme)
        ]
        h_ok = True
        h_detail = []
        for sel, key, affects_theme in toggles:
            before = page.get_attribute(sel, 'aria-checked') == 'true'
            theme0 = page.evaluate('document.documentElement.dataset.theme') if affects_theme else None
            page.click(sel)
            after = page.get_attribute(sel, 'aria-checked') == 'true'
            stored = page.evaluate("""(k) => {
              try { return JSON.parse(localStorage.getItem('ori-settings'))[k]; }
              catch { return undefined; }
            }""", key)
            theme1 = page.evaluate('document.documentElement.dataset.theme') if affects_theme else None
            ok_t = after == (not before) and stored == after
            if affects_theme:
                ok_t = ok_t and theme1 != theme0
            page.click(sel)  # retour à l'état initial
            back = page.get_attribute(sel, 'aria-checked') == 'true'
            ok_t = ok_t and back == before
            h_ok = h_ok and ok_t
            h_detail.append(f'{key}:{before}->{after}->{back}'
                            + (f'(stored={stored}, theme {theme0}->{theme1})' if not ok_t else ''))
        page.click('#settings-back')
        assert wait_screen(page, 'home')
        step('toggles réglages (5, aller-retour + persistance)', h_ok, ' · '.join(h_detail))

        # ---------- I. Suppression de session depuis le détail ----------
        page.click('[data-action="nav-history"]')
        assert wait_screen(page, 'history')
        page.wait_for_selector('.history-item', timeout=5000)
        n0 = page.locator('.history-item').count()
        n0_ls = page.evaluate('''() =>
          JSON.parse(localStorage.getItem('faarapu-history')).length''')
        if n0 < 1:
            raise AssertionError('historique vide — impossible de tester #detail-delete')
        page.locator('.history-item').first.click()
        assert wait_screen(page, 'history-detail')
        page.click('#detail-delete')
        page.wait_for_selector('#confirm-overlay:not(.hidden)', timeout=3000)
        page.click('#confirm-accept')
        i_ok = wait_screen(page, 'history')
        # renderHistory() est asynchrone (IndexedDB) : attendre le RE-RENDU,
        # pas la présence d'un sélecteur déjà présent (stale) — anti-flake.
        try:
            page.wait_for_function(
                '''(n0) => {
                  const n = document.querySelectorAll('.history-item').length;
                  return n === n0 - 1 || !!document.querySelector('.empty-state');
                }''',
                arg=n0, timeout=5000)
        except PWTimeout:
            pass
        n1 = page.locator('.history-item').count()
        n1_ls = page.evaluate('''() =>
          JSON.parse(localStorage.getItem('faarapu-history')).length''')
        i_ok = i_ok and n1 == n0 - 1 and n1_ls == n0_ls - 1
        step('détail -> #detail-delete -> historique (session supprimée)', i_ok,
             f'DOM {n0}->{n1} · localStorage {n0_ls}->{n1_ls}')
        page.click('#history-back')
        assert wait_screen(page, 'home')

        # ---------- J. Vie privée (P0 §5.10) + onboarding immédiat (§13) ----------
        page.click('[data-action="settings"]')
        assert wait_screen(page, 'settings')
        page.click('#settings-advanced-toggle')
        # Une clé contenant [] et le journal vide sont permis ; aucune donnée
        # personnelle ni aucun replay ne doit subsister dans les deux stockages.
        page.click('#set-purge-all')
        page.wait_for_selector('#confirm-overlay:not(.hidden)')
        page.click('#confirm-accept')
        snapshot = wait_purged(page)
        step('vider mes données (historique, progression, préférences et vidéos)',
             purged(snapshot), json.dumps(snapshot, ensure_ascii=False))
        page.reload(wait_until='domcontentloaded')
        # L'indicateur de premier lancement fait partie des données purgées.
        # Le tutoriel doit réapparaître ; l'accueil n'arrive qu'après sa fermeture.
        page.wait_for_selector('#onboarding-overlay.open', timeout=8000)
        snapshot = wait_purged(page)
        step('purge durable après rechargement sans réensemencement de fixture',
             purged(snapshot), json.dumps(snapshot, ensure_ascii=False))
        page.click('#onb-skip')
        assert wait_screen(page, 'home', 8000)
        page.click('[data-action="settings"]')
        assert wait_screen(page, 'settings')
        # « Revoir le tutoriel » : onboarding OUVERT immédiatement, sans rechargement
        page.click('#settings-advanced-toggle')
        page.click('#set-onboarding')
        j2 = page.evaluate('''() =>
          document.getElementById('onboarding-overlay').classList.contains('open')''')
        step('revoir le tutoriel → onboarding immédiat', j2)
        page.click('#onb-skip')  # fin → retour Home (callback showOnboarding)
        assert wait_screen(page, 'home', 8000)
        # Restaure la précondition « calibré » (la purge l'a supprimée) :
        # les sections suivantes (G1/G2) en dépendent pour la launch sheet.
        page.evaluate("localStorage.setItem('faarapu-calibration', "
                      "JSON.stringify({ calAmp: 0.5, timestamp: Date.now(), signalVersion: 2 }))")

        # ---------- G1. Back NON-STOP (boutons UI + router) ----------
        page.click('.mode-card[data-mode="fun"]')
        assert wait_screen(page, 'fun-config')
        page.click('#fun-back')  # 1 clic UI -> home
        g1 = wait_screen(page, 'home')
        # Back non-stop : 5 retours supplémentaires doivent rester sur home
        for _ in range(5):
            page.evaluate("import('./modules/router.js').then(({ router }) => router.back())")
            page.wait_for_timeout(120)
        g1 &= active_screen(page) == 'home'
        page.wait_for_timeout(300)
        g1 &= active_screen(page) == 'home'  # y reste, ne repart jamais
        step('back non-stop (UI + router.back() x5) -> home et y reste', g1,
             f'écran={active_screen(page)}')

        # ---------- G2. Onglet : retour navigateur vers la vraie page précédente ----------
        page.click('.mode-card[data-mode="challenge"]')
        assert wait_screen(page, 'config')
        click_robust(page, '#config-cta')
        click_robust(page, '#sheet-overlay')
        page.go_back()
        step('retour navigateur config → accueil', wait_screen(page, 'home'))
        # Le rechargement de J a recréé un document de l'app. Comme dans le
        # scénario original, borner le parcours à six retours au total ; dès
        # que la vraie page précédente est atteinte, ne plus importer de JS Ori.
        exited = False
        traversed = [page.url]
        for _ in range(5):
            page.go_back()
            try:
                page.wait_for_selector('#before-ori', timeout=600)
                exited = page.url == PREVIOUS_PAGE and page.locator('#screen-home').count() == 0
            except PWTimeout:
                pass
            traversed.append(page.url)
            if exited:
                break
        step('onglet classique : six retours maximum retrouvent la page précédente',
             exited, ' → '.join(traversed))
        ctx.close()

        # ---------- G3. PWA simulée : retours matériels bornés à l'accueil ----------
        standalone = browser.new_context(viewport={'width': 390, 'height': 844},
                                         reduced_motion='reduce')
        app = standalone.new_page()
        app.set_default_timeout(5000)
        app.add_init_script(SEED)
        app.add_init_script("Object.defineProperty(navigator, 'standalone', { configurable: true, value: true })")
        app.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
        app.on('pageerror', lambda error: errors.append(str(error)))
        app.goto(PREVIOUS_PAGE, wait_until='domcontentloaded')
        app.goto(BASE, wait_until='domcontentloaded')
        assert wait_screen(app, 'home', 8000)
        app.click('.mode-card[data-mode="challenge"]')
        assert wait_screen(app, 'config')
        app.go_back()
        bounded = wait_screen(app, 'home')
        for _ in range(6):
            app.go_back()
            app.wait_for_timeout(150)
            bounded = bounded and app.url == BASE and active_screen(app) == 'home'
        step('mode installé simulé : six retours matériels restent à l’accueil', bounded,
             f'url={app.url} écran={active_screen(app)}')
        standalone.close()

        # ---------- Synthèse ----------
        n_err = len(errors)
        print(f'CONSOLE_ERRORS: {n_err}')
        for e in errors[:6]:
            print('  ERR:', e[:120])

        browser.close()

        fails = [r for r in results if r[1] == 'FAIL']
        print()
        passed = len(results) - len(fails)
        print(f'RÉSULTAT : {passed} OK, {len(fails)} FAIL, 0 SKIP')
        if fails:
            print('ÉCHECS :', [r[0] for r in fails])
        return 1 if fails or n_err else 0


if __name__ == '__main__':
    sys.exit(run())
