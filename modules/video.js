/* ============================================================
   ORI-CHALLENGE — VIDEO (Feature 2)
   Source : ROADMAP (module video.js), skill on-device-pose-counting
   Camera setup, cameraError(), cycle caméras, zoom reset,
   MediaRecorder (enregistrement 540×960), overlay canvas.
   ============================================================ */

import { computeVideoTransform, mapLandmark, FIT } from './transform.js';

export const video = document.createElement('video');
video.playsInline = true;
video.muted = true;
video.autoplay = true;

let stream = null;
let cameras = [];
let cameraIndex = 0;
let facing = 'environment'; // 'environment' | 'user'
let mirror = false;
let currentDeviceId = null;

const overlay = document.createElement('canvas');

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

function stopStream(target) {
  try { target?.getTracks?.().forEach((track) => track.stop()); } catch { /* ignore */ }
}

/** Déduit l'état réel de la piste, sans faire confiance au seul souhait initial. */
function resolveFacing(track, requestedFacing) {
  try {
    const settings = track?.getSettings?.() || {};
    if (settings.facingMode === 'user' || settings.facingMode === 'environment') {
      return settings.facingMode;
    }
  } catch { /* certains navigateurs ne livrent pas les settings */ }
  if (isFront(track?.label || '')) return 'user';
  return requestedFacing || 'environment';
}

/* ---------- Orientation portrait (fenêtre caméra, CP-06) ---------- */

/** Verrouille l'écran en portrait pendant que la caméra est ouverte.
    Best effort : fonctionne sur PWA installées / navigateurs mobiles ;
    échoue silencieusement ailleurs (desktop, non autorisé). */
function lockPortrait() {
  try {
    if (screen.orientation && typeof screen.orientation.lock === 'function') {
      screen.orientation.lock('portrait').catch(() => {});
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

async function openCamera(opts = {}) {
  // Empêcher deux ouvertures concurrentes (P1.E)
  if (openPromise) return openPromise;
  openPromise = (async () => {
    const useFacing = opts.facing || facing;
    const deviceId = opts.deviceId;
    const previousStream = stream;
    let constraints = {
      audio: false,
      video: {
        facingMode: { ideal: useFacing },
        width: { ideal: 720 },
        height: { ideal: 1280 },
        frameRate: { ideal: 30 } // P2-8 : inférence plafonnée à 24 Hz, enregistrement 30 fps → 60 fps inutile (batterie)
      }
    };
    if (deviceId) {
      constraints.video.deviceId = { exact: deviceId };
      delete constraints.video.facingMode;
    }
    let newStream;
    try {
      newStream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (firstErr) {
      // Une caméra choisie explicitement ne doit jamais être remplacée
      // silencieusement par une autre si son deviceId échoue.
      if (deviceId) throw firstErr;
      try {
        newStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
      } catch {
        throw firstErr;
      }
    }

    const track = newStream?.getVideoTracks?.()[0];
    if (!track) {
      stopStream(newStream);
      throw new DOMException('Aucune piste vidéo disponible.', 'NotReadableError');
    }

    const actualFacing = resolveFacing(track, useFacing);
    let actualDeviceId = deviceId || null;
    try { actualDeviceId = track.getSettings?.().deviceId || actualDeviceId; } catch { /* ignore */ }

    // Le nouveau flux est prêt : seulement maintenant remplacer l'ancien.
    // En cas d'échec de getUserMedia, l'utilisateur garde donc sa caméra active.
    if (previousStream && previousStream !== newStream) stopStream(previousStream);
    stream = newStream;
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

    // Attendre les métadonnées / pouvoir lire (P1.E)
    if (video.readyState < 1) {
      await new Promise((resolve) => {
        const onMeta = () => { video.removeEventListener('loadedmetadata', onMeta); resolve(); };
        video.addEventListener('loadedmetadata', onMeta);
        setTimeout(resolve, 1500); // timeout de sécurité (ne bloque jamais)
      });
    }
    // Lancer la lecture SANS bloquer le flux (P1.E) : en headless/fixture sans
    // vraie frame, play() peut rester pending indéfiniment.
    try { const p = video.play(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }

    lockPortrait(); // fenêtre caméra en portrait uniquement (CP-06)
    applyMirror(); // effet miroir caméra frontale

    return { mirror, videoWidth: video.videoWidth, videoHeight: video.videoHeight };
  })().finally(() => { openPromise = null; });

  return openPromise;
}

async function nextCamera() {
  if (cameras.length === 0) await listCameras();
  if (cameras.length > 1) {
    const currentIndex = currentDeviceId
      ? cameras.findIndex((camera) => camera.deviceId === currentDeviceId)
      : -1;
    cameraIndex = (currentIndex >= 0 ? currentIndex : cameraIndex) + 1;
    cameraIndex %= cameras.length;
    await openCamera({ deviceId: cameras[cameraIndex].deviceId });
  } else {
    // Une seule caméra : bascule facingMode sans modifier l'état avant succès.
    const targetFacing = facing === 'user' ? 'environment' : 'user';
    await openCamera({ facing: targetFacing });
  }
  return { mirror, facing, deviceId: currentDeviceId };
}

function closeCamera() {
  stopStream(stream);
  stream = null;
  video.srcObject = null;
  currentDeviceId = null;
  unlockOrientation();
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
    }
    recording.canvas.width = 540;
    recording.canvas.height = 960; // 9:16 portrait
    recording.chunks = [];
    recording.lastBlob = null; // pas de vidéo périmée à partager si l'enregistrement échoue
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
    recording.recorder.ondataavailable = (e) => e.data.size && recording.chunks.push(e.data);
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
   (cover 540×960, source = dimensions vidéo réelle).
   P0-6 : `label` est paramétrable (le libellé « FA'ARAPU » était en dur pour
   TOUS les modes → replay Fun/Rythmé mal étiquetés). */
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

  // Transform unique pour la surface d'enregistrement (cover = remplit sans barres)
  const tf = computeVideoTransform({
    sourceWidth: video.videoWidth,
    sourceHeight: video.videoHeight,
    boxWidth: W,
    boxHeight: H,
    fit: FIT.COVER,
    mirrored: false // l'enregistrement reflète vidéo+squelette de façon identique (pas de miroir appliqué ici)
  });
  // Dessiner la vidéo avec le transform (cover → crop latéral)
  try {
    ctx.drawImage(video, tf.offsetX, tf.offsetY, tf.drawWidth, tf.drawHeight);
  } catch { /* pas de frame */ }

  // Squelette (même transform : aligné avec la vidéo)
  if (landmarks) {
    drawSkeleton(ctx, landmarks, tf, { isCalibrating: false });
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

  ctx.lineWidth = 3;
  ctx.strokeStyle = isCalibrating ? 'rgba(0, 243, 255, 0.85)' : 'rgba(255, 255, 255, 0.75)';
  ctx.shadowColor = isCalibrating ? '#00f3ff' : '#fb7185';
  ctx.shadowBlur = 8;

  ctx.beginPath();
  for (const [p1, p2] of connections) {
    if (p1 && p2 && p1.vis > 0.35 && p2.vis > 0.35) {
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
    }
  }
  ctx.stroke();

  // Highlight spécifique du pivot des hanches (Fa'arapu line)
  if (lh && rh && lh.vis > 0.35 && rh.vis > 0.35) {
    ctx.beginPath();
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(225, 29, 72, 0.95)';
    ctx.shadowColor = '#e11d48';
    ctx.shadowBlur = 12;
    ctx.moveTo(lh.x, lh.y);
    ctx.lineTo(rh.x, rh.y);
    ctx.stroke();
  }

  // Tête (Cercle néon au visage)
  if (nose && nose.vis > 0.35) {
    ctx.beginPath();
    ctx.arc(nose.x, nose.y, 14, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 243, 255, 0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Articulations (Jointures lumineuses)
  const joints = [ls, rs, le, re, lw, rw, lh, rh, lk, rk, la, ra];
  for (const j of joints) {
    if (j && j.vis > 0.35) {
      ctx.beginPath();
      ctx.arc(j.x, j.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#00f3ff';
      ctx.shadowColor = '#00f3ff';
      ctx.shadowBlur = 6;
      ctx.fill();
    }
  }

  ctx.restore();
}

let stopPromise = null; // P0.5.1 : stopRec idempotent — tous les appels partagent la même promesse

function stopRec() {
  if (stopPromise) return stopPromise; // appels simultanés → même promesse
  if (!recording.recorder || recording.recorder.state === 'inactive') {
    releaseCaptureStream();
    stopPromise = Promise.resolve(recording.lastBlob || null);
    stopPromise.finally(() => { stopPromise = null; });
    return stopPromise;
  }

  const recorder = recording.recorder;
  // Garantir une sortie même si l'événement onstop ne vient jamais (timeout)
  const safety = setTimeout(() => {
    try { if (recorder.state !== 'inactive') recorder.stop(); } catch { /* ignore */ }
  }, 1500);

  stopPromise = new Promise((resolve) => {
    let settled = false;
    const done = (blob) => {
      if (settled) return;
      settled = true;
      if (recording.recorder === recorder) recording.recorder = null;
      releaseCaptureStream();
      clearTimeout(safety);
      recording.lastBlob = blob;
      resolve(blob);
    };
    // N'écrase JAMAIS un onstop déjà détenu : ici c'est le premier/unique appel
    recorder.onstop = () => {
      // Certains navigateurs livrent le dernier dataavailable juste après
      // onstop, surtout avec captureStream(). Laisser la file d'événements se
      // vider évite de fabriquer un blob vide ou tronqué.
      setTimeout(() => {
        const b = new Blob(recording.chunks, { type: recorder.mimeType || 'video/webm' });
        done(b.size > 0 ? b : null);
      }, 50);
    };
    recorder.onerror = () => done(recording.lastBlob || null);
    try {
      if (typeof recorder.requestData === 'function') recorder.requestData();
      recorder.stop();
    } catch {
      recording.recorder = null;
      releaseCaptureStream();
      clearTimeout(safety);
      resolve(recording.lastBlob || null);
    }
  });
  stopPromise.finally(() => { stopPromise = null; });
  return stopPromise;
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
    videoHeight: video.videoHeight || 0
  };
}

export {
  overlay, recording,
  openCamera, closeCamera, nextCamera,
  cameraError, startRec, paintRec, stopRec,
  setLastLandmarks, drawSkeleton, getCameraState, applyMirror
};
