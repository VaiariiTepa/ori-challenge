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
const lsFail = { quotaKeys: new Set(), errorKeys: new Set(), getThrows: false, removeKeys: new Set() };
globalThis.localStorage = {
  getItem: (k) => { if (lsFail.getThrows) throw new Error('SecurityError'); return mem.has(k) ? mem.get(k) : null; },
  setItem: (k, v) => {
    if (lsFail.quotaKeys.has(k)) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    if (lsFail.errorKeys.has(k)) { const e = new Error('denied'); e.name = 'SecurityError'; throw e; }
    mem.set(k, String(v));
  },
  removeItem: (k) => { if (lsFail.removeKeys.has(k)) throw new Error('remove denied'); mem.delete(k); },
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
  const stores = { videos: new Map(), history: new Map(), state: new Map() };
  if (opts.missingState) delete stores.state;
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
    createObjectStore: (name) => { stores[name] = new Map(); return { createIndex() {} }; },
    close: () => {},
    onversionchange: null,
    onclose: null,
    transaction: (n) => { if (opts.failHistoryTx && (Array.isArray(n) ? n : [n]).includes('history')) throw new Error('history transaction denied'); return makeTx(n); }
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
  idb = { db, stores, calls, opts };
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

function reset(opts) { _resetDBForTests(); mem.clear(); events.length = 0; lsFail.quotaKeys.clear(); lsFail.errorKeys.clear(); lsFail.getThrows = false; lsFail.removeKeys.clear(); return makeIDB(opts); }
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
  let saveRejected = false;
  try { await saveSession(sess('e3', '2026-08-01T10:00:00.000Z')); } catch { saveRejected = true; }
  assert('aucun stockage disponible → sauvegarde rejetée explicitement', saveRejected);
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
  assert('exception dans la transaction → tx.abort(), pas de promesse pendante', r === 'done' && idb.calls.aborts >= 1, `r=${r} aborts=${idb.calls.aborts}`);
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

/* --- Démarrage : aucune mutation ne précède le compteur durable IDB --- */
for (const action of ['clear', 'delete', 'save', 'update', 'replace', 'purge', 'trim']) {
  reset();
  const future = Date.now() + 86400000;
  const remote = sess('remote', '2026-08-01T10:00:00Z', { duration: 30000, _revision: future + 1 });
  idb.stores.history.set('remote', remote);
  idb.stores.state.set('history', { id: 'history', clearBefore: future, deleted: {},
    progress: { version: 2, epoch: future, xp: 60, totalSessions: 1, totalDuration: 30000, records: {}, achievements: [] } });
  mem.set(KEYS.history, JSON.stringify([{ ...remote, _revision: 0 }]));
  const initializing = ensureMigration(); // volontairement non attendu par l'appelant
  let result;
  if (action === 'clear') result = await clearHistory();
  if (action === 'delete') result = await deleteSession('remote');
  if (action === 'save') result = await saveSession(sess('new', '2026-08-02T10:00:00Z', { duration: 15000 }));
  if (action === 'update') result = await updateSession('remote', { score: 42 });
  if (action === 'replace') result = await S.importStatsPayload({ format: 'ori-challenge-stats', version: 3,
    history: [sess('replacement', '2026-08-02T10:00:00Z', { _revision: Number.MAX_SAFE_INTEGER })] });
  if (action === 'purge') result = await S.purgeAllData();
  if (action === 'trim') result = await S.trimHistory(0);
  await initializing;
  _resetDBForTests(); await ensureMigration();
  if (['clear', 'delete', 'purge', 'trim'].includes(action)) {
    assert(`${action} pendant init : aucune résurrection au redémarrage`, getHistory().length === 0 && idb.stores.history.size === 0 && (action === 'trim' || result.ok));
    if (action !== 'delete' && action !== 'trim') assert(`${action} pendant init : progression effacée aussi`, S.getProgress().totalSessions === 0 && S.getProgress().xp === 0);
  }
  if (action === 'save') assert('save pendant init : nouvelle session conserve un compteur postérieur', getHistory().length === 2 && getHistory().find((s) => s.id === 'new')._revision > future + 1);
  if (action === 'update') assert('update pendant init : modification durable après redémarrage', getHistory()[0].score === 42 && result.ok);
  if (action === 'replace') assert('restauration pendant init : seul le profil importé subsiste, révision externe ignorée', getHistory().length === 1 && getHistory()[0].id === 'replacement' && getHistory()[0]._revision < Number.MAX_SAFE_INTEGER);
}
{
  reset();
  const pendingClear = clearHistory().then(() => false, (error) => error.name === 'AbortError');
  _resetDBForTests();
  await saveSession(sess('new-generation', '2026-08-02T10:00:00Z'));
  assert('barrière invalidée par reset : ancienne suppression abandonnée', await pendingClear);
  assert('reset pendant barrière ne supprime pas la génération suivante', getHistory().some((s) => s.id === 'new-generation'));
}

/* --- Migration IDB v2 et métadonnées locales corrompues --- */
{
  reset({ upgradeFrom: 2, missingState: true });
  idb.stores.history.set('legacy-v2', sess('legacy-v2', '2026-08-01T10:00:00Z'));
  await ensureMigration();
  assert('migration v2 → v3 crée le journal sans perdre l’historique', idb.stores.state instanceof Map && getHistory()[0]?.id === 'legacy-v2');
}
{
  reset();
  // JSON 1e309 représente Infinity après parsing, sans perdre le cas via stringify.
  mem.set(KEYS.historyJournal, '{"clearBefore":1e309,"deleted":{"damaged":1e309,"unsafe":9007199254740992}}');
  mem.set(KEYS.history, JSON.stringify([sess('damaged', '2026-08-01T10:00:00Z', { _revision: Number.MAX_VALUE })]));
  await ensureMigration();
  await saveSession(sess('normal', '2026-08-02T10:00:00Z'));
  assert('journal Infinity/entiers non sûrs ne masque pas les nouvelles sessions', getHistory().map((s) => s.id).join(',') === 'damaged,normal');
  const farFuture = Date.now() + 365 * 86400000;
  mem.set(KEYS.historyJournal, JSON.stringify({ clearBefore: farFuture, deleted: {} }));
  mem.set(KEYS.history, JSON.stringify([sess('after-clock-correction', '2026-08-01T10:00:00Z', { _revision: farFuture + 1, score: 4 })]));
  _resetDBForTests();
  await updateSession('after-clock-correction', { score: 8 });
  assert('horloge corrigée : révision future sûre dépassée lors de la modification', getHistory()[0]?.score === 8 && getHistory()[0]?._revision > farFuture + 1);
  await saveSession(sess('future-counter-new', '2026-08-02T10:00:00Z'));
  assert('horloge corrigée : nouvelles écritures visibles et suppression passée respectée', getHistory().length === 2 && !getHistory().some((s) => s.id === 'damaged'));
  await S.importStatsPayload({ format: 'ori-challenge-stats', version: 3,
    history: [sess('external', '2026-08-01T10:00:00Z', { _revision: Number.MAX_SAFE_INTEGER })],
    historyJournal: { clearBefore: Number.MAX_SAFE_INTEGER }, progress: { epoch: Number.MAX_SAFE_INTEGER } });
  assert('import : révisions et epoch externes ne font jamais autorité', getHistory()[0].id === 'external' && getHistory()[0]._revision < Number.MAX_SAFE_INTEGER && S.getProgress().epoch < Number.MAX_SAFE_INTEGER);
  mem.set(KEYS.historyJournal, JSON.stringify({ clearBefore: Number.MAX_SAFE_INTEGER }));
  let rejected = false;
  try { await saveSession(sess('overflow', '2026-08-02T10:00:00Z')); } catch { rejected = true; }
  assert('compteur corrompu épuisé : erreur explicite, jamais une sauvegarde invisible annoncée réussie', rejected && !idb.stores.history.has('overflow'));
}

/* --- Audit DATA-01 : le quota ne rend pas les données IDB invisibles --- */
{
  reset();
  await saveSession(sess('a', '2026-08-01T10:00:00Z', { duration: 30000 }));
  for (const key of [KEYS.history, KEYS.progress, KEYS.historyJournal]) lsFail.quotaKeys.add(key);
  await saveSession(sess('b', '2026-08-02T10:00:00Z', { duration: 60000 }));
  assert('quota LS : session IDB immédiatement visible', getHistory().map((s) => s.id).join(',') === 'a,b');
  assert('quota LS : événement saved=true après commit IDB', events.some((e) => e.type === 'ori-storage-error' && e.detail.saved === true));
  assert('copie LS réellement restée ancienne', JSON.parse(mem.get(KEYS.history)).map((s) => s.id).join(',') === 'a');
  _resetDBForTests();
  await ensureMigration();
  assert('relance en quota : union LS+IDB visible', getHistory().map((s) => s.id).join(',') === 'a,b');
  const exported = await S.exportStatsPayload();
  assert('relance en quota : export récupère les deux sessions et la durée', exported.history.length === 2 && exported.progress.totalDuration === 90000);
  assert('export public sans révisions ni journal internes', exported.history.every((s) => !('_revision' in s)) && !('epoch' in exported.progress));
  lsFail.quotaKeys.clear();
  _resetDBForTests(); await ensureMigration();
  assert('quota résolu : copie LS réconciliée', JSON.parse(mem.get(KEYS.history)).length === 2);
}

/* --- Suppressions durables : aucun ancien miroir ne ressuscite les données --- */
{
  reset(); await saveSession(sess('delete-me', '2026-08-01T10:00:00Z'));
  idb.opts.failHistoryTx = true;
  await deleteSession('delete-me');
  assert('suppression LS conservée quand IDB momentanément indisponible', idb.stores.history.has('delete-me') && getHistory().length === 0);
  idb.opts.failHistoryTx = false;
  _resetDBForTests(); await ensureMigration();
  assert('relance : tombstone empêche la résurrection depuis IDB', getHistory().length === 0 && idb.stores.history.size === 0);
}
{
  reset(); await saveSession(sess('delete-me', '2026-08-01T10:00:00Z'));
  lsFail.quotaKeys.add(KEYS.history); lsFail.quotaKeys.add(KEYS.historyJournal);
  await deleteSession('delete-me');
  _resetDBForTests(); await ensureMigration();
  assert('relance : tombstone IDB prime sur une copie LS restée ancienne', getHistory().length === 0 && JSON.parse(mem.get(KEYS.history)).length === 1);
}
{
  reset(); await saveSession(sess('constructor', '2026-08-01T10:00:00Z'));
  await saveSession(sess('__proto__', '2026-08-02T10:00:00Z'));
  assert('IDs importables spéciaux restent des données ordinaires', getHistory().length === 2);
  await deleteSession('__proto__');
  _resetDBForTests(); await ensureMigration();
  assert('tombstone ID spécial conservé après JSON/relecture', getHistory().length === 1 && getHistory()[0].id === 'constructor');
}

/* --- DATA-03 : restauration d'un profil neuf et remplacement cohérent --- */
{
  reset();
  const backup = { format: 'ori-challenge-stats', version: 2, name: 'Hina',
    settings: { musicVolume: 0.25, poseModel: 'full', palette: 'moana' },
    calibration: { calAmp: 0.4, timestamp: 1 }, calibrations: { old: { calAmp: 0.4 } },
    funTotal: 1234, history: [sess('restored', '2026-08-01T10:00:00Z', { duration: 30000 })] };
  const preview = await S.previewStatsImport(backup);
  assert('prévisualisation d’un profil neuf sans import implicite', preview.existing === 0 && preview.imported === 1 && getHistory().length === 0);
  const result = await S.importStatsPayload(backup, { merge: false });
  assert('profil neuf : nom et préférences restaurés', getName() === 'Hina' && getSettings().poseModel === 'full' && getSettings().musicVolume === 0.25);
  assert('profil neuf : progression/boost restaurés, calibration non réutilisée', getHistory().length === 1 && Number(mem.get(KEYS.funTotal)) === 1234 && S.getCalibration() === null && result.calibrationReset);
  await saveSession(sess('old-local', '2026-08-02T10:00:00Z'));
  idb.opts.failHistoryTx = true;
  await S.importStatsPayload(backup, { merge: false });
  idb.opts.failHistoryTx = false;
  _resetDBForTests(); await ensureMigration();
  assert('remplacement LS puis relance IDB : anciennes sessions absentes', getHistory().map((s) => s.id).join(',') === 'restored' && idb.stores.history.size === 1);
  const before = JSON.stringify(await S.exportStatsPayload());
  let rejected = false;
  try { await S.importStatsPayload({ ...backup, history: [{ ...backup.history[0], metricVersion: 999 }] }); } catch { rejected = true; }
  assert('version de métrique inconnue refusée sans réinterprétation', rejected && getHistory()[0].metricVersion === 1);
  assert('import invalide ne modifie pas profil/settings', getName() === 'Hina' && getSettings().palette === 'moana' && before.includes('restored'));
}

/* --- DATA-04 : purge honnête même si removeItem échoue --- */
{
  reset(); setName('Encore présent');
  lsFail.removeKeys.add(KEYS.name);
  const purged = await S.purgeAllData();
  assert('suppression refusée : aucun faux succès de purge', !purged.ok && !purged.localStorageCleared && purged.failedKeys.includes(KEYS.name));
  assert('suppression refusée détectée sur la donnée réellement restante', getName() === 'Encore présent');
}

/* --- DATA-05 : une vidéo refusée ne détruit aucun replay existant --- */
for (const opts of [{ videoQuotaFailures: 2 }, { throwPutId: 'new' }]) {
  reset(opts);
  for (let i = 0; i < 5; i++) idb.stores.videos.set(`old-${i}`, { id: `old-${i}`, date: i, blob: new Blob(['old']) });
  let rejected = false;
  try { await saveVideo('new', new Blob(['new'])); } catch { rejected = true; }
  assert(`échec ${opts.videoQuotaFailures ? 'quota et retry' : 'DataClone'} : cinq replays intacts`, rejected && idb.stores.videos.size === 5 && [...idb.stores.videos.keys()].every((id) => id.startsWith('old-')));
}

/* --- DATA-06 : durée cumulative, anciennes métriques et reset explicite --- */
{
  reset();
  let olderBackup;
  for (let i = 0; i < 201; i++) {
    await saveSession(sess(`lifetime-${i}`, new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(), { duration: 30000, tempo: 'sprint', metricVersion: 2 }));
    if (i === 199) olderBackup = await S.exportStatsPayload();
  }
  const p = S.getProgress();
  assert('201 sessions : détails limités à 200, durée cumulative exacte', getHistory().length === 200 && p.totalSessions === 201 && p.totalDuration === 201 * 30000 && !p.durationIncomplete);
  await S.importStatsPayload(olderBackup, { merge: true });
  assert('fusion après rétention : un ancien backup ne compte pas deux fois les sessions évincées', S.getProgress().totalSessions === 201 && S.getProgress().totalDuration === 201 * 30000);
  const backup = await S.exportStatsPayload();
  await S.clearHistory();
  await S.importStatsPayload(backup, { merge: false });
  assert('durée cumulative conservée après export/restauration', S.getProgress().totalDuration === 201 * 30000 && S.getProgress().totalSessions === 201);
  mem.set(KEYS.funTotal, '4000');
  await S.clearHistory();
  assert('vider historique réinitialise XP, durée, records et boosts ensemble', S.getProgress().totalDuration === 0 && S.getProgress().xp === 0 && !Object.keys(S.getProgress().records).length && !mem.has(KEYS.funTotal));
  _resetDBForTests(); await ensureMigration();
  assert('reset conservé après relance', getHistory().length === 0 && S.getProgress().totalSessions === 0);
}
{
  reset();
  mem.set(KEYS.history, JSON.stringify([sess('visible', '2026-08-01T10:00:00Z', { duration: 30000 })]));
  mem.set(KEYS.progress, JSON.stringify({ version: 1, totalSessions: 210, xp: 20000, records: { 'challenge:sprint:15000:standard:count': 999 } }));
  await ensureMigration();
  assert('migration : agrégats v1 antérieurs à la rétention préservés', S.getProgress().totalSessions === 210 && S.getProgress().xp === 20000 && S.getProgress().records['challenge:sprint:15000:standard:count'] === 999);
  assert('durée historique impossible à reconstruire signalée comme minimum connu', S.getProgress().durationIncomplete && S.getProgress().totalDuration === 30000);
  await saveSession(sess('new-v2', '2026-08-02T10:00:00Z', { duration: 15000, tempo: 'sprint', metricVersion: 2, score: 12 }));
  assert('records v1/v2 indépendants sans perdre l’ancien record', S.getRecord('challenge', S.defaultMetricKey('challenge')) === 12 && S.getRecord('challenge', 'challenge:sprint:15000:standard:count') === 999);
  await saveSession(sess('boost', '2026-08-03T10:00:00Z', { mode: 'fun', boostMultiplier: 1.5 }));
  const backup = await S.exportStatsPayload();
  await S.importStatsPayload(backup, { merge: false });
  assert('boost Fun conservé pour comparer les mêmes conditions', getHistory().find((s) => s.id === 'boost').boostMultiplier === 1.5);
  assert('ancienne session sans boost non inventée', !('boostMultiplier' in getHistory().find((s) => s.id === 'visible')));
}

/* --- Fun v2 : bonus stabilisés, anciennes mesures et cumuls conservés --- */
{
  reset();
  const oldKey = 'fun:30000:points';
  const currentKey = 'fun:30000:points:v2';
  const legacy = sess('fun-before-v2', '2026-08-01T10:00:00Z', {
    mode: 'fun', duration: 30000, score: 9999, pointsFun: 9999, boostMultiplier: 1.5
  });
  mem.set(KEYS.history, JSON.stringify([legacy]));
  mem.set(KEYS.progress, JSON.stringify({ version: 1, totalSessions: 210, xp: 20000,
    records: { [oldKey]: 12000 } }));
  mem.set(KEYS.funTotal, '4000');
  await ensureMigration();
  const before = S.getProgress();
  assert('Fun sans version reste v1 sans réécrire son score',
    S.metricKeyOf(getHistory()[0]) === oldKey && getHistory()[0].score === 9999);
  assert('Fun v2 : défaut isolé, ancien record persistant intact',
    S.defaultMetricKey('fun') === currentKey && S.getRecord('fun', currentKey) === 0 && S.getRecord('fun', oldKey) === 12000);
  await saveSession(sess('fun-after-v2', '2026-08-02T10:00:00Z', {
    mode: 'fun', duration: 30000, metricVersion: 2, score: 450, pointsFun: 450, boostMultiplier: 1.5
  }));
  const current = getHistory().find((s) => s.id === 'fun-after-v2');
  const progress = S.getProgress();
  assert('Fun v2 : version et clé conservées à la sauvegarde', current.metricVersion === 2 && current.metricKey === currentKey);
  assert('Fun v2 : nouveau record ne se compare pas aux bonus historiques',
    S.getRecord('fun', currentKey) === 450 && S.getRecord('fun', oldKey) === 12000);
  assert('Fun v2 : cumuls antérieurs préservés, ajout de la nouvelle session une seule fois',
    progress.totalSessions === before.totalSessions + 1 && progress.xp === before.xp + 275
    && progress.totalDuration === before.totalDuration + 30000 && Number(mem.get(KEYS.funTotal)) === 4000);
  const backup = await S.exportStatsPayload();
  await S.importStatsPayload(backup, { merge: false });
  assert('restauration Fun : absence de version devient v1, v2 et scores inchangés',
    getHistory().find((s) => s.id === 'fun-before-v2').metricVersion === 1
    && getHistory().find((s) => s.id === 'fun-before-v2').score === 9999
    && getHistory().find((s) => s.id === 'fun-after-v2').metricVersion === 2
    && getHistory().find((s) => s.id === 'fun-after-v2').score === 450);
  assert('restauration Fun : anciens/nouveaux records et agrégats conservés',
    S.getRecord('fun', oldKey) === 12000 && S.getRecord('fun', currentKey) === 450
    && S.getProgress().totalSessions === progress.totalSessions && S.getProgress().xp === progress.xp
    && S.getProgress().totalDuration === progress.totalDuration && Number(mem.get(KEYS.funTotal)) === 4000);
  // Le deuxième export porte maintenant les deux versions explicites.
  const explicitBackup = await S.exportStatsPayload();
  await S.importStatsPayload(explicitBackup, { merge: true });
  assert('import accepte Fun v1 et v2 explicites sans doubler les cumuls',
    getHistory().length === 2 && S.getProgress().totalSessions === progress.totalSessions);
  let rejected = false;
  try {
    await S.importStatsPayload({ ...explicitBackup, history: [{ ...current, metricVersion: 3 }] });
  } catch { rejected = true; }
  assert('import refuse une version Fun inconnue sans réinterpréter les données',
    rejected && getHistory().length === 2 && S.getRecord('fun', currentKey) === 450);
}

/* --- Sessions interrompues : durée active, barème prévu, aucun record --- */
{
  reset();
  await saveSession(sess('partial', '2026-08-01T10:00:00Z', { duration: 30000, elapsedDuration: 8000, completed: false, tempo: 'sprint', metricVersion: 2, score: 100 }));
  assert('session interrompue : temps cumulé actif, pas durée prévue', S.getProgress().totalDuration === 8000 && getHistory()[0].duration === 30000);
  assert('session interrompue : aucun record comparable', S.getRecord('challenge', S.metricKeyOf(getHistory()[0])) === 0 && Object.keys(S.getProgress().records).length === 0);
  const backup = await S.exportStatsPayload();
  await S.importStatsPayload(backup, { merge: false });
  assert('export/import préserve durée active et statut incomplet', getHistory()[0].elapsedDuration === 8000 && getHistory()[0].completed === false && S.getProgress().totalDuration === 8000);
  await S.importStatsPayload({ format: 'ori-challenge-stats', version: 1, history: [sess('legacy-duration', '2026-08-01T10:00:00Z', { duration: 30000 })] });
  assert('legacy : durée prévue utilisée sans inventer un arrêt', getHistory()[0].elapsedDuration === 30000 && getHistory()[0].completed === true);
}
{
  reset(); saveCalibration({ calAmp: 0.3, deviceId: 'camera' });
  lsFail.removeKeys.add(KEYS.calibration); lsFail.removeKeys.add(KEYS.calibrations);
  assert('échec de suppression calibration signalé', S.clearCalibration() === false);
  assert('ancienne calibration invalidée en mémoire malgré le stockage refusé', S.getCalibration() === null && S.getCalibrationForCamera({ deviceId: 'camera' }) === null);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
