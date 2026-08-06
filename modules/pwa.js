/* ============================================================
   ORI-CHALLENGE — PWA (Feature 6)
   Source : ROADMAP Feature 6 (module pwa.js), PLAN-REFONTE §15.21
   Manifest : fichier unique `manifest.json` lié dans index.html
   (PW-01). Service worker (cache-first offline), prompt
   d'installation silencieux (géré par le navigateur).
   ============================================================ */

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol === 'file:') return; // SW bloqué en file://
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('[pwa] service worker non enregistré:', err.message);
    });
  });
}

function listenInstallPrompt(onPrompt) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // v1 : silencieux — pas de bannière auto
    if (onPrompt) onPrompt(e);
  });
}

export { registerSW, listenInstallPrompt };
