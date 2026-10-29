/* ============================================================
   ORI-CHALLENGE — Lot E : persistance (storage.js)
   Exécution : node tests/test-e-storage.js
   I7/DAT-04 événements d'erreur, DAT-06 miroir IDB par fusion,
   DAT-07 cache de connexion, DAT-08/20 validation de forme,
   DAT-10 réglages (écarts aux défauts), DAT-14 vidéos (trim/quota,
   pas de getAll pour compter), DAT-19 borne IDB + migration branchée,
   DAT-21 écouteur storage, DAT-22 persist idempotent, DAT-23 nom,
   CAM-12 (part E) calibration normalisée.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms = 1500) => Promise.race([p.then(() => 'done', () => 'rejected'), new Promise((r) => setTimeout(() => r('timeout'), ms))]);

/* ---------- localStorage simulé (avec pannes injectables) ---------- */
const mem = new Map();
const lsFail = { quotaKeys: new Set(), errorKeys: new Set(), getThrows: false };
globalThis.localStorage = {
  getItem: (k) => { if (lsFail.getThrows) throw new Error('SecurityError'); return mem.has(k) ? mem.get(k) : null; },
  setItem: (k, v) => {
    if (lsFail.quotaKeys.has(k)) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    if (lsFail.errorKeys.has(k)) { const e = new Error('denied'); e.name = 'SecurityError'; throw e; }
    mem.set(k, String(v));
  },
  removeItem: (k) => { mem.delete(k); },
  clear: () => { mem.clear(); }
};

/* ---------- DOM minimal : événements capturés ---------- */
const events = [];
const winListeners = {};
globalThis.document = { dispatchEvent: (e) => { events.push(e); return true; } };
globalThis.window = { addEventListener: (type, fn) => { (winListeners[type] ||= []).push(fn); } };

/* ---------- Faux IndexedDB transactionnel ---------- */
let idb = null;
function makeIDB(opts = {}) {
  const stores = { videos: new Map(), history: new Map() };
  const calls = { clear: { videos: 0, history: 0 }, getAllVideos: 0, opens: 0, aborts: 0 };
  let quotaLeft = opts.videoQuotaFailures || 0;
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  function makeTx(names) {
    const list = Array.isArray(names) ? names : [names];
    const snap = new Map(list.map((n) => [n, new Map(stores[n])]));
    const tx = { error: null, oncomplete: null, onerror: null, onabort: null, done: false };
    let timer = null;
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => { if (tx.done) return; tx.done = true; tx.oncomplete && tx.oncomplete(); }, 0); };
    tx.abort = () => {
      if (tx.done) return;
      tx.done = true; clearTimeout(timer); calls.aborts++;
      for (const [n, s] of snap) { stores[n].clear(); for (const [k, v] of s) stores[n].set(k, v); }
      tx.error = tx.error || Object.assign(new Error('aborted'), { name: 'AbortError' });
      queueMicrotask(() => tx.onabort && tx.onabort());
    };
    const req = (fn) => {
      const r = { result: undefined, error: null, onsuccess: null, onerror: null };
      arm();
      queueMicrotask(() => {
        if (tx.done) return;
        try { r.result = fn(); r.onsuccess && r.onsuccess({ target: r }); }
        catch (e) { r.error = e; tx.error = e; r.onerror && r.onerror({ target: r }); tx.onerror && tx.onerror(); tx.abort(); }
        arm();
      });
      return r;
    };
    arm();
    tx.objectStore = (name) => {
      const data = stores[name];
      const sortedByDate = () => [...data.entries()].sort((a, b) => cmp(a[1].date, b[1].date)).map((e) => e[0]);
      return {
        put: (rec) => {
          if (!rec || rec.id === undefined || rec.id === null || rec.id === '') throw Object.assign(new Error('DataError'), { name: 'DataError' });
          if (opts.throwPutId && String(rec.id) === opts.throwPutId) throw Object.assign(new Error('DataCloneError'), { name: 'DataCloneError' });
          return req(() => {
            if (name === 'videos' && quotaLeft > 0) { quotaLeft--; throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' }); }
            if (opts.failPut && name === 'history') throw new Error('put failed');
            data.set(String(rec.id), rec); return rec.id;
          });
        },
        delete: (k) => req(() => { data.delete(String(k)); }),
        clear: () => req(() => { calls.clear[name]++; data.clear(); }),
        count: () => req(() => data.size),
        get: (k) => req(() => data.get(String(k))),
        getAll: () => req(() => { if (name === 'videos') calls.getAllVideos++; return [...data.values()]; }),
        getAllKeys: () => req(() => [...data.keys()]),
        index: () => ({ getAllKeys: () => req(() => sortedByDate()) }),
        openCursor: () => {
          const entries = [...data.entries()];
          let i = 0;
          const r = { result: null, error: null, onsuccess: null, onerror: null };
          const step = () => {
            arm();
            queueMicrotask(() => {
              if (tx.done) return;
              if (i < entries.length) { const [key, value] = entries[i++]; r.result = { key, value, continue: step }; }
              else r.result = null;
              r.onsuccess && r.onsuccess({ target: r });
              arm();
            });
          };
          step();
          return r;
        }
      };
    };
    return tx;
  }
  const db = {
    objectStoreNames: { contains: (n) => n in stores },
    close: () => {},
    onversionchange: null,
    onclose: null,
    transaction: (n) => makeTx(n)
  };
  globalThis.indexedDB = {
    open: () => {
      calls.opens++;
      const r = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null, transaction: null };
      queueMicrotask(() => {
        if (opts.failOpen) { r.error = new Error('open failed'); r.onerror && r.onerror(); return; }
        r.result = db;
        const upTx = makeTx(['history', 'videos']);
        r.transaction = upTx;
        if (opts.upgradeFrom !== undefined && r.onupgradeneeded) {
          try { r.onupgradeneeded({ oldVersion: opts.upgradeFrom }); } catch { return; /* exception dans l'upgrade : ouverture avortée */ }
        }
        r.onsuccess && r.onsuccess();
      });
      return r;
    }
  };
  idb = { db, stores, calls };
  return idb;
}

makeIDB();
const S = await import('../modules/storage.js');
const {
  saveSession, updateSession, deleteSession, clearHistory, getHistory,
  getSettings, saveSettings, trySaveSettings, KEYS,
  saveCalibration, getCalibrationForCamera,
  saveVideo, trimVideos, listVideos, getVideoStorageUsage,
  requestPersistentStorage, setName, getName,
  ensureMigration, openDB, _resetDBForTests
} = S;
await tick(20);

function reset(opts) { _resetDBForTests(); mem.clear(); events.length = 0; lsFail.quotaKeys.clear(); lsFail.errorKeys.clear(); lsFail.getThrows = false; return makeIDB(opts); }
const kinds = () => events.filter((e) => e.type === 'ori-storage-error').map((e) => e.detail?.kind);
const sess = (id, date, extra = {}) => ({ id, mode: 'challenge', score: 10, date, ...extra });

console.log('Test lot E — storage.js (I7, DAT-06/07/08/10/14/19/21/22/23, CAM-12)');

/* --- I7 / DAT-04 : événements d'erreur --- */
{
  reset({ failOpen: true });
  await saveSession(sess('e1', '2026-08-01T10:00:00.000Z'));
  assert('I7 : LS OK + miroir IDB KO → aucun événement history', !kinds().includes('history'), JSON.stringify(kinds()));
  assert('I7 : session lisible en LS', getHistory().some((s) => s.id === 'e1'));

  reset();
  lsFail.quotaKeys.add(KEYS.history);
  await saveSession(sess('e2', '2026-08-01T10:00:00.000Z'));
  assert('I7 : LS plein → history-quota émis une fois', kinds().filter((k) => k === 'history-quota').length === 1 && !kinds().includes('history'), JSON.stringify(kinds()));

  reset({ failOpen: true });
  lsFail.errorKeys.add(KEYS.history);
  await saveSession(sess('e3', '2026-08-01T10:00:00.000Z'));
  assert('I7 : LS indisponible (hors quota) + IDB KO → history', kinds().includes('history') && !kinds().includes('history-quota'), JSON.stringify(kinds()));

  reset();
  idb.stores.history.set('x', sess('x', '2026-08-01T10:00:00.000Z'));
  lsFail.quotaKeys.add(KEYS.history);
  await ensureMigration();
  assert('réhydratation en quota : pas de toast « session non enregistrée »', !kinds().includes('history-quota'), JSON.stringify(kinds()));
}

/* --- DAT-06 : miroir IDB par fusion --- */
{
  reset();
  for (const id of ['a', 'b', 'c']) idb.stores.history.set(id, sess(id, `2026-08-0${id.charCodeAt(0) - 96}T10:00:00.000Z`));
  mem.set(KEYS.history, JSON.stringify([sess('c', '2026-08-03T10:00:00.000Z')]));
  await updateSession('c', { shared: true });
  assert('updateSession : pas de clear() aveugle du store', idb.calls.clear.history === 0, `clear=${idb.calls.clear.history}`);
  assert('updateSession : a et b conservés en IDB', idb.stores.history.has('a') && idb.stores.history.has('b'));
  assert('updateSession : c mis à jour en IDB', idb.stores.history.get('c')?.shared === true);
  await deleteSession('b');
  assert('deleteSession : suppression explicite de b en IDB', !idb.stores.history.has('b') && idb.stores.history.has('a'));
  mem.set(KEYS.history, JSON.stringify([sess('c', '2026-08-03T10:00:00.000Z'), { mode: 'fun', score: 3 }, sess('d', '2026-08-04T10:00:00.000Z')]));
  await updateSession('d', { shared: true });
  assert('entrée sans id filtrée : le miroir n\'avorte pas', idb.stores.history.get('d')?.shared === true && idb.calls.aborts === 0, `aborts=${idb.calls.aborts}`);
  await clearHistory();
  assert('clearHistory : store IDB vidé explicitement', idb.stores.history.size === 0);
}
{
  reset({ throwPutId: 'boom' });
  mem.set(KEYS.history, JSON.stringify([sess('boom', '2026-08-03T10:00:00.000Z')]));
  const r = await withTimeout(updateSession('boom', { shared: true }));
  assert('exception dans la transaction → tx.abort(), pas de promesse pendante', r === 'done' && idb.calls.aborts === 1, `r=${r} aborts=${idb.calls.aborts}`);
}

/* --- DAT-19 : borne IDB 200 + migration branchée --- */
{
  reset();
  for (let i = 0; i < 200; i++) idb.stores.history.set(`old${i}`, sess(`old${i}`, new Date(Date.UTC(2026, 0, 1) + i * 3600000).toISOString()));
  await saveSession(sess('new', '2026-09-01T10:00:00.000Z'));
  assert('store IDB history borné à 200', idb.stores.history.size === 200, `size=${idb.stores.history.size}`);
  assert('la plus ancienne retirée, la nouvelle présente', !idb.stores.history.has('old0') && idb.stores.history.has('new'));
}
{
  reset();
  mem.set(KEYS.history, JSON.stringify([sess('ls1', '2026-08-01T10:00:00.000Z')]));
  await ensureMigration();
  assert('migration : LS copié vers IDB vide', idb.stores.history.has('ls1'));
  reset();
  idb.stores.history.set('i1', sess('i1', '2026-08-01T10:00:00.000Z'));
  await ensureMigration();
  assert('migration : LS vide réhydraté depuis IDB', getHistory().some((s) => s.id === 'i1'));
  reset();
  idb.stores.history.set('i2', sess('i2', '2026-08-01T10:00:00.000Z'));
  const pending = ensureMigration();
  mem.set(KEYS.history, JSON.stringify([sess('fresh', '2026-08-05T10:00:00.000Z')]));
  await pending;
  assert('réhydratation : LS écrit entre-temps non écrasé', getHistory().some((s) => s.id === 'fresh'), JSON.stringify(getHistory().map((s) => s.id)));
}

/* --- DAT-07 : cache de connexion invalidé sur versionchange/close --- */
{
  reset();
  await openDB();
  const opens = idb.calls.opens;
  await openDB();
  assert('connexion mise en cache', idb.calls.opens === opens);
  idb.db.onversionchange && idb.db.onversionchange();
  await openDB();
  assert('versionchange → réouverture', idb.calls.opens === opens + 1, `opens=${idb.calls.opens}`);
  idb.db.onclose && idb.db.onclose();
  await openDB();
  assert('close → réouverture', idb.calls.opens === opens + 2, `opens=${idb.calls.opens}`);
}

/* --- DAT-08 / DAT-20 : validation de forme --- */
{
  reset();
  mem.set(KEYS.history, JSON.stringify({ not: 'array' }));
  assert('historique non tableau → []', Array.isArray(getHistory()) && getHistory().length === 0);
  mem.set(KEYS.history, JSON.stringify([null, 3, 'x', sess('ok', '2026-08-01T10:00:00.000Z')]));
  assert('entrées non objets filtrées', getHistory().length === 1 && getHistory()[0].id === 'ok');
  mem.set(KEYS.settings, JSON.stringify(['bad']));
  assert('réglages non objet → défauts', getSettings().sound === true && !('0' in getSettings()));
  mem.set(KEYS.settings, JSON.stringify({ musicVolume: 'abc', effectsVolume: 7, sound: 'oui' }));
  const s = getSettings();
  assert('volume non numérique → défaut', s.musicVolume === 0.9, String(s.musicVolume));
  assert('volume borné à [0,1]', s.effectsVolume === 1, String(s.effectsVolume));
  assert('booléen invalide → défaut', s.sound === true, String(s.sound));
  mem.set(KEYS.calibrations, JSON.stringify([1, 2]));
  let calErr = null;
  let calRes;
  try { calRes = getCalibrationForCamera({ deviceId: 'zz' }); } catch (e) { calErr = e; }
  assert('map de calibrations tableau → ignorée sans exception', !calErr && calRes === null, `${calErr} ${JSON.stringify(calRes)}`);
  saveCalibration({ calAmp: 0.2, deviceId: 'cam-x', cameraKey: 'device:cam-x' });
  const map = JSON.parse(mem.get(KEYS.calibrations));
  assert('map tableau remplacée par un objet indexé', map && !Array.isArray(map) && map['cam-x']?.calAmp === 0.2, mem.get(KEYS.calibrations));
}
{
  reset({ upgradeFrom: 1 });
  mem.set(KEYS.history, JSON.stringify([sess('u1', '2026-08-01T10:00:00.000Z')]));
  lsFail.getThrows = true;
  const r = await withTimeout(openDB(), 1000);
  lsFail.getThrows = false;
  assert('onupgradeneeded : localStorage qui lève ne bloque pas l\'ouverture', r === 'done', r);
}

/* --- DAT-10 : réglages = écarts aux défauts, clés inconnues purgées, échec propagé --- */
{
  reset();
  saveSettings({ sound: false, foo: 1 });
  let stored = JSON.parse(mem.get(KEYS.settings) || '{}');
  assert('seul l\'écart est persisté', JSON.stringify(stored) === '{"sound":false}', JSON.stringify(stored));
  saveSettings({ sound: true });
  stored = JSON.parse(mem.get(KEYS.settings) || '{}');
  assert('retour au défaut → clé retirée', !('sound' in stored), JSON.stringify(stored));
  saveSettings({ darkMode: false, ghostMode: false });
  assert('darkMode/ghostMode connus et conservés', getSettings().darkMode === false && getSettings().ghostMode === false);
  assert('saveSettings renvoie toujours les réglages fusionnés', saveSettings({ haptics: false }).haptics === false);
  assert('trySaveSettings exporté', typeof trySaveSettings === 'function');
  lsFail.errorKeys.add(KEYS.settings);
  const res = trySaveSettings({ sound: false });
  assert('échec d\'écriture propagé (ok:false)', res && res.ok === false && res.settings && typeof res.settings === 'object', JSON.stringify(res));
}

/* --- DAT-14 : vidéos --- */
{
  reset();
  for (let i = 1; i <= 5; i++) await saveVideo(`v${i}`, { size: 10 }, {});
  await saveVideo('v6', { size: 10 }, {});
  assert('saveVideo : borne de 5 respectée dès l\'écriture', idb.stores.videos.size === 5 && !idb.stores.videos.has('v1') && idb.stores.videos.has('v6'), [...idb.stores.videos.keys()].join(','));
  idb.calls.getAllVideos = 0;
  const usage = await getVideoStorageUsage();
  assert('usage : 5 vidéos, 50 octets', usage.count === 5 && usage.bytes === 50, JSON.stringify(usage));
  await trimVideos(3);
  assert('trimVideos(3) garde les 3 plus récentes', idb.stores.videos.size === 3 && idb.stores.videos.has('v6') && !idb.stores.videos.has('v3'));
  assert('pas de getAll() des blobs pour compter/trimer', idb.calls.getAllVideos === 0, `getAll=${idb.calls.getAllVideos}`);
  const list = await listVideos();
  assert('listVideos renvoie toujours les entrées', list.length === 3 && list.every((v) => v.id && v.blob));
}
{
  reset({ videoQuotaFailures: 1 });
  for (let i = 1; i <= 3; i++) idb.stores.videos.set(`q${i}`, { id: `q${i}`, blob: { size: 1 }, date: i, meta: {} });
  const r = await withTimeout(saveVideo('q4', { size: 1 }, {}));
  assert('quota : purge des anciennes puis nouvelle tentative réussie', r === 'done' && idb.stores.videos.has('q4'), `r=${r} keys=${[...idb.stores.videos.keys()]}`);
  assert('quota : au moins une ancienne vidéo libérée', idb.stores.videos.size < 4);
}

/* --- DAT-22 : persist idempotent --- */
{
  reset();
  let persistCalls = 0;
  Object.defineProperty(globalThis, 'navigator', { value: { storage: { persisted: async () => true, persist: async () => { persistCalls++; return true; } } }, configurable: true, writable: true });
  assert('déjà persistant → true sans appeler persist()', (await requestPersistentStorage()) === true && persistCalls === 0, `calls=${persistCalls}`);
  _resetDBForTests();
  Object.defineProperty(globalThis, 'navigator', { value: { storage: { persisted: async () => false, persist: async () => { persistCalls++; return true; } } }, configurable: true, writable: true });
  const [x, y] = await Promise.all([requestPersistentStorage(), requestPersistentStorage()]);
  await requestPersistentStorage();
  assert('appel unique de persist() même si appelé 3 fois', x === true && y === true && persistCalls === 1, `calls=${persistCalls}`);
}

/* --- DAT-23 : nom borné à 24 caractères --- */
{
  reset();
  setName('  ' + 'A'.repeat(40) + '  ');
  assert('setName tronque à 24', getName().length === 24, `len=${getName().length}`);
  mem.set(KEYS.name, JSON.stringify('B'.repeat(60)));
  assert('getName borne une valeur héritée trop longue', getName().length === 24);
  mem.set(KEYS.name, JSON.stringify({ evil: true }));
  assert('getName non chaîne → défaut', getName() === 'Danseur');
}

/* --- CAM-12 (part E) : calibration normalisée à l'écriture et à la lecture --- */
{
  reset();
  const ok = saveCalibration({ calAmp: 0.3, deviceId: 'd1', cameraKey: 'user:640x480', facingMode: 'user', junk: 'x' });
  const got = getCalibrationForCamera({ deviceId: 'd1' });
  assert('saveCalibration OK', ok === true);
  assert('calibration normalisée (schemaVersion + clé bucketisée)', got?.schemaVersion === 2 && got?.cameraKey === 'user:landscape-4:3', JSON.stringify(got));
  assert('champs inconnus non persistés', !('junk' in (got || {})));
  assert('calibration invalide refusée (calAmp 0)', saveCalibration({ calAmp: 0, deviceId: 'd1' }) === false && getCalibrationForCamera({ deviceId: 'd1' })?.calAmp === 0.3);
  mem.set(KEYS.calibrations, JSON.stringify({ d2: { calAmp: 0.25, timestamp: 5 } }));
  const legacy = getCalibrationForCamera({ deviceId: 'd2' });
  assert('calibration héritée migrée à la lecture', legacy?.schemaVersion === 2 && legacy?.calAmp === 0.25, JSON.stringify(legacy));
}

/* --- DAT-21 : écouteur storage (autre onglet) --- */
{
  events.length = 0;
  const fns = winListeners.storage || [];
  assert('écouteur storage enregistré', fns.length >= 1);
  fns.forEach((fn) => fn({ key: KEYS.funTotal, newValue: '120' }));
  fns.forEach((fn) => fn({ key: 'autre-cle', newValue: '1' }));
  const changed = events.filter((e) => e.type === 'ori-data-changed');
  assert('ori-data-changed émis pour une clé suivie uniquement', changed.length === 1 && changed[0].detail?.key === KEYS.funTotal, JSON.stringify(changed.map((e) => e.detail)));
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
