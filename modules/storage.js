/* ============================================================
   ORI-CHALLENGE — STORAGE (v3.1 : persistance non régressive)
   Source : ROADMAP (module storage.js), PLAN-REFONTE §6.4/§6.2
   localStorage = source de lecture SYNCHRONE (historique, réglages,
   progression) ; IndexedDB = miroir durable de l'historique (fusion
   par id, jamais de clear() aveugle) + vidéos.
   Audit 2026-10-29 (lot E) : progression persistée (records, XP,
   sessions, meilleure série, succès), validation de forme à la
   relecture, réglages stockés en écarts aux défauts, import borné et
   validé avant remplacement, vidéos bornées dès l'écriture.
   ============================================================ */

import { normalizeCalibration } from './calibration.js';

/* ---------- localStorage ---------- */

const KEYS = {
  history: 'faarapu-history',        // historique des sessions (source synchrone)
  calibration: 'faarapu-calibration', // dernière calibration (schéma v2)
  calibrations: 'faarapu-calibrations', // calibrations indexées par caméra réelle
  settings: 'ori-settings',           // réglages : UNIQUEMENT les écarts aux défauts
  onboarding: 'ori-onboarding',       // onboardingDone
  name: 'ori-name',                   // surnom du danseur (≤ 24 caractères)
  cameraPreference: 'ori-camera-preference',
  cameraIntroSeen: 'ori-camera-intro-seen',
  // P1-5 : cumul Fun stocké hors KEYS → purgeAllData le laissait survivre.
  // Centralisé ici pour que toute purge l'atteigne (même clé lue par fun.js).
  funTotal: 'fun_total_points',
  // DAT-02/03 : progression cumulative non régressive (records par metricKey,
  // XP, total de sessions, meilleure série, succès débloqués).
  progress: 'faarapu-progress'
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

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** Vrai pour les erreurs « stockage plein » des différents moteurs. */
function isQuotaError(error) {
  if (!error) return false;
  return error.name === 'QuotaExceededError'
    || error.name === 'NS_ERROR_DOM_QUOTA_REACHED'
    || error.code === 22 || error.code === 1014;
}

function emitDocumentEvent(type, detail) {
  if (typeof document === 'undefined' || typeof document.dispatchEvent !== 'function') return;
  try { document.dispatchEvent(new CustomEvent(type, { detail })); } catch { /* DOM facultatif */ }
}

/* ---------- IndexedDB (historique + vidéos) ---------- */

const DB_NAME = 'ori-challenge-db';
const DB_VERSION = 2; // TÂCHE 1 : bump pour créer le store `history` (inchangé)
const STORE_VIDEOS = 'videos';
const STORE_HISTORY = 'history';
const DB_OPEN_TIMEOUT_MS = 5000;
const MAX_HISTORY = 200;
const MAX_VIDEOS = 5;

let _dbPromise = null;

function _hasValidId(s) {
  if (!isPlainObject(s)) return false;
  if (typeof s.id === 'string') return s.id.length > 0;
  return typeof s.id === 'number' && Number.isFinite(s.id);
}

function openDB() {
  if (_dbPromise) return _dbPromise;
  const promise = new Promise((resolve, reject) => {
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
    }, DB_OPEN_TIMEOUT_MS);
    const fail = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(error || new Error('IndexedDB indisponible'));
    };
    req.onupgradeneeded = (event) => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_VIDEOS)) {
        const videoStore = db.createObjectStore(STORE_VIDEOS, { keyPath: 'id' });
        videoStore.createIndex('date', 'date', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        const historyStore = db.createObjectStore(STORE_HISTORY, { keyPath: 'id' });
        historyStore.createIndex('date', 'date', { unique: false });
        historyStore.createIndex('mode', 'mode', { unique: false });
      }
      // Migration v1 → v2 : copie de l'historique localStorage. DAT-20 : la
      // lecture localStorage elle-même est dans le try (elle peut lever :
      // stockage désactivé, SecurityError) — l'ouverture ne doit pas avorter.
      if (event.oldVersion < 2) {
        try {
          const legacyHistory = localStorage.getItem(KEYS.history);
          const sessions = legacyHistory ? JSON.parse(legacyHistory) : [];
          if (Array.isArray(sessions) && sessions.length > 0) {
            const store = req.transaction.objectStore(STORE_HISTORY);
            sessions.filter(_hasValidId).forEach((s) => store.put(s));
          }
        } catch { /* données héritées illisibles : ignorées */ }
      }
    };
    req.onsuccess = () => {
      if (settled) { try { req.result?.close?.(); } catch { /* ignore */ } return; }
      settled = true;
      clearTimeout(timeout);
      const db = req.result;
      // DAT-07 : une connexion fermée (montée de version d'un autre onglet,
      // fermeture par le navigateur) ne doit pas rester en cache.
      const forget = () => { if (_dbPromise === promise) _dbPromise = null; };
      try {
        db.onversionchange = () => { forget(); try { db.close(); } catch { /* ignore */ } };
        db.onclose = forget;
      } catch { /* ignore */ }
      resolve(db);
    };
    req.onerror = () => fail(req.error);
    req.onblocked = () => fail(new Error('Le stockage est bloqué par un autre onglet'));
  }).catch((error) => {
    // P1-7 : une ouverture rejetée ne doit pas empoisonner toute la session.
    if (_dbPromise === promise) _dbPromise = null;
    throw error;
  });
  _dbPromise = promise;
  return promise;
}

/** Promesse de fin de transaction (complete / error / abort). */
function _txDone(tx, label) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error(`${label} échoué`));
    tx.onabort = () => reject(tx.error || new Error(`${label} annulé`));
  });
}

function _req(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Exécute `body(store)` dans une transaction. DAT-06 : toute exception du
 * corps (put d'une valeur non clonable, clé invalide…) avorte explicitement
 * la transaction — jamais de promesse pendante ni d'écriture partielle.
 */
async function _runTx(storeName, mode, body) {
  const db = await openDB();
  const tx = db.transaction(storeName, mode);
  const done = _txDone(tx, storeName);
  let value;
  try {
    value = await body(tx.objectStore(storeName));
  } catch (error) {
    try { tx.abort(); } catch { /* déjà terminée */ }
    done.catch(() => { /* l'erreur d'origine est remontée */ });
    throw error;
  }
  await done;
  return value;
}

/** Supprime les entrées les plus anciennes (index `date`) au-delà de `max`. */
async function _trimStore(store, max) {
  const n = await _req(store.count());
  if (n <= max) return 0;
  const keys = await _req(store.index('date').getAllKeys());
  const toDelete = keys.slice(0, Math.max(0, n - max));
  toDelete.forEach((k) => store.delete(k));
  return toDelete.length;
}

/**
 * Miroir IDB de l'historique par FUSION (DAT-06) : put par id, suppressions
 * explicites uniquement, `clearAll` réservé aux purges demandées. Le store
 * est borné comme le localStorage (DAT-19).
 */
function _idbWriteHistory(sessions = [], { deleteIds = [], clearAll = false } = {}) {
  const valid = sessions.filter(_hasValidId);
  return _runTx(STORE_HISTORY, 'readwrite', async (store) => {
    if (clearAll) store.clear();
    for (const id of deleteIds) {
      store.delete(String(id));
      const asNumber = Number(id);
      if (Number.isFinite(asNumber) && String(asNumber) === String(id)) store.delete(asNumber);
    }
    for (const s of valid) store.put(s);
    if (!clearAll || valid.length) await _trimStore(store, MAX_HISTORY);
  });
}

/* ---------- Historique : lecture/écriture localStorage ---------- */

function _byDate(a, b) {
  return String(a.date || '').localeCompare(String(b.date || ''));
}

/** DAT-08 : lecture validée (tableau d'objets uniquement). */
function _readLSHistory() {
  try {
    const raw = localStorage.getItem(KEYS.history);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter(isPlainObject) : [];
  } catch { return []; }
}

/** Écrit l'historique ; renvoie { ok, quota } sans émettre d'événement. */
function _writeLSHistory(list) {
  try {
    localStorage.setItem(KEYS.history, JSON.stringify(list));
    return { ok: true, quota: false };
  } catch (error) {
    console.warn('[storage] écriture de l\'historique échouée', error);
    return { ok: false, quota: isQuotaError(error) };
  }
}

/**
 * Historique complet (≤ 200 sessions), tri chronologique croissant. Lecture
 * SYNCHRONE : les records (§9.1), stats et écrans en dépendent à chaud.
 */
function getHistory() {
  const list = _readLSHistory();
  list.sort(_byDate);
  return list;
}

/** Alias sémantique pour stats.js (même source synchrone). */
function getHistorySync() {
  return getHistory();
}

/* ---------- Progression persistée (DAT-02 / DAT-03) ---------- */

const PROGRESS_VERSION = 1;
const METRIC_KEY_RE = /^[a-z]+:[A-Za-z0-9:._-]{1,80}$/;
const ACHIEVEMENT_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const MAX_ACHIEVEMENT_IDS = 64;

function _emptyProgress() {
  return { version: PROGRESS_VERSION, records: {}, xp: 0, totalSessions: 0, bestStreak: 0, achievements: [] };
}

function _nonNegative(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Valide une progression lue (stockage ou import). null si inexploitable. */
function _sanitizeProgress(raw) {
  if (!isPlainObject(raw)) return null;
  const p = _emptyProgress();
  if (isPlainObject(raw.records)) {
    for (const [k, v] of Object.entries(raw.records)) {
      const n = Number(v);
      if (METRIC_KEY_RE.test(k) && Number.isFinite(n) && n > 0) p.records[k] = Math.min(n, IMPORT_LIMITS.score);
    }
  }
  p.xp = _nonNegative(raw.xp);
  p.totalSessions = Math.floor(_nonNegative(raw.totalSessions));
  p.bestStreak = Math.floor(_nonNegative(raw.bestStreak));
  if (Array.isArray(raw.achievements)) {
    p.achievements = [...new Set(raw.achievements.filter((id) => typeof id === 'string' && ACHIEVEMENT_ID_RE.test(id)))]
      .slice(0, MAX_ACHIEVEMENT_IDS);
  }
  return p;
}

/** XP d'une session : 50 de base + score (points Fun / 2 en Fun). */
function sessionXP(s) {
  const pts = s?.mode === 'fun' ? Math.round((Number(s.pointsFun) || 0) / 2) : (Number(s?.score) || 0);
  return 50 + pts;
}

function _sessionKeys(s) {
  const derived = metricKeyOf(s);
  return s.metricKey && s.metricKey !== derived ? [s.metricKey, derived] : [derived];
}

function _addSessionToProgress(p, s) {
  const score = Number(s.score);
  if (Number.isFinite(score) && score > 0) {
    for (const key of _sessionKeys(s)) {
      if (METRIC_KEY_RE.test(key)) p.records[key] = Math.max(p.records[key] || 0, score);
    }
  }
  p.xp += sessionXP(s);
  p.totalSessions += 1;
  return p;
}

function _progressFromHistory(list) {
  const p = _emptyProgress();
  for (const s of list) _addSessionToProgress(p, s);
  return p;
}

function _mergeProgressObjects(...items) {
  const out = _emptyProgress();
  for (const p of items) {
    if (!p) continue;
    for (const [k, v] of Object.entries(p.records || {})) out.records[k] = Math.max(out.records[k] || 0, v);
    out.xp = Math.max(out.xp, p.xp || 0);
    out.totalSessions = Math.max(out.totalSessions, p.totalSessions || 0);
    out.bestStreak = Math.max(out.bestStreak, p.bestStreak || 0);
    out.achievements = [...new Set([...out.achievements, ...(p.achievements || [])])].slice(0, MAX_ACHIEVEMENT_IDS);
  }
  return out;
}

function _isEmptyProgress(p) {
  return !p.totalSessions && !p.xp && !p.bestStreak && !p.achievements.length && !Object.keys(p.records).length;
}

/**
 * Progression persistée ; migration unique depuis l'historique fourni (ou
 * l'historique courant) quand la clé n'existe pas encore.
 */
function _loadProgress(historyForMigration = null) {
  const stored = _sanitizeProgress(get(KEYS.progress, null));
  if (stored) return stored;
  const migrated = _progressFromHistory(historyForMigration || _readLSHistory());
  if (!_isEmptyProgress(migrated)) set(KEYS.progress, migrated);
  return migrated;
}

/** Lecture publique : max(persisté, recalculé depuis l'historique courant). */
function getProgress() {
  const history = _readLSHistory();
  const stored = _loadProgress(history);
  const merged = _mergeProgressObjects(stored, _progressFromHistory(history));
  if (!_isEmptyProgress(merged) && JSON.stringify(merged) !== JSON.stringify(stored)) set(KEYS.progress, merged);
  return merged;
}

/**
 * Fusionne (au max / par union) un patch de progression — utilisé par stats.js
 * pour la meilleure série et les succès débloqués. Jamais de régression.
 */
function mergeProgress(patch) {
  const current = getProgress();
  const merged = _mergeProgressObjects(current, _sanitizeProgress(patch));
  if (JSON.stringify(merged) !== JSON.stringify(current)) set(KEYS.progress, merged);
  return merged;
}

/* ---------- Sessions ---------- */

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
  const previous = _readLSHistory();
  const isNew = !previous.some((s) => String(s.id) === String(record.id));
  // Progression chargée AVANT l'ajout : une migration éventuelle ne compte
  // pas la nouvelle session deux fois.
  const progress = isNew ? _loadProgress(previous) : null;
  const list = previous.filter((s) => String(s.id) !== String(record.id));
  list.push(record);
  list.sort(_byDate);
  if (list.length > MAX_HISTORY) list.splice(0, list.length - MAX_HISTORY);
  const ls = _writeLSHistory(list);
  let progressCounted = false;
  if (ls.ok && progress) {
    set(KEYS.progress, _addSessionToProgress(progress, record));
    progressCounted = true;
  }
  // I7 : localStorage plein → alerte dédiée (la lecture synchrone ne verra pas
  // la session). Un échec du SEUL miroir IndexedDB ne déclenche plus d'alerte.
  if (!ls.ok && ls.quota) emitDocumentEvent('ori-storage-error', { kind: 'history-quota' });
  let idbOk = true;
  try {
    await _idbWriteHistory([record]);
  } catch (e) {
    idbOk = false;
    console.warn('[storage] miroir IDB de saveSession échoué', e);
  }
  if (!ls.ok && idbOk && progress && !progressCounted) {
    set(KEYS.progress, _addSessionToProgress(progress, record));
  }
  if (!ls.ok && !ls.quota && !idbOk) emitDocumentEvent('ori-storage-error', { kind: 'history' });
  return record;
}

/**
 * Synchronisation au démarrage (DAT-19, une fois par page) : fusionne
 * l'historique localStorage dans IndexedDB (put par id, non destructif) ;
 * si le localStorage est vide (quota dépassé puis rechargement, nettoyage
 * navigateur), le réhydrate depuis IndexedDB.
 */
let _migrationDone = false;
let _migrationPromise = null;
function ensureMigration() {
  if (_migrationDone) return Promise.resolve();
  if (_migrationPromise) return _migrationPromise;
  const lsAtStart = _readLSHistory();
  _migrationPromise = (async () => {
    try {
      if (lsAtStart.length > 0) await _idbWriteHistory(lsAtStart);
      else await _rehydrateHistoryFromDB();
      _migrationDone = true;
    } catch { /* IDB indisponible : le localStorage seul continue d'assurer le service */ }
    finally { _migrationPromise = null; }
  })();
  return _migrationPromise;
}

async function _rehydrateHistoryFromDB() {
  if (_readLSHistory().length > 0) return;
  const sessions = await _runTx(STORE_HISTORY, 'readonly', (store) => _req(store.getAll()));
  // Une session a pu être écrite pendant l'attente : ne jamais l'écraser.
  if (_readLSHistory().length > 0) return;
  const valid = (Array.isArray(sessions) ? sessions : []).filter(_hasValidId).sort(_byDate).slice(-MAX_HISTORY);
  if (valid.length > 0) _writeLSHistory(valid); // quota toujours plein : l'IDB reste la copie durable
}

async function trimHistory(max = MAX_HISTORY) {
  try {
    const sorted = getHistory();
    if (sorted.length > max) _writeLSHistory(sorted.slice(sorted.length - max));
    await _runTx(STORE_HISTORY, 'readwrite', (store) => _trimStore(store, max));
  } catch { /* ignore trim errors */ }
}

function _idbAvailable() {
  return typeof indexedDB !== 'undefined';
}

function deleteSession(id) {
  const key = String(id);
  _writeLSHistory(_readLSHistory().filter((s) => String(s.id) !== key));
  return _idbWriteHistory([], { deleteIds: [id] }).catch(() => { /* miroir best-effort */ });
}

/**
 * « Vider l'historique » : purge réelle de l'historique ET de la progression
 * persistée (action explicite de l'utilisateur, pas une éviction).
 * Résout { ok } : ok=false si le miroir IndexedDB n'a pas pu être vidé.
 */
function clearHistory() {
  remove(KEYS.history);
  remove(KEYS.progress);
  return _idbWriteHistory([], { clearAll: true })
    .then(() => ({ ok: true }), () => ({ ok: !_idbAvailable() }));
}

/** Patch une session existante (ex. shared: true après un partage réussi). */
async function updateSession(id, patch) {
  const key = String(id);
  const list = _readLSHistory();
  const idx = list.findIndex((s) => String(s.id) === key);
  if (idx === -1) return;
  list[idx] = { ...list[idx], ...patch };
  _writeLSHistory(list);
  await _idbWriteHistory([list[idx]]).catch(() => { /* miroir best-effort */ });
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

/** Record = max(record persisté, record recalculé depuis l'historique). */
function getRecord(mode, key) {
  const h = getHistory();
  const filtered = h.filter((s) => s.mode === mode && (!key || s.metricKey === key || metricKeyOf(s) === key));
  const recomputed = filtered.reduce((max, s) => (typeof s.score === 'number' && s.score > max ? s.score : max), 0);
  const records = _loadProgress(h).records;
  let persisted = 0;
  if (key) {
    if (key.startsWith(`${mode}:`)) persisted = records[key] || 0;
  } else {
    for (const [k, v] of Object.entries(records)) if (k.startsWith(`${mode}:`) && v > persisted) persisted = v;
  }
  return Math.max(recomputed, persisted);
}

/* ---------- Calibration (CAM-12 part E : schéma v2 normalisé) ---------- */
/* NB : on utilise normalizeCalibration (pure). readCalibration/writeCalibration
   de calibration.js appellent eux-mêmes getCalibration/saveCalibration : les
   appeler d'ici provoquerait une récursion infinie. */

function _getCalibrationMap() {
  const map = get(KEYS.calibrations, {});
  return isPlainObject(map) ? map : {};
}

function getCalibration() {
  return normalizeCalibration(get(KEYS.calibration, null));
}

function saveCalibration(cal) {
  const value = normalizeCalibration(isPlainObject(cal) ? { ...cal, timestamp: Date.now() } : null);
  if (!value) return false;
  const primaryOk = set(KEYS.calibration, value);
  const cameraId = value.deviceId || value.cameraKey;
  if (!cameraId) return primaryOk;
  const map = _getCalibrationMap();
  map[cameraId] = value;
  return set(KEYS.calibrations, map) && primaryOk;
}

function getCalibrationForCamera(camera = {}) {
  if (!camera?.deviceId) return getCalibration();
  const map = _getCalibrationMap();
  const exact = map[camera.deviceId] || (camera.cameraKey ? map[camera.cameraKey] : null);
  if (exact) return normalizeCalibration(exact);
  if (Object.keys(map).length) return null;
  return getCalibration();
}

function clearCalibration() {
  remove(KEYS.calibration);
  remove(KEYS.calibrations);
}

/* ---------- Settings (DAT-10 : écarts aux défauts uniquement) ---------- */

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
  poseModel: 'lite',
  // Lus par settings.js / main.js / ghost.js (`!== false`) : déclarés ici
  // pour ne pas être purgés comme clés inconnues.
  darkMode: true,
  ghostMode: true
};

// Valeurs admises pour poseModel — toute autre valeur retombe sur 'lite'.
const KNOWN_POSE_MODELS = ['lite', 'full'];
const KNOWN_PALETTES = ['hibiscus', 'moana', 'afi', 'fetia'];
const MAGIC_PACK_RE = /^[a-z0-9_-]{1,32}$/i;
const VOLUME_KEYS = ['musicVolume', 'effectsVolume'];

/** Réglages complets validés (types, bornes, énumérations) ; clés inconnues ignorées. */
function _sanitizeSettings(raw) {
  const src = isPlainObject(raw) ? raw : {};
  const out = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (!(key in src)) continue;
    const v = src[key];
    const def = DEFAULT_SETTINGS[key];
    if (typeof def === 'boolean') {
      if (typeof v === 'boolean') out[key] = v;
    } else if (VOLUME_KEYS.includes(key)) {
      const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
      if (Number.isFinite(n)) out[key] = Math.max(0, Math.min(1, n));
    } else if (key === 'palette') {
      if (KNOWN_PALETTES.includes(v)) out[key] = v;
    } else if (key === 'poseModel') {
      if (KNOWN_POSE_MODELS.includes(v)) out[key] = v;
    } else if (key === 'magicPack') {
      if (typeof v === 'string' && MAGIC_PACK_RE.test(v)) out[key] = v;
    }
  }
  return out;
}

function _settingsDiff(full) {
  const diff = {};
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (full[key] !== DEFAULT_SETTINGS[key]) diff[key] = full[key];
  }
  return diff;
}

function getSettings() {
  return _sanitizeSettings(get(KEYS.settings, {}));
}

/** Persiste les écarts aux défauts ; renvoie { ok, settings } (échec propagé). */
function trySaveSettings(patch) {
  const merged = _sanitizeSettings({ ...getSettings(), ...(isPlainObject(patch) ? patch : {}) });
  const diff = _settingsDiff(merged);
  let ok = true;
  if (Object.keys(diff).length) ok = set(KEYS.settings, diff);
  else remove(KEYS.settings);
  return { ok, settings: merged };
}

/** Compatibilité : renvoie les réglages fusionnés (voir trySaveSettings pour l'échec). */
function saveSettings(patch) {
  return trySaveSettings(patch).settings;
}

/* ---------- Onboarding ---------- */

function isOnboardingDone() {
  return get(KEYS.onboarding, false) === true;
}

function markOnboardingDone() {
  return set(KEYS.onboarding, true);
}

/* ---------- Nom du danseur (DAT-23 : ≤ 24 caractères) ---------- */

const NAME_MAX_LENGTH = 24;
const DEFAULT_NAME = 'Danseur';

function _cleanName(value) {
  if (typeof value !== 'string') return '';
  // Découpe par points de code : jamais d'emoji coupé en deux.
  return Array.from(value.trim()).slice(0, NAME_MAX_LENGTH).join('').trim();
}

function getName() {
  return _cleanName(get(KEYS.name, '')) || DEFAULT_NAME;
}

function setName(name) {
  const clean = _cleanName(name);
  if (!clean) return false;
  return set(KEYS.name, clean);
}

/* ---------- Vidéos IndexedDB (DAT-14) ---------- */

function _putVideo(id, blob, meta) {
  return _runTx(STORE_VIDEOS, 'readwrite', (store) => {
    store.put({ id, blob, date: Date.now(), meta });
  });
}

function _countVideos() {
  return _runTx(STORE_VIDEOS, 'readonly', (store) => _req(store.count()));
}

/**
 * Enregistre une vidéo en respectant la borne MAX_VIDEOS dès l'écriture ;
 * en cas de quota, libère les plus anciennes puis réessaie une fois.
 */
async function saveVideo(id, blob, meta = {}) {
  if ((await _countVideos()) >= MAX_VIDEOS) await trimVideos(MAX_VIDEOS - 1);
  try {
    await _putVideo(id, blob, meta);
  } catch (error) {
    if (!isQuotaError(error)) throw error;
    const n = await _countVideos();
    await trimVideos(Math.floor(n / 2));
    await _putVideo(id, blob, meta);
  }
  return true;
}

/** Liste complète (avec blobs) — pour l'affichage de l'historique uniquement. */
function listVideos() {
  return _runTx(STORE_VIDEOS, 'readonly', (store) => _req(store.getAll()))
    .then((all) => all || []);
}

function deleteVideo(id) {
  return _runTx(STORE_VIDEOS, 'readwrite', (store) => { store.delete(String(id)); })
    .then(() => true);
}

/** Garde les `max` vidéos les plus récentes (index date, sans charger les blobs). Renvoie le nombre supprimé. */
async function trimVideos(max = MAX_VIDEOS) {
  return _runTx(STORE_VIDEOS, 'readwrite', (store) => _trimStore(store, Math.max(0, max)));
}

/** Nombre et taille des vidéos via un curseur (pas de getAll()). */
function getVideoStorageUsage() {
  return _runTx(STORE_VIDEOS, 'readonly', (store) => new Promise((resolve, reject) => {
    let count = 0;
    let bytes = 0;
    const cursorReq = store.openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) { resolve({ count, bytes }); return; }
      count++;
      bytes += Number(cursor.value?.blob?.size) || 0;
      cursor.continue();
    };
    cursorReq.onerror = () => reject(cursorReq.error);
  }));
}

/**
 * DAT-22 : demande de stockage persistant idempotente (une seule demande par
 * page) ; `persisted()` est consulté d'abord pour ne pas redemander.
 */
let _persistPromise = null;
function requestPersistentStorage() {
  if (_persistPromise) return _persistPromise;
  _persistPromise = (async () => {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!storage?.persist) return false;
    try {
      if (typeof storage.persisted === 'function' && await storage.persisted()) return true;
    } catch { /* on tente persist() */ }
    try {
      return (await storage.persist()) === true;
    } catch {
      return false;
    }
  })();
  return _persistPromise;
}

async function getStorageEstimate() {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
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

/* ---------- Export / import (DAT-11 / DAT-12 / SEC-10) ---------- */

const EXPORT_FORMAT = 'ori-challenge-stats';
const EXPORT_VERSION = 2;
const SUPPORTED_IMPORT_VERSIONS = [1, 2];
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const IMPORT_FUTURE_TOLERANCE_MS = 86400000;
const IMPORT_LIMITS = {
  score: 100000,
  pointsFun: 100000,
  count: 100000,
  cadence: 20,
  peak: 20,
  duration: 600000,
  challengesWon: 1000,
  funTotal: 10000000,
  idLength: 64,
  tagLength: 24
};
const VALID_MODES = ['challenge', 'fun', 'rythme'];

function _readFunTotal() {
  const n = Number(get(KEYS.funTotal, 0));
  return Number.isFinite(n) && n > 0 ? Math.min(n, IMPORT_LIMITS.funTotal) : 0;
}

async function exportStatsPayload() {
  const calibrations = {};
  for (const [k, v] of Object.entries(_getCalibrationMap())) {
    const norm = normalizeCalibration(v);
    if (norm) calibrations[k] = norm;
  }
  const storedName = _cleanName(get(KEYS.name, ''));
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    history: getHistory(),
    settings: _settingsDiff(getSettings()),
    calibration: getCalibration(),
    calibrations,
    name: storedName || null,
    funTotal: _readFunTotal(),
    progress: getProgress()
  };
}

/** Lit le texte d'un fichier d'import : taille bornée, JSON valide. */
function parseStatsFile(text) {
  if (typeof text !== 'string') throw new Error('Fichier illisible.');
  if (text.length > MAX_IMPORT_BYTES) throw new Error('Fichier trop volumineux (2 Mo maximum).');
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Fichier illisible : ce n\'est pas un JSON valide.');
  }
}

/** Lit un File d'import : taille contrôlée AVANT lecture, puis parseStatsFile. */
async function readStatsFile(file) {
  if (!file || typeof file.text !== 'function') throw new Error('Fichier illisible.');
  if (Number(file.size) > MAX_IMPORT_BYTES) throw new Error('Fichier trop volumineux (2 Mo maximum).');
  return parseStatsFile(await file.text());
}

const SESSION_FIELDS = new Set([
  'id', 'mode', 'score', 'pointsFun', 'cadence', 'regularity',
  'count', 'peak', 'shared', 'corrected', 'challengesWon',
  'duration', 'date', 'recordBreak', 'tempo', 'speed', 'metric', 'metricKey'
]);

/* Compteur monotone : garantit l'unicité des ids générés même quand deux
   imports tombent dans la même milliseconde. */
let _importSeq = 0;

function _bounded(v, max) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0;
}

function _cut(v, max) {
  return typeof v === 'string' ? Array.from(v).slice(0, max).join('') : undefined;
}

/** Date importée → ISO ; null si invalide ou dans le futur. */
function _importDate(v) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const t = new Date(v).getTime();
  if (!Number.isFinite(t) || t > Date.now() + IMPORT_FUTURE_TOLERANCE_MS) return null;
  return new Date(t).toISOString();
}

function normalizeImportedSession(s, index) {
  const rawId = s.id === undefined || s.id === null ? '' : String(s.id);
  const session = {
    id: _cut(rawId, IMPORT_LIMITS.idLength) || `import-${Date.now()}-${_importSeq++}-${index}`,
    mode: s.mode,
    score: _bounded(s.score, IMPORT_LIMITS.score),
    pointsFun: _bounded(s.pointsFun, IMPORT_LIMITS.pointsFun),
    cadence: _bounded(s.cadence, IMPORT_LIMITS.cadence),
    regularity: _bounded(s.regularity, 1),
    count: Math.floor(_bounded(s.count, IMPORT_LIMITS.count)),
    peak: _bounded(s.peak, IMPORT_LIMITS.peak),
    shared: s.shared === true,
    corrected: s.corrected === true,
    challengesWon: Math.floor(_bounded(s.challengesWon, IMPORT_LIMITS.challengesWon)),
    duration: _bounded(s.duration, IMPORT_LIMITS.duration),
    date: _importDate(s.date),
    recordBreak: s.recordBreak === true,
    tempo: _cut(s.tempo, IMPORT_LIMITS.tagLength),
    speed: _cut(s.speed, IMPORT_LIMITS.tagLength),
    metric: _cut(s.metric, IMPORT_LIMITS.tagLength)
  };
  session.metricKey = metricKeyOf(session);
  for (const k of Object.keys(session)) {
    if (!SESSION_FIELDS.has(k)) delete session[k];
  }
  return session;
}

function _isImportableSession(s) {
  return isPlainObject(s)
    && VALID_MODES.includes(s.mode)
    && Number.isFinite(Number(s.score))
    && _importDate(s.date) !== null;
}

/**
 * Import d'un export. Toute la liste est construite et validée AVANT de
 * toucher au stockage ; un échec d'écriture lève une erreur explicite sans
 * rien avoir effacé. Résout { ok, merged, replaced, imported }.
 */
async function importStatsPayload(payload, { merge = false } = {}) {
  if (!isPlainObject(payload)) throw new Error('Fichier de statistiques invalide.');
  if (payload.format !== EXPORT_FORMAT) throw new Error('Ce fichier n\'est pas un export Ori Challenge.');
  if (!SUPPORTED_IMPORT_VERSIONS.includes(payload.version)) throw new Error('Version de fichier non prise en charge.');
  if (!Array.isArray(payload.history)) throw new Error('Fichier de statistiques invalide.');
  if (payload.history.length > MAX_HISTORY) throw new Error(`Le fichier contient trop de sessions (maximum ${MAX_HISTORY}).`);
  if (!payload.history.every(_isImportableSession)) throw new Error('Certaines sessions importées sont incomplètes.');
  const imported = payload.history.map((s, i) => normalizeImportedSession(s, i));

  const existing = getHistory();
  const progressBefore = getProgress();
  let list;
  let additions;
  if (merge) {
    const ids = new Set(existing.map((s) => String(s.id)));
    additions = [];
    for (const s of imported) {
      if (ids.has(String(s.id))) continue;
      ids.add(String(s.id));
      additions.push(s);
    }
    list = existing.concat(additions);
  } else {
    const seen = new Set();
    list = imported.filter((s) => (seen.has(String(s.id)) ? false : seen.add(String(s.id))));
    additions = list;
  }
  list.sort(_byDate);
  if (list.length > MAX_HISTORY) list.splice(0, list.length - MAX_HISTORY);

  const ls = _writeLSHistory(list);
  if (!ls.ok) {
    throw new Error(ls.quota
      ? 'Stockage plein : import impossible. Libère de l\'espace (vidéos) puis réessaie.'
      : 'Stockage local indisponible : import impossible.');
  }
  try {
    await (merge ? _idbWriteHistory(additions) : _idbWriteHistory(list, { clearAll: true }));
  } catch (e) {
    console.warn('[storage] miroir IDB de l\'import échoué', e);
  }

  // Progression : jamais de régression, fusion au max avec le fichier validé.
  const progress = _mergeProgressObjects(progressBefore, _progressFromHistory(list), _sanitizeProgress(payload.progress));
  set(KEYS.progress, progress);

  const fileFunTotal = _bounded(payload.funTotal, IMPORT_LIMITS.funTotal);
  if (fileFunTotal > _readFunTotal()) {
    set(KEYS.funTotal, fileFunTotal);
    emitDocumentEvent('ori-data-changed', { key: KEYS.funTotal, source: 'import' });
  }

  if (!merge) {
    if (typeof payload.name === 'string') setName(payload.name);
    if (isPlainObject(payload.settings)) {
      const diff = _settingsDiff(_sanitizeSettings(payload.settings));
      if (Object.keys(diff).length) set(KEYS.settings, diff);
      else remove(KEYS.settings);
    }
    if (isPlainObject(payload.calibrations)) {
      // Calibrations : ajout non destructif (une calibration locale prime).
      const map = _getCalibrationMap();
      let changed = false;
      for (const [k, v] of Object.entries(payload.calibrations)) {
        const norm = normalizeCalibration(v);
        if (norm && typeof k === 'string' && k.length <= IMPORT_LIMITS.idLength * 2 && !map[k]) {
          map[k] = norm;
          changed = true;
        }
      }
      if (changed) set(KEYS.calibrations, map);
    }
  }
  emitDocumentEvent('ori-data-changed', { key: KEYS.history, source: 'import' });
  return { ok: true, merged: !!merge, replaced: merge ? 0 : existing.length, imported: additions.length };
}

function clearVideos() {
  return _runTx(STORE_VIDEOS, 'readwrite', (store) => { store.clear(); }).then(() => true);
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
    // P1-6 : on veut SAVOIR si l'IDB n'a pas été vidée (pas de best-effort).
    remove(KEYS.history);
    await _idbWriteHistory([], { clearAll: true });
  } catch {
    historyCleared = false;
  }
  remove(KEYS.calibration);
  remove(KEYS.calibrations);
  remove(KEYS.settings);
  remove(KEYS.onboarding);
  remove(KEYS.name);
  remove(KEYS.funTotal);
  remove(KEYS.progress);
  clearCameraPreferences();
  const ok = videosCleared && historyCleared;
  return { ok, videosCleared, historyCleared };
}

/* ---------- DAT-21 : écritures d'un autre onglet ---------- */

const WATCHED_KEYS = new Set([KEYS.history, KEYS.funTotal, KEYS.progress, KEYS.settings, KEYS.name]);
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  try {
    window.addEventListener('storage', (event) => {
      // key === null : localStorage.clear() dans un autre onglet.
      if (!event || (event.key !== null && !WATCHED_KEYS.has(event.key))) return;
      emitDocumentEvent('ori-data-changed', { key: event.key, source: 'external' });
    });
  } catch { /* environnement sans fenêtre */ }
}

// Synchronisation en tâche de fond au chargement du module (après toutes les
// déclarations : aucune constante en zone morte temporelle).
try { void ensureMigration(); } catch { /* démarrage best-effort */ }

export {
  KEYS, get, set, remove,
  getHistory, getHistorySync, saveSession, deleteSession, updateSession, clearHistory, trimHistory,
  ensureMigration,
  metricKeyOf, defaultMetricKey, getRecord,
  getProgress, mergeProgress, sessionXP,
  getCalibration, saveCalibration, getCalibrationForCamera, clearCalibration,
  getSettings, saveSettings, trySaveSettings,
  isOnboardingDone, markOnboardingDone,
  getName, setName,
  saveVideo, listVideos, deleteVideo, trimVideos, clearVideos, getVideoStorageUsage,
  requestPersistentStorage, getStorageEstimate, formatBytes,
  exportStatsPayload, importStatsPayload, parseStatsFile, readStatsFile, MAX_IMPORT_BYTES,
  purgeAllData, clearCameraPreferences
};

/** Reset des caches — utilisé par les tests pour isoler chaque scénario. */
export function _resetDBForTests() {
  _dbPromise = null;
  _migrationDone = false;
  _migrationPromise = null;
  _persistPromise = null;
}

export { openDB };
