/* ============================================================
   ORI-CHALLENGE — STORAGE (réconciliation durable, schéma IDB 3)
   Source : ROADMAP (module storage.js), PLAN-REFONTE §6.4/§6.2
   localStorage et mémoire = vue SYNCHRONE ; IndexedDB et localStorage
   sont réconciliés avec révisions et suppressions durables. Un quota
   localStorage ne masque pas une session sauvegardée en IndexedDB.
   Audit 2026-10-29 (lot E) : progression persistée (records, XP,
   sessions, meilleure série, succès), validation de forme à la
   relecture, réglages stockés en écarts aux défauts, import borné et
   validé avant remplacement, vidéos bornées dès l'écriture.
   ============================================================ */

import { normalizeCalibration } from './calibration.js';
import { COUNTING_METRIC_VERSION, FUN_METRIC_VERSION } from './measurement-version.js';

/* ---------- localStorage ---------- */

const KEYS = {
  historyJournal: 'faarapu-history-journal', // suppressions/révision + progression de secours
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
    return localStorage.getItem(key) === null;
  } catch { return false; }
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
const DB_VERSION = 3; // v3 : journal durable de suppression et progression
const STORE_VIDEOS = 'videos';
const STORE_HISTORY = 'history';
const STORE_STATE = 'state';
const HISTORY_STATE_ID = 'history';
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
      if (!db.objectStoreNames.contains(STORE_STATE)) {
        db.createObjectStore(STORE_STATE, { keyPath: 'id' });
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

/* ---------- Historique : réconciliation des deux copies ---------- */

// Chaque suppression est un fait durable. La copie IDB et la copie LS portent
// le même journal : une ancienne copie ne peut pas réintroduire une session
// effacée. Les révisions ne sont pas les dates de danse (un import est ancien
// mais son écriture est nouvelle). Les anciennes sessions ont la révision 0.
let _revisionClock = 0;
let _journalFallback = null;
let _pendingHistory = new Map();
let _historyQueue = Promise.resolve();
let _storageGeneration = 0;

// Horloge logique locale : conserver aussi un entier futur valide après une
// correction de l'horloge système. Le prochain compteur le dépassera.
// Infinity, fractions et entiers non représentables sont des corruptions.
function _validRevision(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}
function _revision(s) { return _validRevision(s?._revision); }
// L9 : révision de « naissance » d'une session (enregistrement ou import).
// Une modification garde la naissance de la version modifiée : un onglet en
// retard qui marque une session partagée ne peut pas la faire revivre après
// une suppression ou un « vider l'historique » faits dans un autre onglet.
// Absente (sessions existantes, imports) : la révision courante sert.
function _birthRevision(s) {
  const born = _validRevision(s?._createdRevision);
  const rev = _revision(s);
  return born > 0 && born <= rev ? born : rev;
}
function _emptyJournal() { return { id: HISTORY_STATE_ID, clearBefore: 0, deleted: Object.create(null), progress: null }; }
function _sanitizeJournal(raw) {
  const j = _emptyJournal();
  if (!isPlainObject(raw)) return j;
  j.clearBefore = _validRevision(raw.clearBefore);
  if (isPlainObject(raw.deleted)) {
    for (const [id, rev] of Object.entries(raw.deleted)) {
      const valid = _validRevision(rev);
      if (valid > j.clearBefore) j.deleted[id] = valid;
    }
  }
  j.progress = _sanitizeProgress(raw.progress);
  if (j.progress) j.progress.epoch = j.clearBefore;
  return j;
}
function _mergeJournal(...sources) {
  const journals = sources.map(_sanitizeJournal);
  const out = _emptyJournal();
  out.clearBefore = Math.max(0, ...journals.map((j) => j.clearBefore));
  for (const j of journals) {
    for (const [id, rev] of Object.entries(j.deleted)) {
      if (rev > out.clearBefore) out.deleted[id] = Math.max(out.deleted[id] || 0, rev);
    }
  }
  const progress = journals.filter((j) => j.clearBefore === out.clearBefore).map((j) => j.progress).filter(Boolean);
  out.progress = progress.length ? _mergeProgressObjects(...progress) : null;
  if (out.progress) out.progress.epoch = out.clearBefore;
  return out;
}
function _localJournal() { return _mergeJournal(get(KEYS.historyJournal, null), _journalFallback); }
function _writeJournal(journal) {
  const ok = set(KEYS.historyJournal, journal);
  _journalFallback = ok ? null : journal;
  return ok;
}
function _nextRevision(journal = _localJournal()) {
  let latest = Math.max(Date.now() - 1, _validRevision(_revisionClock), journal.clearBefore);
  for (const rev of Object.values(journal.deleted)) latest = Math.max(latest, rev);
  for (const session of [..._readLSHistory(), ..._pendingHistory.values()]) latest = Math.max(latest, _revision(session));
  const next = latest + 1;
  if (!Number.isSafeInteger(next)) throw new Error('Métadonnées de stockage invalides : révision maximale atteinte.');
  _revisionClock = next;
  return next;
}
function _isLive(s, journal) {
  const rev = _birthRevision(s);
  return (!journal.clearBefore || rev > journal.clearBefore)
    && (!journal.deleted[String(s.id)] || rev > journal.deleted[String(s.id)]);
}
function _byDate(a, b) { return String(a.date || '').localeCompare(String(b.date || '')); }
function _mergeHistory(journal, ...lists) {
  const byId = new Map();
  for (const list of lists) for (const s of list || []) {
    if (!_hasValidId(s) || !_isLive(s, journal)) continue;
    const id = String(s.id);
    const previous = byId.get(id);
    if (!previous || _revision(s) >= _revision(previous)) byId.set(id, { ...s, id, _revision: _revision(s) });
  }
  return [...byId.values()].sort(_byDate).slice(-MAX_HISTORY);
}
function _readLSHistory() {
  try {
    const raw = localStorage.getItem(KEYS.history);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter(isPlainObject) : [];
  } catch { return []; }
}
function _writeLSHistory(list) {
  try {
    localStorage.setItem(KEYS.history, JSON.stringify(list));
    return { ok: true, quota: false };
  } catch (error) {
    console.warn('[storage] écriture de l’historique échouée', error);
    return { ok: false, quota: isQuotaError(error) };
  }
}
function getHistory() {
  return _mergeHistory(_localJournal(), _readLSHistory(), [..._pendingHistory.values()]);
}
function getHistorySync() { return getHistory(); }

function _publishHistory(list, journal) {
  const mergedJournal = _mergeJournal(journal, _localJournal());
  // Une action plus récente a pu survenir pendant l'accès IDB : elle prime.
  const merged = _mergeHistory(mergedJournal, list, getHistory());
  const ls = _writeLSHistory(merged);
  if (ls.ok) _pendingHistory.clear();
  else _pendingHistory = new Map(merged.map((s) => [String(s.id), s]));
  _writeJournal(mergedJournal);
  if (mergedJournal.progress) set(KEYS.progress, mergedJournal.progress);
  emitDocumentEvent('ori-data-changed', { key: KEYS.history, source: 'recovery' });
  return ls;
}

/** Réconciliation atomique historique/journal dans IDB ; aucune suppression
 * sans tombstone, aucune fusion fondée seulement sur « LS est vide ». */
async function _reconcileIDB(localList, localJournal, { countNew = [] } = {}) {
  const db = await openDB();
  const tx = db.transaction([STORE_HISTORY, STORE_STATE], 'readwrite');
  const done = _txDone(tx, 'historique');
  const historyStore = tx.objectStore(STORE_HISTORY);
  const stateStore = tx.objectStore(STORE_STATE);
  try {
    const [remoteList, remoteRaw] = await Promise.all([
      _req(historyStore.getAll()), _req(stateStore.get(HISTORY_STATE_ID))
    ]);
    const remoteJournal = _sanitizeJournal(remoteRaw);
    const journal = _mergeJournal(remoteJournal, localJournal);
    const list = _mergeHistory(journal, remoteList, localList);
    // Le calcul dans la transaction évite de perdre des incréments lorsque
    // deux onglets terminent chacun une session à peu près simultanément.
    let durableProgress = remoteJournal.clearBefore === journal.clearBefore
      ? _mergeProgressObjects(remoteJournal.progress, _progressFromHistory(_mergeHistory(journal, remoteList)))
      : _emptyProgress();
    durableProgress.epoch = journal.clearBefore;
    const knownIds = new Set((remoteList || []).map((s) => String(s.id)));
    for (const s of countNew) {
      if (!knownIds.has(String(s.id)) && _isLive(s, journal)) {
        _addSessionToProgress(durableProgress, s);
        knownIds.add(String(s.id));
      }
    }
    journal.progress = _mergeProgressObjects(journal.progress, durableProgress, _progressFromHistory(list));
    journal.progress.epoch = journal.clearBefore;
    const kept = new Set(list.map((s) => String(s.id)));
    for (const s of remoteList || []) if (!kept.has(String(s.id)) || typeof s.id !== 'string') historyStore.delete(s.id);
    for (const s of list) historyStore.put(s);
    stateStore.put(journal);
    await done;
    return { list, journal };
  } catch (error) {
    try { tx.abort(); } catch { /* déjà terminée */ }
    done.catch(() => {});
    throw error;
  }
}
function _enqueueHistory(list, journal, options) {
  const generation = _storageGeneration;
  const run = _historyQueue.catch(() => {}).then(async () => {
    if (generation !== _storageGeneration) return { list: [], journal: _emptyJournal() };
    const result = await _reconcileIDB(list, journal, options);
    if (generation === _storageGeneration) _publishHistory(result.list, result.journal);
    return result;
  });
  _historyQueue = run.catch(() => {});
  return run;
}

/* ---------- Progression persistée (DAT-02 / DAT-03) ---------- */

const PROGRESS_VERSION = 2;
const METRIC_KEY_RE = /^[a-z]+:[A-Za-z0-9:._-]{1,80}$/;
const ACHIEVEMENT_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;
const MAX_ACHIEVEMENT_IDS = 64;

function _emptyProgress() {
  return { version: PROGRESS_VERSION, epoch: 0, records: {}, xp: 0, totalSessions: 0, totalDuration: 0, durationIncomplete: false, bestStreak: 0, achievements: [] };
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
  p.epoch = _nonNegative(raw.epoch);
  p.totalDuration = _nonNegative(raw.totalDuration);
  p.durationIncomplete = raw.durationIncomplete === true;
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
  return [derived]; // la clé recalculée isole aussi les versions du moteur
}

function _addSessionToProgress(p, s) {
  const score = Number(s.score);
  if (s.completed !== false && Number.isFinite(score) && score > 0) {
    for (const key of _sessionKeys(s)) {
      if (METRIC_KEY_RE.test(key)) p.records[key] = Math.max(p.records[key] || 0, score);
    }
  }
  p.xp += sessionXP(s);
  p.totalSessions += 1;
  p.totalDuration += _sessionDuration(s);
  return p;
}

function _sessionDuration(session) {
  const configured = Math.max(0, Number(session.duration) || 0);
  return Number.isFinite(session.elapsedDuration)
    ? Math.min(configured, Math.max(0, session.elapsedDuration)) : configured;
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
    out.epoch = Math.max(out.epoch, p.epoch || 0);
    out.totalDuration = Math.max(out.totalDuration, p.totalDuration || 0);
    out.durationIncomplete ||= p.durationIncomplete === true;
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
  const journal = _localJournal();
  const raw = get(KEYS.progress, null);
  const stored = _sanitizeProgress(raw);
  const eligible = stored?.epoch === journal.clearBefore ? stored : null;
  const history = historyForMigration || getHistory();
  if (eligible && raw?.totalDuration === undefined && eligible.totalSessions > history.length) eligible.durationIncomplete = true;
  const migrated = _progressFromHistory(history);
  const progress = _mergeProgressObjects(eligible, journal.progress, migrated);
  progress.epoch = journal.clearBefore;
  if (!_isEmptyProgress(progress) && JSON.stringify(progress) !== JSON.stringify(stored)) set(KEYS.progress, progress);
  return progress;
}
function getProgress() { return _loadProgress(getHistory()); }
function _persistProgress(progress, journal = _localJournal()) {
  progress.epoch = journal.clearBefore;
  const lsOk = set(KEYS.progress, progress);
  journal.progress = progress;
  _writeJournal(journal);
  return lsOk;
}
function mergeProgress(patch) {
  const current = getProgress();
  const merged = _mergeProgressObjects(current, _sanitizeProgress(patch));
  merged.epoch = current.epoch;
  if (JSON.stringify(merged) !== JSON.stringify(current)) {
    _persistProgress(merged);
    if (_idbAvailable()) void _enqueueHistory(getHistory(), _localJournal()).catch(() => {});
  }
  return merged;
}

/* ---------- Sessions ---------- */

async function saveSession(session) {
  if (_idbAvailable() && !_migrationDone) await _waitForInitialHistory();
  const journal = _localJournal();
  const record = {
    id: String(session.id || Date.now()), mode: session.mode,
    score: session.score ?? 0, pointsFun: session.pointsFun ?? 0,
    cadence: session.cadence ?? 0, regularity: session.regularity ?? 0,
    count: session.count ?? 0, peak: session.peak ?? 0,
    shared: !!session.shared, corrected: !!session.corrected,
    challengesWon: session.challengesWon ?? 0, duration: session.duration ?? 0,
    elapsedDuration: _sessionDuration(session), completed: session.completed !== false,
    date: session.date || new Date().toISOString(), recordBreak: !!session.recordBreak,
    tempo: session.tempo, speed: session.speed, metric: session.metric,
    metricVersion: normalizedMetricVersion(session), _revision: _nextRevision(journal)
  };
  if (session.mode === 'fun' && [1, 1.25, 1.5, 2].includes(session.boostMultiplier)) record.boostMultiplier = session.boostMultiplier;
  record.metricKey = metricKeyOf(record);
  const previous = getHistory();
  const isNew = !previous.some((s) => String(s.id) === record.id);
  const progress = _loadProgress(previous);
  const list = _mergeHistory(journal, previous, [record]);
  const ls = _writeLSHistory(list);
  if (!ls.ok) _pendingHistory.set(record.id, record);
  if (isNew) _addSessionToProgress(progress, record);
  _persistProgress(progress, journal);
  let idbOk = false;
  try {
    await _enqueueHistory(list, journal, { countNew: isNew ? [record] : [] });
    idbOk = true;
  } catch (error) { if (_idbAvailable()) console.warn('[storage] copie durable de la session indisponible', error); }
  if (ls.ok && _revision(_pendingHistory.get(record.id)) <= record._revision) _pendingHistory.delete(record.id);
  if (!ls.ok) emitDocumentEvent('ori-storage-error', { kind: ls.quota ? 'history-quota' : 'history', saved: idbOk });
  emitDocumentEvent('ori-data-changed', { key: KEYS.history, source: 'save' });
  if (!ls.ok && !idbOk) throw new Error('Score non sauvegardé : aucun stockage disponible.');
  return record;
}

let _migrationDone = false;
let _migrationPromise = null;
function ensureMigration() {
  if (_migrationDone) return Promise.resolve();
  if (_migrationPromise) return _migrationPromise;
  const generation = _storageGeneration;
  const history = getHistory();
  const journal = _localJournal();
  // Conserver aussi les agrégats v1 (records/XP au-delà des 200 détails),
  // pas seulement les sessions encore présentes dans la vue locale.
  journal.progress = _loadProgress(history);
  _migrationPromise = _enqueueHistory(history, journal)
    .then(() => { if (generation === _storageGeneration) _migrationDone = true; })
    .catch(() => { /* LS reste utilisable ; une prochaine tentative peut réussir */ })
    .finally(() => { if (generation === _storageGeneration) _migrationPromise = null; });
  return _migrationPromise;
}
async function trimHistory(max = MAX_HISTORY) {
  if (_idbAvailable() && !_migrationDone) await _waitForInitialHistory();
  const list = getHistory();
  for (const s of list.slice(0, Math.max(0, list.length - max))) await deleteSession(s.id);
  await ensureMigration();
}
function _idbAvailable() { return typeof indexedDB !== 'undefined'; }

/** La première copie IDB peut porter un compteur logique supérieur à celui
 * de LS (quota puis correction de l'horloge). L'observer avant d'émettre une
 * mutation ; une lecture getHistory reste entièrement synchrone. */
async function _waitForInitialHistory() {
  const generation = _storageGeneration;
  await ensureMigration();
  if (generation !== _storageGeneration) {
    throw Object.assign(new Error('Stockage réinitialisé pendant la préparation.'), { name: 'AbortError' });
  }
}

async function deleteSession(id) {
  if (_idbAvailable() && !_migrationDone) await _waitForInitialHistory();
  const journal = _localJournal();
  journal.progress = _loadProgress();
  journal.deleted[String(id)] = _nextRevision(journal);
  const marked = _writeJournal(journal);
  _pendingHistory.delete(String(id));
  const list = _mergeHistory(journal, getHistory());
  const local = _writeLSHistory(list);
  let durable = false;
  try { await _enqueueHistory(list, journal); durable = true; } catch { /* résultat explicite */ }
  const ok = (marked && local.ok) || durable;
  emitDocumentEvent('ori-data-changed', { key: KEYS.history, source: 'delete' });
  if (!ok) throw new Error('Suppression non enregistrée : stockage indisponible.');
  return { ok, localStorage: marked && local.ok, indexedDB: durable };
}

/** Vider l'historique remet aussi XP, durée cumulée, records et boosts Fun à
 * zéro. Le journal minimal est conservé pour empêcher une ancienne copie de
 * ressusciter les données lors de la prochaine ouverture. */
async function clearHistory() {
  if (_idbAvailable() && !_migrationDone) await _waitForInitialHistory();
  const journal = _emptyJournal();
  journal.clearBefore = _nextRevision();
  journal.progress = _emptyProgress();
  journal.progress.epoch = journal.clearBefore;
  const marked = _writeJournal(journal);
  _pendingHistory.clear();
  const historyRemoved = remove(KEYS.history);
  const progressRemoved = remove(KEYS.progress);
  const funRemoved = remove(KEYS.funTotal);
  let durable = false;
  try { await _enqueueHistory([], journal); durable = true; } catch { /* résultat explicite */ }
  const localStorage = marked && historyRemoved && progressRemoved && funRemoved;
  const ok = localStorage && (durable || !_idbAvailable());
  emitDocumentEvent('ori-data-changed', { key: KEYS.history, source: 'clear' });
  emitDocumentEvent('ori-data-changed', { key: KEYS.funTotal, source: 'clear' });
  return { ok, localStorage, indexedDB: durable };
}

async function updateSession(id, patch) {
  if (_idbAvailable() && !_migrationDone) await _waitForInitialHistory();
  const list = getHistory();
  const current = list.find((s) => String(s.id) === String(id));
  if (!current) return { ok: false, reason: 'missing' };
  const journal = _localJournal();
  journal.progress = _loadProgress();
  const updated = { ...current, ...patch, id: current.id,
    _createdRevision: _birthRevision(current), _revision: _nextRevision(journal) };
  updated.metricKey = metricKeyOf(updated);
  const merged = _mergeHistory(journal, list, [updated]);
  const local = _writeLSHistory(merged);
  if (!local.ok) _pendingHistory.set(String(id), updated);
  let durable = false;
  try { await _enqueueHistory(merged, journal); durable = true; } catch { /* résultat explicite */ }
  if (local.ok) _pendingHistory.delete(String(id));
  emitDocumentEvent('ori-data-changed', { key: KEYS.history, source: 'update' });
  if (!local.ok && !durable) throw new Error('Modification non enregistrée : stockage indisponible.');
  return { ok: true, localStorage: local.ok, indexedDB: durable };
}

/* ---------- Clés composites de records (§9.1) ---------- */

function normalizedMetricVersion(s) {
  const currentVersion = s?.mode === 'fun' ? FUN_METRIC_VERSION : COUNTING_METRIC_VERSION;
  return Number(s?.metricVersion) === currentVersion ? currentVersion : 1;
}
function metricKeyOf(s) {
  const dur = s.duration || 30000;
  const suffix = normalizedMetricVersion(s) > 1 ? `:v${normalizedMetricVersion(s)}` : '';
  if (s.mode === 'challenge') {
    if (!s.tempo) return `challenge:legacy:${dur}:${s.metric || 'count'}${suffix}`;
    return `challenge:${s.tempo}:${dur}:${s.speed || 'standard'}:${s.metric || 'count'}${suffix}`;
  }
  if (s.mode === 'fun') return `fun:${dur}:points${suffix}`;
  if (s.mode === 'rythme') return `rythme:${dur}:count${suffix}`;
  return `${s.mode}:legacy`;
}
function defaultMetricKey(mode) {
  if (mode === 'challenge') return `challenge:sprint:15000:standard:count:v${COUNTING_METRIC_VERSION}`;
  if (mode === 'fun') return `fun:30000:points:v${FUN_METRIC_VERSION}`;
  if (mode === 'rythme') return `rythme:30000:count:v${COUNTING_METRIC_VERSION}`;
  return `${mode}:legacy`;
}

/** Record = max(record persisté, record recalculé depuis l'historique). */
function getRecord(mode, key) {
  const h = getHistory();
  const filtered = h.filter((s) => s.mode === mode && s.completed !== false && (!key || metricKeyOf(s) === key));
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

let _calibrationCleared = false;
function _getCalibrationMap() {
  if (_calibrationCleared) return {};
  const map = get(KEYS.calibrations, {});
  return isPlainObject(map) ? map : {};
}

function getCalibration() {
  if (_calibrationCleared) return null;
  return normalizeCalibration(get(KEYS.calibration, null));
}

function saveCalibration(cal) {
  const value = normalizeCalibration(isPlainObject(cal) ? { ...cal, timestamp: Date.now() } : null);
  if (!value) return false;
  const primaryOk = set(KEYS.calibration, value);
  if (primaryOk) _calibrationCleared = false;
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
  // Même si removeItem échoue, une calibration explicitement invalidée ne
  // sera pas réutilisée pendant cette ouverture. L'échec durable est signalé.
  _calibrationCleared = true;
  const primary = remove(KEYS.calibration);
  const cameras = remove(KEYS.calibrations);
  return primary && cameras;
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
const KNOWN_PALETTES = ['hibiscus', 'moana', 'afi', 'fetia', 'ahi'];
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
  else ok = remove(KEYS.settings);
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

/** Création et éviction partagent une transaction : si le nouveau Blob ne
 * peut pas être écrit, aucun ancien replay n'est supprimé. */
function _saveVideoAtomic(id, blob, meta, freeFirst = false) {
  return _runTx(STORE_VIDEOS, 'readwrite', async (store) => {
    if (freeFirst) {
      const keys = await _req(store.index('date').getAllKeys());
      const candidates = keys.filter((key) => String(key) !== String(id));
      for (const key of candidates.slice(0, Math.max(1, Math.ceil(candidates.length / 2)))) store.delete(key);
    }
    await _req(store.put({ id: String(id), blob, date: Date.now(), meta }));
    await _trimStore(store, MAX_VIDEOS);
  });
}
async function saveVideo(id, blob, meta = {}) {
  try { await _saveVideoAtomic(id, blob, meta); }
  catch (error) {
    if (!isQuotaError(error)) throw error;
    // Le second essai libère de l'espace DANS la transaction. En cas de
    // nouvel échec IndexedDB annule aussi les suppressions préalables.
    await _saveVideoAtomic(id, blob, meta, true);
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
const EXPORT_VERSION = 3;
const SUPPORTED_IMPORT_VERSIONS = [1, 2, 3];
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
  await ensureMigration();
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
    history: getHistory().map(({ _revision, _createdRevision, ...session }) => session),
    settings: _settingsDiff(getSettings()),
    calibration: getCalibration(),
    calibrations,
    name: storedName || null,
    funTotal: _readFunTotal(),
    progress: (({ epoch, ...progress }) => progress)(getProgress())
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
  'duration', 'elapsedDuration', 'completed', 'date', 'recordBreak', 'tempo', 'speed', 'metric', 'metricKey', 'metricVersion', 'boostMultiplier'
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
    metricVersion: normalizedMetricVersion(s),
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
    completed: s.completed !== false,
    date: _importDate(s.date),
    recordBreak: s.recordBreak === true,
    tempo: _cut(s.tempo, IMPORT_LIMITS.tagLength),
    speed: _cut(s.speed, IMPORT_LIMITS.tagLength),
    metric: _cut(s.metric, IMPORT_LIMITS.tagLength)
  };
  session.elapsedDuration = _sessionDuration({ ...s, duration: session.duration });
  if (s.mode === 'fun' && [1, 1.25, 1.5, 2].includes(s.boostMultiplier)) session.boostMultiplier = s.boostMultiplier;
  session.metricKey = metricKeyOf(session);
  for (const k of Object.keys(session)) {
    if (!SESSION_FIELDS.has(k)) delete session[k];
  }
  return session;
}

function _isImportableSession(s) {
  return isPlainObject(s)
    && VALID_MODES.includes(s.mode)
    && (s.metricVersion === undefined || [1, s.mode === 'fun' ? FUN_METRIC_VERSION : COUNTING_METRIC_VERSION].includes(s.metricVersion))
    && Number.isFinite(Number(s.score))
    && _importDate(s.date) !== null;
}

/** Valide tout le fichier avant d'afficher un choix ou de toucher aux données. */
function _validatedImport(payload) {
  if (!isPlainObject(payload)) throw new Error('Fichier de statistiques invalide.');
  if (payload.format !== EXPORT_FORMAT) throw new Error('Ce fichier n’est pas un export Ori Challenge.');
  if (!SUPPORTED_IMPORT_VERSIONS.includes(payload.version)) throw new Error('Version de fichier non prise en charge.');
  if (!Array.isArray(payload.history)) throw new Error('Fichier de statistiques invalide.');
  if (payload.history.length > MAX_HISTORY) throw new Error(`Le fichier contient trop de sessions (maximum ${MAX_HISTORY}).`);
  if (!payload.history.every(_isImportableSession)) throw new Error('Certaines sessions importées sont incomplètes.');
  const seen = new Set();
  return payload.history.map(normalizeImportedSession)
    .filter((s) => seen.has(s.id) ? false : (seen.add(s.id), true));
}
async function previewStatsImport(payload) {
  const imported = _validatedImport(payload);
  await ensureMigration();
  const existing = getHistory();
  const ids = new Set(existing.map((s) => String(s.id)));
  const additions = imported.filter((s) => !ids.has(String(s.id)));
  return { existing: existing.length, imported: imported.length, added: additions.length,
    duplicates: imported.length - additions.length,
    evicted: Math.max(0, existing.length + additions.length - MAX_HISTORY) };
}

// localStorage n'a pas de transaction : repli avec snapshot/restauration si
// IDB est indisponible. La copie précédente est gardée si un quota est atteint.
function _writeLocalImport(list, journal) {
  const entries = [[KEYS.history, list], [KEYS.historyJournal, journal], [KEYS.progress, journal.progress]];
  const before = [];
  try {
    for (const [key] of entries) before.push([key, localStorage.getItem(key)]);
    for (const [key, value] of entries) localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    let restored = true;
    for (const [key, raw] of before) {
      try {
        if (localStorage.getItem(key) === raw) continue;
        if (raw === null) localStorage.removeItem(key); else localStorage.setItem(key, raw);
      }
      catch { restored = false; }
    }
    if (!restored) throw new Error('Import interrompu : le stockage a refusé une partie de la restauration. Vérifie et exporte tes données avant de réessayer.');
    throw new Error(isQuotaError(error)
      ? 'Stockage local plein : import impossible. Exporte tes données puis libère le stockage du site.'
      : 'Stockage local indisponible : import impossible.');
  }
}

async function importStatsPayload(payload, { merge = false } = {}) {
  const imported = _validatedImport(payload);
  await _waitForInitialHistory();
  const existing = getHistory();
  const progressBefore = getProgress();
  const journal = merge ? _localJournal() : _emptyJournal();
  if (!merge) journal.clearBefore = _nextRevision();
  const ids = new Set(existing.map((s) => String(s.id)));
  const additions = imported.filter((s) => !merge || !ids.has(String(s.id)))
    .map((s) => ({ ...s, _revision: _nextRevision(journal) }));
  const list = _mergeHistory(journal, merge ? existing : [], additions);
  const retainedIds = new Set(list.map((s) => String(s.id)));
  const retainedAdditions = additions.filter((s) => retainedIds.has(String(s.id)));
  const progress = merge ? { ...progressBefore, records: { ...progressBefore.records }, achievements: [...progressBefore.achievements] } : _emptyProgress();
  // Un vieux backup peut contenir une session déjà évincée (ou supprimée
  // localement, mais déjà comptée dans le cumul). Ne pas la compter à nouveau.
  // Pour les détails anciens indisponibles, les agrégats restent au maximum
  // connu ; aucune union exacte de sessions disparues n'est inventée.
  for (const s of retainedAdditions) if (!merge || !journal.deleted[String(s.id)]) _addSessionToProgress(progress, s);
  const importedProgress = _sanitizeProgress(payload.progress);
  if (importedProgress && payload.progress.totalDuration === undefined && importedProgress.totalSessions > imported.length) importedProgress.durationIncomplete = true;
  journal.progress = _mergeProgressObjects(progress, importedProgress, _progressFromHistory(list));
  journal.progress.epoch = journal.clearBefore;
  let durable = false;
  try { await _enqueueHistory(list, journal); durable = true; }
  catch { _writeLocalImport(list, journal); _journalFallback = null; _pendingHistory.clear(); }

  const warnings = [];
  const write = (key, value) => { if (!set(key, value)) warnings.push(key); };
  const fileFunTotal = _bounded(payload.funTotal, IMPORT_LIMITS.funTotal);
  write(KEYS.funTotal, merge ? Math.max(fileFunTotal, _readFunTotal()) : fileFunTotal);
  if (!merge) {
    // Un profil restauré reprend nom/réglages, jamais une calibration physique
    // acquise avec un autre appareil ou une ancienne version du signal.
    const name = _cleanName(payload.name);
    if (name) { if (!setName(name)) warnings.push(KEYS.name); }
    else if (!remove(KEYS.name)) warnings.push(KEYS.name);
    write(KEYS.settings, _settingsDiff(_sanitizeSettings(payload.settings)));
    if (!clearCalibration()) warnings.push(KEYS.calibration);
  }
  emitDocumentEvent('ori-data-changed', { key: KEYS.history, source: 'import' });
  emitDocumentEvent('ori-data-changed', { key: KEYS.settings, source: 'import' });
  emitDocumentEvent('ori-data-changed', { key: KEYS.funTotal, source: 'import' });
  return { ok: true, merged: !!merge, replaced: merge ? 0 : existing.length,
    imported: retainedAdditions.length, evicted: Math.max(0, (merge ? existing.length : 0) + additions.length - MAX_HISTORY),
    indexedDB: durable, warnings, calibrationReset: !merge };
}

function clearVideos() {
  return _runTx(STORE_VIDEOS, 'readwrite', (store) => { store.clear(); }).then(() => true);
}

function clearCameraPreferences() {
  const preference = remove(KEYS.cameraPreference);
  const intro = remove(KEYS.cameraIntroSeen);
  return preference && intro;
}

async function purgeAllData() {
  if (_idbAvailable() && !_migrationDone) await _waitForInitialHistory();
  _calibrationCleared = true;
  let videosCleared = true;
  try { await clearVideos(); } catch { videosCleared = !_idbAvailable(); }
  let history;
  try { history = await clearHistory(); }
  catch { history = { ok: false, localStorage: false, indexedDB: false }; }
  const keys = [KEYS.calibration, KEYS.calibrations, KEYS.settings, KEYS.onboarding,
    KEYS.name, KEYS.funTotal, KEYS.progress, KEYS.cameraPreference, KEYS.cameraIntroSeen];
  const failedKeys = keys.filter((key) => !remove(key));
  const localStorageCleared = history.localStorage && failedKeys.length === 0;
  const historyCleared = history.ok;
  const ok = videosCleared && historyCleared && localStorageCleared;
  emitDocumentEvent('ori-data-changed', { key: null, source: 'purge' });
  return { ok, videosCleared, historyCleared, localStorageCleared, failedKeys };
}

/* ---------- DAT-21 : écritures d'un autre onglet ---------- */

const WATCHED_KEYS = new Set([KEYS.historyJournal, KEYS.history, KEYS.funTotal, KEYS.progress, KEYS.settings, KEYS.name]);
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  try {
    window.addEventListener('storage', (event) => {
      // key === null : localStorage.clear() dans un autre onglet.
      if (!event || (event.key !== null && !WATCHED_KEYS.has(event.key))) return;
      if (event.key === KEYS.historyJournal || event.key === KEYS.history || event.key === null) {
        _pendingHistory.clear();
        _journalFallback = null;
        _migrationDone = false;
        void ensureMigration();
      }
      emitDocumentEvent('ori-data-changed', { key: event.key, source: 'external' });
    });
  } catch { /* environnement sans fenêtre */ }
}

// Synchronisation en tâche de fond au chargement du module (après toutes les
// déclarations : aucune constante en zone morte temporelle).
try {
  if (typeof indexedDB !== 'undefined' || typeof localStorage !== 'undefined') void ensureMigration();
} catch { /* démarrage best-effort */ }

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
  exportStatsPayload, importStatsPayload, previewStatsImport, parseStatsFile, readStatsFile, MAX_IMPORT_BYTES,
  purgeAllData, clearCameraPreferences
};

/** Reset des caches — utilisé par les tests pour isoler chaque scénario. */
export function _resetDBForTests() {
  _storageGeneration++;
  _historyQueue = Promise.resolve();
  _journalFallback = null;
  _pendingHistory.clear();
  _revisionClock = 0;
  _dbPromise = null;
  _migrationDone = false;
  _migrationPromise = null;
  _calibrationCleared = false;
  _persistPromise = null;
}

export { openDB };
