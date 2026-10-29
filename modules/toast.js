/* ============================================================
   ORI-CHALLENGE — TOAST (notification courte partagée)
   Utilisé par main, fun, challenge, rythme, settings, history, packs.
   AUD-21 : durée proportionnelle à la longueur du message (bornée
   2,2 s – 6 s) et file d'attente : un nouveau message n'écrase plus
   celui en cours d'affichage (il s'affiche ensuite).
   ============================================================ */

const TOAST_MIN_MS = 2200;
const TOAST_MAX_MS = 6000;
const TOAST_MS_PER_CHAR = 60;   // ≈ 16 caractères lus par seconde
const TOAST_GAP_MS = 250;       // transition de sortie avant le message suivant
const TOAST_QUEUE_MAX = 3;      // messages en attente au plus (les plus anciens tombent)

let _timer = null;
let _current = null;            // message affiché (ou en transition de sortie)
const _queue = [];

/** Durée d'affichage : max(durée demandée, longueur × débit de lecture), bornée. */
function toastDuration(text, dur) {
  const wanted = Math.max(Number(dur) || 0, text.length * TOAST_MS_PER_CHAR);
  return Math.min(TOAST_MAX_MS, Math.max(TOAST_MIN_MS, wanted));
}

function showNext() {
  const t = document.getElementById('toast');
  const next = _queue.shift();
  if (!t || !next) {
    _current = null;
    return;
  }
  _current = next.text;
  t.textContent = next.text;
  t.classList.add('show');
  _timer = setTimeout(() => {
    t.classList.remove('show');
    _timer = setTimeout(() => {
      _timer = null;
      showNext();
    }, TOAST_GAP_MS);
  }, next.dur);
}

/**
 * Affiche `msg`. `dur` (ms, optionnel) = durée minimale souhaitée ; la durée
 * réelle tient compte de la longueur du texte. Si un toast est déjà visible,
 * le message est mis en file (doublons ignorés).
 */
function showToast(msg, dur) {
  if (!document.getElementById('toast')) return;
  const text = String(msg ?? '');
  if (!text) return;
  if (text === _current || _queue.some((q) => q.text === text)) return;
  if (_queue.length >= TOAST_QUEUE_MAX) _queue.shift();
  _queue.push({ text, dur: toastDuration(text, dur) });
  if (_current === null && _timer === null) showNext();
}

export { showToast };
