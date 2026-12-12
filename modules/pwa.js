/* ============================================================
   ORI-CHALLENGE — PWA (Feature 6)
   Source : ROADMAP Feature 6 (module pwa.js), PLAN-REFONTE §15.21
   Manifest : fichier unique `manifest.json` lié dans index.html
   (PW-01). Service worker (cache-first offline), prompt
   d'installation silencieux (géré par le navigateur).

   Flux de mise à jour (SEC-07 / DAT-01) : le SW ne fait plus de
   skipWaiting() automatique. Un nouveau SW attend ; la bannière
   propose la mise à jour ; le clic poste SKIP_WAITING au SW en
   attente, puis la page se recharge sur `controllerchange`.
   Pendant une session (caméra/compteur), rien n'est appliqué : la
   demande est mémorisée et exécutée de façon DIFFÉRÉE après
   setPwaSessionActive(false) — jamais de reload synchrone, pour ne
   pas interrompre la sauvegarde en cours de l'appelant.
   ============================================================ */

const UPDATE_DEFERRED_TEXT = 'Mise à jour prête — elle sera appliquée après la session.';

let registration = null;
let reloadOnControllerChange = false;
let deferredInstallPrompt = null;
let sessionActive = false;
let updateWaitingForSession = false;
let updateButtonBound = false;
let deferredApplyTimer = null;
let offlineModel = 'lite';
let offlineStatusRequest = 0;

/** Demande au SW ses caches réels, sans déduire l'offline du réglage mémorisé.
 * Partagé avec le diagnostic L8 ; null si le SW ne répond pas. */
async function queryOfflineStatus(worker = navigator.serviceWorker?.controller || registration?.active) {
  let status = null;
  if (worker?.postMessage && typeof MessageChannel !== 'undefined') {
    status = await new Promise((resolve) => {
      const channel = new MessageChannel();
      const finish = (value) => {
        clearTimeout(timer);
        channel.port1.close();
        channel.port2.close();
        resolve(value);
      };
      const timer = setTimeout(() => finish(null), 2500);
      channel.port1.onmessage = (event) => finish(event.data?.type === 'OFFLINE_STATUS' ? event.data : null);
      try { worker.postMessage({ type: 'GET_OFFLINE_STATUS' }, [channel.port2]); }
      catch { finish(null); }
    });
  }
  return status;
}

async function refreshOfflineStatus(model = offlineModel) {
  offlineModel = model === 'full' ? 'full' : 'lite';
  const request = ++offlineStatusRequest;
  const element = document.querySelector('#set-offline-status');
  if (!element) return null;
  element.dataset.ready = 'false';
  element.textContent = 'Vérification de la disponibilité hors ligne…';
  const worker = navigator.serviceWorker?.controller || registration?.active;
  const status = await queryOfflineStatus(worker);
  if (request !== offlineStatusRequest) return status;
  element.dataset.ready = String(Boolean(status?.shellReady && (offlineModel !== 'full' || status.fullReady)));
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') {
    element.textContent = 'Mode hors ligne indisponible dans ce contexte.';
  } else if (!worker) {
    element.textContent = 'Préparation hors ligne en cours. Garde l’application ouverte et connectée.';
  } else if (!status || status.unavailable) {
    element.textContent = 'Disponibilité hors ligne non vérifiée. Rouvre les réglages après la mise à jour.';
  } else if (!status.shellReady) {
    element.textContent = `Hors ligne incomplet : ${status.missingCount} fichier(s) nécessaire(s) absent(s). Reconnecte-toi et recharge l’application.`;
  } else if (offlineModel === 'full' && !status.fullReady) {
    element.textContent = 'Modèle Précis indisponible hors ligne. Lance une session en ligne pour le préparer, ou choisis Équilibré.';
  } else {
    element.textContent = `Interface et analyse ${offlineModel === 'full' ? 'Précis' : 'Équilibré'} prêtes hors ligne. Le navigateur peut libérer ce stockage.`;
  }
  return status;
}

// Applique la mise à jour : active le SW en attente (le reload suit sur
// controllerchange) ou, si le nouveau SW contrôle déjà la page, recharge.
function applyUpdate() {
  const waiting = registration?.waiting;
  if (!waiting) {
    window.location.reload();
    return;
  }
  waiting.postMessage('SKIP_WAITING');
}

function deferUpdateUntilSessionEnd(banner) {
  updateWaitingForSession = true;
  const label = banner?.querySelector('span');
  if (label) label.textContent = UPDATE_DEFERRED_TEXT;
}

function onUpdateActionClick() {
  if (sessionActive) {
    deferUpdateUntilSessionEnd(document.querySelector('#pwa-update'));
    return;
  }
  applyUpdate();
}

function showUpdateAvailable() {
  const banner = document.querySelector('#pwa-update');
  if (!banner) return;
  banner.classList.remove('hidden');
  // Un seul écouteur, quel que soit le nombre de signaux de mise à jour
  // (SW déjà en attente au chargement, updatefound, controllerchange…).
  if (updateButtonBound) return;
  const action = document.querySelector('#pwa-update-action');
  if (!action) return;
  action.addEventListener('click', onUpdateActionClick);
  updateButtonBound = true;
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol === 'file:') return; // SW bloqué en file://
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      registration = reg;
      void refreshOfflineStatus();
      navigator.serviceWorker.ready?.then(() => refreshOfflineStatus()).catch(() => {});
      if (reg.waiting) showUpdateAvailable();
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          // hadController : la page était déjà contrôlée au chargement, donc
          // ce worker installé est une vraie mise à jour. Sans contrôleur
          // initial, il s'agit de la première installation — WebKit peut
          // signaler « installed » après la prise de contrôle, ce qui
          // affichait une fausse bannière bloquant la navigation.
          if (worker.state === 'installed' && hadController && navigator.serviceWorker.controller) {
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
    void refreshOfflineStatus();
    if (!reloadOnControllerChange) {
      reloadOnControllerChange = true;
      return;
    }
    if (sessionActive) {
      // Le nouveau SW a pris la main (autre onglet) : recharger plus tard.
      showUpdateAvailable();
      deferUpdateUntilSessionEnd(document.querySelector('#pwa-update'));
      return;
    }
    window.location.reload();
  });
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'OFFLINE_STATUS_CHANGED') void refreshOfflineStatus();
  });
  window.addEventListener('online', () => { void refreshOfflineStatus(); });
}

function setPwaSessionActive(value) {
  sessionActive = Boolean(value);
  // Exposé uniquement en mode développement (window.__oriDev = true) pour les tests E2E.
  if (typeof window !== 'undefined' && window.__oriDev) window.__oriSessionActive = sessionActive;
  if (sessionActive) {
    // Une nouvelle session démarre avant l'application différée : reporter.
    if (deferredApplyTimer !== null) {
      clearTimeout(deferredApplyTimer);
      deferredApplyTimer = null;
    }
    return;
  }
  if (!updateWaitingForSession || deferredApplyTimer !== null) return;
  // Jamais de reload synchrone (I4) : l'appelant termine d'abord sa pile
  // (sauvegarde, rendu du résultat) ; la mise à jour part à la tâche suivante.
  deferredApplyTimer = setTimeout(() => {
    deferredApplyTimer = null;
    if (sessionActive || !updateWaitingForSession) return;
    updateWaitingForSession = false;
    applyUpdate();
  }, 0);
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

export { registerSW, listenInstallPrompt, canInstall, promptInstall, setPwaSessionActive, refreshOfflineStatus, queryOfflineStatus };
