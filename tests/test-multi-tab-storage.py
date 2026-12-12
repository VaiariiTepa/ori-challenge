#!/usr/bin/env python3
"""L9 — deux onglets du même contexte (même origine, même stockage).

Scénarios reproductibles, données fictives uniquement : les deux pages
reçoivent le même signal BroadcastChannel puis lancent leurs opérations
en même temps (pas de sleep aléatoire). Après chaque scénario, les deux
pages sont rechargées et l'état durable (localStorage + IndexedDB) est
relu. Chaque scénario est répété ROUNDS fois pour exposer les courses.

Invariants contrôlés :
- écritures croisées : aucune session valide perdue, XP et nombre de
  sessions égaux à la somme des sessions, pas de double comptage ;
- suppression contre modification : une session supprimée ne ressuscite
  pas au redémarrage, les autres restent intactes, et les cumuls (XP,
  pratique) sont conservés comme le prévoit le contrat produit ;
- purge contre finalisation tardive : aucune session antérieure à la purge
  ne revient ; une session tardive est soit conservée soit effacée, mais la
  progression reste cohérente avec l'historique durable ;
- aperçu d'import annulé dans A pendant une sauvegarde dans B : aucune
  mutation issue de l'aperçu ;
- l'autre onglet est notifié (événement ori-data-changed « external »).
"""

import os
import sys
from _browser_support import launch_chromium
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
BASE = os.environ.get('ORI_BASE', 'http://localhost/ori-challenge/').rstrip('/') + '/'
ROUNDS = int(os.environ.get('ORI_L9_ROUNDS', '4'))

SETUP = """async () => {
  const s = await import('./modules/storage.js');
  await s.ensureMigration();
  window.__s = s;
  window.__external = 0;
  document.addEventListener('ori-data-changed', (e) => {
    if (e.detail && e.detail.source === 'external') window.__external++;
  });
  window.__session = (id, i) => ({
    id, mode: 'challenge', score: 10 + i, count: 10 + i, cadence: 1.2,
    duration: 15000, elapsedDuration: 15000, completed: true,
    date: new Date(Date.UTC(2026, 10, 1, 8, i % 60)).toISOString(),
    tempo: 'standard', speed: 'standard'
  });
  window.__arm = (name, arg) => {
    window.__done = null;
    const ops = {
      saveMany: async ({ prefix, n }) => {
        const out = [];
        for (let i = 0; i < n; i++) out.push(await s.saveSession(window.__session(prefix + i, i)));
        return out.map((r) => ({ id: r.id, xp: s.sessionXP(r) }));
      },
      update: async ({ id }) => s.updateSession(id, { shared: true }),
      remove: async ({ id }) => s.deleteSession(id),
      purge: async () => s.purgeAllData(),
      saveOne: async ({ id }) => { const r = await s.saveSession(window.__session(id, 1)); return { id: r.id }; },
      preview: async ({ payload }) => s.previewStatsImport(payload),
    };
    const ch = new BroadcastChannel('ori-l9-barrier');
    ch.onmessage = async () => {
      ch.close();
      try { window.__done = { ok: true, value: await ops[name](arg) }; }
      catch (error) { window.__done = { ok: false, error: String(error && error.message || error) }; }
    };
  };
}"""

DURABLE = """async () => {
  const s = await import('./modules/storage.js');
  await s.ensureMigration();
  const history = s.getHistory();
  const progress = s.getProgress();
  const idb = await new Promise((resolve, reject) => {
    const req = indexedDB.open('ori-challenge-db');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['history', 'state'], 'readonly');
      const h = tx.objectStore('history').getAll();
      const st = tx.objectStore('state').get('history');
      tx.oncomplete = () => { db.close(); resolve({ ids: h.result.map((x) => String(x.id)).sort(), journal: st.result || null }); };
      tx.onerror = () => reject(tx.error);
    };
  });
  return {
    ids: history.map((x) => String(x.id)).sort(),
    shared: Object.fromEntries(history.map((x) => [String(x.id), !!x.shared])),
    xpSum: history.reduce((a, x) => a + s.sessionXP(x), 0),
    progress: { xp: progress.xp, totalSessions: progress.totalSessions },
    idb: idb.ids,
  };
}"""


def main():
    results = []

    def check(label, value, detail=''):
        results.append(bool(value))
        print(('  OK   ' if value else '  FAIL '), label, f'[{detail}]' if detail and not value else '')

    with sync_playwright() as p:
        browser = launch_chromium(p, headless=True)
        context = browser.new_context(viewport={'width': 390, 'height': 844}, service_workers='block')
        context.add_init_script("localStorage.setItem('ori-onboarding', 'true')")
        a = context.new_page()
        b = context.new_page()

        def open_both():
            for page in (a, b):
                page.goto(BASE, wait_until='domcontentloaded')
                page.wait_for_selector('#screen-home.active')
                page.evaluate(SETUP)

        def reset():
            a.evaluate('async () => { await window.__s.purgeAllData(); localStorage.setItem("ori-onboarding", "true"); }')
            open_both()

        def race(op_a, op_b):
            a.evaluate('([n, x]) => window.__arm(n, x)', op_a)
            b.evaluate('([n, x]) => window.__arm(n, x)', op_b)
            a.evaluate("() => new BroadcastChannel('ori-l9-barrier').postMessage('go')")
            a.wait_for_function('() => window.__done !== null', timeout=20000)
            b.wait_for_function('() => window.__done !== null', timeout=20000)
            return a.evaluate('window.__done'), b.evaluate('window.__done')

        def durable():
            # Recharger les deux onglets : seules les données persistées comptent.
            open_both()
            da, db = a.evaluate(DURABLE), b.evaluate(DURABLE)
            return da, db

        def consistent(label, state, sessions=None, xp=None):
            """Par défaut la progression égale l'historique ; une suppression
            de session conserve volontairement les cumuls (contrat produit)."""
            sessions = len(state['ids']) if sessions is None else sessions
            xp = state['xpSum'] if xp is None else xp
            check(f'{label} : LS et IndexedDB concordent', state['ids'] == state['idb'],
                  f"ls={state['ids']} idb={state['idb']}")
            check(f'{label} : nombre de sessions cumulé exact', state['progress']['totalSessions'] == sessions,
                  f"{state['progress']} vs {sessions}")
            check(f'{label} : XP cumulée exacte, sans double comptage', state['progress']['xp'] == xp,
                  f"{state['progress']['xp']} vs {xp}")

        open_both()
        reset()

        for r in range(ROUNDS):
            tag = f'écritures croisées #{r + 1}'
            ra, rb = race(['saveMany', {'prefix': f'a{r}-', 'n': 5}], ['saveMany', {'prefix': f'b{r}-', 'n': 5}])
            check(f'{tag} : sauvegardes résolues', ra['ok'] and rb['ok'], f'{ra} {rb}')
            ext = b.evaluate('window.__external')
            da, db = durable()
            expected = sorted([f'a{r}-{i}' for i in range(5)] + [f'b{r}-{i}' for i in range(5)])
            check(f'{tag} : aucune session perdue', da['ids'] == expected, f"{da['ids']}")
            check(f'{tag} : même vue dans les deux onglets', da == db)
            check(f'{tag} : onglet B notifié', ext > 0, str(ext))
            consistent(tag, da)
            reset()

        for r in range(ROUNDS):
            tag = f'suppression / modification #{r + 1}'
            seeded_xp = a.evaluate("""async () => {
              const x = await window.__s.saveSession(window.__session('x', 1));
              const y = await window.__s.saveSession(window.__session('y', 2));
              return window.__s.sessionXP(x) + window.__s.sessionXP(y);
            }""")
            open_both()
            ra, rb = race(['update', {'id': 'x'}], ['remove', {'id': 'x'}])
            check(f'{tag} : opérations résolues', ra['ok'] and rb['ok'], f'{ra} {rb}')
            da, db = durable()
            check(f'{tag} : la session supprimée ne ressuscite pas', 'x' not in da['ids'], f"{da['ids']}")
            check(f'{tag} : l’autre session est intacte', da['ids'] == ['y'], f"{da['ids']}")
            check(f'{tag} : même vue dans les deux onglets', da == db)
            # Supprimer une session ne retire ni XP ni pratique cumulées.
            consistent(tag, da, sessions=2, xp=seeded_xp)
            reset()

        for r in range(ROUNDS):
            tag = f'purge / session tardive #{r + 1}'
            a.evaluate("async () => { await window.__s.saveSession(window.__session('old', 1)); }")
            open_both()
            ra, rb = race(['saveOne', {'id': 'late'}], ['purge', {}])
            check(f'{tag} : opérations résolues', ra['ok'] and rb['ok'] and rb['value']['ok'], f'{ra} {rb}')
            da, db = durable()
            check(f'{tag} : aucune session antérieure ne revient', 'old' not in da['ids'], f"{da['ids']}")
            check(f'{tag} : session tardive conservée ou effacée, rien d’autre',
                  da['ids'] in ([], ['late']), f"{da['ids']}")
            check(f'{tag} : même vue dans les deux onglets', da == db)
            consistent(tag, da)
            reset()

        tag = 'aperçu d’import annulé / sauvegarde'
        a.evaluate("async () => { await window.__s.saveSession(window.__session('base', 1)); }")
        payload = a.evaluate("""async () => {
          const p = await window.__s.exportStatsPayload();
          p.history = [...p.history, window.__session('imported', 3)];
          return p;
        }""")
        open_both()
        ra, rb = race(['preview', {'payload': payload}], ['saveOne', {'id': 'during'}])
        check(f'{tag} : opérations résolues', ra['ok'] and rb['ok'], f'{ra} {rb}')
        da, db = durable()
        check(f'{tag} : aucune mutation issue de l’aperçu', da['ids'] == ['base', 'during'], f"{da['ids']}")
        check(f'{tag} : même vue dans les deux onglets', da == db)
        consistent(tag, da)

        browser.close()

    passed = sum(results)
    print(f'\nRÉSULTAT : {passed}/{len(results)} OK')
    return 0 if passed == len(results) else 1


if __name__ == '__main__':
    sys.exit(main())
