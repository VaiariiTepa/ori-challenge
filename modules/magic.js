/* ============================================================
   ORI-CHALLENGE — MAGIC (Feature 4 : Mode Magique)
   Source : PLAN-REFONTE §13, EFFETS-VISUELS.md §1
   Système de particules emoji (Canvas 2D natif), 9 packs,
   déclencheurs squelettiques (hanches/épaules/mains/tête),
   nombre dynamique 1-5 selon intensité, effets Fun 2×.
   Les ancres squelettiques utilisent le transform de surface
   (source unique de vérité, modules/transform.js) pour être
   alignées avec la vidéo — cause P0.A.
   ============================================================ */

import { computeVideoTransform, mapLandmark, FIT } from './transform.js';
import { video } from './video.js';

const PACKS = {
  etoiles:   { id: 'etoiles', label: '🌟 Étoiles',   emojis: ['✨', '🌟', '⭐', '💫'] },
  feu:       { id: 'feu', label: '🔥 Feu',           emojis: ['🔥', '💥', '⚡', '☄️'] },
  ocean:     { id: 'ocean', label: '🌊 Océan',       emojis: ['🌊', '🐚', '🐬', '💧'] },
  fleur:     { id: 'fleur', label: '🌸 Fleur',       emojis: ['🌸', '🌺', '🦋', '🍃'] },
  arc:       { id: 'arc', label: '🌈 Arc-en-ciel',   emojis: ['🌈', '💎', '🔮', '✨'] },
  fun:       { id: 'fun', label: '🎭 Fun',           emojis: ['🎉', '🥳', '🤩', '😎'] },
  halloween: { id: 'halloween', label: '👻 Halloween', emojis: ['👻', '🎃', '🦇', '💀'] },
  noel:      { id: 'noel', label: '🎄 Noël',         emojis: ['🎄', '❄️', '🎁', '⭐'] },
  premium:   { id: 'premium', label: '💎 Premium',   emojis: ['💎', '👑', '🏆', '💰'] }
};

const MAX_PARTICLES = 200;

class MagicParticle {
  constructor(x, y, emoji, { scale = 1, intensity = 1 } = {}) {
    this.x = x;
    this.y = y;
    this.emoji = emoji;
    this.vx = (Math.random() - 0.5) * 8;
    this.vy = -Math.random() * 6 - 2;
    this.scale = 0;
    this.targetScale = scale * (0.8 + Math.random() * 0.4);
    this.alpha = 1;
    this.rotation = Math.random() * Math.PI * 2;
    this.rotationSpeed = (Math.random() - 0.5) * 0.2;
    this.lifetime = 700 + Math.random() * 300;
    this.born = performance.now();
    this.intensity = intensity;
  }

  update(now) {
    this.x += this.vx;
    this.y += this.vy;
    this.vy += 0.02;
    this.vx *= 0.98;
    this.rotation += this.rotationSpeed;

    const age = now - this.born;
    const progress = age / this.lifetime;
    if (progress < 0.2) {
      this.scale = (progress / 0.2) * this.targetScale;
    } else {
      this.scale = this.targetScale;
    }
    if (progress > 0.7) {
      this.alpha = 1 - (progress - 0.7) / 0.3;
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);
    ctx.scale(this.scale, this.scale);
    ctx.globalAlpha = Math.max(0, this.alpha);
    ctx.font = '24px "Noto Color Emoji", "Apple Color Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.emoji, 0, 0);
    ctx.restore();
  }

  isDead(now) {
    return now - this.born > this.lifetime;
  }
}

class MagicSystem {
  constructor() {
    this.canvas = null;
    this.ctx = null;
    this.particles = [];
    this.currentPack = 'etoiles';
    this.enabled = false;
    this.funBoost = false; // mode Fun : effets 2× (CDC §13.6)
    this.raf = null;
    this._lastPx = 0;
    this._lastPy = 0;
    this._dpr = 1;
    this._transform = null; // transform de surface (source unique de vérité)
  }

  /**
   * Projette un landmark normalisé en coordonnées CANVAS PHYSIQUES, aligné avec
   * la vidéo. Si une surface active est connue (via setSurface), utilise le
   * transform ; sinon repli sur la multiplication directe (dégradation propre).
   */
  _anchor(lmPoint) {
    const cx = lmPoint?.x ?? 0.5, cy = lmPoint?.y ?? 0.5;
    if (this.canvas) {
      const cssW = this.canvas.width / this._dpr;
      const cssH = this.canvas.height / this._dpr;
      const tf = this._transform || computeVideoTransform({
        sourceWidth: video.videoWidth || 1,
        sourceHeight: video.videoHeight || 1,
        boxWidth: cssW,
        boxHeight: cssH,
        fit: this._fit || FIT.CONTAIN,
        mirrored: this._mirror || false
      });
      const p = mapLandmark({ x: cx, y: cy }, {
        ...tf, transformMargin: 0, _dpr: this._dpr
      });
      return { x: p.x * this._dpr, y: p.y * this._dpr };
    }
    return { x: cx * (this.canvas?.width || 1), y: cy * (this.canvas?.height || 1) };
  }

  /** Définit la surface (vidéo source + box CSS) pour ancrer les émojis sur le corps. */
  setSurface({ sourceWidth, sourceHeight, width, height, fit = FIT.CONTAIN, mirrored = false } = {}) {
    if (!(sourceWidth > 0) || !(width > 0)) return;
    this._transform = computeVideoTransform({
      sourceWidth, sourceHeight, boxWidth: width, boxHeight: height, fit, mirrored
    });
    this._fit = fit;
    this._mirror = mirrored;
  }

  attach(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
    if (this.enabled && !this.raf) this.loop();
  }

  resize() {
    if (!this.canvas) return;
    const host = this.canvas.parentElement;
    if (!host) return;
    const r = host.getBoundingClientRect();
    const d = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = r.width * d;
    this.canvas.height = r.height * d;
    this._dpr = d;
  }

  setEnabled(on) {
    this.enabled = on;
    if (on) {
      if (!this.raf) this.loop();
    } else {
      this.clear();
      if (this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = null;
      }
    }
  }

  setPack(packId) {
    if (PACKS[packId]) this.currentPack = packId;
  }

  setFunBoost(on) {
    this.funBoost = on;
  }

  _spawn(x, y, count) {
    const pack = PACKS[this.currentPack] || PACKS.etoiles;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const emoji = pack.emojis[Math.floor(Math.random() * pack.emojis.length)];
      this.particles.push(new MagicParticle(x, y, emoji));
    }
  }

  /** Intensité → nombre d'emojis (1-5, CDC §13.4) */
  countForIntensity(intensity) {
    let n;
    if (intensity < 1) n = 1;
    else if (intensity <= 3) n = 2 + Math.round(intensity); // 2-3
    else n = 4 + Math.round((intensity - 3) / 2);            // 4-5
    n = Math.max(1, Math.min(5, n));
    if (this.funBoost) n = Math.min(8, n * 2); // Fun : 2× (CDC §13.6)
    return n;
  }

  /**
   * P0 audit : `trigger()` était appelée par challenge.js / fun.js / rythme.js
   * mais n'existait pas → TypeError au premier déclenchement pendant un run
   * avec Mode Magique actif. Spawn d'émojis depuis un landmark projeté,
   * intensité 1-5 (ou 2-8 en Fun boosté).
   */
  trigger(lmPoint, intensity = 1) {
    if (!this.enabled || !this.canvas || !lmPoint) return;
    const { x, y } = this._anchor(lmPoint);
    this._spawn(x, y, this.countForIntensity(intensity));
  }

  /** Giclée / Jet d'émojis aux hanches au changement de direction (fa'arapu) */
  hipJet(lmPoint) {
    if (!this.enabled || !this.canvas) return;
    const { x, y } = this._anchor(lmPoint);
    const pack = PACKS[this.currentPack] || PACKS.etoiles;
    const n = this.funBoost ? 12 : 7;
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const emoji = pack.emojis[Math.floor(Math.random() * pack.emojis.length)];
      const p = new MagicParticle(x, y, emoji, { scale: 1.1 });
      p.vx = (Math.random() - 0.5) * 10;
      p.vy = -Math.random() * 8 - 4; // giclée dynamique vers le haut
      p.lifetime = 750 + Math.random() * 350;
      this.particles.push(p);
    }
  }

  /**
   * Explosion radiale depuis un point CANVAS (coordonnées physiques) —
   * l'explosion finale des runs et la dizaine Fun appellent cette méthode via
   * explosionAtNormalized(). Ajoutée par la passe E2E Fun/Rythmé : elle était
   * appelée mais inexistante → TypeError (crash de finishRythme en pleine
   * finalisation, le résultat ne s'affichait jamais).
   */
  explosion(x, y, count = 12) {
    if (!this.enabled || !this.canvas) return;
    const pack = PACKS[this.currentPack] || PACKS.etoiles;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const emoji = pack.emojis[Math.floor(Math.random() * pack.emojis.length)];
      const p = new MagicParticle(x, y, emoji, { scale: 1.25 });
      const angle = (i / count) * Math.PI * 2;
      const speed = 7 + Math.random() * 4;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 1;
      p.lifetime = 650 + Math.random() * 300;
      this.particles.push(p);
    }
  }

  /** Explosion de claquement de mains */
  clapExplosion(lmPoint) {
    if (!this.enabled || !this.canvas) return;
    const { x, y } = this._anchor(lmPoint);
    const pack = PACKS[this.currentPack] || PACKS.etoiles;
    const n = this.funBoost ? 20 : 12;
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const emoji = pack.emojis[Math.floor(Math.random() * pack.emojis.length)];
      const p = new MagicParticle(x, y, emoji, { scale: 1.25 });
      const angle = (i / n) * Math.PI * 2;
      const speed = 7 + Math.random() * 4;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 1;
      p.lifetime = 650 + Math.random() * 300;
      this.particles.push(p);
    }
  }

  /** Traînée de poussière d'émojis qui suit les bras et mains en mouvement */
  trail(lmPoint, speed = 0.02) {
    if (!this.enabled || !this.canvas) return;
    const { x, y } = this._anchor(lmPoint);
    const pack = PACKS[this.currentPack] || PACKS.etoiles;
    const count = this.funBoost ? 2 : 1;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const emoji = pack.emojis[Math.floor(Math.random() * pack.emojis.length)];
      const p = new MagicParticle(x, y, emoji, { scale: 0.6 });
      p.vx = (Math.random() - 0.5) * 3;
      p.vy = (Math.random() - 0.5) * 3 - 1;
      p.lifetime = 400 + Math.random() * 250;
      this.particles.push(p);
    }
  }

  /** Analyse frame-by-frame des mouvements corporels pour déclencher automatiquement les effets magiques */
  processLandmarks(lm) {
    if (!this.enabled || !lm) return;
    const now = performance.now();

    // 1. Détection du changement de direction des hanches (Demis-tours fa'arapu)
    const hl = lm[23], hr = lm[24];
    if (hl && hr && hl.visibility > 0.4 && hr.visibility > 0.4) {
      const midHipX = (hl.x + hr.x) / 2;
      const midHipY = (hl.y + hr.y) / 2;
      if (this._prevHipX !== undefined) {
        const vx = midHipX - this._prevHipX;
        if (this._prevHipVx !== undefined) {
          if (Math.sign(vx) !== Math.sign(this._prevHipVx) && Math.abs(this._prevHipVx) > 0.002) {
            this.hipJet({ x: midHipX, y: midHipY });
          }
        }
        this._prevHipVx = vx;
      }
      this._prevHipX = midHipX;
    }

    // 2. Détection du claquement de mains (Mains qui se touchent / se rapprochent très vite)
    const lw = lm[15], rw = lm[16];
    const li = lm[19], ri = lm[20];
    const handL = li || lw;
    const handR = ri || rw;
    if (handL && handR && handL.visibility > 0.4 && handR.visibility > 0.4) {
      const dist = Math.hypot(handL.x - handR.x, handL.y - handR.y);
      const midX = (handL.x + handR.x) / 2;
      const midY = (handL.y + handR.y) / 2;

      if (this._prevHandDist !== undefined) {
        if (dist < 0.09 && this._prevHandDist >= 0.09 && (now - (this._lastClapT || 0)) > 350) {
          this.clapExplosion({ x: midX, y: midY });
          this._lastClapT = now;
        }
      }
      this._prevHandDist = dist;
    }

    // 3. Traînée d'émojis suivant le mouvement rapide des mains et bras
    if (lw && lw.visibility > 0.4 && this._prevLw) {
      const speedL = Math.hypot(lw.x - this._prevLw.x, lw.y - this._prevLw.y);
      if (speedL > 0.012) {
        this.trail(lw, speedL);
      }
    }
    if (rw && rw.visibility > 0.4 && this._prevRw) {
      const speedR = Math.hypot(rw.x - this._prevRw.x, rw.y - this._prevRw.y);
      if (speedR > 0.012) {
        this.trail(rw, speedR);
      }
    }
    if (lw) this._prevLw = { x: lw.x, y: lw.y };
    if (rw) this._prevRw = { x: rw.x, y: rw.y };
  }

  explosionAtNormalized(lmPoint, count = 12) {
    if (!this.enabled || !this.canvas) return;
    const { x, y } = this._anchor(lmPoint);
    this.explosion(x, y, count);
  }

  clear() {
    this.particles = [];
  }

  loop() {
    if (!this.enabled) return;
    // P2 audit : onglet caché → on garde le RAF vivant (reprise) mais on ne
    // dessine pas (zéro coût GPU/batterie hors écran).
    if (typeof document !== 'undefined' && document.hidden) {
      this.raf = requestAnimationFrame(() => this.loop());
      return;
    }
    const now = performance.now();
    const ctx = this.ctx;
    if (ctx) {
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.update(now);
        if (p.isDead(now)) this.particles.splice(i, 1);
        else p.draw(ctx);
      }
    }
    this.raf = requestAnimationFrame(() => this.loop());
  }
}

export const magic = new MagicSystem();
export { PACKS };
