/* ============================================================
   ORI-CHALLENGE — STATS (Feature 5)
   Source : ROADMAP Feature 5, PLAN-REFONTE §10.5/§10.6
   Records par mode, streak, courbe 7j/30j/90j, temps total,
   16 succès, export CSV.
   ============================================================ */

import { getHistory } from './storage.js';

const MODE_LABELS = {
  challenge: 'Ori Challenge',
  fun: 'Fun',
  rythme: 'Rythmé'
};

/* ---------- Calculs ---------- */

function allSessions() {
  return getHistory();
}

function records() {
  const h = allSessions();
  const res = {};
  for (const m of ['challenge', 'fun', 'rythme']) {
    const list = h.filter((s) => s.mode === m);
    res[m] = list.reduce((max, s) => (typeof s.score === 'number' && s.score > max ? s.score : max), 0);
  }
  return res;
}

/** Streak : jours consécutifs avec session (hier inclus si pas de session aujourd'hui) */
function streak() {
  const h = allSessions();
  const days = new Set(h.map((s) => (s.date ? s.date.slice(0, 10) : null)).filter(Boolean));
  if (days.size === 0) return 0;
  let count = 0;
  const d = new Date();
  if (!days.has(iso(d))) d.setDate(d.getDate() - 1);
  while (days.has(iso(d))) {
    count++;
    d.setDate(d.getDate() - 1);
  }
  return count;
}

function iso(d) {
  return d.toISOString().slice(0, 10);
}

function totalTime() {
  return allSessions().reduce((s, x) => s + (x.duration || 0), 0);
}

function avgPerMode() {
  const h = allSessions();
  const res = {};
  for (const m of ['challenge', 'fun', 'rythme']) {
    const list = h.filter((s) => s.mode === m);
    res[m] = list.length
      ? Math.round(list.reduce((s, x) => s + (x.score || 0), 0) / list.length * 10) / 10
      : 0;
  }
  return res;
}

/** Courbe : score moyen par jour sur les n derniers jours */
function progression(days) {
  const h = allSessions();
  const now = new Date();
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = iso(d);
    const daySessions = h.filter((s) => s.date && s.date.slice(0, 10) === key);
    const scores = daySessions.map((s) => s.score || 0).filter((v) => v > 0);
    out.push({
      date: key,
      score: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0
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
  { id: 'dimanche', icon: '☀️', label: 'Danseur du dimanche', desc: 'Session un dimanche', mode: 'all', test: (s) => s.date && new Date(s.date).getDay() === 0 },
  { id: 'matinal', icon: '🌙', label: 'Oiseau matinal', desc: 'Session avant 8h', mode: 'all', test: (s) => s.date && new Date(s.date).getHours() < 8 },
  { id: 'noceur', icon: '🌃', label: 'Noceur', desc: 'Session après minuit', mode: 'all', test: (s) => s.date && new Date(s.date).getHours() < 4 },
  { id: 'perfectionniste', icon: '✨', label: 'Perfectionniste', desc: '3 sessions sans correction', mode: 'all', test: (s, all) => all.filter((x) => x.corrected).length === 0 && all.length >= 3 },
  { id: 'exploreur', icon: '🗺️', label: 'Exploreur', desc: 'Essayer les 3 modes', mode: 'all', test: (s, all) => new Set(all.map((x) => x.mode)).size >= 3 },
  { id: 'partageur', icon: '📤', label: 'Partageur', desc: 'Partager 3 sessions', mode: 'all', test: (s, all) => all.filter((x) => x.shared).length >= 3 },
  { id: 'roiFun', icon: '👑', label: 'Roi du Fun', desc: '500 points Fun en une session', mode: 'fun', test: (s) => s.mode === 'fun' && s.score >= 500 },
  { id: 'machineFun', icon: '🤩', label: 'Machine à Fun', desc: '1000 points Fun cumulés', mode: 'fun', test: (s, all) => all.filter((x) => x.mode === 'fun').reduce((a, b) => a + (b.pointsFun || 0), 0) >= 1000 },
  // Note : challengesWon est compté en fin de session (max 1 défi actif à l'arrêt) —
  // « 5 défis relevés » = 5 sessions Fun terminées avec un défi actif réussi.
  { id: 'defi', icon: '🎯', label: 'Défi relevé', desc: 'Réussir 5 défis surprises', mode: 'fun', test: (s, all) => all.filter((x) => x.challengesWon).reduce((a, b) => a + (b.challengesWon || 0), 0) >= 5 }
];

function streakFrom(all) {
  const days = new Set(all.map((s) => (s.date ? s.date.slice(0, 10) : null)).filter(Boolean));
  let count = 0;
  const d = new Date();
  if (!days.has(iso(d))) d.setDate(d.getDate() - 1);
  while (days.has(iso(d))) { count++; d.setDate(d.getDate() - 1); }
  return count;
}

/** Retourne les succès débloqués + progression % */
function achievements() {
  const all = allSessions();
  // Les succès « spéciaux » (ex. météo) ne comptent pas dans le total déblocable
  const real = ACHIEVEMENTS.filter((a) => !a.special);
  const unlocked = [];
  for (const a of real) {
    const ok = all.some((s) => a.test(s, all));
    if (ok) unlocked.push(a);
  }
  return {
    unlocked,
    count: unlocked.length,
    total: real.length,
    pct: Math.round((unlocked.length / real.length) * 100)
  };
}

/* ---------- Niveaux de maîtrise (GA-04/GA-08) ---------- */

const LEVELS = [
  { id: 'debutant', label: 'Débutant', min: 0, icon: '🌱' },
  { id: 'confirme', label: 'Confirmé', min: 10, icon: '🌺' },
  { id: 'expert', label: 'Expert', min: 30, icon: '🏆' }
];

function masteryLevel() {
  const all = allSessions();
  const sessions = all.length;
  const avgReg = all.length
    ? all.reduce((s, x) => s + (x.regularity || 0), 0) / all.length
    : 0;
  let level = LEVELS[0];
  for (const l of LEVELS) {
    if (sessions >= l.min) level = l;
  }
  // Expert exige aussi une régularité moyenne ≥ 70%
  if (level.id === 'expert' && avgReg < 0.7) level = LEVELS[1];
  // Progression vers le niveau suivant
  const next = LEVELS[LEVELS.indexOf(level) + 1] || null;
  const progress = next
    ? Math.min(100, Math.round((sessions / next.min) * 100))
    : 100;
  return { level, next, progress, sessions, avgReg };
}

/* ---------- Export CSV ---------- */

function exportCSV() {
  const h = allSessions();
  const header = 'date,mode,score,points_fun,cadence,regularite,duree_s,record\n';
  const rows = h.map((s) => [
    s.date || '',
    s.mode || '',
    s.score ?? '',
    s.pointsFun ?? '',
    (s.cadence ?? '').toFixed ? s.cadence.toFixed(2) : s.cadence ?? '',
    s.regularity != null ? Math.round(s.regularity * 100) + '%' : '',
    s.duration ? Math.round(s.duration / 1000) : '',
    s.recordBreak ? 'oui' : ''
  ].join(',')).join('\n');
  return header + rows;
}

function downloadCSV() {
  const csv = exportCSV();
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ori-challenge-stats-${iso(new Date())}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------- Historique (filtres, suppression) ---------- */

function sessionsByMode(mode) {
  const h = allSessions();
  return mode === 'all' ? [...h].reverse() : h.filter((s) => s.mode === mode).reverse();
}

export {
  allSessions, records, streak, totalTime, avgPerMode, progression,
  ACHIEVEMENTS, achievements, exportCSV, downloadCSV, sessionsByMode,
  MODE_LABELS, masteryLevel, LEVELS
};
