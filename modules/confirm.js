/* Small accessible confirmation dialog shared by navigation and destructive actions. */

let pending = null;
let pendingCancel = null;
let pendingKind = null;
const $ = (selector) => document.querySelector(selector);
import { openModal, closeModal } from './modal.js';

function showDialog({ title, text, confirmLabel, kind, acceptValue, cancelValue, mergeLabel = null }) {
  // Une confirmation destructive ne doit jamais recevoir la chaîne « merge »
  // d'un import déjà ouvert (chaîne truthy != accord de suppression).
  if (pending) return pendingKind === kind ? pending : Promise.resolve(cancelValue);
  const overlay = $('#confirm-overlay');
  if (!overlay) return Promise.resolve(kind === 'confirm' ? window.confirm(text || title) : cancelValue);
  $('#confirm-title').textContent = title;
  $('#confirm-text').textContent = text;
  $('#confirm-accept').textContent = confirmLabel;
  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden', 'false');

  pendingKind = kind;
  pending = new Promise((resolve) => {
    const accept = $('#confirm-accept');
    const cancel = $('#confirm-cancel');
    let merge = null;
    if (mergeLabel) {
      merge = document.createElement('button');
      merge.id = 'confirm-merge';
      merge.type = 'button';
      merge.className = 'btn-secondary';
      merge.textContent = mergeLabel;
      accept.parentNode.insertBefore(merge, accept);
    }
    const close = (value) => {
      accept?.removeEventListener('click', onAccept);
      cancel?.removeEventListener('click', onCancel);
      merge?.removeEventListener('click', onMerge);
      merge?.remove();
      overlay.classList.add('hidden');
      overlay.setAttribute('aria-hidden', 'true');
      closeModal(overlay);
      pending = null;
      pendingCancel = null;
      pendingKind = null;
      resolve(value);
    };
    const onAccept = () => close(acceptValue);
    const onCancel = () => close(cancelValue);
    const onMerge = () => close('merge');
    pendingCancel = onCancel;
    accept?.addEventListener('click', onAccept, { once: true });
    cancel?.addEventListener('click', onCancel, { once: true });
    merge?.addEventListener('click', onMerge, { once: true });
    openModal(overlay, { initialFocus: '#confirm-cancel', onEscape: onCancel });
  });
  return pending;
}

function confirmDialog({ title = 'Confirmer ?', text = '', confirmLabel = 'Confirmer' } = {}) {
  return showDialog({ title, text, confirmLabel, kind: 'confirm', acceptValue: true, cancelValue: false });
}

/** Trois issues distinctes : fermer/Échap/Annuler n'importe aucune donnée. */
function chooseImportMode({ text = '', empty = false } = {}) {
  return showDialog({ title: 'Importer les statistiques ?', text,
    confirmLabel: empty ? 'Restaurer le profil' : 'Remplacer', mergeLabel: 'Fusionner',
    kind: 'import', acceptValue: 'replace', cancelValue: null });
}

function cancelPendingConfirmation() {
  if (!pendingCancel) return false;
  pendingCancel();
  return true;
}

export { confirmDialog, chooseImportMode, cancelPendingConfirmation };
