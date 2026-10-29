/* ============================================================
   ORI-CHALLENGE — VIDEO (Feature 2)
   Source : ROADMAP (module video.js), skill on-device-pose-counting
   Camera setup, cameraError(), cycle caméras, zoom reset,
   MediaRecorder (enregistrement 540×960), overlay canvas.
   ============================================================ */

import { computeVideoTransform, mapLandmark, visibleSourceRect, FIT } from './transform.js';
import { getSettings } from './storage.js';

export const video = document.createElement('video');
video.playsInline = true;
video.muted = true;
video.autoplay = true;

let stream = null;
let cameras = [];
let cameraIndex = 0;
let facing = 'user'; // 'environment' | 'user' — frontale par défaut pour se voir à l'écran
let mirror = false;
let currentDeviceId = null;
let activeTrack = null;
// Écouteurs de cycle de vie de la piste active (ended / mute / unmute).
let activeTrackHandlers = null;
let appRequestedFullscreen = false;
let portraitRequestPromise = null;

// CAM-19 : après un NotReadableError (capteur encore tenu par l'ancien flux ou
// une autre application), laisser le matériel se libérer avant le profil
// suivant. Une seule pause par ouverture : la latence totale reste bornée.
const NOT_READABLE_RETRY_DELAY_MS = 250;
// Délai laissé au matériel Android pour libérer l'encodeur entre l'arrêt de
// l'ancienne piste et l'ouverture de la nouvelle (flip).
const FLIP_RELEASE_DELAY_MS = 250;
// CAM-08 : iOS « mute » la piste lors d'une interruption système (appel,
// Siri, autre app caméra). Un mute bref arrive aussi pendant une
// renégociation : on ne signale l'interruption qu'au-delà de ce délai.
const CAMERA_MUTE_GRACE_MS = 1500;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function dispatchCameraEvent(type, detail) {
  try { document.dispatchEvent(new CustomEvent(type, { detail })); } catch { /* DOM facultatif */ }
}

const overlay = document.createElement('canvas');
// P0-3 (docs/AUDIT-CAMERA-POSE.md, cause C3) : fit par défaut = CONTAIN.
// Tant que la géométrie réelle de la source n'est pas connue, on ne rogne
// jamais : c'est le choix réversible. L'ancien défaut COVER figeait un zoom
// dès que les dimensions arrivaient après l'ouverture du flux.
let cameraFit = FIT.CONTAIN;
let sourceWidth = 0;
let sourceHeight = 0;

/** Profils progressifs : préférence portrait natif, puis dégradation douce. */
function buildCameraConstraintProfiles(useFacing, deviceId = null) {
  const device = deviceId ? { deviceId: { exact: deviceId } } : {};
  // P0-2 (docs/AUDIT-CAMERA-POSE.md, cause C2) :
  // 1. resizeMode 'none' — valeur « idéale », donc jamais bloquante. Sans
  //    elle, l'agent utilisateur peut choisir « crop-and-scale » et recadrer
  //    la sortie du capteur pour satisfaire les autres contraintes : c'est la
  //    cause documentée du « preview zoomé ». On traduit enfin en contrainte
  //    réelle l'intention « pas de crop-and-scale » qui n'était qu'en commentaire.
  // 2. Préférence portrait 720×1280 (et non plus le biais paysage 1280×720) :
  //    l'app s'affiche en portrait, le capteur ne doit pas être poussé vers un
  //    mode paysage. Toujours en « ideal » : une webcam purement paysage
  //    recevra son mode natif le plus proche, sans échec ni recadrage.
  // 3. Toujours pas d'aspectRatio imposé : la composition 9:16 reste gérée
  //    par la CSS/le canvas (décision conservée, voir test-camera-portrait.py).
  const portraitNative = {
    facingMode: { ideal: useFacing },
    width: { ideal: 720 },
    height: { ideal: 1280 },
    frameRate: { ideal: 30, max: 30 },
    resizeMode: 'none'
  };
  // Deuxième profil : mêmes préférences, résolution laissée au matériel.
  const nativeLoose = {
    facingMode: { ideal: useFacing },
    frameRate: { ideal: 30 },
    resizeMode: 'none'
  };
  // Troisième profil : tolérant (navigateur ancien qui rejette resizeMode).
  const flexible = {
    facingMode: { ideal: useFacing },
    frameRate: { ideal: 30 }
  };
  return [
    { ...portraitNative, ...device },
    { ...nativeLoose, ...device },
    { ...flexible, ...device },
    deviceId ? device : true
  ].map((videoConstraints) => ({ audio: false, video: videoConstraints }));
}

function resolveCameraFit(width, height) {
  // P0-3 : dimensions inconnues → CONTAIN (jamais de rognage à l'aveugle).
  // P4-0 (Phase 2 plan précision) : toujours CONTAIN, même en portrait.
  // Le fa'arapu se compte aux hanches (centre du corps) — rogner la tête
  // ou les pieds n'aide pas le comptage mais fait perdre des landmarks
  // périphériques qui renforcent la détection du squelette. COVER zoomait
  // artificiellement de 15-40 % sur les sources portrait (ratio < 0.82) et
  // rognait le corps. CONTAIN montre le corps entier : l'utilisateur voit
  // exactement ce que l'IA voit, et MediaPipe a tous les landmarks.
  if (!(width > 0) || !(height > 0)) return FIT.CONTAIN;
  return FIT.CONTAIN;
}

function applyCameraFit() {
  const hosts = [...document.querySelectorAll('#cal-video-host, #run-stage')];
  hosts.forEach((host) => { host.dataset.videoFit = cameraFit; });
  video.dataset.videoFit = cameraFit;
}

/**
 * P0-3 : recalcule le fit dès que la géométrie change. Avant, cameraFit
 * n'était évalué qu'à l'ouverture du flux ; si les dimensions n'étaient pas
 * encore connues à ce moment (track.getSettings() vide, loadedmetadata non
 * tiré au bout du délai de 1,5 s), le repli restait appliqué TOUTE la
 * session. Les écouteurs sont posés UNE fois au chargement du module —
 * jamais dans openCamera(), sinon chaque flip/recalibration empilerait des
 * listeners (fuite déjà corrigée ailleurs, ne pas la réintroduire).
 */
function recomputeFit() {
  const next = resolveCameraFit(video.videoWidth || sourceWidth, video.videoHeight || sourceHeight);
  if (next !== cameraFit) {
    cameraFit = next;
    applyCameraFit();
  }
}

/* CAM-14 : boîte du conteneur vidéo mise en cache. currentVisibleView() est
   appelée à chaque frame par les modes : un getBoundingClientRect() par frame
   force un recalcul de mise en page. La mesure est donc gardée tant que le
   conteneur ne change pas, et invalidée sur resize / orientationchange /
   ResizeObserver (changement de taille du conteneur lui-même). */
let hostBoxCache = null; // { host, width, height }
let hostResizeObserver = null;

function invalidateHostBox() {
  hostBoxCache = null;
}

function observeHost(host) {
  if (typeof ResizeObserver !== 'function') return;
  try {
    if (!hostResizeObserver) hostResizeObserver = new ResizeObserver(invalidateHostBox);
    hostResizeObserver.disconnect();
    hostResizeObserver.observe(host);
  } catch { /* ResizeObserver indisponible : resize/orientation suffisent */ }
}

function hostBox(host) {
  if (hostBoxCache && hostBoxCache.host === host) return hostBoxCache;
  const box = host.getBoundingClientRect();
  // Conteneur masqué (largeur nulle) : ne rien mettre en cache, remesurer ensuite.
  if (!(box.width > 0) || !(box.height > 0)) return null;
  hostBoxCache = { host, width: box.width, height: box.height };
  observeHost(host);
  return hostBoxCache;
}

function onViewportChange() {
  invalidateHostBox();
  recomputeFit();
}

if (typeof video.addEventListener === 'function') {
  video.addEventListener('loadedmetadata', recomputeFit);
  // L'élément <video> émet son propre événement « resize » quand
  // videoWidth/videoHeight changent (renégociation dynamique de la piste).
  video.addEventListener('resize', recomputeFit);
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('orientationchange', () => {
    invalidateHostBox();
    setTimeout(onViewportChange, 250);
  });
}
try {
  const orientation = typeof screen !== 'undefined' ? screen.orientation : null;
  orientation?.addEventListener?.('change', () => {
    invalidateHostBox();
    setTimeout(onViewportChange, 250);
  });
} catch { /* orientation non disponible (navigateur ancien) */ }

/* ---------- Camera ---------- */

async function listCameras() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    cameras = devices.filter((d) => d.kind === 'videoinput');
  } catch {
    cameras = [];
  }
  return cameras;
}

function isFront(label = '') {
  return /front|user|face|avant|facetime/i.test(label);
}

function isBack(label = '') {
  return /back|rear|environment|arrière|principal|main|world/i.test(label);
}

function facingLabel(value) {
  return value === 'environment' ? 'Arrière' : 'Frontale';
}

function renderCameraIndicator() {
  const label = facingLabel(facing);
  document.querySelectorAll('#cal-camera-state, #run-camera-state').forEach((el) => {
    el.textContent = label;
    el.setAttribute('aria-label', `Caméra ${label.toLowerCase()}`);
  });
  document.querySelectorAll('#cal-flip, #run-flip').forEach((button) => {
    const next = facing === 'user' ? 'arrière' : 'frontale';
    button.setAttribute('aria-label', `Changer pour la caméra ${next}`);
    button.title = `Passer à la caméra ${next}`;
  });
}

function stopStream(target) {
  try { target?.getTracks?.().forEach((track) => track.stop()); } catch { /* ignore */ }
}

function detachTrackLifecycle(track = activeTrack) {
  if (track && activeTrackHandlers && track === activeTrack) {
    for (const [type, handler] of Object.entries(activeTrackHandlers.listeners)) {
      try { track.removeEventListener(type, handler); } catch { /* ignore */ }
    }
  }
  if (track === activeTrack) {
    if (activeTrackHandlers?.muteTimer) clearTimeout(activeTrackHandlers.muteTimer);
    activeTrack = null;
    activeTrackHandlers = null;
  }
}

/**
 * Cycle de vie de la piste active.
 * - ended : la piste est morte (caméra débranchée, révoquée) → interruption.
 * - mute/unmute (CAM-08) : iOS coupe temporairement la source (appel,
 *   Siri, autre application caméra) sans terminer la piste. Un mute qui
 *   dure plus de CAMERA_MUTE_GRACE_MS est traité comme une interruption ;
 *   l'unmute qui suit est une récupération (ori-camera-recovered).
 */
function attachTrackLifecycle(track) {
  detachTrackLifecycle();
  activeTrack = track;
  const state = { muteTimer: null, muteInterrupted: false, listeners: {} };
  state.listeners.ended = () => {
    dispatchCameraEvent('ori-camera-interrupted', { reason: 'ended' });
  };
  state.listeners.mute = () => {
    if (state.muteTimer) clearTimeout(state.muteTimer);
    state.muteTimer = setTimeout(() => {
      state.muteTimer = null;
      if (activeTrack !== track || track.muted === false || track.readyState === 'ended') return;
      state.muteInterrupted = true;
      dispatchCameraEvent('ori-camera-interrupted', { reason: 'muted' });
    }, CAMERA_MUTE_GRACE_MS);
  };
  state.listeners.unmute = () => {
    if (state.muteTimer) { clearTimeout(state.muteTimer); state.muteTimer = null; }
    if (!state.muteInterrupted || activeTrack !== track) return;
    state.muteInterrupted = false;
    dispatchCameraEvent('ori-camera-recovered', { reason: 'unmuted' });
  };
  activeTrackHandlers = state;
  for (const [type, handler] of Object.entries(state.listeners)) {
    try { track.addEventListener(type, handler); } catch { /* piste ancienne */ }
  }
}

function safeTrackSettings(track) {
  try { return track?.getSettings?.() || {}; } catch { return {}; }
}

/** Déduit l'état réel de la piste, sans faire confiance au seul souhait initial. */
function resolveFacing(track, fallback = 'user') {
  const settings = safeTrackSettings(track);
  const mode = String(settings.facingMode || '').toLowerCase();
  if (mode.includes('environment') || mode.includes('rear') || mode.includes('back')) {
    return 'environment';
  }
  if (mode.includes('user') || mode.includes('front')) {
    return 'user';
  }
  if (isBack(track?.label)) return 'environment';
  if (isFront(track?.label)) return 'user';
  return fallback;
}

/* ---------- Orientation portrait (fenêtre caméra, CP-06) ---------- */

/**
 * Demande le plein écran puis le verrouillage portrait.
 *
 * `screen.orientation.lock()` est refusé par plusieurs navigateurs lorsque la
 * page n'est pas en plein écran. La demande est donc lancée au début du geste
 * utilisateur qui ouvre la caméra. Sur iOS Safari, qui ne permet pas toujours
 * ces deux APIs dans une page web, le garde-fou CSS portrait reste actif.
 */
async function requestPortraitMode() {
  if (portraitRequestPromise) return portraitRequestPromise;
  portraitRequestPromise = (async () => {
    const root = document.documentElement;
    try {
      if (!document.fullscreenElement && typeof root.requestFullscreen === 'function') {
        await root.requestFullscreen({ navigationUI: 'hide' });
        appRequestedFullscreen = true;
      }
    } catch { /* plein écran non supporté ou geste utilisateur expiré */ }

    try {
      const orientation = typeof screen !== 'undefined' ? screen.orientation : null;
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('portrait');
      }
    } catch { /* verrouillage non supporté / non autorisé */ }
  })().finally(() => {
    portraitRequestPromise = null;
  });
  return portraitRequestPromise;
}

/** Verrouillage supplémentaire après chargement des métadonnées caméra. */
function lockPortrait() {
  try {
    const orientation = typeof screen !== 'undefined' ? screen.orientation : null;
    if (orientation && typeof orientation.lock === 'function') {
      const result = orientation.lock('portrait');
      if (result?.catch) result.catch(() => {});
    }
  } catch { /* non supporté / non autorisé */ }
}

/**
 * Mirroring caméra frontale (skill on-device-pose-counting : "apply
 * scaleX(-1) on the <video> and the overlay canvas"). Le score/timer restent
 * en <div> (non inversés) ; seuls la vidéo et les canvas squelette/particules
 * sont reflétés pour correspondre à l'effet miroir attendu en caméra frontale.
 *
 * P0-4 : le miroir des canvas est appliqué par CLASSE sur les conteneurs
 * (#cal-video-host / #run-stage) et non en style inline par canvas : un canvas
 * créé APRÈS l'ouverture de la caméra (ex. #magic-canvas au start du run)
 * hérite automatiquement du miroir. Rappeler applyMirror() après chaque
 * réattachement (attachVideoToStage, création du canvas magique).
 */
function applyMirror() {
  try {
    video.style.transform = mirror ? 'scaleX(-1)' : '';
    const hosts = [...document.querySelectorAll('#cal-video-host, #run-stage')];
    hosts.forEach((h) => h.classList.toggle('mirrored', mirror));
  } catch { /* ignore */ }
}

function unlockOrientation() {
  try {
    if (screen.orientation && typeof screen.orientation.unlock === 'function') {
      screen.orientation.unlock();
    }
  } catch { /* ignore */ }
}

let openPromise = null; // anti double-ouverture concurrente (P1.E)
let openPromiseGeneration = -1; // génération caméra à laquelle appartient openPromise (CAM-01)
let flipPromise = null;  // P0 5.3 : anti-flip concurrent (un seul flip à la fois)

// P0-3 (cycle de vie) : génération de session caméra. Incrémentée à chaque
// closeCamera(). Une ouverture en cours qui traverse un `await` (getUserMedia
// peut prendre plusieurs secondes si l'utilisateur hésite sur la permission)
// compare sa génération à celle du module : si elle est périmée, la caméra a
// été fermée entre-temps et il ne faut PLUS toucher à l'état global, sous
// peine de rallumer la caméra hors écran (bug de batterie et de
// confidentialité : le voyant reste allumé après avoir quitté).
let cameraGeneration = 0;

/** Résultat neutre d'une ouverture annulée (aucun état global muté). */
function cancelledOpenResult() {
  return { cancelled: true, mirror: false, fit: cameraFit, videoWidth: 0, videoHeight: 0 };
}

/**
 * Ouvre la caméra.
 *
 * Contrat I2 (CAM-01) : un appel ne reçoit JAMAIS la promesse d'une ouverture
 * périmée. Deux appels de la même génération partagent la même ouverture
 * (anti double getUserMedia, P1.E) ; mais si l'ouverture en cours appartient
 * à une génération fermée depuis (Back pendant la demande de permission puis
 * nouvelle entrée en calibration), on attend qu'elle se termine (elle coupe
 * son propre flux) puis on relance une ouverture neuve. Peut toujours
 * résoudre `{ cancelled: true }` si la caméra est fermée pendant l'attente :
 * les appelants testent `if (res?.cancelled) return;`.
 */
async function openCamera(opts = {}) {
  const generation = cameraGeneration;
  if (openPromise) {
    if (openPromiseGeneration === generation) return openPromise;
    const stalePromise = openPromise;
    try { await stalePromise; } catch { /* échec d'une ouverture périmée : sans objet ici */ }
    if (generation !== cameraGeneration) return cancelledOpenResult();
    return openCamera(opts);
  }
  const promise = openCameraNow(opts, generation).finally(() => {
    // Ne libérer le verrou que s'il désigne toujours CETTE ouverture.
    if (openPromise === promise) openPromise = null;
  });
  openPromise = promise;
  openPromiseGeneration = generation;
  return promise;
}

async function openCameraNow(opts, generation) {
  // Vrai si la caméra a été fermée pendant qu'on attendait. À vérifier
  // après CHAQUE point d'attente, jamais seulement à la fin.
  const stale = () => generation !== cameraGeneration;
  // Résultat neutre d'une ouverture annulée (contrat I2 ci-dessus).
  const cancelledOpen = cancelledOpenResult;
  // Le premier appel arrive normalement depuis un bouton utilisateur.
  // Lancer la demande avant getUserMedia maximise les chances que Safari /
  // Chrome conservent le geste pour requestFullscreen().
  void requestPortraitMode();
  const useFacing = opts.facing || facing;
  const deviceId = opts.deviceId;
  const previousStream = stream;
  let newStream;
  let lastError = null;
  const profiles = buildCameraConstraintProfiles(useFacing, deviceId);
  let hardwareReleaseWaited = false;
  for (const [profileIndex, constraints] of profiles.entries()) {
    try {
      newStream = await navigator.mediaDevices.getUserMedia(constraints);
      break;
    } catch (error) {
      lastError = error;
      // ÉTAPE 2 : si OverconstrainedError, on retente immédiatement avec
      // des contraintes minimales (facingMode + deviceId) avant d'échouer.
      // P1-2 : le fallback perdait deviceId {exact} → on le conserve si fourni.
      if (error?.name === 'OverconstrainedError') {
        try {
          newStream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              facingMode: { ideal: useFacing },
              deviceId: deviceId ? { exact: deviceId } : undefined,
              resizeMode: 'none'
            }
          });
          break;
        } catch (fallbackError) {
          lastError = fallbackError;
        }
      }
      // Une caméra choisie explicitement ne doit jamais être remplacée par
      // une autre. Les profils suivants gardent donc le même deviceId exact.
      if (deviceId && error?.name !== 'OverconstrainedError' && error?.name !== 'TypeError') break;
      if (error?.name === 'NotAllowedError' || error?.name === 'SecurityError') break;
      // P2-1 : vérifier stale après chaque await dans boucle getUserMedia — if(stale()) break
      if (stale()) break;
      // CAM-19 : capteur occupé → laisser le matériel se libérer avant le
      // profil suivant (une seule pause par ouverture).
      const hasNextProfile = profileIndex < profiles.length - 1;
      if (lastError?.name === 'NotReadableError' && hasNextProfile && !hardwareReleaseWaited) {
        hardwareReleaseWaited = true;
        await delay(NOT_READABLE_RETRY_DELAY_MS);
        if (stale()) break;
      }
    }
  }
  if (!newStream) {
    // Caméra fermée pendant les tentatives : ouverture annulée, pas une erreur.
    if (stale()) return cancelledOpen();
    throw lastError || new DOMException('Impossible d’ouvrir la caméra.', 'NotReadableError');
  }

  // P0-3 : la caméra a pu être fermée pendant getUserMedia (permission
  // lente, retour arrière). Le flux tout juste obtenu n'a plus de destinataire :
  // on le coupe immédiatement et on ne touche à AUCUN état global.
  if (stale()) {
    stopStream(newStream);
    return cancelledOpen();
  }

  const track = newStream?.getVideoTracks?.()[0];
  if (!track) {
    stopStream(newStream);
    throw new DOMException('Aucune piste vidéo disponible.', 'NotReadableError');
  }

  const settings = (() => { try { return track.getSettings?.() || {}; } catch { return {}; } })();
  sourceWidth = Number(settings.width) || video.videoWidth || 0;
  sourceHeight = Number(settings.height) || video.videoHeight || 0;
  cameraFit = resolveCameraFit(sourceWidth, sourceHeight);
  const actualFacing = resolveFacing(track, useFacing);
  let actualDeviceId = deviceId || null;
  try { actualDeviceId = track.getSettings?.().deviceId || actualDeviceId; } catch { /* ignore */ }

  // Le nouveau flux est prêt : seulement maintenant remplacer l'ancien.
  // En cas d'échec de getUserMedia, l'utilisateur garde donc sa caméra active.
  if (previousStream && previousStream !== newStream) stopStream(previousStream);
  stream = newStream;
  attachTrackLifecycle(track);
  video.srcObject = stream;

  mirror = opts.mirror !== undefined ? opts.mirror
    : actualFacing === 'user';
  facing = actualFacing;
  currentDeviceId = actualDeviceId;
  const knownIndex = cameras.findIndex((camera) => camera.deviceId && camera.deviceId === actualDeviceId);
  if (knownIndex >= 0) cameraIndex = knownIndex;

  // Reset zoom au champ le plus large (skill : caps.zoom.min)
  try {
    const caps = track.getCapabilities && track.getCapabilities();
    if (caps && caps.zoom && caps.zoom.min !== undefined) {
      await track.applyConstraints({ advanced: [{ zoom: caps.zoom.min }] });
    }
  } catch { /* zoom non supporté */ }
  // P2-2 : stale manquant après zoom await track.applyConstraints
  if (stale()) {
    detachTrackLifecycle();
    stopStream(newStream);
    stream = null;
    video.srcObject = null;
    return cancelledOpen();
  }

  // Attendre les métadonnées / pouvoir lire (P1.E)
  if (video.readyState < 1) {
    await new Promise((resolve) => {
      const onMeta = () => { video.removeEventListener('loadedmetadata', onMeta); resolve(); };
      video.addEventListener('loadedmetadata', onMeta);
      setTimeout(resolve, 1500); // timeout de sécurité (ne bloque jamais)
    });
  }
  // P0-3 : ce await peut durer 1,5 s. Si la caméra a été fermée pendant ce
  // temps, le flux qu'on vient d'attacher n'a plus de destinataire : le
  // couper proprement plutôt que de laisser une piste active hors écran.
  if (stale()) {
    detachTrackLifecycle();
    stopStream(newStream);
    stream = null;
    video.srcObject = null;
    return cancelledOpen();
  }
  // Les settings disponibles avant loadedmetadata sont parfois vides. On
  // relit donc la taille réelle juste avant d'appliquer le mode d'affichage.
  try {
    const liveSettings = track.getSettings?.() || {};
    sourceWidth = Number(liveSettings.width) || video.videoWidth || sourceWidth;
    sourceHeight = Number(liveSettings.height) || video.videoHeight || sourceHeight;
  } catch { /* settings facultatifs */ }
  cameraFit = resolveCameraFit(sourceWidth || video.videoWidth, sourceHeight || video.videoHeight);

  // P1-4 : la mesure d'exposition PREND une frame décodée (drawImage →
  // pixels). Sur de nombreux navigateurs, loadedmetadata ne garantit pas
  // une frame exploitable : tout le probe retournait noir. On lance
  // d'abord play(), puis on attend la première frame décodée (loadeddata /
  // canplay / requestVideoFrameCallback) avec timeout annulable, AVANT de
  // mesurer. Le tune n'est jamais bloquant et respecte stale().
  try { const p = video.play(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }

  // Attendre la première frame décodée (pas seulement les métadonnées).
  // readyState >= 2 (HAVE_CURRENT_DATA) → au moins une frame est là.
  if (video.readyState < 2) {
    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        try { video.removeEventListener('loadeddata', onData); } catch {}
        try { video.removeEventListener('canplay', onData); } catch {}
        try { video.cancelVideoFrameCallback?.(rVfcId); } catch {}
        clearTimeout(timer);
        resolve();
      };
      const onData = () => finish();
      video.addEventListener('loadeddata', onData, { once: true });
      video.addEventListener('canplay', onData, { once: true });
      let rVfcId = null;
      try {
        if (typeof video.requestVideoFrameCallback === 'function') {
          rVfcId = video.requestVideoFrameCallback(() => finish());
        }
      } catch { /* rVFC non disponible */ }
      const timer = setTimeout(finish, 1200);
      // Si on est en headless/fixture sans vraie frame, le timeout libère.
    });
  }
  if (stale()) {
    detachTrackLifecycle();
    stopStream(newStream);
    stream = null;
    video.srcObject = null;
    return cancelledOpen();
  }

  // P1-5 : ne corriger l'exposition que si la scène est vraiment sombre.
  // Mesurée APRÈS play + première frame, sur la zone visible. Sans cette
  // condition, on surexposerait les scènes déjà correctes.
  try {
    const probe = estimateLightLevel(currentVisibleView());
    if (probe && probe.mean < 60) {
      // P1-3 : tuneExposure peut hang (applyConstraints bloquant) → timeout 800 ms
      await Promise.race([
        tuneExposure(track, { target: probe.mean < 35 ? 1.2 : 0.7 }),
        new Promise((r) => setTimeout(r, 800))
      ]);
    }
  } catch { /* exposition non pilotable : sans conséquence */ }
  if (stale()) {
    // tuneExposure peut dépasser la fermeture → couper proprement.
    detachTrackLifecycle();
    stopStream(newStream);
    stream = null;
    video.srcObject = null;
    return cancelledOpen();
  }

  lockPortrait(); // fenêtre caméra en portrait uniquement (CP-06)
  applyMirror(); // effet miroir caméra frontale
  applyCameraFit();
  renderCameraIndicator();

  return { mirror, fit: cameraFit, videoWidth: video.videoWidth || sourceWidth, videoHeight: video.videoHeight || sourceHeight };
}

/**
 * CAM-07 : un flip raté a déjà coupé l'ancienne piste (deux flux simultanés
 * sont refusés par de nombreux mobiles). On rouvre donc l'ancienne caméra ;
 * si c'est impossible, on signale une interruption (dialogue « Caméra
 * interrompue » : réessayer / abandonner) au lieu de laisser la session
 * sans image. Lancé sans attente par nextCamera() pour que l'erreur du
 * flip soit affichée tout de suite ; un flip ou une ouverture suivante
 * attend naturellement cette ouverture (verrou openPromise).
 */
function restoreAfterFailedFlip(previous, generation) {
  const hints = { facing: previous.facing };
  if (previous.deviceId) hints.deviceId = previous.deviceId;
  return openCamera(hints).catch(() => {
    if (generation !== cameraGeneration) return; // caméra fermée entre-temps : rien à signaler
    dispatchCameraEvent('ori-camera-interrupted', { reason: 'flip-failed' });
  });
}

async function nextCamera() {
  // P1-1 : attendre la fin d'une ouverture en cours avant de stopper son flux.
  // Sans ce guard, un flip lancé pendant openCamera stoppait le nouveau stream (race).
  if (openPromise) try { await openPromise; } catch { /* ouverture précédente ratée */ }
  // P0 5.3 : un flip en cours → attendre sa résolution avant de relancer.
  // Sans ce guard, deux flips rapides ouvraient deux streams simultanément.
  if (flipPromise) return flipPromise;
  flipPromise = (async () => {
    const gen = cameraGeneration;
    if (cameras.length === 0) await listCameras();
    const targetFacing = facing === 'user' ? 'environment' : 'user';
    const previous = { facing, deviceId: currentDeviceId, cameraIndex };
    let target;
    if (cameras.length > 1) {
      const currentIndex = currentDeviceId
        ? cameras.findIndex((camera) => camera.deviceId === currentDeviceId)
        : -1;
      const candidates = cameras.filter((camera) => camera.deviceId && camera.deviceId !== currentDeviceId);
      const preferred = candidates.find((camera) => targetFacing === 'user'
        ? isFront(camera.label)
        : isBack(camera.label));
      if (preferred) {
        cameraIndex = cameras.findIndex((camera) => camera.deviceId === preferred.deviceId);
      } else {
        cameraIndex = (currentIndex >= 0 ? currentIndex : cameraIndex) + 1;
        cameraIndex %= cameras.length;
      }
      target = { deviceId: cameras[cameraIndex].deviceId, facing: targetFacing };
    } else {
      // Une seule caméra : bascule facingMode sans modifier l'état avant succès.
      target = { facing: targetFacing };
    }
    // P0.2 : arrêter l'ancien flux AVANT d'ouvrir le nouveau. Sur mobile,
    // deux streams simultanés provoquent NotReadableError sur de nombreux
    // appareils (Android Chrome). On détache et on arrête l'ancienne piste,
    // puis on laisse le matériel libérer l'encodeur avant getUserMedia().
    const previousStream = stream;
    if (previousStream) {
      detachTrackLifecycle();
      stopStream(previousStream);
      stream = null;
      await delay(FLIP_RELEASE_DELAY_MS);
    }
    if (gen !== cameraGeneration) return null;
    let result;
    try {
      result = await openCamera(target);
    } catch (error) {
      cameraIndex = previous.cameraIndex;
      if (previousStream && gen === cameraGeneration) void restoreAfterFailedFlip(previous, gen);
      throw error;
    }
    if (result?.cancelled) return null;
    return { mirror, facing, deviceId: currentDeviceId };
  })().finally(() => { flipPromise = null; });
  return flipPromise;
}

function closeCamera() {
  // P0-3 : toute ouverture en cours est désormais périmée. Incrémenter AVANT
  // de couper le flux, pour qu'une promesse en vol se voie annulée même si
  // elle est réveillée par la suite.
  cameraGeneration++;
  detachTrackLifecycle();
  stopStream(stream);
  stream = null;
  video.srcObject = null;
  sourceWidth = sourceHeight = 0;
  cameraFit = FIT.CONTAIN; // P0-3 : retour au défaut sûr (jamais de rognage)
  applyCameraFit();
  currentDeviceId = null;
  unlockOrientation();
  if (appRequestedFullscreen) {
    try {
      const exit = document.exitFullscreen?.();
      if (exit?.catch) exit.catch(() => {});
    } catch { /* sortie plein écran non supportée */ }
    appRequestedFullscreen = false;
  }
  try { document.dispatchEvent(new CustomEvent('ori-camera-closed')); } catch { /* DOM facultatif */ }
}

/* ---------- Error mapping (cameraError) ---------- */

function cameraError(e) {
  if (!window.isSecureContext) {
    return {
      title: 'HTTPS requis',
      text: "Ouvre le site en HTTPS (pas en HTTP ni file://) pour utiliser la caméra."
    };
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return {
      title: 'Navigateur non supporté',
      text: 'getUserMedia n’est pas disponible sur ce navigateur.'
    };
  }
  if (e?.name === 'MediaPipeError' || e?.code === 'ERR_MEDIAPIPE') {
    return {
      title: 'Modèle de pose indisponible',
      text: 'Le moteur de détection n’a pas pu être chargé. Vérifie le réseau ou réessaie.'
    };
  }
  switch (e && e.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return {
        title: 'Caméra refusée',
        text: 'Autorise la caméra dans les réglages du navigateur, puis réessaie.'
      };
    case 'NotFoundError':
      return { title: 'Aucune caméra', text: 'Aucune caméra trouvée sur cet appareil.' };
    case 'NotReadableError':
      return { title: 'Caméra occupée', text: 'La caméra est déjà utilisée par une autre application.' };
    case 'OverconstrainedError':
      return { title: 'Contraintes trop strictes', text: 'Réessaie — le système relance avec des réglages compatibles.' };
    default:
      return { title: 'Erreur caméra', text: e && e.message ? e.message : 'Impossible d’ouvrir la caméra.' };
  }
}

/* ---------- MediaRecorder (540×960, VP9/H264) ---------- */

const recording = {
  on: true,
  recorder: null,
  // CAM-17 : jeton d'enregistrement, incrémenté à chaque startRec(). Un
  // stopRec() tardif ne touche qu'à l'enregistrement qu'il a arrêté.
  session: 0,
  chunks: [],
  lastBlob: null,
  lastUrl: null,
  canvas: null,
  ctx: null,
  captureStream: null,
  audioTrackCount: 0,
  audioIncluded: false
};

function releaseCaptureStream() {
  stopStream(recording.captureStream);
  recording.captureStream = null;
}

function pickMime() {
  const c = [
    'video/mp4;codecs=h264',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm'
  ];
  return c.find((m) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
}

function startRec(audioStream) {
  // CAM-17 / MOD-18 : dès l'entrée, plus aucun blob de la session précédente
  // ne doit pouvoir être partagé — même si l'enregistrement est désactivé ou
  // impossible (MediaRecorder absent) pour cette nouvelle session.
  recording.lastBlob = null;
  recording.session++;
  recording.on = getSettings().recordReplay !== false;
  // Pas de garde sur video.videoWidth : sous charge, les métadonnées peuvent
  // ne pas être prêtes au moment du start alors que la caméra est ouverte —
  // un skip silencieux priverait le run de replay et de partage. Le canvas
  // d'enregistrement a des dimensions fixes (540×960) : paintRec gère
  // videoWidth 0 (drawImage en try/catch), l'enregistrement démarre quand même.
  if (!recording.on || !window.MediaRecorder) return { started: false, audioTracks: 0 };
  try {
    releaseCaptureStream();
    if (!recording.canvas) {
      recording.canvas = document.createElement('canvas');
      recording.ctx = recording.canvas.getContext('2d');
      // Gestion perte/restauration contexte pour le canvas d'enregistrement
      recording.canvas.addEventListener('contextlost', (e) => {
        e.preventDefault();
        recording.ctx = null;
      });
      recording.canvas.addEventListener('contextrestored', () => {
        try {
          recording.ctx = recording.canvas.getContext('2d');
          recording.canvas.width = 540;
          recording.canvas.height = 960;
        } catch { /* ignore */ }
      });
    }
    recording.canvas.width = 540;
    recording.canvas.height = 960; // 9:16 portrait
    // Tableau propre à CET enregistrement : un dataavailable tardif de
    // l'enregistreur précédent ne peut pas polluer la session suivante.
    const chunks = [];
    recording.chunks = chunks;
    recording.audioTrackCount = 0;
    recording.audioIncluded = false;
    const s = recording.canvas.captureStream(30);
    recording.captureStream = s;
    // P0 audit §18-7 : ajouter les pistes audio (ex. musique Rythmé) au flux
    // enregistré — sinon le replay annoncé « avec audio » n'a qu'une piste vidéo.
    if (audioStream && typeof s.addTrack === 'function') {
      for (const track of audioStream.getAudioTracks()) {
        if (track?.readyState === 'ended') continue;
        s.addTrack(track);
        recording.audioTrackCount++;
      }
    }
    recording.audioIncluded = recording.audioTrackCount > 0;
    recording.recorder = new MediaRecorder(s, {
      mimeType: pickMime(),
      videoBitsPerSecond: 3_500_000
    });
    recording.recorder.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    recording.recorder.onstop = () => {};
    recording.recorder.start(250);
    return { started: true, audioTracks: recording.audioTrackCount, audioIncluded: recording.audioIncluded };
  } catch {
    releaseCaptureStream();
    recording.recorder = null;
    recording.audioTrackCount = 0;
    recording.audioIncluded = false;
    return { started: false, audioTracks: 0, audioIncluded: false };
  }
}

/* paintRec : appelé à chaque frame du run — dessine vidéo + squelette + score + timer.
   La vidéo, le squelette et les ancres partagent le MÊME transform de surface
   (surface 540×960, fit = cameraFit — toujours CONTAIN depuis P4-0 : le corps
   entier reste visible, bandes noires éventuelles ; source = dimensions
   vidéo réelles).
   P0-6 : `label` est paramétrable (le libellé « FA'ARAPU » était en dur pour
   TOUS les modes → replay Fun/Rythmé mal étiquetés).
   CAM-17 : le miroir du replay suit la MÊME variable `mirror` que l'aperçu
   live (applyMirror), et non `facing === 'user'` : une caméra frontale
   ouverte avec { mirror: false } n'est pas inversée à l'écran, son replay
   ne doit pas l'être non plus.
   */
let lastLandmarks = null;
function paintRec({ landmarks, count, startAt, duration, fps, label = "FA'ARAPU" }) {
  if (!recording.on || !recording.canvas) return; // garde : pas de surface d'enregistrement
  const ctx = recording.ctx;
  const W = recording.canvas.width;
  const H = recording.canvas.height;
  if (!ctx || !W || !H) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(0, 0, W, H);

  // Miroir du replay = miroir de l'aperçu live (CAM-17).
  const mirrored = mirror;
  if (mirrored) {
    ctx.save();
    ctx.scale(-1, 1);
    ctx.translate(-W, 0);
  }

  // Transform unique pour la surface d'enregistrement (même fit que l'aperçu)
  const tf = computeVideoTransform({
    sourceWidth: video.videoWidth,
    sourceHeight: video.videoHeight,
    boxWidth: W,
    boxHeight: H,
    fit: cameraFit,
    mirrored: false
  });
  // Dessiner la vidéo avec le même transform que l'aperçu caméra.
  try {
    ctx.drawImage(video, tf.offsetX, tf.offsetY, tf.drawWidth, tf.drawHeight);
  } catch { /* pas de frame */ }

  // Squelette (même transform : aligné avec la vidéo)
  if (landmarks) {
    drawSkeleton(ctx, landmarks, tf, { isCalibrating: false });
  }

  if (mirrored) {
    ctx.restore();
  }

  // Score overlay
  ctx.fillStyle = 'rgba(10,10,10,.6)';
  ctx.fillRect(0, 0, W, 120);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 64px Archivo, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(count), W / 2, 80);
  ctx.fillStyle = '#FF5A05';
  ctx.font = 'bold 16px Archivo, system-ui, sans-serif';
  ctx.fillText(label, W / 2, 108);

  // Timer overlay
  const remain = Math.max(0, duration - (Date.now() - startAt));
  ctx.fillStyle = 'rgba(10,10,10,.6)';
  ctx.fillRect(0, H - 80, W, 80);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 32px Archivo, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText((remain / 1000).toFixed(1) + 's', W / 2, H - 30);

  if (typeof fps === 'number' && fps < 50) {
    ctx.fillStyle = '#F59E0B';
    ctx.font = 'bold 14px Archivo, system-ui, sans-serif';
    ctx.fillText(`${Math.round(fps)} fps`, W / 2, H - 96);
  }
}

/**
 * Dessine un squelette néon dynamique complet MediaPipe. Les landmarks sont
 * projetés via un transform (source unique de vérité) pour l'alignement avec
 * la vidéo. Accepte un transform existant OU construit le sien via box/fit/mirror.
 */
function drawSkeleton(ctx, lm, tfOrBox, opts = {}) {
  if (!ctx || !lm) return;
  const { isCalibrating = false } = opts;
  let tf;
  if (tfOrBox && typeof tfOrBox.scale === 'number') {
    tf = tfOrBox; // transform déjà calculé
  } else {
    // Passage d'une box { width, height, fit, mirrored }
    const box = tfOrBox || {};
    tf = computeVideoTransform({
      sourceWidth: video.videoWidth || box.sourceWidth || 1,
      sourceHeight: video.videoHeight || box.sourceHeight || 1,
      boxWidth: box.width ?? box.boxWidth ?? 1,
      boxHeight: box.height ?? box.boxHeight ?? 1,
      fit: box.fit || FIT.CONTAIN,
      mirrored: box.mirrored !== undefined ? box.mirrored : (box.mirror ?? mirror)
    });
  }
  const P = (i) => (lm[i] ? { ...mapLandmark(lm[i], tf), vis: lm[i].visibility ?? 1 } : null);

  const nose = P(0), ls = P(11), rs = P(12), le = P(13), re = P(14), lw = P(15), rw = P(16);
  const lh = P(23), rh = P(24), lk = P(25), rk = P(26), la = P(27), ra = P(28);

  ctx.save();
  ctx.lineCap = 'round';

  // Connexions principales du squelette
  const connections = [
    [ls, rs], // Épaules
    [ls, le], [le, lw], // Bras gauche
    [rs, re], [re, rw], // Bras droit
    [ls, lh], [rs, rh], // Torso
    [lh, rh], // Bassin
    [lh, lk], [lk, la], // Jambe gauche
    [rh, rk], [rk, ra]  // Jambe droite
  ];

  ctx.lineWidth = 3.5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = isCalibrating ? 'rgba(0, 229, 255, 0.85)' : 'rgba(244, 240, 234, 0.75)';
  ctx.shadowColor = isCalibrating ? '#00e5ff' : 'rgba(0, 229, 255, 0.6)';
  ctx.shadowBlur = 10;

  ctx.beginPath();
  for (const [p1, p2] of connections) {
    if (p1 && p2 && p1.vis > 0.35 && p2.vis > 0.35) {
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
    }
  }
  ctx.stroke();

  // Highlight et onde du pivot des hanches (Cercle Fa'arapu organique Moana)
  if (lh && rh && lh.vis > 0.35 && rh.vis > 0.35) {
    const mx = (lh.x + rh.x) / 2;
    const my = (lh.y + rh.y) / 2;
    const hipDist = Math.hypot(rh.x - lh.x, rh.y - lh.y);
    const radius = Math.max(16, hipDist * 0.55);

    // Onde pelvienne vivante (Moana & Nacre)
    ctx.beginPath();
    ctx.ellipse(mx, my, radius, radius * 0.45, 0, 0, Math.PI * 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.65)';
    ctx.shadowColor = '#00e5ff';
    ctx.shadowBlur = 12;
    ctx.stroke();

    // Ligne centrale de connexion des hanches (Corail vivant)
    ctx.beginPath();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255, 114, 83, 0.95)';
    ctx.shadowColor = '#ff7253';
    ctx.shadowBlur = 14;
    ctx.moveTo(lh.x, lh.y);
    ctx.lineTo(rh.x, rh.y);
    ctx.stroke();
  }

  // Tête (Lueur nacre douce d'énergie vitale)
  if (nose && nose.vis > 0.35) {
    ctx.beginPath();
    ctx.arc(nose.x, nose.y, 10, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(248, 249, 250, 0.85)';
    ctx.shadowColor = '#00e5ff';
    ctx.shadowBlur = 12;
    ctx.fill();
  }

  // Articulations (Perles lumineuses nacrées)
  const joints = [ls, rs, le, re, lw, rw, lh, rh, lk, rk, la, ra];
  for (const j of joints) {
    if (j && j.vis > 0.35) {
      ctx.beginPath();
      ctx.arc(j.x, j.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 8;
      ctx.fill();
    }
  }

  ctx.restore();
}

// Décalage vertical du badge d'écart au-dessus de la tête du fantôme (px CSS).
const GHOST_BADGE_OFFSET_Y = 18;

/**
 * Dessine la silhouette fantôme holographique néon (Mode Ghost de record)
 */
function drawGhostSkeleton(ctx, lm, tfOrBox, opts = {}) {
  if (!ctx || !lm) return;
  const { delta = 0 } = opts;
  let tf;
  if (tfOrBox && typeof tfOrBox.scale === 'number') {
    tf = tfOrBox;
  } else {
    const box = tfOrBox || {};
    tf = computeVideoTransform({
      sourceWidth: video.videoWidth || box.sourceWidth || 1,
      sourceHeight: video.videoHeight || box.sourceHeight || 1,
      boxWidth: box.width ?? box.boxWidth ?? 1,
      boxHeight: box.height ?? box.boxHeight ?? 1,
      fit: box.fit || FIT.CONTAIN,
      mirrored: box.mirrored !== undefined ? box.mirrored : (box.mirror ?? mirror)
    });
  }

  const P = (i) => (lm[i] ? { ...mapLandmark(lm[i], tf), vis: lm[i].visibility ?? 1 } : null);

  const nose = P(0), ls = P(11), rs = P(12), le = P(13), re = P(14), lw = P(15), rw = P(16);
  const lh = P(23), rh = P(24), lk = P(25), rk = P(26), la = P(27), ra = P(28);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.55;

  const connections = [
    [ls, rs], [ls, le], [le, lw], [rs, re], [re, rw],
    [ls, lh], [rs, rh], [lh, rh],
    [lh, lk], [lk, la], [rh, rk], [rk, ra]
  ];

  // Lignes néon dorées translucides
  ctx.lineWidth = 2.5;
  ctx.setLineDash([4, 4]); // Effet hologramme pointillé subtil
  ctx.strokeStyle = 'rgba(255, 215, 0, 0.75)';
  ctx.shadowColor = '#FFD700';
  ctx.shadowBlur = 12;

  ctx.beginPath();
  for (const [p1, p2] of connections) {
    if (p1 && p2 && p1.vis > 0.35 && p2.vis > 0.35) {
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
    }
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Hanches du fantôme (ligne ambre)
  if (lh && rh && lh.vis > 0.35 && rh.vis > 0.35) {
    ctx.beginPath();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#FFA500';
    ctx.shadowColor = '#FFA500';
    ctx.shadowBlur = 10;
    ctx.moveTo(lh.x, lh.y);
    ctx.lineTo(rh.x, rh.y);
    ctx.stroke();
  }

  // Tête du fantôme + Badge delta
  if (nose && nose.vis > 0.35) {
    ctx.beginPath();
    ctx.arc(nose.x, nose.y, 10, 0, Math.PI * 2);
    ctx.strokeStyle = '#FFD700';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Badge d'avance/retard en direct
    const badgeText = delta >= 0 ? `👻 +${delta}` : `👻 ${delta}`;
    const badgeColor = delta >= 0 ? '#22C55E' : '#EF4444';
    ctx.font = 'bold 13px Archivo, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = badgeColor;
    ctx.shadowColor = badgeColor;
    ctx.shadowBlur = 6;
    // CAM-16 : le canvas d'overlay est retourné par CSS (scaleX(-1)) en
    // caméra frontale. On contre-retourne le contexte autour du point
    // d'ancrage pour que le texte reste lisible ; la position ne change pas.
    // `mirroredDisplay` permet à l'appelant de préciser l'état réel du canvas.
    const displayMirrored = opts.mirroredDisplay ?? mirror;
    ctx.save();
    ctx.translate(nose.x, nose.y - GHOST_BADGE_OFFSET_Y);
    if (displayMirrored) ctx.scale(-1, 1);
    ctx.fillText(badgeText, 0, 0);
    ctx.restore();
  }

  ctx.restore();
}


let stopPromise = null; // P0.5.1 : stopRec idempotent — tous les appels partagent la même promesse
let stopPromiseSession = -1; // CAM-17 : enregistrement auquel appartient stopPromise

function stopRec() {
  // Appels simultanés pour le même enregistrement → même promesse. Un arrêt
  // encore en vol d'un enregistrement PRÉCÉDENT n'est jamais renvoyé.
  if (stopPromise && stopPromiseSession === recording.session) return stopPromise;
  const session = recording.session;
  const track = (promise) => {
    stopPromise = promise;
    stopPromiseSession = session;
    promise.finally(() => { if (stopPromise === promise) stopPromise = null; });
    return promise;
  };
  if (!recording.recorder || recording.recorder.state === 'inactive') {
    releaseCaptureStream();
    return track(Promise.resolve(recording.lastBlob || null));
  }

  // CAM-17 : tout ce que done() touche est capturé MAINTENANT. Si une
  // nouvelle session démarre (startRec) avant l'arrivée de onstop, l'arrêt
  // tardif ne doit ni vider ses morceaux, ni couper son flux de capture, ni
  // écraser son lastBlob.
  const recorder = recording.recorder;
  const chunks = recording.chunks;
  const captureStream = recording.captureStream;
  const isCurrent = () => recording.session === session;
  const buildBlob = () => new Blob(chunks, { type: recorder?.mimeType || 'video/webm' });
  let safety = null;

  return track(new Promise((resolve) => {
    let settled = false;
    const done = (blob) => {
      if (settled) return;
      settled = true;
      if (recording.recorder === recorder) recording.recorder = null;
      stopStream(captureStream);
      if (recording.captureStream === captureStream) recording.captureStream = null;
      if (safety) clearTimeout(safety);
      if (isCurrent()) {
        recording.lastBlob = blob;
        // P4 : le blob fusionné porte déjà les données — les morceaux bruts ne
        // servent plus. Les libérer ici évite de garder ~Mo de chunks en RAM
        // entre deux sessions (ils n'étaient vidés qu'au startRec suivant).
        recording.chunks = [];
      }
      resolve(blob);
    };

    // Garantir une sortie même si l'événement onstop ne vient jamais (timeout)
    safety = setTimeout(() => {
      done(chunks.length ? buildBlob() : null);
    }, 1500);
    // N'écrase JAMAIS un onstop déjà détenu : ici c'est le premier/unique appel
    recorder.onstop = () => {
      // Certains navigateurs livrent le dernier dataavailable juste après
      // onstop, surtout avec captureStream(). Laisser la file d'événements se
      // vider évite de fabriquer un blob vide ou tronqué.
      setTimeout(() => {
        const b = buildBlob();
        done(b.size > 0 ? b : null);
      }, 50);
    };
    recorder.onerror = () => done(isCurrent() ? recording.lastBlob || null : null);
    try {
      if (typeof recorder.requestData === 'function') recorder.requestData();
      recorder.stop();
    } catch {
      done(isCurrent() ? recording.lastBlob || null : null);
    }
  }));
}

/** Libère la référence transitoire du dernier blob enregistré et les morceaux
 *  bruts. Le résultat garde la sienne (session.result.blob / fun.result.blob /
 *  rythme.result.blob) : supprimer ce doublon évite de retenir la vidéo deux
 *  fois en RAM après la session (P4 — quota IndexedDB). */
function releaseRecordingBlob() {
  recording.lastBlob = null;
  recording.chunks = [];
}

function pauseRec() {
  try {
    if (recording.recorder?.state === 'recording') recording.recorder.pause();
  } catch { /* MediaRecorder pause non supporté */ }
}

function resumeRec() {
  try {
    if (recording.recorder?.state === 'paused') recording.recorder.resume();
  } catch { /* MediaRecorder resume non supporté */ }
}

function setLastLandmarks(lm) {
  lastLandmarks = lm;
}

/** État caméra courant (source de vérité §5.5) : facing + miroir + dimensions. */
function getCameraState() {
  return {
    facing,
    mirror,
    deviceId: currentDeviceId,
    videoWidth: video.videoWidth || 0,
    videoHeight: video.videoHeight || 0,
    sourceWidth: sourceWidth || video.videoWidth || 0,
    sourceHeight: sourceHeight || video.videoHeight || 0,
    fit: cameraFit
  };
}

/**
 * P1-5 : pilote l'exposition de la caméra. Jusqu'ici la luminance était
 * seulement mesurée, jamais corrigée : une scène sombre restait sombre et le
 * contre-jour n'était jamais compensé, alors que le navigateur expose des
 * contraintes pour ça (MDN, pistes image/vidéo).
 *
 * Chaque réglage est appliqué séparément et en `advanced` : un appareil qui
 * n'en supporte qu'un seul ne fait pas échouer les autres. Tout est best
 * effort — aucune de ces contraintes n'est garantie.
 */
async function tuneExposure(track, { target = 0.7 } = {}) {
  if (!track || typeof track.getCapabilities !== 'function') return [];
  const caps = track.getCapabilities?.() || {};
  const applied = [];

  const tryConstraint = async (constraint) => {
    try {
      await track.applyConstraints({ advanced: [constraint] });
      applied.push(Object.keys(constraint)[0]);
    } catch { /* réglage non supporté : sans conséquence */ }
  };

  // 1. Exposition et balance des blancs en continu : laisse l'appareil
  //    s'adapter quand le danseur bouge ou que la lumière change.
  if (Array.isArray(caps.exposureMode) && caps.exposureMode.includes('continuous')) {
    await tryConstraint({ exposureMode: 'continuous' });
  }
  if (Array.isArray(caps.whiteBalanceMode) && caps.whiteBalanceMode.includes('continuous')) {
    await tryConstraint({ whiteBalanceMode: 'continuous' });
  }
  // 2. Surexposition légère : +0,7 IL dans la plage ±3 documentée.
  if (caps.exposureCompensation) {
    const max = Number.isFinite(caps.exposureCompensation.max) ? caps.exposureCompensation.max : 3;
    const min = Number.isFinite(caps.exposureCompensation.min) ? caps.exposureCompensation.min : -3;
    await tryConstraint({ exposureCompensation: Math.min(max, Math.max(min, target)) });
  }
  return applied;
}

/**
 * Rectangle de la source actuellement montré à l'écran (P0-1, cause C1).
 * C'est le repère de vérité pour toute décision de cadrage : ce que
 * l'utilisateur VOIT, pas l'image brute que reçoit MediaPipe.
 *
 * Se base sur le conteneur courant de la vidéo (#cal-video-host ou
 * #run-stage), donc aucune synchronisation à maintenir côté modes.
 * Retourne null tant que la géométrie n'est pas connue.
 */
function currentVisibleView() {
  const host = video.parentElement;
  if (!host || typeof host.getBoundingClientRect !== 'function') return null;
  const box = hostBox(host); // CAM-14 : mesure en cache, pas de reflow par frame
  if (!box) return null;
  const sourceWidthNow = video.videoWidth || sourceWidth;
  const sourceHeightNow = video.videoHeight || sourceHeight;
  if (!(sourceWidthNow > 0) || !(sourceHeightNow > 0)) return null;
  return visibleSourceRect({
    sourceWidth: sourceWidthNow,
    sourceHeight: sourceHeightNow,
    boxWidth: box.width,
    boxHeight: box.height,
    fit: cameraFit
  });
}

/**
 * Estime la luminance moyenne sur une miniature 32x18.
 * Fréquence d'appel conseillée : 2 Hz (toutes les 500 ms). Retourne un objet
 * { mean, clipped, contrast } ou null si la vidéo n'est pas prête.
 * - mean : luminance moyenne 0–255 (seuil d'alerte < 35)
 * - clipped : pourcentage de pixels écrêtés (> 250)
 * - contrast : écart-type de luminance (indique la dynamique de la scène)
 *
 * P0-1 : `view` (rectangle visible) restreint la mesure à la zone montrée à
 * l'écran. Sans lui, en mode cover, une part du cadre mesuré est rognée et
 * invisible — un mur sombre hors écran faisait échouer le test de lumière
 * alors que le sujet était correctement éclairé.
 */
function estimateLightLevel(view = null) {
  if (!video.videoWidth || !video.videoHeight) return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 18;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    if (view) {
      // Sous-rectangle de la source réellement visible, en pixels source.
      const sx = view.x0 * video.videoWidth;
      const sy = view.y0 * video.videoHeight;
      const sw = Math.max(1, (view.x1 - view.x0) * video.videoWidth);
      const sh = Math.max(1, (view.y1 - view.y0) * video.videoHeight);
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, 32, 18);
    } else {
      ctx.drawImage(video, 0, 0, 32, 18);
    }
    const data = ctx.getImageData(0, 0, 32, 18).data;
    let sum = 0, sumSq = 0, clipped = 0;
    const n = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      const lum = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
      sum += lum;
      sumSq += lum * lum;
      if (lum > 250) clipped++;
    }
    const mean = sum / n;
    const variance = sumSq / n - mean * mean;
    return { mean, clipped: clipped / n, contrast: Math.sqrt(variance) };
  } catch { /* canvas non disponible ou frame absente */ return null; }
}

export {
  overlay, recording,
  openCamera, closeCamera, nextCamera,
  requestPortraitMode, cameraError, startRec, pauseRec, resumeRec, paintRec, stopRec,
  releaseRecordingBlob,
  setLastLandmarks, drawSkeleton, drawGhostSkeleton, getCameraState, applyMirror, applyCameraFit,
  buildCameraConstraintProfiles, resolveCameraFit, estimateLightLevel,
  currentVisibleView, tuneExposure
};
