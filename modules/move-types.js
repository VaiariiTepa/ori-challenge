/* ============================================================
   ORI-CHALLENGE — MOVE-TYPES (détection des types de mouvement Fun)
   Source : PLAN-FIX-FONCTIONNEMENT §3.1
   Module PUR (aucune dépendance DOM) : testable directement en node.
   Vélocités normalisées par le torse, divisées par le dt réel →
   détection indépendante du FPS (prouvé par test-fun-fps-e2e).
   Étendu : tête, bassin, bras, mains, genoux, jambes (coude inclus).
   ============================================================ */

import { hasTrackingGap } from './motion-sample.js';

/* Joints suivis + seuils (unités normalisées/seconde, rapportées au torse).
   Un type est actif quand la SOMME des vélocités de ses joints dépasse le
   seuil. Les seuils sont calibrés pour laisser le bruit de pose (~0.1–0.2 u/s
   sur un corps stable) très en dessous. */
const MOVE_JOINTS = {
  tete:   { idx: [0],              thr: 0.55 },
  bassin: { idx: [23, 24],         thr: 0.50 },
  bras:   { idx: [13, 14, 15, 16], thr: 0.45 },
  mains:  { idx: [15, 16],         thr: 0.55 },
  genoux: { idx: [25, 26],         thr: 0.45 },
  jambes: { idx: [27, 28],         thr: 0.50 }
};

/* Score de base par type de mouvement (CDC §6.10 — étendu genoux/jambes/mains) */
export const MOVE_TYPES = {
  bassin:  { id: 'bassin',  label: 'Fa’arapu',    base: 10 },
  tete:    { id: 'tete',    label: 'Tête',        base: 12 },
  bras:    { id: 'bras',    label: 'Bras',        base: 15 },
  mains:   { id: 'mains',   label: 'Mains',       base: 12 },
  genoux:  { id: 'genoux',  label: 'Genoux',      base: 13 },
  jambes:  { id: 'jambes',  label: 'Jambes',      base: 15 },
  combine: { id: 'combine', label: 'Combinaison', base: 25 }
};

function cloneLm(lm) {
  return lm.map((p) => p ? ({ x: p.x, y: p.y, visibility: p.visibility }) : null);
}

/**
 * Détecte les types de mouvement actifs entre la frame précédente et la frame
 * courante. `state` est un objet mutable { prevLm, prevT } — le module Fun
 * passe son objet `fun` (qui possède déjà ces deux champs).
 * @returns {{ types: Set<string>, speeds: Map<number, number> }}
 *   speeds : vélocité par index de joint (unités normalisées/seconde) —
 *   sert à ancrer les effets sur le joint le plus rapide.
 */
export function detectMoveTypes(lm, torso, t, state) {
  const types = new Set();
  const speeds = new Map();
  if (!Array.isArray(lm) || !Number.isFinite(t) || !Number.isFinite(torso) || torso <= 0) {
    state.prevLm = state.prevT = null;
    return { types, speeds };
  }
  const previousT = state.prevT;
  state.prevT = t;
  if (!state.prevLm || !Number.isFinite(previousT) || hasTrackingGap(previousT, t)) {
    state.prevLm = cloneLm(lm);
    return { types, speeds };
  }
  // Une frame espacée de 200 ms représente 200 ms, jamais 125 ms. Les
  // interruptions plus longues ont déjà réinitialisé la base ci-dessus.
  const dt = Math.max((t - previousT) / 1000, 1 / 240);

  const vel = (i) => {
    const a = state.prevLm[i];
    const b = lm[i];
    if (!a || !b) return 0;
    if (![a.x, a.y, b.x, b.y].every(Number.isFinite)) return 0;
    if ((a.visibility ?? 1) < 0.35 || (b.visibility ?? 1) < 0.35) return 0;
    const dist = Math.hypot(b.x - a.x, b.y - a.y) / torso;
    return dist / dt; // vitesse /s, indépendante du nombre de frames/s
  };

  for (const [type, { idx, thr }] of Object.entries(MOVE_JOINTS)) {
    let sum = 0;
    for (const i of idx) {
      const v = vel(i);
      speeds.set(i, v);
      sum += v;
    }
    if (sum > thr) types.add(type);
  }

  state.prevLm = cloneLm(lm);
  return { types, speeds };
}
