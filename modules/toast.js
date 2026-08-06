/* ============================================================
   ORI-CHALLENGE — TOAST (notification courte partagée)
   Utilisé par main, fun, challenge, rythme.
   ============================================================ */

let _timer = null;

function showToast(msg, dur = 2200) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(_timer);
  _timer = setTimeout(() => t.classList.remove('show'), dur);
}

export { showToast };
