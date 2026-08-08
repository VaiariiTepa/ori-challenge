/* ============================================================
   ORI-CHALLENGE — SHARE (complément Feature 5 / ⚠️ SH-04)
   Carte de partage PNG stylisée (score + date + mode) + partage
   vidéo via Web Share API (SH-01/02/03/04).
   ============================================================ */

import { recording } from './video.js';
import { getName } from './storage.js';

const MODE_META = {
  challenge: { label: 'Ori Challenge', icon: '🏆', color: '#E11D48' },
  fun:       { label: 'Fun',           icon: '😂', color: '#FB7185' },
  rythme:    { label: 'Rythmé',        icon: '🎵', color: '#8B5CF6' }
};

function fmtDate(d) {
  try {
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch { return ''; }
}

/** Génère une carte PNG stylisée (900×1280) à partir du résultat de session */
function generateShareCard(result) {
  const meta = MODE_META[result.mode] || MODE_META.challenge;
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1280;
  const ctx = canvas.getContext('2d');

  // Fond sombre avec dégradé
  const grad = ctx.createLinearGradient(0, 0, 0, 1280);
  grad.addColorStop(0, '#0A0A0A');
  grad.addColorStop(1, '#1A0A1A');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 900, 1280);

  // Halo primaire
  ctx.beginPath();
  ctx.arc(450, 300, 360, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(225,29,72,0.12)';
  ctx.fill();

  // Mode + icône
  ctx.font = 'bold 36px Archivo, system-ui, sans-serif';
  ctx.fillStyle = meta.color;
  ctx.textAlign = 'center';
  ctx.fillText(`${meta.icon} ${meta.label}`, 450, 150);

  // Score géant
  ctx.font = '850 260px Archivo, system-ui, sans-serif';
  ctx.fillStyle = '#FAFAFA';
  ctx.fillText(String(Math.round(result.score)), 450, 560);

  // Unité
  ctx.font = '500 44px Archivo, system-ui, sans-serif';
  ctx.fillStyle = '#A3A3A3';
  ctx.fillText(result.metric === 'peak' ? 'tours/s (max)' : result.mode === 'fun' ? 'points Fun' : 'fa’arapu', 450, 640);

  // Séparateur
  ctx.beginPath();
  ctx.moveTo(300, 700);
  ctx.lineTo(600, 700);
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Cadence + régularité
  ctx.font = '600 32px Archivo, system-ui, sans-serif';
  ctx.fillStyle = '#FAFAFA';
  ctx.fillText(`Cadence : ${(result.avg ?? 0).toFixed(1)} tours/s`, 450, 770);
  ctx.fillText(`Régularité : ${Math.round((result.reg ?? 0) * 100)}%`, 450, 830);

  // Footer — nom du danseur (texte canvas : aucun risque d'injection HTML)
  const name = (getName() || 'Danseur').slice(0, 20);
  ctx.font = '600 28px Archivo, system-ui, sans-serif';
  ctx.fillStyle = '#FAFAFA';
  ctx.fillText(`Bravo ${name} !`, 450, 1130);
  ctx.font = '500 26px Archivo, system-ui, sans-serif';
  ctx.fillStyle = '#A3A3A3';
  ctx.fillText('Ori Challenge • Fa’arapu', 450, 1180);
  ctx.font = '400 22px Archivo, system-ui, sans-serif';
  ctx.fillText(fmtDate(result.date), 450, 1220);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

/** Partage une carte PNG via Web Share (fallback download) */
async function shareCard(result) {
  const blob = await generateShareCard(result);
  const file = new File([blob], `oricha-${result.mode}-${result.score}.png`, { type: 'image/png' });
  return shareFiles([{ file, name: file.name }]);
}

/** Extension du fichier selon le type MIME réel (mp4 si h264, sinon webm). */
function videoExt(type) {
  return type && type.includes('mp4') ? 'mp4' : 'webm';
}

/** Partage la vidéo replay via Web Share.
 *  `blob` = vidéo du résultat (source de vérité : celle affichée dans le replay
 *  et persistée). Repli sur recording.lastBlob pour compatibilité (champ
 *  transitoire du recorder, qui peut être null si l'enregistrement a échoué
 *  à l'arrêt alors que le replay lui a réussi). */
async function shareVideo(blob) {
  const b = blob || recording.lastBlob;
  if (!b) return { ok: false, reason: 'no-video' };
  const type = b.type || 'video/webm';
  const file = new File([b], `ori-challenge-${Date.now()}.${videoExt(type)}`, { type });
  return shareFiles([{ file, name: file.name }]);
}

/** Délai max d'attente du sheet système avant fallback download.
 *  Certains environnements (headless, WebViews, share sheet bloquée) ne
 *  résolvent NI ne rejettent jamais navigator.share() → sans garde, le bouton
 *  partage semble mort et le fallback download ne part jamais (§10). */
const SHARE_TIMEOUT_MS = 2500;

async function shareFiles(files) {
  const shareData = {
    title: 'Ori Challenge',
    files: files.map((f) => f.file)
  };
  let canWebShare = false;
  try {
    canWebShare = !!(navigator.share && navigator.canShare
      && navigator.canShare({ files: shareData.files }));
  } catch { /* canShare peut lever sur certains types MIME */ }

  if (canWebShare) {
    let outcome = 'error';
    let timer = 0;
    try {
      outcome = await Promise.race([
        navigator.share(shareData).then(() => 'ok'),
        new Promise((resolve) => { timer = setTimeout(() => resolve('timeout'), SHARE_TIMEOUT_MS); })
      ]);
    } catch (e) {
      // L'utilisateur a explicitement annulé le sheet → PAS de download surprise.
      if (e.name === 'AbortError') return { ok: false, reason: 'cancelled' };
    } finally {
      clearTimeout(timer);
    }
    if (outcome === 'ok') return { ok: true, method: 'webshare' };
    // Timeout (sheet absente/pendante) ou échec non-annulé → fallback download :
    // l'utilisateur n'a pas annulé, le contenu doit quand même être partageable.
  }

  // Fallback : téléchargement
  for (const f of files) {
    const url = URL.createObjectURL(f.file);
    const a = document.createElement('a');
    a.href = url;
    a.download = f.name;
    document.body.appendChild(a);
    a.click();
    // Retrait de l'ancre immédiat : retirer l'ancre est sûr (le download est
    // déjà lancé). La RÉVOCATION de l'Object URL est différée 15 s : révoquer
    // trop tôt (ex. 1,5 s) peut annuler un download lent/sous charge — race
    // observée en headless où le partage semblait « mort » (dl jamais émis).
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
  return { ok: true, method: 'download' };
}

export { shareCard, shareVideo };