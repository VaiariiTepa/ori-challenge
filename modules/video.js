/* ============================================================
   ORI-CHALLENGE — VIDEO (Feature 2)
   Source : ROADMAP (module video.js), skill on-device-pose-counting
   Camera setup, cameraError(), cycle caméras, zoom reset,
   MediaRecorder (enregistrement 540×960), overlay canvas.
   ============================================================ */

export const video = document.createElement('video');
video.playsInline = true;
video.muted = true;
video.autoplay = true;

let stream = null;
let cameras = [];
let cameraIndex = 0;
let facing = 'environment'; // 'environment' | 'user'
let mirror = false;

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
 */
function applyMirror() {
  try {
    video.style.transform = mirror ? 'scaleX(-1)' : '';
    const hosts = [...document.querySelectorAll('#cal-video-host, #run-stage')];
    hosts.forEach((h) => {
      h.querySelectorAll('canvas').forEach((c) => {
        c.style.transform = mirror ? 'scaleX(-1)' : '';
      });
    });
  } catch { /* ignore */ }
}

function unlockOrientation() {
  try {
    if (screen.orientation && typeof screen.orientation.unlock === 'function') {
      screen.orientation.unlock();
    }
  } catch { /* ignore */ }
}

async function openCamera(opts = {}) {
  // Contraintes validées terrain : ideal (jamais exact), pas de frameRate.min,
  // fallback bare video:true (skill on-device-pose-counting)
  const useFacing = opts.facing || facing;
  const deviceId = opts.deviceId;
  // Contraintes VALIDÉES portrait (source 9:16, cohérence écran + canvas
  // d'enregistrement 540×960). ideal (jamais exact), pas de frameRate.min,
  // fallback bare video:true (skill on-device-pose-counting).
  let constraints = {
    audio: false,
    video: {
      facingMode: { ideal: useFacing },
      width: { ideal: 720 },
      height: { ideal: 1280 },
      frameRate: { ideal: 60 }
    }
  };
  if (deviceId) {
    constraints.video.deviceId = { exact: deviceId };
    delete constraints.video.facingMode;
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch (firstErr) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    } catch {
      throw firstErr;
    }
  }

  video.srcObject = stream;

  // Miroir : détecter caméra frontale via label ou facing
  const track = stream.getVideoTracks()[0];
  mirror = opts.mirror !== undefined ? opts.mirror
    : (deviceId ? isFront(track.label) : useFacing === 'user');
  facing = useFacing;

  // Reset zoom au champ le plus large (skill : caps.zoom.min)
  try {
    const caps = track.getCapabilities && track.getCapabilities();
    if (caps && caps.zoom && caps.zoom.min !== undefined) {
      await track.applyConstraints({ advanced: [{ zoom: caps.zoom.min }] });
    }
  } catch { /* zoom non supporté */ }

  lockPortrait(); // fenêtre caméra en portrait uniquement (CP-06)
  applyMirror(); // effet miroir caméra frontale

  return { mirror };
}

async function nextCamera() {
  if (cameras.length === 0) await listCameras();
  if (cameras.length > 1) {
    cameraIndex = (cameraIndex + 1) % cameras.length;
    await openCamera({ deviceId: cameras[cameraIndex].deviceId });
  } else {
    // Une seule caméra : bascule facingMode
    facing = facing === 'user' ? 'environment' : 'user';
    await openCamera({ facing });
  }
  return { mirror, facing };
}

function closeCamera() {
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
  video.srcObject = null;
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
  ctx: null
};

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

function startRec() {
  if (!recording.on || !window.MediaRecorder || !video.videoWidth) return;
  try {
    if (!recording.canvas) {
      recording.canvas = document.createElement('canvas');
      recording.ctx = recording.canvas.getContext('2d');
    }
    recording.canvas.width = 540;
    recording.canvas.height = 960; // 9:16 portrait
    recording.chunks = [];
    recording.lastBlob = null; // pas de vidéo périmée à partager si l'enregistrement échoue
    const s = recording.canvas.captureStream(30);
    recording.recorder = new MediaRecorder(s, {
      mimeType: pickMime(),
      videoBitsPerSecond: 3_500_000
    });
    recording.recorder.ondataavailable = (e) => e.data.size && recording.chunks.push(e.data);
    recording.recorder.onstop = () => {};
    recording.recorder.start(250);
  } catch {
    recording.recorder = null;
  }
}

/* paintRec : appelé à chaque frame du run — dessine vidéo + squelette + score + timer */
let lastLandmarks = null;
function paintRec({ landmarks, count, startAt, duration, fps }) {
  const W = recording.canvas.width;
  const H = recording.canvas.height;
  const ctx = recording.ctx;
  if (!ctx) return;
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(0, 0, W, H);

  // Vidéo (contain 9:16)
  const vr = video.videoWidth / video.videoHeight;
  const sr = W / H;
  let dw, dh, ox = 0, oy = 0;
  if (vr > sr) { dh = H; dw = H * vr; ox = (W - dw) / 2; } else { dw = W; dh = W / vr; oy = (H - dh) / 2; }
  try { ctx.drawImage(video, ox, oy, dw, dh); } catch { /* pas de frame */ }

  // Squelette (derniers landmarks)
  if (landmarks) {
    const lm = landmarks;
    const P = (i) => ({ x: lm[i].x * W, y: lm[i].y * H });
    const a = P(11), b = P(12), c = P(23), e = P(24);
    ctx.strokeStyle = 'rgba(0,163,255,.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    ctx.moveTo(c.x, c.y); ctx.lineTo(e.x, e.y);
    ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y);
    ctx.moveTo(b.x, b.y); ctx.lineTo(e.x, e.y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,90,5,.8)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y); ctx.lineTo(e.x, e.y);
    ctx.stroke();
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
  ctx.fillText("FA'ARAPU", W / 2, 108);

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

function stopRec() {
  return new Promise((resolve) => {
    if (!recording.recorder || recording.recorder.state === 'inactive') {
      resolve(null);
      return;
    }
    recording.recorder.onstop = () => {
      const b = new Blob(recording.chunks, { type: recording.recorder.mimeType || 'video/webm' });
      recording.recorder = null;
      // On expose le blob pour le partage vidéo (SH-01) — sinon shareVideo() renvoie toujours no-video
      recording.lastBlob = b.size > 1000 ? b : null;
      resolve(recording.lastBlob);
    };
    try { recording.recorder.stop(); } catch {
      recording.recorder = null;
      resolve(null);
    }
  });
}

function setLastLandmarks(lm) {
  lastLandmarks = lm;
}

export {
  overlay, recording,
  openCamera, closeCamera, nextCamera,
  cameraError, startRec, paintRec, stopRec,
  setLastLandmarks
};
