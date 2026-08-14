/* Small accessible confirmation dialog shared by navigation and destructive actions. */

let pending = null;
const $ = (selector) => document.querySelector(selector);

function confirmDialog({ title = 'Confirmer ?', text = '', confirmLabel = 'Confirmer' } = {}) {
  if (pending) return pending;
  const overlay = $('#confirm-overlay');
  if (!overlay) return Promise.resolve(window.confirm(text || title));
  $('#confirm-title').textContent = title;
  $('#confirm-text').textContent = text;
  $('#confirm-accept').textContent = confirmLabel;
  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden', 'false');

  pending = new Promise((resolve) => {
    const accept = $('#confirm-accept');
    const cancel = $('#confirm-cancel');
    const close = (value) => {
      accept?.removeEventListener('click', onAccept);
      cancel?.removeEventListener('click', onCancel);
      overlay.classList.add('hidden');
      overlay.setAttribute('aria-hidden', 'true');
      pending = null;
      resolve(value);
    };
    const onAccept = () => close(true);
    const onCancel = () => close(false);
    accept?.addEventListener('click', onAccept, { once: true });
    cancel?.addEventListener('click', onCancel, { once: true });
    accept?.focus();
  });
  return pending;
}

export { confirmDialog };
