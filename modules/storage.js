/* ============================================================
   ORI-CHALLENGE — STORAGE (v3.0 : unification IndexedDB)
   Source : ROADMAP (module storage.js), PLAN-REFONTE §6.4/§6.2
   localStorage (préférences légères) + IndexedDB (historique, vidéos).
   TÂCHE 1 : migration transparente de faarapu-history → IndexedDB.
   ============================================================ */

/* ---------- localStorage (préférences UNIQUEMENT) ---------- */

const KEYS = {
  history: 'faarapu-history',        // historique des sessions (migration depuis faarapu-history)
  calibration: 'faarapu-calibration', // { calAmp, timestamp }
  calibrations: 'faarapu-calibrations', // calibrations indexées par caméra réelle
  settings: 'ori-settings',           // paramètres app
  onboarding: 'ori-onboarding',       // onboardingDone
  name: 'ori-name',                   // surnom du danseur
  cameraPreference: 'ori-camera-preference',
  cameraIntroSeen: 'ori-camera-intro-seen',
  // P1-5 : cumul Fun stocké hors KEYS → purgeAllData le laissait survivre.
  // Centralisé ici pour que toute purge l'atteigne (même clé lue par fun.js).
  funTotal: 'fun_total_points'
};

function get(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch (e) {
    console.warn(`[storage] lecture ${key} échouée`, e);
    return fallback;
  }
}

function set(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    console.warn(`[storage] écriture ${key} échouée`, e);
    return false;
  }
}

function remove(key) {
  try {
    localStorage.removeItem(key);
  } catch (e) { /* ignore */ }
}

/* ---------- IndexedDB (historique + vidéos) ---------- */

const DB_NAME = 'ori-challenge-db';
const DB_VERSION = 2; // TÂCHE 1 : bump pour créer le store `history`
const STORE_VIDEOS = 'videos';
const STORE_HISTORY = 'history';

let _dbPromise = null;

function openDB() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB non disponible'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('Ouverture du stockage trop longue'));
    }, 5000);
    const fail = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(error || new Error('IndexedDB indisponible'));
    };
    req.onupgradeneeded = (event) => {
      const db = req.result;
      // Store vidéos
      if (!db.objectStoreNames.contains(STORE_VIDEOS)) {
        const videoStore = db.createObjectStore(STORE_VIDEOS, { keyPath: 'id' });
        videoStore.createIndex('date', 'date', { unique: false });
      }
      // TÂCHE 1 : store historique
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        const historyStore = db.createObjectStore(STORE_HISTORY, { keyPath: 'id' });
        historyStore.createIndex('date', 'date', { unique: false });
        historyStore.createIndex('mode', 'mode', { unique: false });
      }
      // Migration : si ancienne version sans store history, transférer les données
      if (event.oldVersion < 2) {
        const legacyHistory = localStorage.getItem(KEYS.history);
        if (legacyHistory) {
          try {
            const sessions = JSON.parse(legacyHistory);
            if (Array.isArray(sessions) && sessions.length > 0) {
              const tx = req.transaction.objectStore(STORE_HISTORY);
              sessions.forEach(s => tx.put(s));
            }
          } catch { /* ignore corrupted legacy data */ }
        }
      }
    };
    req.onsuccess = () => {
      if (settled) { try { req.result?.close?.(); } catch { /* ignore */ } return; }
      settled = true;
      clearTimeout(timeout);
      // P1-2 : autorise la montée de version depuis un autre onglet
      try { req.result.onversionchange = () => req.result.close(); } catch { /* ignore */ }
      resolve(req.result);
    };
    req.onerror = () => fail(req.error);
    req.onblocked = () => fail(new Error('Le stockage est bloqué par un autre onglet'));
  }).catch((error) => {
    // P1-7 : une ouverture rejetée (timeout, blocage temporaire) ne doit pas
    // empoisonner toute la session. On remet le cache à null pour permettre
    // une nouvelle tentative au prochain appel (backoff géré par l'appelant).
    _dbPromise = null;
    throw error;
  });
  return _dbPromise;
}

/* ---------- Records / historique (localStorage source de lecture + miroir IDB) ---------- */

/**
 * localStorage = source de lecture SYNCHRONE (records §9.1, stats, écrans —
 * y compris les tests qui écrivent la clé legacy directement). IndexedDB =
 * miroir DURABLE en tâche de fond : il survit à un nettoyage du navigateur
 * et reste disponible si le quota localStorage est atteint. La migration
 * initiale copie l'ancien historique LS vers un store IDB vide, sans jamais
 * supprimer le LS (il reste la source fraîche).
 */
let _migrationDone = false;

/* ---------- Lecture locale synchrone (source de vérité fraîche) ---------- */

function _readLSHistory() {
  try {
    const raw = localStorage.getItem(KEYS.history);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function _writeLSHistory(list) {
  try { localStorage.setItem(KEYS.history, JSON.stringify(list)); return true; }
  catch (error) {
    // P1-8 : le quota localStorage est atteint. La session reste en IDB
    // (miroir), mais getHistory() (sync) ne la verra pas tant que le LS
    // n'est pas réhydraté. On signale l'échec pour que l'UI puisse alerter.
    console.warn('[storage] écriture LS échouée (quota ?)', error);
    if (typeof document !== 'undefined') {
      try { document.dispatchEvent(new CustomEvent('ori-storage-error', { detail: { kind: 'history-quota' } })); } catch { /* DOM facultatif */ }
    }
    return false;
  }
}

/**
 * Migration aller simple localStorage → IndexedDB (une fois par session de
 * page). Le localStorage N'est PAS supprimé : il reste la source de lecture
 * synchrone (getHistorySync / getRecord), l'IDB est le miroir durable.
 */
async function ensureMigration() {
  if (_migrationDone) return;
  _migrationDone = true;
  // P1-4 : évite le poison si openDB échoue (reste true et bloque les retries)
  let migrationOk = false;
  try {
    const db = await openDB();
    const count = await _dbCount(db, STORE_HISTORY);
    if (count === 0) {
      const sessions = _readLSHistory();
      if (sessions.length > 0) {
        const tx = db.transaction(STORE_HISTORY, 'readwrite');
        sessions.forEach(s => tx.objectStore(STORE_HISTORY).put(s));
        await new Promise((resolve, reject) => {
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        });
      }
    } else {
      // P1-8 : LS vide mais IDB peuplé (quota LS dépassé puis rechargement,
      // ou LS nettoyé par le navigateur). Réhydrater le LS depuis l'IDB pour
      // que getHistory() (sync) retrouve les sessions sans attendre.
      const ls = _readLSHistory();
      if (ls.length === 0) {
        await _rehydrateHistoryFromDB();
      }
    }
    migrationOk = true;
  } catch { /* IDB indisponible : le localStorage seul continue d'assurer le service */ }
  finally {
    if (!migrationOk) _migrationDone = false;
  }
}

function _dbCount(db, store) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).count();
    req.onsuccess = () => resolve(req.result || 0);
    req.onerror = () => reject(req.error);
    tx.onerror = () => reject(tx.error);
    // P1-3 : évite une promesse pendante si la transaction est abortée
    tx.onabort = () => reject(tx.error || new Error('_dbCount aborted'));
  });
}

/**
 * Historique complet (≤ 200 sessions), tri chronologique croissant — comme
 * l'ancien tableau localStorage. Lecture SYNCHRONE : les records (§9.1),
 * stats et écrans en dépendent à chaud, y compris dans les tests.
 */
function getHistory() {
  const list = _readLSHistory();
  list.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return list;
}

/** Alias sémantique pour stats.js (même source synchrone). */
function getHistorySync() {
  return getHistory();
}

async function saveSession(session) {
  const record = {
    id: session.id || String(Date.now()),
    mode: session.mode,
    score: session.score ?? 0,
    pointsFun: session.pointsFun ?? 0,
    cadence: session.cadence ?? 0,
    regularity: session.regularity ?? 0,
    count: session.count ?? 0,
    peak: session.peak ?? 0,
    shared: !!session.shared,
    corrected: !!session.corrected,
    challengesWon: session.challengesWon ?? 0,
    duration: session.duration ?? 0,
    date: session.date || new Date().toISOString(),
    recordBreak: !!session.recordBreak,
    tempo: session.tempo,
    speed: session.speed,
    metric: session.metric,
    metricKey: session.metricKey || metricKeyOf(session)
  };
  // Écriture locale SYNCHRONE : le score est visible immédiatement (records
  // §9.1 relus à chaud dans le même tick que la sauvegarde).
  const list = _readLSHistory().filter((s) => String(s.id) !== String(record.id));
  list.push(record);
  list.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  if (list.length > 200) list.splice(0, list.length - 200); // garde les 200 dernières sessions
  _writeLSHistory(list);
  // Miroir durable IndexedDB en tâche de fond (échec non bloquant).
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_HISTORY, 'readwrite');
    tx.objectStore(STORE_HISTORY).put(record);
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch (e) {
    console.warn('[storage] miroir IDB de saveSession échoué', e);
    if (typeof document !== 'undefined') {
      document.dispatchEvent(new CustomEvent('ori-storage-error', { detail: { kind: 'history' } }));
    }
  }
  return record;
}

/** Miroir IDB des sessions locales (appelé après chaque mutation LS). */
function _mirrorHistoryToDB() {
  const snapshot = [..._readLSHistory()];
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_HISTORY, 'readwrite');
    const store = tx.objectStore(STORE_HISTORY);
    store.clear();
    snapshot.forEach((s) => store.put(s));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

function _mirrorHistoryToDBBestEffort() {
  return _mirrorHistoryToDB().catch(() => { /* miroir best-effort (delete/update) */ });
}

/**
 * P1-8 : réhydrate le LS depuis IDB quand le LS est vide mais l'IDB contient
 * des sessions (quota LS dépassé et page rechargée). Appelé au démarrage et
 * avant chaque getHistory si le LS est vide.
 */
let _rehydratePromise = null;
async function _rehydrateHistoryFromDB() {
  if (_rehydratePromise) return _rehydratePromise;
  _rehydratePromise = (async () => {
    try {
      const ls = _readLSHistory();
      if (ls.length > 0) return; // LS déjà peuplé
      const db = await openDB();
      const sessions = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_HISTORY, 'readonly');
        const req = tx.objectStore(STORE_HISTORY).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
        tx.onerror = () => reject(tx.error);
        // P1-3 : évite une promesse pendante si la transaction est abortée
        tx.onabort = () => reject(tx.error || new Error('_rehydrate aborted'));
      });
      if (sessions.length > 0) {
        // Tente d'écrire en LS ; si quota toujours plein, on laisse IDB canonique
        _writeLSHistory(sessions);
      }
    } catch { /* IDB indisponible */ }
    finally { _rehydratePromise = null; }
  })();
  return _rehydratePromise;
}

// Lance la réhydratation en tâche de fond au chargement du module : si la
// page est rechargée après un quota LS, les sessions IDB étaient invisibles.
// Sans ce pré-chargement, getHistory() resterait vide jusqu'au prochain
// ensureMigration manuel.
try { void _rehydrateHistoryFromDB(); } catch { /* démarrage best-effort */ }

async function trimHistory(max = 200) {
  try {
    // Source locale d'abord (déjà triée par saveSession, mais par sécurité)
    const sorted = getHistory();
    if (sorted.length > max) {
      _writeLSHistory(sorted.slice(sorted.length - max));
    }
    const db = await openDB();
    const tx = db.transaction(STORE_HISTORY, 'readwrite');
    const store = tx.objectStore(STORE_HISTORY);
    const index = store.index('date');
    const allReq = index.getAllKeys();
    // P1-1 : attend d'abord les clés puis la fin de transaction (pas de resolve avant delete)
    const keys = await new Promise((resolve, reject) => {
      allReq.onsuccess = () => resolve(allReq.result || []);
      allReq.onerror = () => reject(allReq.error);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('trimHistory aborted'));
    });
    if (keys.length > max) {
      const toDelete = keys.slice(0, keys.length - max);
      toDelete.forEach(k => store.delete(k));
    }
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('trimHistory aborted'));
    });
  } catch { /* ignore trim errors */ }
}

function deleteSession(id) {
  const key = String(id);
  _writeLSHistory(_readLSHistory().filter((s) => String(s.id) !== key));
  return _mirrorHistoryToDBBestEffort();
}

function clearHistory() {
  // Purge réelle : la clé est RETIRÉE (pas de tableau vide persisté) —
  // « Vider mes données » ne doit laisser aucune trace localStorage.
  // Best-effort pour le bouton « Vider l'historique » (pas de throw non géré).
  remove(KEYS.history);
  return _mirrorHistoryToDBBestEffort();
}

/** Patch une session existante (ex. shared: true après un partage réussi). */
async function updateSession(id, patch) {
  const key = String(id);
  const list = _readLSHistory();
  const idx = list.findIndex((s) => String(s.id) === key);
  if (idx === -1) return;
  list[idx] = { ...list[idx], ...patch };
  _writeLSHistory(list);
  await _mirrorHistoryToDBBestEffort();
}

/* ---------- Clés composites de records (§9.1) ---------- */

function metricKeyOf(s) {
  const dur = s.duration || 30000;
  if (s.mode === 'challenge') {
    if (!s.tempo) return `challenge:legacy:${dur}:${s.metric || 'count'}`;
    return `challenge:${s.tempo}:${dur}:${s.speed || 'standard'}:${s.metric || 'count'}`;
  }
  if (s.mode === 'fun') return `fun:${dur}:points`;
  if (s.mode === 'rythme') return `rythme:${dur}:count`;
  return `${s.mode}:legacy`;
}

function defaultMetricKey(mode) {
  if (mode === 'challenge') return 'challenge:sprint:15000:standard:count';
  if (mode === 'fun') return 'fun:30000:points';
  if (mode === 'rythme') return 'rythme:30000:count';
  return `${mode}:legacy`;
}

function getRecord(mode, key) {
  const h = getHistory();
  const filtered = h.filter((s) => s.mode === mode && (!key || s.metricKey === key || metricKeyOf(s) === key));
  return filtered.reduce((max, s) => (typeof s.score === 'number' && s.score > max ? s.score : max), 0);
}

/* ---------- Calibration ---------- */

function getCalibration() {
  return get(KEYS.calibration, null);
}

function saveCalibration(cal) {
  const value = { ...cal, timestamp: Date.now() };
  const primaryOk = set(KEYS.calibration, value);
  const cameraId = value.deviceId || value.cameraKey;
  if (!cameraId) return primaryOk;
  const map = get(KEYS.calibrations, {});
  map[cameraId] = value;
  return set(KEYS.calibrations, map) && primaryOk;
}

function getCalibrationForCamera(camera = {}) {
  if (!camera?.deviceId) return getCalibration();
  const map = get(KEYS.calibrations, {});
  const exact = map[camera.deviceId] || map[camera.cameraKey];
  if (exact) return exact;
  if (Object.keys(map).length) return null;
  return getCalibration();
}

function clearCalibration() {
  remove(KEYS.calibration);
  remove(KEYS.calibrations);
}

/* ---------- Settings ---------- */

const DEFAULT_SETTINGS = {
  sound: true,
  haptics: true,
  magicPack: 'etoiles',
  loopVideo: true,
  recordReplay: true,
  reducedMotion: false,
  musicVolume: 0.9,
  effectsVolume: 1,
  palette: 'hibiscus',
  // Modèle de pose : 'lite' (précaché, défaut) ou 'full' (plus précis,
  // ~9,4 Mo téléchargés à la demande puis mis en cache).
  poseModel: 'lite'
};

// Valeurs admises pour poseModel — toute autre valeur retombe sur 'lite'.
const KNOWN_POSE_MODELS = ['lite', 'full'];

const KNOWN_PALETTES = ['hibiscus', 'moana', 'afi', 'fetia'];

function getSettings() {
  const merged = { ...DEFAULT_SETTINGS, ...(get(KEYS.settings, {})) };
  delete merged.durationRecord;
  if (!KNOWN_PALETTES.includes(merged.palette)) merged.palette = 'hibiscus';
  if (!KNOWN_POSE_MODELS.includes(merged.poseModel)) merged.poseModel = 'lite';
  return merged;
}

function saveSettings(patch) {
  const merged = { ...getSettings(), ...patch };
  set(KEYS.settings, merged);
  return merged;
}

/* ---------- Onboarding ---------- */

function isOnboardingDone() {
  return get(KEYS.onboarding, false) === true;
}

function markOnboardingDone() {
  return set(KEYS.onboarding, true);
}

/* ---------- Nom du danseur ---------- */

function getName() {
  return get(KEYS.name, 'Danseur');
}

function setName(name) {
  return set(KEYS.name, name);
}

/* ---------- Vidéos IndexedDB ---------- */

async function saveVideo(id, blob, meta = {}) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VIDEOS, 'readwrite');
    let settled = false;
    const finish = (error = null, value = true) => {
      if (settled) return;
      settled = true;
      error ? reject(error) : resolve(value);
    };
    tx.objectStore(STORE_VIDEOS).put({ id, blob, date: Date.now(), meta });
    tx.oncomplete = () => finish(null, true);
    tx.onerror = () => finish(tx.error || new Error('saveVideo failed'));
    tx.onabort = () => finish(tx.error || new Error('saveVideo aborted'));
  });
}

function listVideos() {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VIDEOS, 'readonly');
    const req = tx.objectStore(STORE_VIDEOS).getAll();
    let settled = false;
    const finish = (error = null, value = []) => {
      if (settled) return;
      settled = true;
      error ? reject(error) : resolve(value);
    };
    req.onsuccess = () => finish(null, req.result || []);
    req.onerror = () => finish(req.error || new Error('listVideos failed'));
    tx.onerror = () => finish(tx.error || new Error('listVideos failed'));
    tx.onabort = () => finish(tx.error || new Error('listVideos aborted'));
  }));
}

function deleteVideo(id) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VIDEOS, 'readwrite');
    const req = tx.objectStore(STORE_VIDEOS).delete(String(id));
    let settled = false;
    const finish = (error = null, value = true) => {
      if (settled) return;
      settled = true;
      error ? reject(error) : resolve(value);
    };
    tx.oncomplete = () => finish(null, true);
    tx.onerror = () => finish(tx.error || new Error('deleteVideo failed'));
    tx.onabort = () => finish(tx.error || new Error('deleteVideo aborted'));
    if (req) req.onerror = () => finish(req.error || new Error('deleteVideo failed'));
  }));
}

async function trimVideos(max = 5) {
  const all = await listVideos();
  if (all.length <= max) return all;
  all.sort((a, b) => (a.date || 0) - (b.date || 0));
  const toDelete = all.slice(0, all.length - max);
  for (const v of toDelete) {
    try { await deleteVideo(v.id); } catch { /* ignore */ }
  }
  return listVideos();
}

async function getVideoStorageUsage() {
  const videos = await listVideos();
  const bytes = videos.reduce((sum, item) => sum + (item.blob?.size || 0), 0);
  return { count: videos.length, bytes };
}

async function requestPersistentStorage() {
  if (!navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

async function getStorageEstimate() {
  if (!navigator.storage?.estimate) return null;
  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return { usage, quota };
  } catch {
    return null;
  }
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 octet';
  const units = ['octets', 'Ko', 'Mo', 'Go'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

async function exportStatsPayload() {
  return {
    format: 'ori-challenge-stats',
    version: 1,
    exportedAt: new Date().toISOString(),
    // P2 : getHistory est synchrone, pas d'await inutile
    history: getHistory()
  };
}

const SESSION_FIELDS = new Set([
  'id', 'mode', 'score', 'pointsFun', 'cadence', 'regularity',
  'count', 'peak', 'shared', 'corrected', 'challengesWon',
  'duration', 'date', 'recordBreak', 'tempo', 'speed', 'metric', 'metricKey'
]);

/* Compteur monotone : garantit l'unicité des ids générés même quand deux
   imports tombent dans la même milliseconde (sinon put() écrase au lieu
   d'ajouter — collision observée en merge). */
let _importSeq = 0;

function normalizeImportedSession(s, index) {
  const mode = String(s.mode || '');
  const score = Number(s.score);
  const session = {
    id: String(s.id || `import-${Date.now()}-${_importSeq++}-${index}`),
    mode,
    score: Number.isFinite(score) ? score : 0,
    pointsFun: Number(s.pointsFun) || 0,
    cadence: Number(s.cadence) || 0,
    regularity: Number(s.regularity) || 0,
    count: Number(s.count) || 0,
    peak: Number(s.peak) || 0,
    shared: s.shared === true,
    corrected: s.corrected === true,
    challengesWon: Math.max(0, Math.floor(Number(s.challengesWon) || 0)),
    duration: Number(s.duration) || 0,
    date: (s.date && !isNaN(new Date(s.date).getTime())) ? s.date : new Date().toISOString(),
    recordBreak: s.recordBreak === true,
    tempo: typeof s.tempo === 'string' ? s.tempo : undefined,
    speed: typeof s.speed === 'string' ? s.speed : undefined,
    metric: typeof s.metric === 'string' ? s.metric : undefined
  };
  session.metricKey = metricKeyOf(session);
  for (const k of Object.keys(session)) {
    if (!SESSION_FIELDS.has(k)) delete session[k];
  }
  return session;
}

async function importStatsPayload(payload, { merge = false } = {}) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.history)) {
    throw new Error('Fichier de statistiques invalide.');
  }
  if (payload.history.length > 200) throw new Error('Le fichier contient trop de sessions (maximum 200).');
  const valid = payload.history.every((s) => s && typeof s === 'object'
    && typeof s.mode === 'string' && ['challenge', 'fun', 'rythme'].includes(s.mode)
    && Number.isFinite(Number(s.score)));
  if (!valid) throw new Error('Certaines sessions importées sont incomplètes.');
  const imported = payload.history.map((s, i) => normalizeImportedSession(s, i));
  if (merge) {
    const existing = await getHistory();
    const total = existing.concat(imported).slice(-200);
    for (const s of total) await saveSession(s);
    return true;
  }
  const replaced = (await getHistory()).length;
  await clearHistory();
  for (const s of imported.slice(-200)) await saveSession(s);
  return { ok: true, replaced };
}

function clearVideos() {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VIDEOS, 'readwrite');
    let settled = false;
    const finish = (error = null) => {
      if (settled) return;
      settled = true;
      error ? reject(error) : resolve(true);
    };
    tx.objectStore(STORE_VIDEOS).clear();
    tx.oncomplete = () => finish();
    tx.onerror = () => finish(tx.error || new Error('clearVideos failed'));
    tx.onabort = () => finish(tx.error || new Error('clearVideos aborted'));
  }));
}

function clearCameraPreferences() {
  remove(KEYS.cameraPreference);
  remove(KEYS.cameraIntroSeen);
}

async function purgeAllData() {
  let videosCleared = true;
  try {
    await clearVideos();
  } catch {
    videosCleared = false;
  }
  let historyCleared = true;
  try {
    // P1-6 : ne pas passer par clearHistory() best-effort — on veut SAVOIR si
    // l'IDB n'a pas été vidée (sinon l'UI paraît vide mais les sessions restent
    // physiquement dans IndexedDB).
    remove(KEYS.history);
    await _mirrorHistoryToDB();
  } catch {
    historyCleared = false;
  }
  remove(KEYS.calibration);
  remove(KEYS.calibrations);
  remove(KEYS.settings);
  remove(KEYS.onboarding);
  remove(KEYS.name);
  remove(KEYS.funTotal);
  clearCameraPreferences();
  const ok = videosCleared && historyCleared;
  return { ok, videosCleared, historyCleared };
}

export {
  KEYS, get, set, remove,
  getHistory, getHistorySync, saveSession, deleteSession, updateSession, clearHistory, trimHistory,
  metricKeyOf, defaultMetricKey, getRecord,
  getCalibration, saveCalibration, getCalibrationForCamera, clearCalibration,
  getSettings, saveSettings,
  isOnboardingDone, markOnboardingDone,
  getName, setName,
  saveVideo, listVideos, deleteVideo, trimVideos, clearVideos, getVideoStorageUsage,
  requestPersistentStorage, getStorageEstimate, formatBytes,
  exportStatsPayload, importStatsPayload,
  purgeAllData, clearCameraPreferences
};

/** Reset du cache DB — utilisé par les tests pour isoler chaque scénario. */
export function _resetDBForTests() {
  _dbPromise = null;
  _migrationDone = false;
}

export { openDB };