/* ============================================================
   ORI-CHALLENGE — STATS (Feature 5)
   Source : ROADMAP Feature 5, PLAN-REFONTE §10.5/§10.6
   Records par mode, streak, courbe 7j/30j/90j, temps total,
   16 succès, export CSV.
   ============================================================ */

import {
  getHistorySync, getRecord, defaultMetricKey, metricKeyOf,
  getProgress, mergeProgress, sessionXP
} from './storage.js';
import { scoreUnit } from './vs-challenge.js';

const MODE_LABELS = {
  challenge: 'Ori Challenge',
  fun: 'Fun',
  rythme: 'Rythmé'
};

/* ---------- Calculs ---------- */

function allSessions() {
  return getHistorySync();
}

/* ---------- Fuseau horaire : découpe des jours en Pacific/Tahiti ---------- */

const TAHITI_TZ = 'Pacific/Tahiti';
let _tahitiFmt = null;

function tahitiFormatter() {
  if (!_tahitiFmt) {
    try {
      _tahitiFmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: TAHITI_TZ, year: 'numeric', month: '2-digit', day: '2-digit'
      });
    } catch { _tahitiFmt = null; }
  }
  return _tahitiFmt;
}

/** Clé de jour (YYYY-MM-DD) d'une date/heure dans le fuseau Pacific/Tahiti. */
function dayKeyTahiti(isoOrDate) {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return String(isoOrDate).slice(0, 10);
  const fmt = tahitiFormatter();
  if (fmt) {
    const p = {};
    for (const part of fmt.formatToParts(d)) p[part.type] = part.value;
    return `${p.year}-${p.month}-${p.day}`;
  }
  // Repli sans ICU : découpe UTC documentée (environnements exotiques).
  return d.toISOString().slice(0, 10);
}

let _tahitiWeekdayFmt = null;
let _tahitiHourFmt = null;
const WEEKDAY_MAP = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };

function tahitiWeekday(isoOrDate) {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return new Date(isoOrDate).getDay?.() ?? 0;
  try {
    if (!_tahitiWeekdayFmt) {
      _tahitiWeekdayFmt = new Intl.DateTimeFormat('en-US', { timeZone: TAHITI_TZ, weekday: 'long' });
    }
    const str = _tahitiWeekdayFmt.format(d).toLowerCase();
    if (str in WEEKDAY_MAP) return WEEKDAY_MAP[str];
  } catch { /* repli */ }
  return d.getDay();
}

function tahitiHour(isoOrDate) {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return 12;
  try {
    if (!_tahitiHourFmt) {
      _tahitiHourFmt = new Intl.DateTimeFormat('en-US', { timeZone: TAHITI_TZ, hour: 'numeric', hour12: false });
    }
    // formatToParts plus robuste que parseInt(format(d))
    const parts = _tahitiHourFmt.formatToParts(d);
    const h = parts.find((p) => p.type === 'hour')?.value;
    const n = parseInt(h, 10);
    if (Number.isFinite(n)) return n === 24 ? 0 : n;
  } catch { /* repli */ }
  return d.getHours();
}

/** Horloge injectable pour des tests déterministes autour de minuit Tahiti. */
let _now = null;
function __setNow(isoStr) {
  _now = isoStr ? new Date(isoStr) : null;
}
/** DAT-16 : toujours une COPIE — les appelants peuvent la muter (setTime). */
function now() {
  return _now ? new Date(_now.getTime()) : new Date();
}

let _tahitiTimeFmt = null;
/** Heure HHMMSS dans le fuseau Pacific/Tahiti (repli UTC sans ICU). */
function tahitiTimeKey(isoOrDate) {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return '000000';
  try {
    if (!_tahitiTimeFmt) {
      _tahitiTimeFmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: TAHITI_TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
      });
    }
    const p = {};
    for (const part of _tahitiTimeFmt.formatToParts(d)) p[part.type] = part.value;
    return `${p.hour}${p.minute}${p.second}`;
  } catch {
    return d.toISOString().slice(11, 19).replace(/:/g, '');
  }
}

/**
 * DAT-17 : nom de fichier d'export cohérent, daté en jour Tahiti :
 * `ori-challenge-<type>-AAAA-MM-JJ[-HHMMSS].<ext>`.
 */
function exportFileName(kind, ext, { withTime = false, date = new Date() } = {}) {
  const time = withTime ? `-${tahitiTimeKey(date)}` : '';
  return `ori-challenge-${kind}-${dayKeyTahiti(date)}${time}.${ext}`;
}

/** Vrai si la session appartient à la clé composite (stockée ou dérivée). */
function matchesKey(s, key) {
  return s.metricKey === key || metricKeyOf(s) === key;
}

function records() {
  // §9.1 : un record n'est JAMAIS le max de métriques incompatibles — chaque
  // mode expose le record de sa clé composite par défaut (config de référence
  // de la carte Home). Les records de configs précises passent par recordByKey.
  const res = {};
  for (const m of ['challenge', 'fun', 'rythme']) {
    res[m] = getRecord(m, defaultMetricKey(m));
  }
  return res;
}

/** Record de la clé composite exacte (ex. la config courante d'un écran). */
/** Streak : jours consécutifs avec session (hier inclus si pas de session aujourd'hui).
 *  Les jours sont découpés en Pacific/Tahiti, jamais en UTC (critère ST-04).
 *  Le pas est de 24 h exactes (ms) : insensible aux DST du fuseau local de l'appareil. */
const DAY_MS = 86400000;
function streak() {
  const count = streakFrom(allSessions());
  // DAT-02 : la série courante alimente la meilleure série persistée.
  if (count > 0) {
    try { if (count > getProgress().bestStreak) mergeProgress({ bestStreak: count }); } catch { /* lecture prioritaire */ }
  }
  return count;
}

/** Plus longue suite de jours Tahiti consécutifs présente dans l'historique. */
function longestStreakFrom(all) {
  const keys = [...new Set(all.map((s) => (s.date ? dayKeyTahiti(s.date) : null)).filter(Boolean))]
    .map((k) => Date.parse(`${k}T00:00:00Z`))
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let prev = null;
  for (const t of keys) {
    run = prev !== null && t - prev === DAY_MS ? run + 1 : 1;
    if (run > best) best = run;
    prev = t;
  }
  return best;
}

/** Meilleure série = max(persistée, recalculée) ; jamais de régression. */
function bestStreak() {
  const computed = Math.max(longestStreakFrom(allSessions()), streakFrom(allSessions()));
  const persisted = getProgress().bestStreak;
  if (computed > persisted) mergeProgress({ bestStreak: computed });
  return Math.max(computed, persisted);
}

function totalTime() {
  return getProgress().totalDuration ?? allSessions().reduce((s, x) => s + (x.elapsedDuration ?? x.duration ?? 0), 0);
}

/**
 * DAT-13 : moyenne par mode sur UNE clé composite (par défaut celle de la
 * carte « Record » du mode) — jamais de moyenne entre unités incompatibles.
 */
function avgPerMode(keys = {}) {
  const h = allSessions();
  const res = {};
  for (const m of ['challenge', 'fun', 'rythme']) {
    const key = keys[m] || defaultMetricKey(m);
    const list = h.filter((s) => s.completed !== false && s.mode === m && matchesKey(s, key));
    res[m] = list.length
      ? Math.round(list.reduce((s, x) => s + (x.score || 0), 0) / list.length * 10) / 10
      : 0;
  }
  return res;
}

/** Délai jusqu'au prochain jour de Tahiti (UTC-10, sans heure d'été). */
function nextTahitiDayDelay(date = new Date()) {
  const timestamp = new Date(date).getTime();
  const next = new Date(timestamp);
  next.setUTCHours(10, 0, 0, 0);
  if (next.getTime() <= timestamp) next.setUTCDate(next.getUTCDate() + 1);
  return Math.max(1, next.getTime() - timestamp + 50);
}

/** Conditions explicites de chaque série : jamais de moyenne entre versions. */
function metricChoices() {
  const choices = new Map();
  const tempos = { sprint: 'Sprint', endurance: 'Endurance', cadence: 'Cadence max' };
  const speeds = { standard: 'Standard', rapide: 'Rapide', turbo: 'Très rapide' };
  for (const session of allSessions()) {
    if (session.completed === false) continue;
    const key = metricKeyOf(session);
    const version = Number(session.metricVersion) || 1;
    const boostMultiplier = session.mode === 'fun' ? session.boostMultiplier ?? null : undefined;
    const id = `${key}|v${version}${session.mode === 'fun' ? `|boost:${boostMultiplier ?? 'inconnu'}` : ''}`;
    if (!choices.has(id)) {
      const metric = session.mode === 'fun' ? 'fun' : session.metric || (session.tempo === 'cadence' ? 'peak' : 'count');
      const unit = scoreUnit(metric);
      const label = [MODE_LABELS[session.mode] || 'Session',
        session.mode === 'challenge' ? tempos[session.tempo] || 'Ancienne configuration' : '',
        `${Math.round((session.duration || 30000) / 1000)} s`,
        session.mode === 'challenge' ? speeds[session.speed] || 'Standard' : '',
        session.mode === 'fun' ? boostMultiplier === null ? 'boost non enregistré' : `boost ×${boostMultiplier}` : '',
        unit, `mesure v${version}`].filter(Boolean).join(' · ');
      choices.set(id, { id, key, version, metric, unit, label, boostMultiplier, sessions: 0, last: '' });
    }
    const entry = choices.get(id);
    entry.sessions++;
    if (String(session.date || '') > entry.last) entry.last = String(session.date || '');
  }
  return [...choices.values()].sort((a, b) => b.sessions - a.sessions || b.last.localeCompare(a.last));
}

/** Clé composite la plus pratiquée (égalité : la plus récente). */
function dominantMetricKey() {
  const counts = new Map();
  for (const s of allSessions()) {
    if (s.completed === false) continue;
    const key = s.metricKey || metricKeyOf(s);
    const entry = counts.get(key) || { n: 0, last: '' };
    entry.n++;
    if (String(s.date || '') > entry.last) entry.last = String(s.date || '');
    counts.set(key, entry);
  }
  let best = null;
  for (const [key, e] of counts) {
    if (!best || e.n > best.n || (e.n === best.n && e.last > best.last)) best = { key, ...e };
  }
  return best ? best.key : null;
}

/**
 * Courbe : score moyen par jour sur les n derniers jours (découpe Tahiti),
 * filtré par clé composite (DAT-13) ; par défaut la clé la plus pratiquée.
 */
function progression(days, metricKey = dominantMetricKey(), metricVersion = null, boostMultiplier = undefined) {
  const h = metricKey ? allSessions().filter((s) => s.completed !== false && matchesKey(s, metricKey)
    && (metricVersion === null || (Number(s.metricVersion) || 1) === metricVersion)
    && (boostMultiplier === undefined || (s.boostMultiplier ?? null) === boostMultiplier)) : [];
  const today = now();
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getTime() - i * DAY_MS);
    const key = dayKeyTahiti(d);
    const daySessions = h.filter((s) => s.date && dayKeyTahiti(s.date) === key);
    const scores = daySessions.map((s) => Number(s.score)).filter((v) => Number.isFinite(v) && v >= 0);
    out.push({
      date: key,
      score: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 100) / 100 : null,
      sessions: scores.length
    });
  }
  return out;
}

/* ---------- Succès (16, CDC §10.6) ---------- */

const ACHIEVEMENTS = [
  { id: 'premier10', icon: '🌟', label: 'Premier 10', desc: 'Atteindre 10 roulements', mode: 'challenge', test: (s, all) => s.mode === 'challenge' && s.count >= 10 },
  { id: 'pahu', icon: '🥁', label: 'Le pahu s’emballe', desc: 'Cadence > 4 tours/s', mode: 'challenge', test: (s) => s.mode === 'challenge' && s.peak > 4 },
  { id: 'robot', icon: '🤖', label: 'Le robot', desc: 'Régularité > 95%', mode: 'challenge', test: (s) => s.mode === 'challenge' && s.regularity > 0.95 },
  { id: 'machine', icon: '🌀', label: 'Rythme de machine à laver', desc: 'Régularité > 90% et cadence stable', mode: 'challenge', test: (s) => s.mode === 'challenge' && s.regularity > 0.9 && s.cadence > 1 },
  { id: 'marathonien', icon: '🏃', label: 'Marathonien', desc: '> 100 roulements en 60s', mode: 'challenge', test: (s) => s.mode === 'challenge' && s.duration >= 60000 && s.count > 100 },
  { id: 'pluie', icon: '🌧️', label: 'J’ai dansé sous la pluie', desc: 'Session un jour de pluie', mode: 'all', special: true, test: () => false /* météo — réservé à une future feature, exclu du total déblocable */ },
  { id: 'feu', icon: '🔥', label: 'Feu de camp', desc: '5 sessions en 5 jours (streak)', mode: 'all', test: (s, all) => streakFrom(all) >= 5 },
  { id: 'dimanche', icon: '☀️', label: 'Danseur du dimanche', desc: 'Session un dimanche', mode: 'all', test: (s) => s.date && tahitiWeekday(s.date) === 0 },
  { id: 'matinal', icon: '🌅', label: 'Oiseau matinal', desc: 'Session avant 8h', mode: 'all', test: (s) => s.date && tahitiHour(s.date) < 8 },
  { id: 'noceur', icon: '🌃', label: 'Noceur', desc: 'Session après minuit', mode: 'all', test: (s) => s.date && tahitiHour(s.date) < 4 },
  // NB : le champ `corrected` (correction manuelle du score) est mort — l'UI
  // « Correction ± » a été retirée (CODE-DOCUMENTATION-DELTA) et aucun code ne
  // pose corrected:true. L'ancien test était trivial (toujours vrai après
  // 3 sessions) : le succès est redéfini sur une métrique réelle, battre son
  // record — l'esprit « perfectionniste » (pousser sa perf) est conservé.
  { id: 'perfectionniste', icon: '✨', label: 'Perfectionniste', desc: 'Battre ton record 3 fois', mode: 'all', test: (s, all) => all.filter((x) => x.recordBreak).length >= 3 },
  { id: 'exploreur', icon: '🗺️', label: 'Explorateur', desc: 'Essayer les 3 modes', mode: 'all', test: (s, all) => new Set(all.map((x) => x.mode)).size >= 3 },
  { id: 'partageur', icon: '📤', label: 'Partageur', desc: 'Partager 3 sessions', mode: 'all', test: (s, all) => all.filter((x) => x.shared).length >= 3 },
  { id: 'roiFun', icon: '👑', label: 'Roi du Fun', desc: '500 points Fun en une session', mode: 'fun', test: (s) => s.mode === 'fun' && s.score >= 500 },
  { id: 'machineFun', icon: '🤩', label: 'Machine à Fun', desc: '1000 points Fun cumulés', mode: 'fun', test: (s, all) => all.filter((x) => x.mode === 'fun').reduce((a, b) => a + (b.pointsFun || 0), 0) >= 1000 },
  // Note : challengesWon est compté en fin de session (max 1 défi actif à l'arrêt) —
  // « 5 défis relevés » = 5 sessions Fun terminées avec un défi actif réussi.
  { id: 'defi', icon: '🎯', label: 'Défi relevé', desc: 'Réussir 5 défis surprises', mode: 'fun', test: (s, all) => all.filter((x) => x.challengesWon).reduce((a, b) => a + (b.challengesWon || 0), 0) >= 5 }
];

function streakFrom(all) {
  const days = new Set(all.map((s) => (s.date ? dayKeyTahiti(s.date) : null)).filter(Boolean));
  let count = 0;
  const d = now();
  if (!days.has(dayKeyTahiti(d))) d.setTime(d.getTime() - DAY_MS);
  while (days.has(dayKeyTahiti(d))) { count++; d.setTime(d.getTime() - DAY_MS); }
  return count;
}

/**
 * Retourne les succès débloqués + progression %. DAT-03 : un succès débloqué
 * est persisté (ids) et n'est jamais retiré, même si l'historique qui l'a
 * prouvé est ensuite tronqué ou évincé.
 */
function achievements() {
  const all = allSessions();
  // Les succès « spéciaux » (ex. météo) ne comptent pas dans le total déblocable
  const real = ACHIEVEMENTS.filter((a) => !a.special);
  const persisted = new Set(getProgress().achievements);
  const unlocked = [];
  const fresh = [];
  for (const a of real) {
    if (persisted.has(a.id)) { unlocked.push(a); continue; }
    if (all.some((s) => a.test(s, all))) { unlocked.push(a); fresh.push(a.id); }
  }
  if (fresh.length) mergeProgress({ achievements: [...persisted, ...fresh] });
  return {
    unlocked,
    locked: real.filter((a) => !unlocked.some((item) => item.id === a.id)),
    count: unlocked.length,
    total: real.length,
    pct: Math.round((unlocked.length / real.length) * 100)
  };
}

/* ---------- Niveaux de maîtrise (GA-04/GA-08) ---------- */

const LEVELS = [
  { id: 'debutant', label: 'Découverte', min: 0, icon: '🌱' },
  { id: 'confirme', label: 'Pratique régulière', min: 10, icon: '🌺' },
  { id: 'expert', label: 'Pratique assidue', min: 30, icon: '🏆' }
];

function masteryLevel() {
  const all = allSessions();
  // DAT-02 : nombre de sessions non régressif (historique borné à 200).
  const sessions = Math.max(all.length, getProgress().totalSessions);
  // Régularité moyenne calculée UNIQUEMENT sur les sessions qui la mesurent
  // réellement (Challenge/Rythmé). Fun stocke regularity: 0 (pas de métrique,
  // fun.js) — inclure ces sessions dans la moyenne bloquerait un joueur Fun
  // pur à « Confirmé » pour toujours (Expert exige ≥ 70%).
  const regSessions = all.filter((x) => (x.regularity || 0) > 0);
  const avgReg = regSessions.length
    ? regSessions.reduce((s, x) => s + (x.regularity || 0), 0) / regSessions.length
    : 0;
  let level = LEVELS[0];
  for (const l of LEVELS) {
    if (sessions >= l.min) level = l;
  }
  // Expert exige aussi une régularité moyenne ≥ 70% — mais uniquement si le
  // joueur a des sessions qui la mesurent (pas de gate sur une métrique absente).
  if (level.id === 'expert' && regSessions.length > 0 && avgReg < 0.7) level = LEVELS[1];
  // Progression vers le niveau suivant
  const next = LEVELS[LEVELS.indexOf(level) + 1] || null;
  const progress = next
    ? Math.min(100, Math.round((sessions / next.min) * 100))
    : 100;
  return { level, next, progress, sessions, avgReg };
}

/* ---------- Export CSV ---------- */

// Échappe une cellule CSV selon la RFC 4180 et durcit l'injection de
// formules tableur (Excel/LibreOffice/Sheets) : toute valeur commençant par
// =, +, -, @ ou contenant un séparateur (, " \n \r) est enveloppée de quotes,
// ses " doublées, et un préfixe "'" neutre (ZWNBSP) est posé devant les
// préfixes dangereux pour qu'Excel les traite comme du texte et non une
// formule. Sans ça, une date importée "=HYPERLINK(...)" ouvre un lien
// arbitraire à l'ouverture du CSV.
const CSV_DANGER = /^[=+\-@]/;
function csvCell(value) {
  const s = value == null ? '' : String(value);
  const needQuote = /[",\r\n]/.test(s) || CSV_DANGER.test(s);
  let out = s.replace(/"/g, '""');
  if (CSV_DANGER.test(out)) out = "'" + out; // préfixe de neutralisation
  return needQuote ? `"${out}"` : out;
}

function exportCSV() {
  const h = allSessions();
  const header = 'date,mode,score,points_fun,cadence,regularite,duree_s,record,tempo,vitesse,metrique,unite,version_mesure,duree_active_s,session_complete,boost_fun\n';
  const rows = h.map((s) => [
    s.date || '',
    s.mode || '',
    s.score ?? '',
    s.pointsFun ?? '',
    (s.cadence ?? '').toFixed ? s.cadence.toFixed(2) : s.cadence ?? '',
    s.regularity != null ? Math.round(s.regularity * 100) + '%' : '',
    s.duration ? Math.round(s.duration / 1000) : '',
    s.recordBreak ? 'oui' : '',
    s.tempo || '', s.speed || '', s.metric || (s.mode === 'fun' ? 'fun' : 'count'),
    scoreUnit(s.mode === 'fun' ? 'fun' : s.metric), Number(s.metricVersion) || 1,
    s.elapsedDuration == null ? '' : Math.round(s.elapsedDuration / 100) / 10,
    s.completed === false ? 'non' : 'oui', s.boostMultiplier ?? ''
  ].map(csvCell).join(',')).join('\n');
  return header + rows;
}

function downloadCSV() {
  const csv = exportCSV();
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = exportFileName('stats', 'csv');
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------- Système de Grades Arcade (Résultats) ---------- */

const ARCADE_RANKS = [
  { rank: 'S+', title: "Taote Fa'arapu", minCadence: 3.6, minScore: 50, color: '#FFD700', glow: 'rgba(255, 215, 0, 0.6)' },
  { rank: 'S',  title: 'Danseur Étoile', minCadence: 2.8, minScore: 35, color: '#FF2E7E', glow: 'rgba(255, 46, 126, 0.6)' },
  { rank: 'A',  title: "Ari'i du Rythme", minCadence: 2.0, minScore: 22, color: '#00F0FF', glow: 'rgba(0, 240, 255, 0.6)' },
  { rank: 'B',  title: 'Apprenti Danseur', minCadence: 1.3, minScore: 12, color: '#22C55E', glow: 'rgba(34, 197, 94, 0.6)' },
  { rank: 'C',  title: 'Échauffement',   minCadence: 0,   minScore: 0,  color: '#A1A1AA', glow: 'rgba(161, 161, 170, 0.4)' }
];

function arcadeRank(session = {}) {
  if (session.recordBreak) {
    return ARCADE_RANKS[0]; // S+ automatique si record battu !
  }
  const cadence = Number(session.cadence) || 0;
  const score = Number(session.score) || 0;
  // Fun score est sur échelle différente (ex. 100+ pts)
  const effectiveScore = session.mode === 'fun' ? (session.pointsFun || score) / 2.5 : score;

  // P1-03 : S+ / S exigeaient cadence OU score → Fun 500 pts (eff. 200) donnait S+ même immobile. On exige les deux pour les grades supérieurs.
  for (const r of ARCADE_RANKS) {
    const needBoth = r.rank === 'S+' || r.rank === 'S';
    const ok = needBoth
      ? (cadence >= r.minCadence && effectiveScore >= r.minScore)
      : (cadence >= r.minCadence || effectiveScore >= r.minScore);
    if (ok) return r;
  }
  return ARCADE_RANKS[ARCADE_RANKS.length - 1];
}

/* ---------- Passeport du Danseur (XP & Niveaux) ---------- */

function dancerPassport() {
  const h = allSessions();
  // 50 XP de base par run + score (sessionXP) ; DAT-02 : max(persistée, recalculée).
  const recomputed = h.reduce((sum, s) => sum + sessionXP(s), 0);
  const totalXP = Math.max(recomputed, getProgress().xp);

  let rank = 'Premiers pas';
  let crown = '🥉';
  let nextRankXP = 250;
  let progressPct = 0;

  if (totalXP >= 1000) {
    rank = 'Pratique assidue';
    crown = '👑';
    nextRankXP = 2500;
    progressPct = Math.min(100, Math.round(((totalXP - 1000) / 1500) * 100));
  } else if (totalXP >= 250) {
    rank = 'Élan régulier';
    crown = '🥈';
    nextRankXP = 1000;
    progressPct = Math.min(100, Math.round(((totalXP - 250) / 750) * 100));
  } else {
    progressPct = Math.min(100, Math.round((totalXP / 250) * 100));
  }

  return { totalXP, rank, crown, nextRankXP, progressPct };
}

/* ---------- Historique (filtres, suppression) ---------- */

function sessionsByMode(mode) {
  const h = allSessions();
  return mode === 'all' ? [...h].reverse() : h.filter((s) => s.mode === mode).reverse();
}

export {
  records, streak, bestStreak, totalTime, avgPerMode, progression, dominantMetricKey,
  achievements, downloadCSV, sessionsByMode,
  MODE_LABELS, masteryLevel, arcadeRank, dancerPassport,
  dayKeyTahiti, exportFileName, __setNow, nextTahitiDayDelay, metricChoices
};
