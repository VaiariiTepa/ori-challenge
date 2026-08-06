/* ============================================================
   ORI-CHALLENGE — MAGIC (Feature 4 : Mode Magique)
   Source : PLAN-REFONTE §13, EFFETS-VISUELS.md §1
   Système de particules emoji (Canvas 2D natif), 9 packs,
   déclencheurs squelettiques (hanches/épaules/mains/tête),
   nombre dynamique 1-5 selon intensité, effets Fun 2×.
   ============================================================ */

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

  /** Déclencheur : spawn depuis un point squelettique normalisé (0-1) */
  trigger(lmPoint, intensity = 2, { hostW = 1, hostH = 1 } = {}) {
    if (!this.enabled || !this.canvas) return;
    const x = (lmPoint?.x ?? 0.5) * (this.canvas.width / this._dpr);
    const y = (lmPoint?.y ?? 0.5) * (this.canvas.height / this._dpr);
    this._spawn(x, y, this.countForIntensity(intensity));
  }

  /** Explosion (dizaine / record / fin de session) */
  explosion(x, y, count = 12) {
    if (!this.enabled || !this.canvas) return;
    const pack = PACKS[this.currentPack] || PACKS.etoiles;
    const n = this.funBoost ? count * 2 : count;
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const emoji = pack.emojis[Math.floor(Math.random() * pack.emojis.length)];
      const p = new MagicParticle(x, y, emoji);
      const angle = (i / n) * Math.PI * 2;
      p.vx = Math.cos(angle) * 6;
      p.vy = Math.sin(angle) * 6 - 2;
      this.particles.push(p);
    }
  }

  explosionAtNormalized(lmPoint, count = 12) {
    if (!this.enabled || !this.canvas) return;
    const x = (lmPoint?.x ?? 0.5) * (this.canvas.width / this._dpr);
    const y = (lmPoint?.y ?? 0.5) * (this.canvas.height / this._dpr);
    this.explosion(x, y, count);
  }

  clear() {
    this.particles = [];
  }

  loop() {
    if (!this.enabled) return;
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
export { PACKS, MAX_PARTICLES };
