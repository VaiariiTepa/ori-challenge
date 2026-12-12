/* ============================================================
   ORI-CHALLENGE — SHARE (complément Feature 5 / ⚠️ SH-04)
   Carte de partage PNG stylisée (score + date + mode) + partage
   vidéo via Web Share API (SH-01/02/03/04).
   Audit 2026-10-29 (lot E) : palette Moana & Nacre, plus de grade
   arcade (cohérence avec l'écran résultat), aucun repli par délai,
   retour { ok, method: 'share'|'download'|'clipboard', reason }.
   ============================================================ */

import { recording } from './video.js';
import { getName } from './storage.js';
import { exportFileName } from './stats.js';
import { challengeFromResult, buildChallengeUrl, describeChallenge } from './vs-challenge.js';

/* Palette Moana & Nacre (styles/design-system.css :root). Les canvas
   n'acceptent pas var() : valeurs recopiées, à garder synchronisées. */
const COLORS = {
  bg: '#07141C',
  bgDeep: '#0A2230',
  surface: '#0D222E',
  primary: '#D14322',
  primaryDark: '#B23417',
  accentText: '#FF7253',
  secondary: '#00E5FF',
  text: '#F8F9FA',
  muted: '#8EA1B0',
  warning: '#F59E0B'
};

const MODE_META = {
  challenge: { label: "Défi Fa'arapu", icon: '🏆', color: COLORS.accentText },
  fun:       { label: 'Mode Fun',      icon: '😂', color: COLORS.warning },
  rythme:    { label: 'Mode Rythmé',   icon: '🎵', color: COLORS.secondary }
};

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1920;
const CARD_NAME_MAX = 24;
const FONT = 'Archivo, system-ui, sans-serif';

function fmtDate(d) {
  try {
    return new Date(d).toLocaleDateString('fr-FR', {
      day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Pacific/Tahiti'
    });
  } catch { return ''; }
}

/** Rectangle arrondi : roundRect natif, sinon tracé arcTo (navigateurs anciens). */
function roundedRect(ctx, x, y, w, h, r) {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/**
 * Génère une Story Card PNG 9:16 haute définition (1080×1920)
 * Optimisée pour Instagram Stories, TikTok, Snapchat et WhatsApp Status.
 * Rejette une Error explicite si le canvas ne peut pas être rendu (DAT-15).
 */
function generateShareCard(result) {
  const meta = MODE_META[result.mode] || MODE_META.challenge;
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('Impossible de générer la carte de partage.'));

  // 1. Fond lagon profond
  const bgGrad = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT);
  bgGrad.addColorStop(0, COLORS.bg);
  bgGrad.addColorStop(1, COLORS.bgDeep);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // 2. Halos d'ambiance : corail (haut) et cyan (centre)
  const glow1 = ctx.createRadialGradient(540, 480, 50, 540, 480, 500);
  glow1.addColorStop(0, 'rgba(209, 67, 34, 0.22)');
  glow1.addColorStop(1, 'rgba(209, 67, 34, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const glow2 = ctx.createRadialGradient(540, 1100, 40, 540, 1100, 450);
  glow2.addColorStop(0, 'rgba(0, 229, 255, 0.12)');
  glow2.addColorStop(1, 'rgba(0, 229, 255, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // 3. Motifs de vagues (discrets)
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 249, 250, 0.04)';
  ctx.lineWidth = 2;
  for (let y = 100; y < CARD_HEIGHT; y += 180) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= CARD_WIDTH; x += 120) {
      ctx.quadraticCurveTo(x + 30, y - 25, x + 60, y);
      ctx.quadraticCurveTo(x + 90, y + 25, x + 120, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // 4. En-tête (seul texte espacé — letterSpacing réinitialisé juste après)
  ctx.textAlign = 'center';
  ctx.font = `800 38px ${FONT}`;
  ctx.fillStyle = COLORS.text;
  ctx.letterSpacing = '2px';
  ctx.fillText('🌺 ORI CHALLENGE • FA\'ARAPU', 540, 140);
  ctx.letterSpacing = '0px';

  // 5. Badge du mode
  ctx.fillStyle = 'rgba(248, 249, 250, 0.08)';
  ctx.beginPath();
  roundedRect(ctx, 360, 180, 360, 60, 30);
  ctx.fill();
  ctx.strokeStyle = meta.color;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = `700 26px ${FONT}`;
  ctx.fillStyle = meta.color;
  ctx.fillText(`${meta.icon} ${meta.label.toUpperCase()}`, 540, 220);

  // 6. Emblème du mode (remplace l'ancien grade arcade, absent de l'écran résultat)
  ctx.font = `400 220px ${FONT}`;
  ctx.fillStyle = COLORS.text;
  ctx.fillText(meta.icon, 540, 560);

  // 7. Score central
  const scoreVal = result.metric === 'peak' ? Number(result.score).toFixed(1) : String(Math.round(result.score));
  ctx.font = `900 240px ${FONT}`;
  ctx.fillStyle = COLORS.text;
  ctx.shadowColor = 'rgba(0, 229, 255, 0.35)';
  ctx.shadowBlur = 25;
  ctx.fillText(scoreVal, 540, 890);
  ctx.shadowBlur = 0;

  // Unité
  const unitLabel = result.metric === 'peak' ? 'TOURS / S (MAX)' : result.mode === 'fun' ? 'POINTS FUN' : 'FA\'ARAPU';
  ctx.font = `800 42px ${FONT}`;
  ctx.fillStyle = COLORS.accentText;
  ctx.fillText(unitLabel, 540, 960);

  // 8. Cartes secondaires (Cadence, Régularité, Durée)
  const statsY = 1080;
  const activeSeconds = Math.round((result.elapsedDuration ?? result.duration ?? 15000) / 100) / 10;
  const cards = result.mode === 'fun' ? [
    { label: 'DÉFIS RÉUSSIS', val: String(result.challengesWon ?? 0) },
    { label: 'BOOST DU RUN', val: result.boostMultiplier == null ? '—' : `×${result.boostMultiplier}` },
    { label: 'TEMPS ACTIF', val: `${activeSeconds}s` }
  ] : [
    { label: 'CADENCE', val: `${(result.avg ?? 0).toFixed(1)} t/s` },
    { label: 'RÉGULARITÉ', val: `${Math.round((result.reg ?? 0) * 100)}%` },
    { label: 'TEMPS ACTIF', val: `${activeSeconds}s` }
  ];

  cards.forEach((c, idx) => {
    const cx = 220 + idx * 320;
    ctx.fillStyle = 'rgba(13, 34, 46, 0.85)';
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    roundedRect(ctx, cx - 135, statsY, 270, 160, 20);
    ctx.fill();
    ctx.stroke();

    ctx.font = `700 22px ${FONT}`;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(c.label, cx, statsY + 50);

    ctx.font = `800 42px ${FONT}`;
    ctx.fillStyle = COLORS.text;
    ctx.fillText(c.val, cx, statsY + 115);
  });

  // 9. Mention spéciale si record battu
  if (result.completed === false) {
    ctx.font = `800 36px ${FONT}`;
    ctx.fillStyle = COLORS.warning;
    ctx.fillText('SESSION ÉCOURTÉE', 540, 1340);
  } else if (result.recordBreak) {
    ctx.font = `800 36px ${FONT}`;
    ctx.fillStyle = COLORS.accentText;
    ctx.fillText('🏆 NOUVEAU RECORD PERSONNEL !', 540, 1340);
  }

  ctx.font = `500 28px ${FONT}`;
  ctx.fillStyle = COLORS.muted;
  ctx.fillText(`Mesure v${Number(result.metricVersion) || 1} · durée prévue ${Math.round((result.duration ?? 15000) / 1000)}s`, 540, 1420);

  // 10. Signature
  const name = Array.from(getName() || 'Danseur').slice(0, CARD_NAME_MAX).join('');
  ctx.font = `700 36px ${FONT}`;
  ctx.fillStyle = COLORS.text;
  ctx.fillText(`Danseur : ${name}`, 540, 1650);

  ctx.font = `500 28px ${FONT}`;
  ctx.fillStyle = COLORS.muted;
  ctx.fillText(`${fmtDate(result.date)} • Mon repère de pratique`, 540, 1705);

  // Sticker bas de page
  ctx.fillStyle = 'rgba(209, 67, 34, 0.18)';
  ctx.beginPath();
  roundedRect(ctx, 290, 1760, 500, 60, 30);
  ctx.fill();
  ctx.strokeStyle = COLORS.primary;
  ctx.stroke();

  ctx.font = `800 24px ${FONT}`;
  ctx.fillStyle = COLORS.accentText;
  ctx.fillText('TAG @ORICHALLENGE EN STORY 📸', 540, 1800);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Impossible de générer la carte de partage.'));
    }, 'image/png');
  });
}

/** Partage une Story Card PNG 9:16 via Web Share (repli téléchargement). */
async function shareCard(result) {
  const blob = await generateShareCard(result);
  const name = exportFileName('story', 'png', { withTime: true });
  const file = new File([blob], name, { type: 'image/png' });
  return shareFiles([{ file, name }]);
}

/** Extension du fichier selon le type MIME réel (mp4 si h264, sinon webm). */
function videoExt(type) {
  return type && type.includes('mp4') ? 'mp4' : 'webm';
}

/** Partage la vidéo replay via Web Share.
 *  `blob` = vidéo du résultat (source de vérité : celle affichée dans le replay
 *  et persistée). Repli sur recording.lastBlob pour compatibilité. */
async function shareVideo(blob) {
  const b = blob || recording.lastBlob;
  if (!b) return { ok: false, reason: 'no-video' };
  const type = b.type || 'video/webm';
  const name = exportFileName('replay', videoExt(type), { withTime: true });
  const file = new File([b], name, { type });
  return shareFiles([{ file, name }]);
}

function isAbort(error) {
  return error?.name === 'AbortError';
}

/**
 * DAT-05 : aucune bascule sur simple délai (la feuille système peut rester
 * ouverte longtemps). Repli téléchargement uniquement si Web Share est absent,
 * refuse ces fichiers, ou rejette pour une autre raison qu'une annulation.
 */
async function shareFiles(files) {
  const shareData = {
    title: "Fa'arapu",
    files: files.map((f) => f.file)
  };
  let canWebShare = false;
  try {
    canWebShare = !!(navigator.share && navigator.canShare
      && navigator.canShare({ files: shareData.files }));
  } catch { /* canShare peut lever sur certains types MIME */ }

  if (canWebShare) {
    try {
      await navigator.share(shareData);
      return { ok: true, method: 'share' };
    } catch (e) {
      // Annulation explicite par l'utilisateur → PAS de téléchargement surprise.
      if (isAbort(e)) return { ok: false, reason: 'cancelled' };
      // Autre échec (NotAllowedError, DataError…) → repli téléchargement.
    }
  }

  for (const f of files) {
    const url = URL.createObjectURL(f.file);
    const a = document.createElement('a');
    a.href = url;
    a.download = f.name;
    document.body.appendChild(a);
    a.click();
    // Retrait immédiat de l'ancre ; révocation différée : révoquer trop tôt
    // peut annuler un téléchargement lent.
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
  return { ok: true, method: 'download' };
}

/**
 * SEC-09 : copie un texte dans le presse-papier. API Clipboard d'abord, puis
 * repli textarea + execCommand('copy') (contexte non sécurisé, WebView).
 * Résout { ok, via } ou { ok:false, reason } — jamais de rejet.
 */
async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return { ok: true, via: 'clipboard-api' };
    }
  } catch { /* refus (permission, contexte non sécurisé) → repli */ }
  try {
    if (typeof document.execCommand === 'function') {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let copied = false;
      try { copied = document.execCommand('copy') === true; } finally { ta.remove(); }
      if (copied) return { ok: true, via: 'exec-command' };
    }
  } catch { /* repli indisponible */ }
  return { ok: false, reason: 'clipboard-denied' };
}

/** Génère un lien de défi multijoueur asynchrone (URL VS) et le partage */
async function shareVsChallenge(result) {
  if (result.completed === false) return { ok: false, reason: 'incomplete-session' };
  const name = getName() || 'Un(e) danseur(se)';
  const challenge = challengeFromResult(result, name);
  if (!challenge) return { ok: false, reason: 'invalid-challenge' };
  const origin = window.location.origin + window.location.pathname;
  const url = buildChallengeUrl(origin, challenge);
  const text = `🌺 ${name} te propose un défi amical : ${describeChallenge(challenge)}. Score déclaré par l’expéditeur.`;

  if (navigator.share) {
    try {
      await navigator.share({
        title: "Fa'arapu — Défi VS !",
        text,
        url
      });
      return { ok: true, method: 'share' };
    } catch (e) {
      if (isAbort(e)) return { ok: false, reason: 'cancelled' };
    }
  }

  // Repli : copie dans le presse-papier (avec repli execCommand)
  const copied = await copyText(`${text}\n${url}`);
  return copied.ok ? { ok: true, method: 'clipboard' } : { ok: false, reason: copied.reason };
}

export { shareCard, shareVideo, shareVsChallenge, copyText };
