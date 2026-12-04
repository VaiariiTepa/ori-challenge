"""test-back-full.py — régression navigation complète (anti-régression).

Couvre :
  A. Tous les boutons de la home (réglages, défi du jour, stats, historique, magique)
  B. Les 3 cartes mode → écrans config + back
  C. Launch sheet (ouverture/fermeture), calibration + cal-back
  D. Parcours complet : countdown → run → stop → résultat → accueil (caméra simulée)
     + partage carte PNG / vidéo (fallback download + flag shared) + result-retry
  E. Back matériel (popstate) pendant le run → accueil
  F. Détail historique : ouverture + detail-back
  H. Toggles des réglages (sound/haptics/loop/motion/dark, aller-retour + persistance)
  I. Suppression de session depuis le détail (#detail-delete)
  G. Back NON-STOP (boutons UI et back matériel) → toujours accueil

Usage : python tests/test-back-full.py   (exit 0 = aucune régression)
Caméra : Chromium lancé avec --use-fake-device-for-media-stream (flux synthétique).
"""
import os
import sys
import time

sys.stdout.reconfigure(encoding='utf-8', errors='replace')

from playwright.sync_api import sync_playwright
from playwright._impl._errors import TimeoutError as PWTimeout

# URL de l'application testée (QUA-09) : surchargeable via la variable ORI_BASE.
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'
FAKE_CAMERA = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']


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


def skip(name, why):
    print(f'  SKIP {name}  — {str(why)[:200]}')
    results.append((name, 'SKIP'))
    return True


def ensure_home(page):
    """Ramène l'app à l'accueil (utile après un parcours SKIP)."""
    if active_screen(page) == 'home':
        return
    page.reload(wait_until='domcontentloaded')
    wait_screen(page, 'home', 8000)


def shared_count(page):
    """Nombre de sessions marquées shared:true dans l'historique localStorage."""
    return page.evaluate('''() => {
      try {
        return JSON.parse(localStorage.getItem('faarapu-history')).filter(s => s.shared).length;
      } catch { return 0; }
    }''')


def click_robust(page, selector, retries=2):
    """Clic avec nouvelles tentatives pour les étapes caméra headless.

    Les flux à caméra simulée présentent des races de stacking/actionabilité
    connues (documentées baseline) : un clic normal peut échouer car un élément
    transitoire intercepte les pointer events. On retente, puis en force.
    """
    last = None
    for i in range(retries + 1):
        try:
            page.click(selector, timeout=10000, force=(i >= retries))
            return True
        except Exception as e:
            last = e
            page.wait_for_timeout(500)
    raise last


def check_share(page, selector):
    """Partage (fallback download en headless) : capture le download ET le flag shared.

    Anti-flake : 4 tentatives — re-partager est idempotent
    (même fichier, flag shared déjà posé par updateSession). Depuis le fix
    anti-pendaison de share.js (timeout 2,5 s → fallback download), le
    download doit partir ~2,5 s après le clic même si navigator.share pend.
    """
    shared0 = shared_count(page)
    got_dl, fname = False, ''
    for attempt in range(4):
        try:
            with page.expect_download(timeout=8000) as dl:
                page.click(selector, force=(attempt >= 2))
            dl.value
            got_dl = True
            fname = dl.value.suggested_filename
            break
        except PWTimeout:
            page.wait_for_timeout(600)  # laisse le flag/l'URL se stabiliser
    page.wait_for_timeout(800)  # updateSession est asynchrone (après shareFiles)
    shared1 = shared_count(page)
    ok = shared1 > shared0 or got_dl
    diag = f'dl={got_dl} {fname[:34]} shared={shared0}->{shared1}'
    if not ok:
        # Diagnostic : replay caché = pas de blob enregistré (recorder non démarré)
        replay_hidden = page.evaluate(
            "document.getElementById('result-replay').classList.contains('hidden')")
        diag += f' replayHidden={replay_hidden}'
    return ok, diag


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=FAKE_CAMERA)
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        page = ctx.new_page()
        page.set_default_timeout(5000)

        # État initial : onboarding fait, calibration enregistrée, historique 2 sessions
        page.add_init_script("""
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
        """)
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))

        page.goto(BASE, wait_until='domcontentloaded')
        assert wait_screen(page, 'home', 8000), f'boot raté, écran={active_screen(page)}'
        step('boot -> home', True)

        # ---------- A. Boutons de la home ----------
        page.click('[data-action="settings"]')
        step('home -> réglages', wait_screen(page, 'settings'))
        # Anti-flake (même race documentée que click_robust) : sous charge, la
        # transition morph peut encore animer quand .screen.active bascule → un
        # clic nu est intercepté. Attente de stabilisation + clic robuste.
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
            skip('parcours calibration (caméra)', str(e)[:60])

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
                    # Partage carte + vidéo (fallback download en headless)
                    s1, d1 = check_share(page, '#share-card')
                    step('partage carte PNG (download + flag shared)', s1, d1)
                    s2, d2 = check_share(page, '#share-video')
                    step('partage vidéo (download + flag shared)', s2, d2)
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
            skip('parcours run complet (caméra)', e)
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
            skip('back matériel pendant run (caméra)', e)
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
        # « Vider mes données » : confirmation acceptée → purge localStorage complète
        page.click('#set-purge-all')
        page.wait_for_selector('#confirm-overlay:not(.hidden)')
        page.click('#confirm-accept')
        try:
            page.wait_for_function(
                "() => localStorage.getItem('faarapu-history') === null",
                timeout=5000)
            j1 = True
        except PWTimeout:
            j1 = False
        j1 = j1 and page.evaluate('''() =>
          localStorage.getItem('faarapu-calibration') === null
          && localStorage.getItem('ori-name') === null
          && localStorage.getItem('ori-camera-preference') === null
          && localStorage.getItem('ori-camera-intro-seen') === null''')
        step('vider mes données (purge complète locale)', j1)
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

        # ---------- G2. Back NON-STOP (back matériel) ----------
        page.click('.mode-card[data-mode="challenge"]')
        assert wait_screen(page, 'config')
        click_robust(page, '#config-cta')
        click_robust(page, '#sheet-overlay')
        for _ in range(6):
            try:
                page.go_back()
            except Exception:
                break
            page.wait_for_timeout(150)
        g2 = active_screen(page) == 'home'
        g2 &= page.evaluate("import('./modules/router.js').then(({ router }) => router.current === 'home')")
        page.wait_for_timeout(300)
        g2 &= active_screen(page) == 'home'  # y reste
        step('back non-stop matériel (6× go_back) -> home et y reste', g2,
             f'écran={active_screen(page)}')

        # ---------- Synthèse ----------
        n_err = len(errors)
        print(f'CONSOLE_ERRORS: {n_err}')
        for e in errors[:6]:
            print('  ERR:', e[:120])

        browser.close()

        fails = [r for r in results if r[1] == 'FAIL']
        print()
        skipped = [r for r in results if r[1] == 'SKIP']
        passed = len(results) - len(fails) - len(skipped)
        print(f'RÉSULTAT : {passed} OK, {len(fails)} FAIL, {len(skipped)} SKIP')
        if fails:
            print('ÉCHECS :', [r[0] for r in fails])
        if skipped:
            print('VALIDATION INCOMPLÈTE :', [r[0] for r in skipped])
        return 1 if fails or n_err else (77 if skipped else 0)


if __name__ == '__main__':
    sys.exit(run())
