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

/* Palettes de poussière colorée (import prototype AI Studio — FluidDustParticle).
   Chaque geste a sa signature chromatique : bras néon, jambes cyan, clap doré. */
const DUST_PALETTES = {
  arm:    ['#00FF41', '#38BDF8', '#FB7185', '#A855F7'], // ligne néon bras écartés / dust bras
  leg:    ['#38BDF8', '#00FF41'],                        // ruban cyan jambes
  gold:   ['#F59E0B', '#FBBF24', '#FFFFFF', '#00FF41'],  // clap doré + halo couronne
  implode: ['#A855F7', '#00FF41', '#FB7185'],            // bras resserrés (violet)
  torso:  ['#00FF41', '#E11D48', '#38BDF8'],             // aura pulsante du buste (prototype)
  default: ['#FB7185', '#00FF41', '#F59E0B', '#38BDF8', '#E11D48']
};

/* Callouts de gestes (import prototype AI Studio — GestureTextParticle) :
   petits textes animés « CLAQUEMENT ! », « TÊTE ! »… ancrés sur le squelette.
   Séparés des particules (ne consomment pas le cap emoji). */
const MAX_CALLOUTS = 6;   // callouts simultanés max (les plus anciens sont remplacés)
const CALLOUT_MS = 1000;  // durée d'affichage
const CALLOUT_CD_MS = 1200; // cooldown entre deux callouts du MÊME geste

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

/** Callout de geste : texte animé (pop-in, flottement, fade) ancré sur le squelette. */
/** Poussière magique fluide : cercle coloré lumineux, ondulant (sin), très
 *  léger à rendre — import prototype AI Studio (FluidDustParticle). Se lit
 *  comme de la poussière magique, contrairement aux emojis miniatures. */
class FluidDustParticle {
  constructor(x, y, color = '#00FF41', vx, vy) {
    this.x = x;
    this.y = y;
    this.vx = vx ?? (Math.random() - 0.5) * 4;
    this.vy = vy ?? (Math.random() - 0.5) * 4 - 1;
    this.radius = 2.5 + Math.random() * 4;
    this.color = color;
    this.alpha = 1;
    this.lifetime = 600 + Math.random() * 400;
    this.born = performance.now();
    this.waveAmp = 0.5 + Math.random() * 1.5;
    this.waveFreq = 0.008 + Math.random() * 0.004;
  }

  update(now) {
    // Note : le cycle de vie est géré par isDead() dans loop() (comme
    // MagicParticle) — update ne renvoie rien.
    const age = now - this.born;
    this.x += this.vx + Math.sin(age * this.waveFreq) * this.waveAmp;
    this.y += this.vy;
    this.vx *= 0.96;
    this.vy *= 0.96;
    const progress = age / this.lifetime;
    this.alpha = progress < 0.15 ? progress / 0.15 : 1 - (progress - 0.15) / 0.85;
  }

  draw(ctx) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, this.alpha);
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  isDead(now) {
    return now - this.born > this.lifetime;
  }
}

class MagicCallout {
  constructor(x, y, text, color) {
    this.x = x;
    this.y = y;
    this.text = text;
    this.color = color;
    this.alpha = 1;
    this.scale = 0.5;
    this.lifetime = CALLOUT_MS;
    this.born = performance.now();
  }

  update(now) {
    this.y -= 0.8; // flottement vers le haut
    const progress = (now - this.born) / this.lifetime;
    if (progress < 0.2) {
      this.scale = 0.5 + progress * 2.5; // pop-in
    } else {
      this.scale = 1.0;
    }
    if (progress > 0.6) {
      this.alpha = 1 - (progress - 0.6) / 0.4; // fade out
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(this.scale, this.scale);
    ctx.globalAlpha = Math.max(0, this.alpha);
    ctx.font = '900 16px Archivo, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = this.color;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 8;
    ctx.fillText(this.text, 0, 0);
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
    this.callouts = [];   // textes de geste (import prototype AI Studio)
    this._lastCalloutT = {}; // geste → dernier timestamp (debounce CALLOUT_CD_MS)
    this.currentPack = 'etoiles';
    this.enabled = false;
    this.funBoost = false; // mode Fun : effets 2× (CDC §13.6)
    this.raf = null;
    this._lastPx = 0;
    this._lastPy = 0;
    this._dpr = 1;
    this._transform = null; // transform de surface (source unique de vérité)
    // P1 : suivi inter-frame des joints (processLandmarks) — vitesses
    // normalisées par dt réel → indépendantes du FPS.
    this._prev = {};        // joint index → { x, y } (frame précédente)
    this._procT = 0;        // dernier timestamp de processLandmarks
    this._prevHipX = undefined;
    this._prevHipVx = undefined;
    this._prevClapDistN = undefined;
    this._lastClapT = -1e9;  // -inf : le 1er clap n'est jamais bloqué par le debounce
    this._lastHipJetT = -1e9;
    // Bras écartés / resserrés (import prototype AI Studio) — hystérésis + debounce
    this._wasArmSpread = false;
    this._lastArmSpreadT = -1e9;
    this._lastArmContractT = -1e9;
    // Tronc — inclinaison du buste : centre des épaules suivi + debounce 800 ms
    this._prevTorsoCx = undefined;
    this._lastTorsoT = -1e9;
    this._intSmooth = {};   // intensité lissée par geste (EMA 0.4, anti-clignotement)
    this._ro = null;        // ResizeObserver (P1-5 : orientation / barre d'adresse)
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

  /** Vrai quand une surface valide est connue (P0-5 : retry au tick sinon). */
  get hasTransform() {
    return !!this._transform;
  }

  attach(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
    this._observeHost();
    if (this.enabled && !this.raf) this.loop();
  }

  /** P1-5 : recalcule la taille du canvas quand le conteneur change (rotation, barre d'adresse). */
  _observeHost() {
    const host = this.canvas?.parentElement;
    if (!host) return;
    if (!this._ro && typeof window !== 'undefined' && window.ResizeObserver) {
      this._ro = new window.ResizeObserver(() => this.resize());
    }
    if (this._ro) {
      try { this._ro.disconnect(); } catch { /* ignore */ }
      this._ro.observe(host);
    }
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

  /** Change le pack d'émojis courant (validé — retombe sur Étoiles si inconnu). */
  setPack(packId) {
    if (PACKS[packId]) this.currentPack = packId;
  }

  /** Mode Fun : effets 2× (CDC §13.6). */
  setFunBoost(on) {
    this.funBoost = !!on;
  }

  /** Vide toutes les particules et callouts, réinitialise l'état d'interpolation. */
  clear() {
    this.particles = [];
    this.callouts = [];
    this.resetSmooth();
  }

  /** Remet à zéro l'état de lissage des intensités (EMA) — utilisé au début de run. */
  resetSmooth() {
    this._intSmooth = {};
    // Reset des timestamps de debounce pour éviter les faux déclenchements
    this._lastClapT = -1e9;
    this._lastHipJetT = -1e9;
    this._lastArmSpreadT = -1e9;
    this._lastArmContractT = -1e9;
    this._lastTorsoT = -1e9;
    this._prevClapDistN = undefined;
    this._prevHipX = undefined;
    this._prevHipVx = undefined;
    this._prevTorsoCx = undefined;
    this._wasArmSpread = false;
  }

  /** Écoute la perte/restauration du contexte Canvas (ex: purge mémoire navigateur). */
  _handleContextLost() {
    // La boucle RAF continue mais ctx devient invalide — on ne peut plus dessiner
    this.ctx = null;
  }

  _handleContextRestored() {
    if (!this.canvas) return;
    try {
      this.ctx = this.canvas.getContext('2d');
      // Le resize remet à jour _dpr et les dimensions
      this.resize();
      // L'état des particules est perdu, on les vide
      this.clear();
    } catch { /* ignore */ }
  }

  attach(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    // Gestion perte/restauration contexte (Canvas 2D ou WebGL)
    canvas.addEventListener('contextlost', (e) => {
      e.preventDefault();
      this._handleContextLost();
    });
    canvas.addEventListener('contextrestored', () => this._handleContextRestored());
    this.resize();
    this._observeHost();
    if (this.enabled && !this.raf) this.loop();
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

  /** Vitesse (u/s) → intensité 0..1, linéaire entre lo et hi (borné).
   *  La densité des signatures est proportionnelle à la force du geste :
   *  clap fort → plus de cercles dorés, clap léger → moins.
   *  Note plage : dt est clampé à max 1/8 et un clap traverse ≥ 0,4 unités →
   *  closingSpeed réel ≥ ~3 u/s ; une plage trop étroite (max 3) saturerait
   *  TOUJOURS à 1.0 (clap binaire). Les max sont donc larges (clap 12,
   *  tête 4, genoux 8, tronc 4, dust 3) pour laisser la gamme visible. */
  _normalizeSpeed(speed, lo, hi) {
    if (!Number.isFinite(speed) || hi <= lo) return 0;
    if (speed <= lo) return 0;
    if (speed >= hi) return 1;
    return (speed - lo) / (hi - lo);
  }

  /** Intensité 0..1 → nombre de cercles dans [min, max] (arrondi, borné). */
  _sigCount(intensity, min, max) {
    const t = Math.max(0, Math.min(1, intensity));
    return Math.round(min + t * (max - min));
  }

  /** Lissage temporel ADAPTATIF de l'intensité (moyenne glissante exponentielle) :
   *  un geste irrégulier fait osciller la vitesse d'une frame à l'autre, ce qui
   *  ferait CLIGNOTER la densité des signatures (ex. dust 1..2 cercles par point
   *  alternés). L'alpha n'est PAS fixe — il s'adapte à la cohérence du geste :
   *    - geste DÉCISIF (le brut accélère toujours dans le même sens) → alpha HAUT
   *      (0.75) : l'effort est suivi immédiatement (réactivité) ;
   *    - geste HÉSITANT (le brut oscille) → alpha BAS (0.15) : la densité reste
   *      stable (lissage fort), les oscillations sont absorbées ;
   *  Mécanique : on suit `trend` (EMA du delta, direction persistante) et
   *  `jitter` (EMA de |delta|, activité totale). Le rapport signal/bruit est un
   *  SNR : `conf = min(1, |trend| / (jitter + 1e-6))` → alpha = 0.15 + 0.6*conf.
   *  ATTENTION : ne PAS utiliser |trend|/(|trend|+jitter) — par l'inégalité
   *  triangulaire |EMA(d)| ≤ EMA(|d|), ce rapport est TOUJOURS ≤ 0,5 → alpha
   *  plafonnerait à 0,45 (à peine au-dessus de l'ancien fixe 0,4, le « geste
   *  décisif → alpha haut » ne serait pas délivré). Avec le SNR, un geste à
   *  direction constante → conf = 1 → alpha 0,75 ; un geste oscillant →
   *  trend → 0 → conf ≈ 0 → alpha 0,15. `key` identifie le geste, `raw` est
   *  l'intensité brute 0..1 de la frame. Passer raw=0 quand le geste est
   *  INACTIF → la valeur retombe progressivement (pas de saut au prochain
   *  geste). Note : lissage purement VISUEL — le score n'en dépend pas
   *  (test-fun-fps-e2e, écart 0,00 %). */
  smooth(key, raw) {
    let st = this._intSmooth[key];
    if (!st) {
      // Seed = premier échantillon à pleine force (pas de ramp-in : le 1er
      // geste d'un run ne doit PAS être atténué).
      st = this._intSmooth[key] = { v: raw, trend: 0, jitter: 0 };
      return raw;
    }
    const d = raw - st.v;
    st.trend += 0.3 * (d - st.trend);
    st.jitter += 0.3 * (Math.abs(d) - st.jitter);
    const conf = Math.min(1, Math.abs(st.trend) / (st.jitter + 1e-6));
    const alpha = 0.15 + 0.6 * conf;
    st.v += alpha * d;
    return st.v;
  }

  /** Remet à zéro l'état de lissage des intensités (début de run). */
  resetSmooth() {
    this._intSmooth = {};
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

  /** Giclée / Jet d'émojis aux hanches au changement de direction (fa'arapu).
   *  Densité proportionnelle à l'intensité du mouvement des hanches :
   *  rotation rapide → 3..7 émojis (6..14 en Fun boosté), légère → moins.
   *  `intensity` 0..1 (vitesse normalisée, voir processLandmarks). */
  hipJet(lmPoint, intensity = 1) {
    if (!this.enabled || !this.canvas) return;
    const { x, y } = this._anchor(lmPoint);
    const pack = PACKS[this.currentPack] || PACKS.etoiles;
    const n = this.funBoost
      ? this._sigCount(intensity, 6, 14)
      : this._sigCount(intensity, 3, 7);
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
   * l'explosion finale des runs (record) et la dizaine Fun appellent cette
   * méthode via explosionAtNormalized(). Ajoutée par la passe E2E Fun/Rythmé :
   * elle était appelée mais inexistante → TypeError (crash de finishRythme en
   * pleine finalisation, le résultat ne s'affichait jamais).
   * `intensity` 0..1 = effort de l'événement de score → densité 50 %..100 %
   * de `count` (cohérence globale : effort fort = célébration plus dense),
   * doublé en mode Fun (CDC §13.6).
   */
  explosion(x, y, count = 12, intensity = 1) {
    if (!this.enabled || !this.canvas) return;
    const pack = PACKS[this.currentPack] || PACKS.etoiles;
    const n = this.funBoost
      ? this._sigCount(intensity, count, count * 2)
      : this._sigCount(intensity, Math.ceil(count / 2), count);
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

  /** Explosion de claquement de mains — signature dorée (fusion prototype) :
   *  burst radial de poussière dorée + 1 emoji 👏 fixe. `intensity` 0..1
   *  (proportionnelle à la vitesse de rapprochement) → 6..16 cercles. */
  clapExplosion(lmPoint, intensity = 1) {
    if (!this.enabled || !this.canvas) return;
    const { x, y } = this._anchor(lmPoint);
    const palette = DUST_PALETTES.gold;
    const n = this.funBoost
      ? this._sigCount(intensity, 8, 20)  // Fun : 2× (CDC §13.6)
      : this._sigCount(intensity, 6, 16);
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= MAX_PARTICLES - 1) break; // réserve pour 👏
      const color = palette[i % palette.length];
      const p = new FluidDustParticle(x, y, color);
      const angle = (i / n) * Math.PI * 2;
      const speed = 4 + Math.random() * 3;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.lifetime = 600 + Math.random() * 300;
      this.particles.push(p);
    }
    if (this.particles.length < MAX_PARTICLES) {
      this.particles.push(new MagicParticle(x, y, '👏', { scale: 1.25 }));
    }
  }

  /** Halo de couronne autour de la tête (geste tête) — fusion prototype :
   *  1 👑 + 4..10 cercles dorés orbitaux selon l'intensité. */
  crownHalo(lmPoint, intensity = 1) {
    if (!this.enabled || !this.canvas || !lmPoint) return;
    const { x, y } = this._anchor(lmPoint);
    const palette = DUST_PALETTES.gold;
    const n = this._sigCount(intensity, 4, 10);
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= MAX_PARTICLES - 1) break;
      const color = palette[i % palette.length];
      const p = new FluidDustParticle(x, y - 10, color);
      const angle = (i / n) * Math.PI * 2;
      p.vx = Math.cos(angle) * 2.5;
      p.vy = Math.sin(angle) * 2.5 - 1.5;
      p.lifetime = 550 + Math.random() * 250;
      this.particles.push(p);
    }
    if (this.particles.length < MAX_PARTICLES) {
      this.particles.push(new MagicParticle(x, y - 20, '👑', { scale: 1 }));
    }
  }

  /** Étincelles bilatérales aux GENOUX (geste genoux) — fusion prototype :
   *  ⚡ gauche + ✨ droite + bursts vert/cyan, 2..5 cercles par genou selon
   *  l'intensité. */
  kneeSparks(lmLeft, lmRight, intensity = 1) {
    if (!this.enabled || !this.canvas || !lmLeft || !lmRight) return;
    const { x: lx, y: ly } = this._anchor(lmLeft);
    const { x: rx, y: ry } = this._anchor(lmRight);
    const palette = DUST_PALETTES.leg;
    const per = this._sigCount(intensity, 2, 5);
    for (const [px, py, emoji] of [[lx, ly, '⚡'], [rx, ry, '✨']]) {
      for (let i = 0; i < per; i++) {
        if (this.particles.length >= MAX_PARTICLES - 2) break;
        const color = palette[(i + (px === lx ? 0 : 2)) % palette.length];
        const p = new FluidDustParticle(px, py, color);
        const angle = (i / per) * Math.PI * 2;
        const speed = 3 + Math.random() * 2.5;
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed;
        p.lifetime = 500 + Math.random() * 250;
        this.particles.push(p);
      }
      if (this.particles.length < MAX_PARTICLES) {
        this.particles.push(new MagicParticle(px, py, emoji, { scale: 1 }));
      }
    }
  }

  /** Ligne néon le long des bras écartés (geste bras écartés) — fusion
   *  prototype : 7 cercles cyan/rose le long du segment + 👐 au milieu. */
  armLine(lmLeft, lmRight) {
    if (!this.enabled || !this.canvas || !lmLeft || !lmRight) return;
    const { x: x1, y: y1 } = this._anchor(lmLeft);
    const { x: x2, y: y2 } = this._anchor(lmRight);
    const palette = DUST_PALETTES.arm;
    for (let i = 0; i <= 6; i++) {
      if (this.particles.length >= MAX_PARTICLES - 1) break;
      const t = i / 6;
      const color = palette[i % palette.length];
      const p = new FluidDustParticle(
        x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, color);
      p.vx = (Math.random() - 0.5) * 2;
      p.vy = (Math.random() - 0.5) * 2;
      p.lifetime = 550 + Math.random() * 250;
      this.particles.push(p);
    }
    if (this.particles.length < MAX_PARTICLES) {
      this.particles.push(new MagicParticle(
        (x1 + x2) / 2, (y1 + y2) / 2, '👐', { scale: 1 }));
    }
  }

  /** Implosion violette (geste bras resserrés) — fusion prototype : cercles
   *  qui convergent vers le point médian + 🤲. */
  armImplosion(lmPoint) {
    if (!this.enabled || !this.canvas || !lmPoint) return;
    const { x, y } = this._anchor(lmPoint);
    const palette = DUST_PALETTES.implode;
    for (let i = 0; i < 6; i++) {
      if (this.particles.length >= MAX_PARTICLES - 1) break;
      const color = palette[i % palette.length];
      const p = new FluidDustParticle(x, y, color);
      const angle = (i / 6) * Math.PI * 2;
      p.vx = -Math.cos(angle) * 3;
      p.vy = -Math.sin(angle) * 3;
      p.lifetime = 500 + Math.random() * 200;
      this.particles.push(p);
    }
    if (this.particles.length < MAX_PARTICLES) {
      this.particles.push(new MagicParticle(x, y, '🤲', { scale: 1 }));
    }
  }

  /** Aura pulsante depuis le buste (geste tronc) — fusion prototype AI Studio
   *  (spawnTorsoGesture) : 4..10 cercles vert/rouge/bleu qui s'échappent du
   *  torse, selon l'intensité de l'inclinaison. */
  torsoAura(lmPoint, intensity = 1) {
    if (!this.enabled || !this.canvas || !lmPoint) return;
    const { x, y } = this._anchor(lmPoint);
    const palette = DUST_PALETTES.torso;
    const n = this._sigCount(intensity, 4, 10);
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const color = palette[i % palette.length];
      const p = new FluidDustParticle(x, y, color);
      p.vx = (Math.random() - 0.5) * 6;
      p.vy = (Math.random() - 0.5) * 4;
      p.lifetime = 550 + Math.random() * 250;
      this.particles.push(p);
    }
  }

  /** Traînée de POUSSIÈRE COLORÉE (FluidDust) qui suit les bras et mains en
   *  mouvement — import prototype AI Studio. `count` = cercles par point
   *  (1-2), doublé en mode Fun. `zone` = palette (arm/leg/gold/default). */
  trail(lmPoint, count = 1, zone = 'default') {
    if (!this.enabled || !this.canvas) return;
    const { x, y } = this._anchor(lmPoint);
    const palette = DUST_PALETTES[zone] || DUST_PALETTES.default;
    const n = Math.max(1, Math.round(count)) * (this.funBoost ? 2 : 1);
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const color = palette[Math.floor(Math.random() * palette.length)];
      const p = new FluidDustParticle(x, y, color);
      p.vx = (Math.random() - 0.5) * 3;
      p.vy = (Math.random() - 0.5) * 3 - 1;
      p.lifetime = 400 + Math.random() * 250;
      this.particles.push(p);
    }
  }

  /**
   * Callout texte ancré sur un landmark (import prototype AI Studio).
   * Debounce par geste (CALLOUT_CD_MS) : pas de spam en mouvement continu.
   */
  callout(lmPoint, text, color = '#FB7185', kind = 'default') {
    if (!this.enabled || !this.canvas || !lmPoint) return;
    const now = performance.now();
    // Sentinelle : un timestamp stocké à 0 (performance.now() démarre à 0) est un
    // vrai « déjà déclenché » — `typeof` au lieu de `|| -1e9` (qui confondrait 0
    // avec « jamais » et contournerait le debounce, cf. _lastClapT).
    const last = this._lastCalloutT[kind];
    if (typeof last === 'number' && now - last < CALLOUT_CD_MS) return;
    this._lastCalloutT[kind] = now;
    const { x, y } = this._anchor(lmPoint);
    if (this.callouts.length >= MAX_CALLOUTS) this.callouts.shift();
    this.callouts.push(new MagicCallout(x, y - 20, text, color));
  }

  /**
   * Poussière magique COLORÉE le long des BRAS et des JAMBES (demande §3.3 +
   * fusion prototype) : spawn de cercles FluidDust sur plusieurs joints en
   * mouvement en une seule frame (coudes/poignets pour les bras, chevilles
   * pour les jambes). `zone` = palette ('arm' néon / 'leg' cyan / défaut).
   * `intensity` 0..1 → 1..2 cercles par point (2..4 en Fun boosté).
   * @param {Array<{x,y}>} points landmarks normalisés (projection _anchor).
   */
  dust(points, zone = 'default', intensity = 1) {
    if (!this.enabled || !this.canvas || !points?.length) return;
    const palette = DUST_PALETTES[zone] || DUST_PALETTES.default;
    const per = this._sigCount(intensity, 1, 2) * (this.funBoost ? 2 : 1);
    for (const pt of points) {
      const { x, y } = this._anchor(pt);
      for (let i = 0; i < per; i++) {
        if (this.particles.length >= MAX_PARTICLES) break;
        const color = palette[Math.floor(Math.random() * palette.length)];
        const p = new FluidDustParticle(x, y, color);
        p.vx = (Math.random() - 0.5) * 4;
        p.vy = (Math.random() - 0.5) * 3 - 0.5; // flottement léger
        p.lifetime = 450 + Math.random() * 250;
        this.particles.push(p);
      }
    }
  }

  /** Analyse frame-by-frame des mouvements corporels pour déclencher
   *  automatiquement les effets magiques. Couvre (demande §3.3) :
   *  - hanches : jet au changement de direction + jet à vélocité continue ;
   *  - tête : étincelles ; épaules/coudes/poignets : poussière des BRAS ;
   *  - genoux/chevilles : poussière des JAMBES ;
   *  - claquement de mains robuste (distance normalisée + vitesse de rapprochement).
   *  Toutes les vitesses sont divisées par le dt réel → indépendantes du FPS. */
  processLandmarks(lm) {
    if (!this.enabled || !lm) return;
    const now = performance.now();
    const dt = Math.min(Math.max((now - (this._procT || now)) / 1000, 1 / 240), 1 / 8);
    this._procT = now;

    const P = (i) => (lm[i] && lm[i].visibility > 0.4 ? { x: lm[i].x, y: lm[i].y } : null);
    const speedOf = (i) => {
      const cur = P(i);
      const prev = this._prev?.[i];
      if (!cur || !prev) return 0;
      return Math.hypot(cur.x - prev.x, cur.y - prev.y) / dt;
    };
    if (!this._prev) this._prev = {};

    // 1. Hanches — changement de direction (Demis-tours fa'arapu)
    const hl = P(23);
    const hr = P(24);      if (hl && hr) {
        const midHipX = (hl.x + hr.x) / 2;
        const midHipY = (hl.y + hr.y) / 2;
        if (this._prevHipX !== undefined) {
          const vx = midHipX - this._prevHipX;
          if (this._prevHipVx !== undefined) {
            const turn = Math.sign(vx) !== Math.sign(this._prevHipVx) && Math.abs(this._prevHipVx) > 0.002;
            // Intensité = vitesse du demi-tour (|vx|/dt, 0.5..4 u/s → 0..1),
            // LISSÉE (EMA) : fa'arapu VIF → giclée dense, lent → jet léger.
            // Frames sans demi-tour → raw 0 → la valeur décroît (pas de
            // contamination d'un fa'arapu fort sur un faible bien plus tard).
            const turnRaw = turn ? this._normalizeSpeed(Math.abs(vx) / dt, 0.5, 4) : 0;
            const turnInt = this.smooth('hipDir', turnRaw);
            if (turn) {
              this.hipJet({ x: midHipX, y: midHipY }, turnInt);
              this.callout({ x: midHipX, y: midHipY }, 'FA’ARAPU !', '#FB7185', 'hip');
            }
          }
          this._prevHipVx = vx;
        }
        this._prevHipX = midHipX;
      }
    // 1 bis. Hanches — roulis continu rapide (jet régulier, débouncé).
    //    Intensité = hipSpeed (0.9..4 u/s → 0..1) → giclée plus dense quand
    //    le roulis s'accélère.
    const hipSpeed = (speedOf(23) + speedOf(24)) / 2;
    const hipRaw = hipSpeed > 0.9 && hl && hr ? this._normalizeSpeed(hipSpeed, 0.9, 4) : 0;
    const hipInt = this.smooth('hipRoll', hipRaw);
    if (hipRaw > 0 && (now - this._lastHipJetT) > 350) {
      this.hipJet({ x: (hl.x + hr.x) / 2, y: (hl.y + hr.y) / 2 }, hipInt);
      this._lastHipJetT = now;
    }

    // 2. Tête — halo de couronne doré + callout quand le nez bouge vite.
    //    Intensité = vitesse du nez (0.55..4 u/s → 0..1), LISSÉE (EMA) → densité.
    const nose = P(0);
    const headSpeed = nose ? speedOf(0) : 0;
    const headRaw = nose && headSpeed > 0.55 ? this._normalizeSpeed(headSpeed, 0.55, 4) : 0;
    const headInt = this.smooth('head', headRaw);
    if (headRaw > 0) {
      this.crownHalo({ x: nose.x, y: nose.y }, headInt);
      this.callout({ x: nose.x, y: nose.y }, 'TÊTE ! 👑', '#FBBF24', 'head');
    }

    // 3. Épaules — trail léger (poussière néon). Densité proportionnelle à la
    //    vitesse : épaule rapide (0.8..2 u/s → 0..1) → 1..3 cercles par point
    //    (hi=2 : l'épaississement doit être visible dès ~1,1 u/s, pas seulement
    //    sur les flicks violents).
    for (const i of [11, 12]) {
      const p = P(i);
      const s = p ? speedOf(i) : 0;
      const shRaw = p && s > 0.8 ? this._normalizeSpeed(s, 0.8, 2) : 0;
      const shInt = this.smooth('shoulder' + i, shRaw);
      if (shRaw > 0) this.trail(p, 1 + Math.round(shInt * 2), 'arm');
    }
    // 3 bis. TRONC — inclinaison du buste : le CENTRE des épaules (11/12) se
    //    déplace latéralement. Vitesse normalisée par dt (FPS-indépendant — le
    //    prototype utilisait un seuil par-frame 0.032 ≈ 0,96 u/s à 30 fps,
    //    dépendant du FPS). Seuil 0,85 u/s : le tronc suit les hanches en
    //    continu pendant un fa'arapu, un seuil trop bas (0,5) spammerait
    //    l'aura toutes les 800 ms — il doit lire comme une INCLINAISON délibérée.
    //    Debounce 800 ms. Épaules perdues → on oublie le centre précédent
    //    (même règle que le clap : pas de faux geste à la réapparition).
    //    Intensité = torsoSpeed (0.85..3 u/s → 0..1) → densité de l'aura.
    const sL = P(11);
    const sR = P(12);
    if (sL && sR) {
      const cx = (sL.x + sR.x) / 2;
      let torsoRaw = 0;
      if (this._prevTorsoCx !== undefined) {
        const torsoSpeed = Math.abs(cx - this._prevTorsoCx) / dt;
        if (torsoSpeed > 0.85) torsoRaw = this._normalizeSpeed(torsoSpeed, 0.85, 4);
      }
      const torsoInt = this.smooth('torso', torsoRaw);
      if (torsoRaw > 0 && (now - this._lastTorsoT) > 800) {
        this._lastTorsoT = now;
        this.torsoAura({ x: cx, y: (sL.y + sR.y) / 2 }, torsoInt);
        this.callout({ x: cx, y: (sL.y + sR.y) / 2 }, 'TRONC & POSTURE ! 🔥', '#00FF41', 'torso');
      }
      this._prevTorsoCx = cx;
    } else {
      this._prevTorsoCx = undefined;
      this.smooth('torso', 0);
    }

    // 4. Poussière magique COLORÉE par zone : BRAS (coudes 13/14 + poignets
    //    15/16 → néon) et JAMBES (chevilles 27/28 → cyan). Les GENOUX ont leur
    //    signature dédiée kneeSparks (⚡/✨) quand ils bougent vite.
    //    Intensité par zone = vitesse max des joints actifs (0.45..2.5 u/s → 0..1)
    //    → 1..2 cercles par point (mouvement rapide = poussière plus dense).
    const armPts = [];
    let armMaxSpeed = 0;
    for (const i of [13, 14, 15, 16]) {
      const p = P(i);
      const s = p ? speedOf(i) : 0;
      if (p && s > 0.45) {
        armPts.push(p);
        if (s > armMaxSpeed) armMaxSpeed = s;
      }
    }
    const armRaw = armPts.length ? this._normalizeSpeed(armMaxSpeed, 0.45, 3) : 0;
    const armInt = this.smooth('arm', armRaw);
    if (armPts.length) this.dust(armPts, 'arm', armInt);
    const legPts = [];
    let legMaxSpeed = 0;
    for (const i of [27, 28]) {
      const p = P(i);
      const s = p ? speedOf(i) : 0;
      if (p && s > 0.45) {
        legPts.push(p);
        if (s > legMaxSpeed) legMaxSpeed = s;
      }
    }
    const legRaw = legPts.length ? this._normalizeSpeed(legMaxSpeed, 0.45, 3) : 0;
    const legInt = this.smooth('leg', legRaw);
    if (legPts.length) this.dust(legPts, 'leg', legInt);
    // Genoux rapides → étincelles bilatérales + callout (débouncé).
    // Intensité = somme des vitesses (1.5..4.5 u/s → 0..1) → densité des bursts.
    const lk = P(25);
    const rk = P(26);
    const la = P(27);
    const ra = P(28);
    const kneeSpeedSum = lk && rk ? speedOf(25) + speedOf(26) : 0;
    const kneeRaw = lk && rk && kneeSpeedSum > 1.5 ? this._normalizeSpeed(kneeSpeedSum, 1.5, 8) : 0;
    const kneeInt = this.smooth('knee', kneeRaw);
    if (kneeRaw > 0) {
      this.kneeSparks(lk, rk, kneeInt);
      this.callout({ x: (lk.x + rk.x) / 2, y: (lk.y + rk.y) / 2 }, 'GENOUX ! ⚡', '#00FF41', 'knee');
    }
    const legSpeedSum = la && ra ? speedOf(27) + speedOf(28) : 0;
    if (la && ra && legSpeedSum > 1.5) {
      this.callout({ x: (la.x + ra.x) / 2, y: (la.y + ra.y) / 2 }, 'JAMBES ! 💫', '#38BDF8', 'leg');
    }

    // 5. Claquement de mains robuste : distance normalisée par la largeur des
    //    épaules (indépendante de la distance à la caméra) + vitesse de
    //    rapprochement par seconde + traversée du seuil + debounce 300 ms.
    const lw = P(15);
    const rw = P(16);
    const li = P(19);
    const ri = P(20);
    const ls = P(11);
    const rs = P(12);
    const handL = lw || li;
    const handR = rw || ri;
    if (handL && handR) {
      const shw = ls && rs ? Math.hypot(ls.x - rs.x, ls.y - rs.y) : 0.3;
      const distN = Math.hypot(handL.x - handR.x, handL.y - handR.y) / Math.max(shw, 1e-3);
      const midX = (handL.x + handR.x) / 2;
      const midY = (handL.y + handR.y) / 2;
      // prevDistN = distance de la FRAME PRÉCÉDENTE (avant mise à jour ci-dessous) :
      // nécessaire pour le clap (traversée du seuil) ET l'hystérésis des bras.
      const prevDistN = this._prevClapDistN;
      if (prevDistN !== undefined) {
        const closing = prevDistN - distN;
        const closingSpeed = closing / Math.max(dt, 0.016); // unités/s
        const clapRaw = (distN < 0.45 && prevDistN > 0.45 && closingSpeed > 0.35)
          ? this._normalizeSpeed(closingSpeed, 0.35, 12) : 0;
        const clapInt = this.smooth('clap', clapRaw);
        if (clapRaw > 0 && (now - this._lastClapT) > 300) {
          // Intensité = vitesse de rapprochement (0.35..12 u/s → 0..1),
          // LISSÉE (EMA) : 2 claps rapprochés ont des densités proches.
          // Max 12 (et non 3) : dt clampé à 1/8 + traversée ≥ 0,4 u → la
          // vitesse réelle dépasse presque toujours 3 u/s (saturation sinon).
          this.clapExplosion({ x: midX, y: midY }, clapInt);
          this.callout({ x: midX, y: midY }, 'CLAQUEMENT ! 👏', '#F59E0B', 'clap');
          this._lastClapT = now;
        }
      }
      this._prevClapDistN = distN;

      // 6. Bras ÉCARTÉS puis RESSERRÉS (fusion prototype AI Studio) — posture,
      //    PAS de vitesse : distance mains normalisée par la largeur des épaules
      //    (indépendante de la distance à la caméra). DIRECTION imposée :
      //    écartement seulement si les mains s'ÉCARTENT (distN croît), resserré
      //    seulement si elles se RAPPROCHENT (distN décroît) — un clap parti
      //    depuis l'état « écarté » ne déclenche pas d'implosion pendant la
      //    réouverture des bras. Hystérésis : un nouvel écartement exige d'être
      //    revenu sous 1.45. Le resserré vit dans la zone 0.45–0.85 (hors clap
      //    < 0.45). Debounce 750 ms.
      const opening = prevDistN === undefined || distN > prevDistN;
      const closing = prevDistN !== undefined && distN < prevDistN;
      if (!this._wasArmSpread && opening && distN > 1.5
          && (prevDistN === undefined || prevDistN <= 1.45)
          && (now - this._lastArmSpreadT) > 750) {
        this._wasArmSpread = true;
        this._lastArmSpreadT = now;
        this.armLine(handL, handR);
        this.callout({ x: midX, y: midY }, 'BRAS ÉCARTÉS ! 👐', '#38BDF8', 'spread');
      } else if (this._wasArmSpread && closing && distN > 0.45 && distN < 0.85
                 && (now - this._lastArmContractT) > 750) {
        this._wasArmSpread = false;
        this._lastArmContractT = now;
        this.armImplosion({ x: midX, y: midY });
        this.callout({ x: midX, y: midY }, 'BRAS RESSERRÉS ! 🤲', '#A855F7', 'contract');
      }
    } else {
      // Mains perdues → on oublie la distance précédente : pas de faux clap
      // à la réapparition (les mains réapparaissent souvent déjà proches).
      // L'intensité clap décroît aussi pendant la perte (cohérence avec le tronc).
      this._prevClapDistN = undefined;
      this.smooth('clap', 0);
    }

    // Mémorise tous les joints suivis pour la frame suivante
    for (const i of [0, 11, 12, 13, 14, 15, 16, 19, 20, 23, 24, 25, 26, 27, 28]) {
      const p = P(i);
      if (p) this._prev[i] = p;
    }
  }

  explosionAtNormalized(lmPoint, count = 12, intensity = 1) {
    if (!this.enabled || !this.canvas) return;
    const { x, y } = this._anchor(lmPoint);
    this.explosion(x, y, count, intensity);
  }

  clear() {
    this.particles = [];
    this.callouts = [];
    this._lastCalloutT = {};
    this._wasArmSpread = false;
    this._lastArmSpreadT = -1e9;
    this._lastArmContractT = -1e9;
    this._prevTorsoCx = undefined;
    this._lastTorsoT = -1e9;
    this._intSmooth = {};  // intensités lissées remises à zéro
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
      // Callouts de gestes (import prototype AI Studio) — par-dessus les particules
      for (let i = this.callouts.length - 1; i >= 0; i--) {
        const c = this.callouts[i];
        c.update(now);
        if (c.isDead(now)) this.callouts.splice(i, 1);
        else c.draw(ctx);
      }
    }
    this.raf = requestAnimationFrame(() => this.loop());
  }
}

export const magic = new MagicSystem();
export { PACKS };
