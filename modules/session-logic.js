/* ============================================================
   ORI-CHALLENGE — SESSION-LOGIC (logique pure des flux de session)
   Fonctions sans caméra partagées par main/challenge/fun/rythme :
   défi du jour, bonus de centaine Fun, recommandation, retour de
   partage, horloge monotone, indicateur « corps partiel » et ordre
   de finalisation. Seule renderPartialBody touche au DOM.
   Testées par tests/test-d-session-logic.js.
   ============================================================ */

/* ---------- Défi du jour (MOD-07) ---------- */

/** Configuration imposée au lancement du défi du jour (« N en 15s »). */
export const DAILY_CONFIG = Object.freeze({ mode: 'challenge', tempo: 'sprint', duration: 15000 });

const DAILY_MIN_TARGET = 20;
const DAILY_TARGET_SPAN = 41; // cible dans [20, 60]

/** Hash déterministe de la clé de jour (même clé que dayKeyTahiti). */
function dailySeedFromKey(dayKey) {
  let h = 0;
  for (const ch of String(dayKey)) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

/** Objectif du défi pour un jour donné (stable toute la journée Tahiti). */
export function dailyTarget(dayKey) {
  return DAILY_MIN_TARGET + (dailySeedFromKey(dayKey) % DAILY_TARGET_SPAN);
}

/** Le défi du jour est-il réussi ? Seules les sessions Challenge Sprint 15 s
 *  (comptage) du jour comptent — jamais des points Fun ni une Endurance. */
export function isDailyDone(history, { todayKey, target, dayKeyOf }) {
  return (history || []).some((s) => s
    && s.completed !== false
    && s.mode === DAILY_CONFIG.mode
    && s.tempo === DAILY_CONFIG.tempo
    && Number(s.duration) === DAILY_CONFIG.duration
    && s.metric !== 'peak'
    && s.date && dayKeyOf(s.date) === todayKey
    && Number(s.score) >= target);
}

/* ---------- Mode Fun : bonus de centaine (MOD-08) ---------- */

const FUN_CENTURY = 100;
const FUN_CENTURY_BONUS = 10;

/** Bonus pour chaque centaine franchie entre `before` et `after` (points AVANT
 *  ajout du bonus lui-même, pour éviter une cascade dans le même événement). */
export function centuryBonus(before, after, perCentury = FUN_CENTURY_BONUS) {
  if (!Number.isFinite(before) || !Number.isFinite(after) || after <= before) return { centuries: 0, bonus: 0 };
  const centuries = Math.max(0, Math.floor(after / FUN_CENTURY) - Math.floor(before / FUN_CENTURY));
  return { centuries, bonus: centuries * perCentury };
}

/* ---------- Recommandation « Pour toi » (MOD-18) ---------- */

const RECO_MODES = ['challenge', 'fun', 'rythme'];

/**
 * Mode recommandé. Les scores ne sont jamais comparés entre unités (points
 * Fun vs tours) : chaque session est normalisée par le record de SA clé de
 * métrique, puis on moyenne par mode (« forme » ∈ [0, 1]).
 * Règle coach inchangée : si le mode le plus utilisé est déjà le plus fort,
 * on pousse vers le plus faible ; sinon on recommande le plus utilisé.
 */
export function recommendModeId(history, metricKeyOf) {
  const list = (history || []).filter((s) => s && RECO_MODES.includes(s.mode));
  if (list.length === 0) return 'challenge';
  const best = new Map();
  for (const s of list) {
    const key = metricKeyOf(s);
    const score = Number(s.score);
    if (Number.isFinite(score) && score > (best.get(key) || 0)) best.set(key, score);
  }
  const counts = { challenge: 0, fun: 0, rythme: 0 };
  const formSum = { challenge: 0, fun: 0, rythme: 0 };
  for (const s of list) {
    counts[s.mode]++;
    const rec = best.get(metricKeyOf(s)) || 0;
    const score = Number(s.score);
    formSum[s.mode] += rec > 0 && Number.isFinite(score) ? Math.max(0, score) / rec : 0;
  }
  const used = RECO_MODES.filter((m) => counts[m] > 0);
  const mostUsed = used.reduce((a, b) => (counts[b] > counts[a] ? b : a));
  const form = (m) => formSum[m] / counts[m];
  const strongest = used.reduce((a, b) => (form(b) > form(a) ? b : a));
  const weakest = used.reduce((a, b) => (form(b) < form(a) ? b : a));
  return mostUsed === strongest ? weakest : mostUsed;
}

/* ---------- Retour de partage (DAT-18) ---------- */

/**
 * Interprète le retour de share.js (ancienne forme `method:'webshare'` ou
 * nouvelle `method:'share'`). `shared` n'est vrai QUE pour un vrai partage
 * système ; un téléchargement ou une copie de lien n'est pas un partage.
 * kind : 'card' | 'video' | 'vs'.
 */
export function shareFeedback(res, kind) {
  const sharedNow = Boolean(res?.ok) && (res.method === 'share' || res.method === 'webshare');
  if (sharedNow) {
    return { shared: true, message: kind === 'vs' ? 'Défi partagé avec succès ! 🔥' : null };
  }
  if (res?.ok && res.method === 'clipboard') {
    return { shared: false, message: 'Lien de défi copié ! Envoie-le à tes amis ⚔️' };
  }
  if (res?.ok && res.method === 'download') {
    return { shared: false, message: kind === 'video' ? 'Partage indisponible : la vidéo a été téléchargée.' : 'Partage indisponible : la carte a été téléchargée.' };
  }
  if (res?.reason === 'cancelled') return { shared: false, message: 'Partage annulé.' };
  if (res?.reason === 'incomplete-session') return { shared: false, message: 'Termine la durée prévue avant de proposer un défi comparable.' };
  if (res?.reason === 'no-video') return { shared: false, message: 'Aucun replay vidéo disponible à partager.' };
  if (res?.reason === 'clipboard-denied') return { shared: false, message: 'Impossible de copier le lien de défi.' };
  return { shared: false, message: 'Partage indisponible sur ce navigateur.' };
}

/* ---------- Horloge monotone (MOD-18) ---------- */

/** Convertit un départ mesuré sur performance.now() en équivalent Date.now(),
 *  pour les consommateurs qui calculent `Date.now() - startAt` (watchdog,
 *  paintRec). Le temps écoulé reste celui de l'horloge monotone : un réglage
 *  de l'horloge système pendant le run ne le fausse plus. */
export function epochFromPerf(startPerf, nowPerf = performance.now(), nowEpoch = Date.now()) {
  return nowEpoch - (nowPerf - startPerf);
}

/** Durée active d'une tentative, distincte de son format configuré.
 * startPerf a déjà été décalé par les pauses communes. Un arrêt manuel
 * garde son activité réelle sans devenir un record sur une durée entière. */
export function sessionTiming(startPerf, duration, nowPerf = performance.now()) {
  if (![startPerf, duration, nowPerf].every(Number.isFinite) || duration <= 0) {
    return { elapsedDuration: 0, completed: false };
  }
  const elapsed = Math.max(0, nowPerf - startPerf);
  return { elapsedDuration: Math.min(duration, Math.floor(elapsed)), completed: elapsed >= duration };
}

/* ---------- Indicateur « corps partiel » (MOD-11) ---------- */

/** Suivi temporel de la visibilité en run : `update(t, ok)` renvoie true quand
 *  la visibilité est insuffisante depuis au moins `thresholdMs` (hystérésis :
 *  une frame isolée ratée n'affiche rien). */
export function createPartialBodyTracker(thresholdMs) {
  let badSince = null;
  let shown = false;
  return {
    update(t, ok) {
      if (ok) {
        badSince = null;
        shown = false;
      } else {
        if (badSince === null) badSince = t;
        shown = t - badSince >= thresholdMs;
      }
      return shown;
    },
    reset() { badSince = null; shown = false; }
  };
}

const PARTIAL_LABEL = '⚠️ Corps partiel';
const PARTIAL_ARIA = 'Corps partiellement visible : comptage en pause';

/** Affiche/masque l'état « corps partiel » dans l'indicateur caméra du HUD de
 *  run (#run-camera-state, région aria-live). Seule fonction DOM du module :
 *  le libellé caméra d'origine est mémorisé puis restauré. */
export function renderPartialBody(on) {
  if (typeof document === 'undefined') return;
  const el = document.querySelector('#run-camera-state');
  if (!el) return;
  const isOn = el.dataset.state === 'partial';
  if (Boolean(on) === isOn) return;
  if (on) {
    el.dataset.cameraLabel = el.textContent;
    el.dataset.cameraAria = el.getAttribute('aria-label') || '';
    el.textContent = PARTIAL_LABEL;
    el.setAttribute('aria-label', PARTIAL_ARIA);
    el.dataset.state = 'partial';
  } else {
    el.textContent = el.dataset.cameraLabel || '';
    if (el.dataset.cameraAria) el.setAttribute('aria-label', el.dataset.cameraAria);
    else el.removeAttribute('aria-label');
    delete el.dataset.state;
  }
}

/* ---------- Finalisation d'une session (I4 / DAT-01 / MOD-06 / DAT-09) ---------- */

/**
 * Ordre unique de fin de session (les boucles sont arrêtées par l'appelant) :
 * stopRecording → buildResult → persist (attendu) → persistVideo → render →
 * show ; en cas d'exception : onError(error, résultatÉventuel) ; dans tous les
 * cas : release() (ex. setPwaSessionActive(false), APRÈS la sauvegarde).
 * interrupted : stopRecording puis onInterrupted, sans aucune sauvegarde.
 */
export async function finalizeSession(steps) {
  let result = null;
  try {
    const blob = await steps.stopRecording();
    if (steps.interrupted) {
      steps.onInterrupted?.();
      return null;
    }
    result = await steps.buildResult(blob);
    await steps.persist(result);
    await steps.persistVideo?.(result, blob);
    steps.render(result);
    steps.show(result);
    return result;
  } catch (error) {
    try { steps.onError?.(error, result); } catch { /* le repli ne doit jamais casser la fin */ }
    return null;
  } finally {
    steps.release?.();
  }
}
