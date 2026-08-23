/* ============================================================
   ORI-CHALLENGE — Test purge globale & vie privée (P0 §5.10)
   Exécution : node tests/test-storage.js
   Vérifie clearVideos() / purgeAllData() (localStorage + IndexedDB),
   le comportement en cas d'échec IndexedDB (signalé, non bloquant)
   et la disparition du réglage fantôme durationRecord (P0 §5.9).
   TÂCHE 4 : valide la persistance asynchrone IndexedDB (historique + vidéos + purge).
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
        if (failClear && storeName === 'videos') {
          tx.error = new Error('QuotaExceededError simulé');
          queueMicrotask(() => tx.onabort && tx.onabort());
        } else {
          data.clear();
          queueMicrotask(() => tx.oncomplete && tx.oncomplete());
        }
      },
      index: () => ({
        getAllKeys: () => {
          const req = { result: [...data.keys()], onsuccess: null, onerror: null };
          queueMicrotask(() => req.onsuccess && req.onsuccess());
          return req;
        }
      }),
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
      Promise.resolve().then(() => {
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

const {
  getSettings, saveSettings, getCalibration, saveCalibration,
  getCalibrationForCamera, getVideoStorageUsage, exportStatsPayload, importStatsPayload,
  getName, setName, getHistory, saveSession, clearHistory,
  saveVideo, listVideos, deleteVideo, trimVideos, clearVideos, purgeAllData,
  requestPersistentStorage, getStorageEstimate, _resetDBForTests
} = await import('../modules/storage.js');

console.log('Test storage — purge globale (P0 §5.10) + IndexedDB history + durée fantôme (P0 §5.9)');

/* --- 1. durée fantôme durationRecord supprimée des défauts --- */
{
  assert('durationRecord absent des défauts', !('durationRecord' in getSettings()), `keys=${Object.keys(getSettings())}`);
  saveSettings({ durationRecord: 30 });
  assert('durationRecord purgé même si persisté avant', !('durationRecord' in getSettings()), `keys=${Object.keys(getSettings())}`);
  assert('fusion defaults conservée', getSettings().loopVideo === true);
  saveSettings({ sound: false });
  assert('patch persiste', getSettings().sound === false);
}

/* --- 1b. Calibrations séparées par caméra + stats JSON --- */
{
  saveCalibration({ calAmp: 0.12, cameraKey: 'environment:720x1280', deviceId: 'cam-a' });
  saveCalibration({ calAmp: 0.22, cameraKey: 'user:720x1280', deviceId: 'cam-b' });
  assert('calibration caméra A restaurée', getCalibrationForCamera({ deviceId: 'cam-a' })?.calAmp === 0.12);
  assert('calibration caméra B restaurée', getCalibrationForCamera({ deviceId: 'cam-b' })?.calAmp === 0.22);
  assert('caméra inconnue demande une nouvelle calibration', getCalibrationForCamera({ deviceId: 'cam-c' }) === null);
  await saveSession({ id: 'export-1', mode: 'challenge', score: 12 });
  const payload = await exportStatsPayload();
  assert('export stats JSON versionné', payload.format === 'ori-challenge-stats' && payload.history.length === 1);
  const res = await importStatsPayload({ ...payload, history: [{ mode: 'fun', score: 4, metricKey: 'challenge:sprint:15000:standard:count', shared: 'oui' }] });
  assert('import stats valide (remplacement)', res?.ok === true && res?.replaced === 1 && (await getHistory()).length === 1);
  assert('metricKey recalculée, pas celle du fichier', (await getHistory())[0].metricKey === 'fun:30000:points');
  assert('booléen partage normalisé (string → false)', (await getHistory())[0].shared === false);
  const mergeRes = await importStatsPayload({ history: [{ mode: 'rythme', score: 8 }] }, { merge: true });
  assert('import stats fusion (merge) sans éviction', mergeRes === true && (await getHistory()).length === 2 && (await getHistory())[1].mode === 'rythme');
  let invalid = null;
  try { await importStatsPayload({ history: [{ mode: 'unknown', score: 2 }] }); } catch (error) { invalid = error.message; }
  assert('import stats invalide rejeté', !!invalid);
  await clearHistory();
  _resetDBForTests();
}

/* --- 2. Vidéos IndexedDB : save / list / trim / delete --- */
{
  _resetDBForTests();
  makeIDB();
  for (let i = 1; i <= 6; i++) await saveVideo(`v${i}`, new Blob(), { mode: 'challenge' });
  let all = await listVideos();
  const usage = await getVideoStorageUsage();
  assert('usage vidéo comptabilisé', usage.count === 6 && usage.bytes >= 0, JSON.stringify(usage));
  assert('6 vidéos sauvegardées', all.length === 6, `len=${all.length}`);
  await trimVideos(5);
  all = await listVideos();
  assert('trimVideos(5) garde 5', all.length === 5, `len=${all.length}`);
  assert('trimVideos retire les plus anciennes', !all.some((v) => v.id === 'v1'), `ids=${all.map((v) => v.id)}`);
  await deleteVideo('v2');
  all = await listVideos();
  assert('deleteVideo retire v2', !all.some((v) => v.id === 'v2'));
  _resetDBForTests();
}

/* --- 3. clearVideos vide le store --- */
{
  _resetDBForTests();
  makeIDB();
  await saveVideo('a', new Blob());
  await clearVideos();
  const all = await listVideos();
  assert('clearVideos vide le store', all.length === 0, `len=${all.length}`);
  _resetDBForTests();
}

/* --- 4. purgeAllData : historique + calibration + nom + préférences + vidéos --- */
{
  _resetDBForTests();
  makeIDB();
  await saveSession({ id: 's1', mode: 'challenge', score: 10, date: '2026-08-06T10:00:00.000Z' });
  saveCalibration({ calAmp: 0.5 });
  setName('Vaiarii');
  saveSettings({ sound: false });
  localStorage.setItem('ori-camera-preference', 'environment');
  localStorage.setItem('ori-camera-intro-seen', '1');
  await saveVideo('s1', new Blob());
  assert('données présentes avant purge', (await getHistory()).length === 1 && getCalibration() !== null);
  const res = await purgeAllData();
  assert('purgeAllData → ok', res.ok === true && res.videosCleared === true, JSON.stringify(res));
  assert('historique purgé', (await getHistory()).length === 0);
  assert('calibration purgée', getCalibration() === null);
  assert('nom purgé (retour défaut)', getName() === 'Danseur');
  assert('préférences purgées (défauts)', getSettings().sound === true);
  assert('préférences caméra purgées', localStorage.getItem('ori-camera-preference') === null && localStorage.getItem('ori-camera-intro-seen') === null);
  assert('vidéos purgées', (await listVideos()).length === 0);
  _resetDBForTests();
}

/* --- 5. purgeAllData avec échec IndexedDB : signalé, pas bloquant --- */
{
  _resetDBForTests();
  makeIDB({ failClear: true });
  await saveSession({ id: 's2', mode: 'fun', score: 5, date: '2026-08-06T10:00:00.000Z' });
  saveCalibration({ calAmp: 0.5 });
  const res = await purgeAllData();
  assert('échec vidéos signalé (ok=false)', res.ok === false && res.videosCleared === false, JSON.stringify(res));
  assert('localStorage quand même purgé', (await getHistory()).length === 0 && getCalibration() === null);
  _resetDBForTests();
}

/* --- 6. purgeAllData avec IndexedDB indisponible --- */
{
  _resetDBForTests();
  makeIDB({ failOpen: true });
  await saveSession({ id: 's3', mode: 'rythme', score: 8, date: '2026-08-06T10:00:00.000Z' });
  const res = await purgeAllData();
  assert('open échoué → ok=false sans throw', res.ok === false, JSON.stringify(res));
  assert('historique purgé malgré l\'échec IDB', (await getHistory()).length === 0);
  _resetDBForTests();
}

/* --- 7. clearHistory seul (bouton « Vider l'historique ») --- */
{
  _resetDBForTests();
  makeIDB();
  await saveSession({ id: 's4', mode: 'challenge', score: 3, date: '2026-08-06T10:00:00.000Z' });
  await clearHistory();
  assert('clearHistory vide l\'historique', (await getHistory()).length === 0);
  _resetDBForTests();
}

/* --- 8. Quota : requestPersistentStorage + getStorageEstimate (P4) --- */
{
  _resetDBForTests();
  makeIDB();
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevStorage = globalThis.navigator?.storage;
  const setStorage = (storage) => {
    Object.defineProperty(globalThis, 'navigator', { value: { storage }, configurable: true, writable: true });
  };
  setStorage(undefined);
  const p1 = await requestPersistentStorage();
  const e1 = await getStorageEstimate();
  assert('persist sans navigator.storage → false', p1 === false);
  assert('estimate sans navigator.storage → null', e1 === null);
  setStorage({
    persist: async () => true,
    estimate: async () => ({ usage: 12345, quota: 1000000 })
  });
  const p2 = await requestPersistentStorage();
  const e2 = await getStorageEstimate();
  assert('persist accepté → true', p2 === true);
  assert('estimate → usage/quota', e2.usage === 12345 && e2.quota === 1000000, JSON.stringify(e2));
  setStorage({
    persist: async () => { throw new Error('denied'); },
    estimate: async () => null
  });
  const p3 = await requestPersistentStorage();
  assert('persist rejeté → false sans throw', p3 === false);
  if (desc && desc.get) {
    Object.defineProperty(globalThis, 'navigator', desc);
    if (prevStorage !== undefined && globalThis.navigator) {
      try { globalThis.navigator.storage = prevStorage; } catch { /* getter-only */ }
    }
  } else {
    setStorage(undefined);
  }
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);