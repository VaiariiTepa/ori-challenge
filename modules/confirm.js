/* Small accessible confirmation dialog shared by navigation and destructive actions. */

let pending = null;
let pendingCancel = null;
const $ = (selector) => document.querySelector(selector);
import { openModal, closeModal } from './modal.js';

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
      closeModal(overlay);
      pending = null;
      pendingCancel = null;
      resolve(value);
    };
    const onAccept = () => close(true);
    const onCancel = () => close(false);
    pendingCancel = onCancel;
    accept?.addEventListener('click', onAccept, { once: true });
    cancel?.addEventListener('click', onCancel, { once: true });
    openModal(overlay, { initialFocus: '#confirm-cancel', onEscape: onCancel });
  });
  return pending;
}

function cancelPendingConfirmation() {
  if (!pendingCancel) return false;
  pendingCancel();
  return true;
}

export { confirmDialog, cancelPendingConfirmation };
