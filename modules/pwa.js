/* ============================================================
   ORI-CHALLENGE — PWA (Feature 6)
   Source : ROADMAP Feature 6 (module pwa.js), PLAN-REFONTE §15.21
   Manifest : fichier unique `manifest.json` lié dans index.html
   (PW-01). Service worker (cache-first offline), prompt
   d'installation silencieux (géré par le navigateur).
   ============================================================ */

let registration = null;
let reloadOnControllerChange = false;
let deferredInstallPrompt = null;
let sessionActive = false;
let updateWaitingForSession = false;

function showUpdateAvailable() {
  const banner = document.querySelector('#pwa-update');
  if (!banner) return;
  banner.classList.remove('hidden');
  document.querySelector('#pwa-update-action')?.addEventListener('click', () => {
    if (sessionActive) {
      updateWaitingForSession = true;
      banner.querySelector('span').textContent = 'Mise à jour prête — elle sera appliquée après la session.';
      return;
    }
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
    if (sessionActive) {
      updateWaitingForSession = true;
      showUpdateAvailable();
      return;
    }
    window.location.reload();
  });
}

function setPwaSessionActive(value) {
  sessionActive = Boolean(value);
  // Exposé uniquement en mode développement (window.__oriDev = true) pour les tests E2E.
  if (typeof window !== 'undefined' && window.__oriDev) window.__oriSessionActive = sessionActive;
  if (!sessionActive && updateWaitingForSession) {
    updateWaitingForSession = false;
    window.location.reload();
  }
}

function listenInstallPrompt(onPrompt) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // v1 : silencieux — pas de bannière auto
    deferredInstallPrompt = e;
    if (onPrompt) onPrompt(e);
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    document.querySelector('#set-install')?.classList.add('hidden');
    document.querySelector('#set-install-help')?.replaceChildren(document.createTextNode('Application installée. Tu peux la relancer depuis ton écran d’accueil.'));
  });
}

function canInstall() {
  return Boolean(deferredInstallPrompt);
}

async function promptInstall() {
  if (!deferredInstallPrompt) return { outcome: 'unavailable' };
  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  await promptEvent.prompt();
  return promptEvent.userChoice;
}

export { registerSW, listenInstallPrompt, canInstall, promptInstall, setPwaSessionActive };
