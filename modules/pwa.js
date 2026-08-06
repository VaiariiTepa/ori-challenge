/* ============================================================
   ORI-CHALLENGE — PWA (Feature 6)
   Source : ROADMAP Feature 6 (module pwa.js), PLAN-REFONTE §15.21
   Manifest, service worker (cache-first offline), détection
   standalone (installé), prompt d'installation.
   ============================================================ */

const MANIFEST = {
  name: 'Ori Challenge',
  short_name: 'Ori',
  description: 'Compte ton fa’arapu — défi, fun et rythme en ’Ori Tahiti',
  start_url: './index.html',
  scope: './',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#0A0A0A',
  theme_color: '#0A0A0A',
  icons: [
    {
      src: 'data:image/svg+xml,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">' +
        '<rect width="192" height="192" rx="40" fill="#0A0A0A"/>' +
        '<path d="M36 96 C 66 60, 90 60, 120 96 S 164 132, 164 96" fill="none" stroke="#E11D48" stroke-width="14" stroke-linecap="round"/>' +
        '</svg>'
      ),
      sizes: '192x192',
      type: 'image/svg+xml',
      purpose: 'any maskable'
    }
  ]
};

function injectManifest() {
  // On injecte un manifest en data URL (pas besoin de fichier séparé)
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify(MANIFEST));
  document.head.appendChild(link);
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol === 'file:') return; // SW bloqué en file://
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('[pwa] service worker non enregistré:', err.message);
    });
  });
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone === true;
}

let beforeInstallPrompt = null;
function listenInstallPrompt(onPrompt) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    beforeInstallPrompt = e;
    if (onPrompt) onPrompt(e);
  });
}

async function promptInstall() {
  if (!beforeInstallPrompt) return false;
  beforeInstallPrompt.prompt();
  await beforeInstallPrompt.userChoice;
  beforeInstallPrompt = null;
  return true;
}

export { injectManifest, registerSW, isStandalone, listenInstallPrompt, promptInstall, MANIFEST };
