/* ============================================================
   ORI-CHALLENGE — SHARE (complément Feature 5 / ⚠️ SH-04)
   Carte de partage PNG stylisée (score + date + mode) + partage
   vidéo via Web Share API (SH-01/02/03/04).
   ============================================================ */

import { recording } from './video.js';
import { getName } from './storage.js';
import { arcadeRank } from './stats.js';

const MODE_META = {
  challenge: { label: 'Ori Challenge', icon: '🏆', color: '#FF2E7E', grad: ['#FF2E7E', '#FF8A00'] },
  fun:       { label: 'Mode Fun',      icon: '😂', color: '#FB7185', grad: ['#FB7185', '#F43F5E'] },
  rythme:    { label: 'Mode Rythmé',   icon: '🎵', color: '#00F0FF', grad: ['#00F0FF', '#8B5CF6'] }
};

function fmtDate(d) {
  try {
    return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch { return ''; }
}

/**
 * Génère une Story Card PNG 9:16 haute définition (1080×1920)
 * Optimisée pour Instagram Stories, TikTok, Snapchat et WhatsApp Status.
 */
function generateShareCard(result) {
  const meta = MODE_META[result.mode] || MODE_META.challenge;
  const rank = arcadeRank(result);
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');

  // 1. Fond sombre luxueux avec dégradé spectral
  const bgGrad = ctx.createLinearGradient(0, 0, 0, 1920);
  bgGrad.addColorStop(0, '#060309');
  bgGrad.addColorStop(0.5, '#120718');
  bgGrad.addColorStop(1, '#08030D');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1080, 1920);

  // 2. Halos lumineux d'ambiance néon
  const glow1 = ctx.createRadialGradient(540, 480, 50, 540, 480, 500);
  glow1.addColorStop(0, 'rgba(255, 46, 126, 0.22)');
  glow1.addColorStop(1, 'rgba(255, 46, 126, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, 1080, 1920);

  const glow2 = ctx.createRadialGradient(540, 1100, 40, 540, 1100, 450);
  glow2.addColorStop(0, `${rank.color}26`); // 15% opacité
  glow2.addColorStop(1, 'transparent');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, 1080, 1920);

  // 3. Motifs polynésiens géométriques d'arrière-plan (Vagues Tiki abstraites)
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 2;
  for (let y = 100; y < 1920; y += 180) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 1080; x += 120) {
      ctx.quadraticCurveTo(x + 30, y - 25, x + 60, y);
      ctx.quadraticCurveTo(x + 90, y + 25, x + 120, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // 4. Header : Nom de l'app + date
  ctx.textAlign = 'center';
  ctx.font = '800 38px Archivo, system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.letterSpacing = '2px';
  ctx.fillText('🌺 ORI CHALLENGE • FA\'ARAPU', 540, 140);

  // 5. Badge du Mode
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.roundRect(360, 180, 360, 60, 30);
  ctx.fill();
  ctx.strokeStyle = meta.color;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = '700 26px Archivo, system-ui, sans-serif';
  ctx.fillStyle = meta.color;
  ctx.fillText(`${meta.icon} ${meta.label.toUpperCase()}`, 540, 220);

  // 6. Grade Arcade Géant (Stamp)
  ctx.save();
  ctx.translate(540, 430);
  ctx.rotate(-0.04); // Légère inclinaison dynamique -2.5°

  // Boîte du grade
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.strokeStyle = rank.color;
  ctx.lineWidth = 5;
  ctx.shadowColor = rank.color;
  ctx.shadowBlur = 30;
  ctx.beginPath();
  ctx.roundRect(-160, -90, 320, 180, 24);
  ctx.fill();
  ctx.stroke();

  // Texte du rang (S+, S, A, B, C)
  ctx.font = '900 110px Archivo, system-ui, sans-serif';
  ctx.fillStyle = rank.color;
  ctx.shadowBlur = 15;
  ctx.fillText(rank.rank, 0, 35);

  // Titre honorifique sous le badge
  ctx.restore();
  ctx.font = '800 34px Archivo, system-ui, sans-serif';
  ctx.fillStyle = rank.color;
  ctx.fillText(rank.title.toUpperCase(), 540, 580);

  // 7. Score Central Géant
  const scoreVal = result.metric === 'peak' ? Number(result.score).toFixed(1) : String(Math.round(result.score));
  ctx.font = '900 240px Archivo, system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(255, 255, 255, 0.5)';
  ctx.shadowBlur = 25;
  ctx.fillText(scoreVal, 540, 890);
  ctx.shadowBlur = 0;

  // Unité
  const unitLabel = result.metric === 'peak' ? 'TOURS / S (MAX)' : result.mode === 'fun' ? 'POINTS FUN' : 'FA\'ARAPU';
  ctx.font = '800 42px Archivo, system-ui, sans-serif';
  ctx.fillStyle = '#FF8A00';
  ctx.fillText(unitLabel, 540, 960);

  // 8. Cartes Stats Secondaires (Cadence, Régularité, Durée)
  const statsY = 1080;
  const cards = [
    { label: 'CADENCE', val: `${(result.avg ?? 0).toFixed(1)} t/s` },
    { label: 'RÉGULARITÉ', val: `${Math.round((result.reg ?? 0) * 100)}%` },
    { label: 'TEMPS', val: `${Math.round((result.duration ?? 15000) / 1000)}s` }
  ];

  cards.forEach((c, idx) => {
    const cx = 220 + idx * 320;
    // Carte fond
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - 135, statsY, 270, 160, 20);
    ctx.fill();
    ctx.stroke();

    // Label
    ctx.font = '700 22px Archivo, system-ui, sans-serif';
    ctx.fillStyle = '#A1A1AA';
    ctx.fillText(c.label, cx, statsY + 50);

    // Valeur
    ctx.font = '850 42px Archivo, system-ui, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(c.val, cx, statsY + 115);
  });

  // 9. Mention spéciale si record battu
  if (result.recordBreak) {
    ctx.font = '850 36px Archivo, system-ui, sans-serif';
    ctx.fillStyle = '#FFD700';
    ctx.shadowColor = 'rgba(255, 215, 0, 0.6)';
    ctx.shadowBlur = 15;
    ctx.fillText('🏆 NOUVEAU RECORD PERSONNEL !', 540, 1340);
    ctx.shadowBlur = 0;
  }

  // 10. Footer Personnalisé & Signature
  const name = (getName() || 'Danseur').slice(0, 25);
  ctx.font = '700 36px Archivo, system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(`Danseur : ${name}`, 540, 1650);

  ctx.font = '500 28px Archivo, system-ui, sans-serif';
  ctx.fillStyle = '#A1A1AA';
  ctx.fillText(`${fmtDate(result.date)} • Prêt pour le Heiva 🌴`, 540, 1705);

  // Sticker bas de page
  ctx.fillStyle = 'rgba(255, 46, 126, 0.15)';
  ctx.beginPath();
  ctx.roundRect(290, 1760, 500, 60, 30);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 46, 126, 0.4)';
  ctx.stroke();

  ctx.font = '800 24px Archivo, system-ui, sans-serif';
  ctx.fillStyle = '#FF2E7E';
  ctx.fillText('TAG @ORICHALLENGE EN STORY 📸', 540, 1800);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

/** Partage une Story Card PNG 9:16 via Web Share (fallback download) */
async function shareCard(result) {
  const blob = await generateShareCard(result);
  const file = new File([blob], `ori-challenge-story-${Date.now()}.png`, { type: 'image/png' });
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

/** Génère un lien de défi multijoueur asynchrone (URL VS) et le partage */
async function shareVsChallenge(result) {
  const name = getName() || 'Un(e) danseur(se)';
  const score = Math.round(result.score || 0);
  const mode = result.mode || 'challenge';
  const dur = Math.round((result.duration || 15000) / 1000);

  const origin = window.location.origin + window.location.pathname;
  const url = `${origin}?vs=${score}&mode=${mode}&name=${encodeURIComponent(name)}&dur=${dur}`;
  const text = `🌺 ${name} te défie sur Ori Challenge ! Bats son record de ${score} fa'arapu en ${dur}s ! 🔥`;

  if (navigator.share) {
    try {
      await navigator.share({
        title: 'Ori Challenge — Défi VS !',
        text,
        url
      });
      return { ok: true, method: 'webshare' };
    } catch (e) {
      if (e.name === 'AbortError') return { ok: false, reason: 'cancelled' };
    }
  }

  // Fallback : Copie dans le presse-papier
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return { ok: true, method: 'clipboard' };
  } catch {
    return { ok: false, reason: 'clipboard-denied' };
  }
}

export { shareCard, shareVideo, shareVsChallenge };