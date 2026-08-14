/* ============================================================
   ORI-CHALLENGE — PWA (Feature 6)
   Source : ROADMAP Feature 6 (module pwa.js), PLAN-REFONTE §15.21
   Manifest : fichier unique `manifest.json` lié dans index.html
   (PW-01). Service worker (cache-first offline), prompt
   d'installation silencieux (géré par le navigateur).
   ============================================================ */

let registration = null;
let reloadOnControllerChange = false;

function showUpdateAvailable() {
  const banner = document.querySelector('#pwa-update');
  if (!banner) return;
  banner.classList.remove('hidden');
  document.querySelector('#pwa-update-action')?.addEventListener('click', () => {
    const waiting = registration?.waiting;
    if (!waiting) return window.location.reload();
    waiting.postMessage('SKIP_WAITING');
  }, { once: true });
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol === 'file:') return; // SW bloqué en file://
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      registration = reg;
      if (reg.waiting) showUpdateAvailable();
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateAvailable();
          }
        });
      });
      reloadOnControllerChange = hadController;
    }).catch((err) => {
      console.warn('[pwa] service worker non enregistré:', err.message);
    });
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!reloadOnControllerChange) {
      reloadOnControllerChange = true;
      return;
    }
    window.location.reload();
  });
}

function listenInstallPrompt(onPrompt) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // v1 : silencieux — pas de bannière auto
    if (onPrompt) onPrompt(e);
  });
}

export { registerSW, listenInstallPrompt };
