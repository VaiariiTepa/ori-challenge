/* ============================================================
   ORI-CHALLENGE — STORAGE
   Source : ROADMAP (module storage.js), PLAN-REFONTE §6.4/§6.2
   localStorage (records, calibration, paramètres) + squelette IndexedDB (vidéos).
   ============================================================ */

/* ---------- localStorage ---------- */

const KEYS = {
  history: 'faarapu-history',        // historique des sessions (migration depuis faarapu-history)
  calibration: 'faarapu-calibration', // { calAmp, timestamp }
  calibrations: 'faarapu-calibrations', // calibrations indexées par caméra réelle
  settings: 'ori-settings',           // paramètres app
  onboarding: 'ori-onboarding',       // onboardingDone
  name: 'ori-name',                   // surnom du danseur
  cameraPreference: 'ori-camera-preference',
  cameraIntroSeen: 'ori-camera-intro-seen'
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

/* ---------- Records / historique (records par mode + vitesse) ---------- */

function getHistory() {
  const h = get(KEYS.history, []);
  return Array.isArray(h) ? h : [];
}

function saveSession(session) {
  const h = getHistory();
  h.push({
    id: session.id || String(Date.now()),
    mode: session.mode,
    score: session.score ?? 0,
    pointsFun: session.pointsFun ?? 0,
    cadence: session.cadence ?? 0,
    regularity: session.regularity ?? 0,
    // Champs pour les succès (FE-10/10.6) : détails de session + événements
    count: session.count ?? 0,
    peak: session.peak ?? 0,
    shared: !!session.shared,
    corrected: !!session.corrected,
    challengesWon: session.challengesWon ?? 0,
    duration: session.duration ?? 0,
    date: session.date || new Date().toISOString(),
    recordBreak: !!session.recordBreak,
    // §9.1 : métadonnées de config (permet une clé composite de record).
    tempo: session.tempo,
    speed: session.speed,
    metric: session.metric,
    // Clé composite typée — PAS de comparaison de scores incompatibles
    // (15 s vs 60 s, count vs peak) : chaque record vit dans sa clé.
    metricKey: session.metricKey || metricKeyOf(session)
  });
  const ok = set(KEYS.history, h.slice(-200)); // garde 200 dernières sessions
  if (!ok && typeof document !== 'undefined') {
    document.dispatchEvent(new CustomEvent('ori-storage-error', { detail: { kind: 'history' } }));
  }
  return h;
}

/* ---------- Clés composites de records (§9.1) ----------
   Un record n'est comparé que DANS sa clé : deux sessions ne sont
   comparables que si même mode + même configuration mesurable.
   - challenge : `challenge:${tempo}:${duration}:${speed}:${metric}`
     (sprint 15 s count ≠ endurance 60 s count ≠ cadence peak)
   - fun :       `fun:${duration}:points`
   - rythme :    `rythme:${duration}:count` (le track est un contexte musical,
     pas une métrique de performance : même unité, même durée → comparable) */

function metricKeyOf(s) {
  const dur = s.duration || 30000;
  if (s.mode === 'challenge') {
    // Session sans tempo (legacy pré-metricType) → clé `legacy` : on ne sait
    // PAS si le vieux score était un sprint ou un endurance → on ne l'attribue
    // à aucune config précise (pas de comparaison inventée).
    if (!s.tempo) return `challenge:legacy:${dur}:${s.metric || 'count'}`;
    return `challenge:${s.tempo}:${dur}:${s.speed || 'standard'}:${s.metric || 'count'}`;
  }
  if (s.mode === 'fun') return `fun:${dur}:points`;
  if (s.mode === 'rythme') return `rythme:${dur}:count`;
  return `${s.mode}:legacy`;
}

/** Clé de record par défaut d'un mode (affichage carte Home / stats). */
function defaultMetricKey(mode) {
  if (mode === 'challenge') return 'challenge:sprint:15000:standard:count';
  if (mode === 'fun') return 'fun:30000:points';
  if (mode === 'rythme') return 'rythme:30000:count';
  return `${mode}:legacy`;
}

/**
 * Record max par mode. Avec `key` : comparaison STRICTE dans la clé composite
 * (scores homogènes uniquement — §9.1). Sans `key` : max par mode toutes
 * sessions confondues (compat historique ; ne doit PAS servir à déclarer un
 * record battu — toujours passer la clé pour isRecord).
 */
function getRecord(mode, key) {
  const h = getHistory().filter((s) => s.mode === mode && (!key || s.metricKey === key || metricKeyOf(s) === key));
  return h.reduce((max, s) => (typeof s.score === 'number' && s.score > max ? s.score : max), 0);
}

/** Patch une session existante (ex. shared: true après un partage réussi). */
function updateSession(id, patch) {
  const h = getHistory();
  const idx = h.findIndex((s) => s.id === id);
  if (idx === -1) return false;
  h[idx] = { ...h[idx], ...patch };
  set(KEYS.history, h);
  return true;
}

function deleteSession(id) {
  const h = getHistory().filter(s => s.id !== id);
  set(KEYS.history, h);
  return h;
}

function clearHistory() {
  remove(KEYS.history);
  return [];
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

/** Retourne la calibration de la caméra exacte quand son deviceId est connu. */
function getCalibrationForCamera(camera = {}) {
  if (!camera?.deviceId) return getCalibration();
  const map = get(KEYS.calibrations, {});
  const exact = map[camera.deviceId] || map[camera.cameraKey];
  if (exact) return exact;
  // Si un index par caméra existe, l'absence de la caméra courante signifie
  // volontairement « recalibrer », même si une autre caméra a été utilisée.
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
  palette: 'hibiscus' // 2026-08-16 : hibiscus|moana|afi|fetia (cf. settings.js)
};

const KNOWN_PALETTES = ['hibiscus', 'moana', 'afi', 'fetia'];

function getSettings() {
  const merged = { ...DEFAULT_SETTINGS, ...(get(KEYS.settings, {})) };
  // §5.9 : durationRecord était un réglage fantôme (aucune UI ne le consomme) — purge.
  delete merged.durationRecord;
  // Palette inconnue (storage altéré / ancienne version) → défaut, jamais d'état cassé.
  if (!KNOWN_PALETTES.includes(merged.palette)) merged.palette = 'hibiscus';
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

/* ---------- IndexedDB (squelette Feature 5) ---------- */

const DB_NAME = 'ori-challenge-db';
const DB_VERSION = 1;
const STORE_VIDEOS = 'videos';

function openDB() {
  return new Promise((resolve, reject) => {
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
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_VIDEOS)) {
        const store = db.createObjectStore(STORE_VIDEOS, { keyPath: 'id' });
        store.createIndex('date', 'date', { unique: false });
      }
    };
    req.onsuccess = () => {
      if (settled) { try { req.result?.close?.(); } catch { /* ignore */ } return; }
      settled = true;
      clearTimeout(timeout);
      resolve(req.result);
    };
    req.onerror = () => fail(req.error);
    req.onblocked = () => fail(new Error('Le stockage est bloqué par un autre onglet'));
  });
}

async function saveVideo(id, blob, meta = {}) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VIDEOS, 'readwrite');
    let settled = false;
    const finish = (error = null, value = true) => {
      if (settled) return;
      settled = true;
      try { db.close(); } catch { /* ignore */ }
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
      try { db.close(); } catch { /* ignore */ }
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
      try { db.close(); } catch { /* ignore */ }
      error ? reject(error) : resolve(value);
    };
    tx.oncomplete = () => finish(null, true);
    tx.onerror = () => finish(tx.error || new Error('deleteVideo failed'));
    tx.onabort = () => finish(tx.error || new Error('deleteVideo aborted'));
    if (req) req.onerror = () => finish(req.error || new Error('deleteVideo failed'));
  }));
}

/** Limite à 5 vidéos (critère VI-04) — supprime les plus anciennes au-delà. */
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

/** Demande le stockage persistant (navigator.storage.persist) : le navigateur
 *  ne doit pas évincer le store vidéos IndexedDB sous pression de quota
 *  (P4). Renvoie false si non supporté/refusé — silencieux, non bloquant. */
async function requestPersistentStorage() {
  if (!navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/** Estimation usage/quota du navigateur (toutes origines confondues pour cet
 *  enregistrement). null si non supporté. */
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

function exportStatsPayload() {
  return {
    format: 'ori-challenge-stats',
    version: 1,
    exportedAt: new Date().toISOString(),
    history: getHistory()
  };
}

// Champs authorisés en persistance (miroir de saveSession). Tout champ
// importé hors de cette liste est jeté : empêche l'injection de valeurs
// arbitraires (challengesWon, shared, recordBreak, metricKey forgé...) via un
// fichier d'import malveillant.
const SESSION_FIELDS = new Set([
  'id', 'mode', 'score', 'pointsFun', 'cadence', 'regularity',
  'count', 'peak', 'shared', 'corrected', 'challengesWon',
  'duration', 'date', 'recordBreak', 'tempo', 'speed', 'metric', 'metricKey'
]);

function normalizeImportedSession(s, index) {
  const mode = String(s.mode || '');
  const score = Number(s.score);
  const session = {
    id: String(s.id || `import-${Date.now()}-${index}`),
    mode,
    score: Number.isFinite(score) ? score : 0,
    pointsFun: Number(s.pointsFun) || 0,
    cadence: Number(s.cadence) || 0,
    regularity: Number(s.regularity) || 0,
    count: Number(s.count) || 0,
    peak: Number(s.peak) || 0,
    // Booléens normalisés : un fichier importé ne peut pas activer un succès
    // en posant shared:"oui" ou corrected:1.
    shared: s.shared === true,
    corrected: s.corrected === true,
    challengesWon: Math.max(0, Math.floor(Number(s.challengesWon) || 0)),
    duration: Number(s.duration) || 0,
    // date est validée : on ne stocke que si ça parse en Date, sinon maintenant.
    date: (s.date && !isNaN(new Date(s.date).getTime())) ? s.date : new Date().toISOString(),
    recordBreak: s.recordBreak === true,
    tempo: typeof s.tempo === 'string' ? s.tempo : undefined,
    speed: typeof s.speed === 'string' ? s.speed : undefined,
    metric: typeof s.metric === 'string' ? s.metric : undefined
  };
  // metricKey est TOUJOURS recalculée depuis mode+config : jamais confiance à
  // la clé du fichier (sinon on peut positionner un record 99999 sur n'importe
  // quelle carte Home en forgeant metricKey === defaultMetricKey).
  session.metricKey = metricKeyOf(session);
  // Filet de sécurité final : ne rien laisser passer hors whitelist.
  for (const k of Object.keys(session)) {
    if (!SESSION_FIELDS.has(k)) delete session[k];
  }
  return session;
}

function importStatsPayload(payload, { merge = false } = {}) {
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
    const existing = getHistory();
    const total = existing.concat(imported).slice(-200);
    return set(KEYS.history, total);
  }
  // Remplacement destructif : renvoie le nombre de sessions locales évincées
  // pour que l'appelant puisse confirmer avant si besoin.
  const replaced = getHistory().length;
  const ok = set(KEYS.history, imported.slice(-200));
  if (!ok) return false;
  return { ok: true, replaced };
}

/** Vide le store vidéos IndexedDB (toutes les vidéos enregistrées). */
function clearVideos() {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VIDEOS, 'readwrite');
    let settled = false;
    const finish = (error = null) => {
      if (settled) return;
      settled = true;
      try { db.close(); } catch { /* ignore */ }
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

/**
 * §5.10 — purge globale « Vider mes données » : historique, vidéos IndexedDB,
 * calibration, préférences, nom et onboarding. L'échec IndexedDB est signalé
 * (videosCleared=false) sans bloquer la purge des données locales.
 */
async function purgeAllData() {
  let videosCleared = true;
  try {
    await clearVideos();
  } catch {
    videosCleared = false;
  }
  remove(KEYS.history);
  remove(KEYS.calibration);
  remove(KEYS.calibrations);
  remove(KEYS.settings);
  remove(KEYS.onboarding);
  remove(KEYS.name);
  clearCameraPreferences();
  return { ok: videosCleared, historyCleared: true, videosCleared };
}

export {
  get, set,
  getHistory, saveSession, updateSession, deleteSession, clearHistory, getRecord,
  metricKeyOf, defaultMetricKey,
  getCalibration, getCalibrationForCamera, saveCalibration, clearCalibration,
  getSettings, saveSettings,
  isOnboardingDone, markOnboardingDone,
  getName, setName,
  saveVideo,
  listVideos, deleteVideo, trimVideos,
  clearVideos, getVideoStorageUsage, formatBytes, purgeAllData,
  requestPersistentStorage, getStorageEstimate,
  exportStatsPayload, importStatsPayload
};
