/* ============================================================
   ORI-CHALLENGE — Test stats : découpe des jours Pacific/Tahiti
   Exécution : node tests/test-stats-timezone.js
   Vérifie que le streak et la courbe de progression ne font pas
   de découpe UTC naïve : une session à 23:59 Tahiti (09:59Z le
   lendemain) appartient au jour Tahiti précédent, et une session
   à 00:00 Tahiti (10:00Z) au jour suivant (critère ST-04).
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* ---------- Mocks globaux ---------- */

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
  clear: () => { mem.clear(); }
};

/** Faux IndexedDB : open() async, transactions synchrones + microtasks. */
function makeIDB({ failOpen = false, failClear = false, failPut = false } = {}) {
  const storeVideos = new Map();
  const storeHistory = new Map();
  const stores = { videos: storeVideos, history: storeHistory };
  const makeTx = (db, storeName) => {
    const tx = { error: null };
    const data = stores[storeName];
    tx.objectStore = () => ({
      put: (rec) => {
        if (failPut) {
          tx.error = new Error('put failed');
          queueMicrotask(() => tx.onerror && tx.onerror());
        } else {
          data.set(String(rec.id), rec);
          queueMicrotask(() => tx.oncomplete && tx.oncomplete());
        }
      },
      delete: (id) => { data.delete(String(id)); queueMicrotask(() => tx.oncomplete && tx.oncomplete()); },
      clear: () => {
        if (failClear) {
          tx.error = new Error('QuotaExceededError simulé');
          queueMicrotask(() => tx.onabort && tx.onabort());
        } else {
          data.clear();
          queueMicrotask(() => tx.oncomplete && tx.oncomplete());
        }
      },
      get: (id) => {
        const req = { result: data.get(String(id)), onsuccess: null, onerror: null };
        queueMicrotask(() => req.onsuccess && req.onsuccess());
        return req;
      },
      getAllKeys: () => {
        const req = { result: [...data.keys()], onsuccess: null, onerror: null };
        queueMicrotask(() => req.onsuccess && req.onsuccess());
        return req;
      },
      getAll: () => {
        const req = { result: [...data.values()], onsuccess: null };
        queueMicrotask(() => req.onsuccess && req.onsuccess());
        return req;
      },
      count: () => {
        const req = { result: data.size, onsuccess: null, onerror: null };
        queueMicrotask(() => req.onsuccess && req.onsuccess());
        return req;
      }
    });
    return tx;
  };
  const db = {
    objectStoreNames: {
      contains: (name) => name === 'videos' || name === 'history'
    },
    close: () => {},
    transaction: (name, mode) => makeTx(db, name)
  };
  globalThis.indexedDB = {
    open: (name, version) => {
      const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, transaction: null };
      // Utiliser queueMicrotask pour être synchrone avec l'import
      queueMicrotask(() => {
        if (failOpen) {
          req.error = new Error('open failed');
          if (req.onerror) req.onerror();
        } else {
          req.result = db;
          req.transaction = { objectStore: () => makeTx(db, 'history') };
          if (req.onupgradeneeded) req.onupgradeneeded({ oldVersion: 1 });
          if (req.onsuccess) req.onsuccess();
        }
      });
      return req;
    }
  };
  return { db, storeVideos, storeHistory };
}

makeIDB();

const { saveSession, clearHistory, _resetDBForTests } = await import('../modules/storage.js');
const { streak, progression, dayKeyTahiti, __setNow } = await import('../modules/stats.js');

console.log('Test stats — fuseau Pacific/Tahiti (streak + progression)');

/* --- 1. Conversions de jour Tahiti (UTC-10) --- */
{
  assert('23:59 Tahiti = jour précédent',
    dayKeyTahiti('2026-08-07T09:59:00.000Z') === '2026-08-06',
    dayKeyTahiti('2026-08-07T09:59:00.000Z'));
  assert('00:00 Tahiti = nouveau jour',
    dayKeyTahiti('2026-08-07T10:00:00.000Z') === '2026-08-07',
    dayKeyTahiti('2026-08-07T10:00:00.000Z'));
  assert('23:30 Tahiti (09:30Z) = jour précédent',
    dayKeyTahiti('2026-08-06T09:30:00.000Z') === '2026-08-05',
    dayKeyTahiti('2026-08-06T09:30:00.000Z'));
  assert('midi Tahiti = même jour',
    dayKeyTahiti('2026-08-06T22:00:00.000Z') === '2026-08-06',
    dayKeyTahiti('2026-08-06T22:00:00.000Z'));
  assert('date invalide → découpe best-effort', dayKeyTahiti('garbage') === 'garbage');
}

/* --- 2. Streak : deux sessions à 10 min d'écart UTC mais jours Tahiti consécutifs --- */
{
  _resetDBForTests();
  clearHistory();
  // 09:30Z (23:30 Tahiti le 5) et 10:30Z (00:30 Tahiti le 6) — 2 jours Tahiti consécutifs
  saveSession({ id: 'a1', mode: 'challenge', score: 10, date: '2026-08-06T09:30:00.000Z' });
  saveSession({ id: 'a2', mode: 'challenge', score: 20, date: '2026-08-06T10:30:00.000Z' });
  __setNow('2026-08-06T20:00:00.000Z'); // 10:00 Tahiti le 6
  assert('streak = 2 (jours Tahiti consécutifs)', streak() === 2, `streak=${streak()}`);
  __setNow(null);
}

/* --- 3. Streak : pas de double comptage autour de minuit UTC --- */
{
  _resetDBForTests();
  clearHistory();
  // Même jour Tahiti (le 6) mais 23:59Z ≠ 00:01Z en UTC → 1 seul jour Tahiti
  saveSession({ id: 'b1', mode: 'challenge', score: 5, date: '2026-08-06T09:30:00.000Z' });  // 23:30 Tahiti 5
  saveSession({ id: 'b2', mode: 'challenge', score: 6, date: '2026-08-06T11:30:00.000Z' });  // 01:30 Tahiti 6
  __setNow('2026-08-06T20:00:00.000Z'); // 10:00 Tahiti 6
  assert('2 sessions même jour Tahiti + hier → streak 2', streak() === 2, `streak=${streak()}`);
  __setNow(null);
}

/* --- 4. Streak : hier sans aujourd'hui compte ; trou ne compte pas --- */
{
  _resetDBForTests();
  clearHistory();
  saveSession({ id: 'c1', mode: 'fun', score: 5, date: '2026-08-07T09:59:00.000Z' }); // 23:59 Tahiti le 6 = hier
  __setNow('2026-08-07T20:00:00.000Z'); // 10:00 Tahiti le 7 — aucune session aujourd'hui
  assert('hier inclus : streak = 1', streak() === 1, `streak=${streak()}`);
  __setNow(null);
}
{
  _resetDBForTests();
  clearHistory();
  saveSession({ id: 'c2', mode: 'fun', score: 5, date: '2026-08-03T10:00:00.000Z' }); // 3 jours avant
  __setNow('2026-08-06T20:00:00.000Z'); // 10:00 Tahiti 6
  assert('trou de 2 jours → streak = 0', streak() === 0, `streak=${streak()}`);
  __setNow(null);
}

/* --- 5. Progression : bucket par jour Tahiti --- */
{
  _resetDBForTests();
  clearHistory();
  saveSession({ id: 'd1', mode: 'challenge', score: 20, date: '2026-08-06T09:30:00.000Z' }); // 5 août Tahiti
  saveSession({ id: 'd2', mode: 'challenge', score: 30, date: '2026-08-06T10:30:00.000Z' }); // 6 août Tahiti
  saveSession({ id: 'd3', mode: 'challenge', score: 50, date: '2026-08-06T11:30:00.000Z' }); // 6 août Tahiti
  __setNow('2026-08-06T20:00:00.000Z'); // 10:00 Tahiti 6
  const prog = progression(7);
  const last = prog[prog.length - 1];   // jour le plus récent = 6 août
  const prev = prog[prog.length - 2];   // 5 août
  assert('bucket 6 août = moyenne (30+50)/2 = 40', last.date === '2026-08-06' && last.score === 40,
    `${last.date}=${last.score}`);
  assert('bucket 5 août = 20', prev.date === '2026-08-05' && prev.score === 20,
    `${prev.date}=${prev.score}`);
  __setNow(null);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
