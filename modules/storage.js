/* ============================================================
   ORI-CHALLENGE — STORAGE
   Source : ROADMAP (module storage.js), PLAN-REFONTE §6.4/§6.2
   localStorage (records, calibration, paramètres) + squelette IndexedDB (vidéos).
   ============================================================ */

/* ---------- localStorage ---------- */

const KEYS = {
  history: 'faarapu-history',        // historique des sessions (migration depuis faarapu-history)
  calibration: 'faarapu-calibration', // { calAmp, timestamp }
  settings: 'ori-settings',           // paramètres app
  onboarding: 'ori-onboarding',       // onboardingDone
  name: 'ori-name'                    // surnom du danseur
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
  set(KEYS.history, h.slice(-200)); // garde 200 dernières sessions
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
  cal.timestamp = Date.now();
  return set(KEYS.calibration, cal);
}

function clearCalibration() {
  remove(KEYS.calibration);
}

/* ---------- Settings ---------- */

const DEFAULT_SETTINGS = {
  sound: true,
  haptics: true,
  magicPack: 'etoiles',
  loopVideo: true,
  reducedMotion: false
};

function getSettings() {
  const merged = { ...DEFAULT_SETTINGS, ...(get(KEYS.settings, {})) };
  // §5.9 : durationRecord était un réglage fantôme (aucune UI ne le consomme) — purge.
  delete merged.durationRecord;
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
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_VIDEOS)) {
        const store = db.createObjectStore(STORE_VIDEOS, { keyPath: 'id' });
        store.createIndex('date', 'date', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveVideo(id, blob, meta = {}) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VIDEOS, 'readwrite');
    tx.objectStore(STORE_VIDEOS).put({ id, blob, date: Date.now(), meta });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

function listVideos() {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VIDEOS, 'readonly');
    const req = tx.objectStore(STORE_VIDEOS).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  }));
}

function deleteVideo(id) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VIDEOS, 'readwrite');
    const req = tx.objectStore(STORE_VIDEOS).delete(String(id));
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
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

/** Vide le store vidéos IndexedDB (toutes les vidéos enregistrées). */
function clearVideos() {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VIDEOS, 'readwrite');
    tx.objectStore(STORE_VIDEOS).clear();
    tx.oncomplete = () => { try { db.close(); } catch { /* ignore */ } resolve(true); };
    tx.onerror = () => { try { db.close(); } catch { /* ignore */ } reject(tx.error || new Error('clearVideos failed')); };
  }));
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
  remove(KEYS.settings);
  remove(KEYS.onboarding);
  remove(KEYS.name);
  return { ok: videosCleared, historyCleared: true, videosCleared };
}

export {
  get, set,
  getHistory, saveSession, updateSession, deleteSession, clearHistory, getRecord,
  metricKeyOf, defaultMetricKey,
  getCalibration, saveCalibration, clearCalibration,
  getSettings, saveSettings,
  isOnboardingDone, markOnboardingDone,
  getName, setName,
  saveVideo,
  listVideos, deleteVideo, trimVideos,
  clearVideos, purgeAllData
};