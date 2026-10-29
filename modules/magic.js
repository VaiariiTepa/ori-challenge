/* ============================================================
   ORI-CHALLENGE — MAGIC (Feature 4 : Mode Magique)
   Source : PLAN-REFONTE §13, EFFETS-VISUELS.md §1
   Système de particules emoji (Canvas 2D natif), 9 packs,
   déclencheurs squelettiques (hanches/épaules/mains/tête),
   nombre dynamique 1-5 selon intensité, effets Fun 2×.
   Les ancres squelettiques utilisent le transform de surface
   (source unique de vérité, modules/transform.js) pour être
   alignées avec la vidéo — cause P0.A.
   Miroir (I6) : le canvas magique n'est PAS retourné par CSS ;
   magic.js miroite lui-même les COORDONNÉES (x → largeur − x)
   quand #run-stage porte la classe `mirrored` → textes et
   émojis restent à l'endroit.
   Performance : halo de poussière par sprite pré-rendu (pas de
   shadowBlur par particule), physique intégrée en dt, budget
   ambiant avec réserve pour les gestes signature.
   Mouvement réduit : réglage `reducedMotion` (data-motion) ou
   prefers-reduced-motion → ≤ 20 % des particules, sans traînées,
   callouts statiques.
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
/* AUD-08 : la poussière ambiante (trail/dust) ne peut pas occuper tout le cap :
   SIGNATURE_RESERVE places restent disponibles pour les gestes signature
   (clap, couronne, genoux, bras, tronc, hanches, explosions). */
const SIGNATURE_RESERVE = 60;
const AMBIENT_MAX = MAX_PARTICLES - SIGNATURE_RESERVE;
const CROWN_CD_MS = 450;            // cooldown du halo couronne (geste tête)
const REDUCED_MOTION_FACTOR = 0.2;  // mouvement réduit : ≤ 20 % des particules
const REF_FPS = 60;                 // vitesses exprimées « par frame à 60 fps »
const MAX_FRAME_DT_S = 0.05;        // dt plafonné (reprise après saccade/onglet)
const DUST_GLOW_PX = 8;             // rayon du halo pré-rendu (ancien shadowBlur)
const SPRITE_CACHE_MAX = 64;        // sprites de halo mis en cache (couleur × rayon)

/* Couleurs Moana & Nacre (styles/design-system.css). Repli quand les variables
   CSS ne sont pas lisibles (tests, contexte sans style calculé). */
const MOANA = {
  coral: '#FF7253',   // --accent-text
  lagoon: '#00E5FF',  // --secondary
  teal: '#2DD4BF',    // lagon clair
  nacre: '#F8F9FA',   // --text
  gold: '#E5B869',    // or nacré
  sun: '#FBBF24'      // éclat solaire
};

/* Palettes de sillage et poussière fluide (Moana & Nacre).
   Chaque geste a sa signature organique : sillage turquoise lagon, écume nacre, éclat solaire. */
const DUST_PALETTES = {
  arm:    [MOANA.lagoon, MOANA.teal, MOANA.coral, MOANA.nacre], // sillage fluide bras
  leg:    [MOANA.lagoon, MOANA.teal, MOANA.nacre],              // écume lagon jambes
  gold:   [MOANA.gold, MOANA.sun, '#FFFFFF', MOANA.lagoon],     // éclat solaire nacre et or
  implode: [MOANA.lagoon, MOANA.coral, MOANA.nacre],            // flux recentré corail & lagon
  torso:  [MOANA.lagoon, MOANA.coral, MOANA.teal],              // onde de respiration Moana
  default: [MOANA.lagoon, MOANA.coral, MOANA.gold, MOANA.nacre]
};

/* Couleur des callouts par geste : [variable CSS lue au runtime, repli]. */
const CALLOUT_COLORS = {
  hip: ['--accent-text', MOANA.coral],
  head: [null, MOANA.gold],
  torso: ['--secondary', MOANA.lagoon],
  knee: [null, MOANA.teal],
  leg: ['--secondary', MOANA.lagoon],
  clap: [null, MOANA.gold],
  spread: ['--secondary', MOANA.lagoon],
  contract: ['--accent-text', MOANA.coral],
  default: ['--accent-text', MOANA.coral]
};

/* Callouts de gestes (import prototype AI Studio — GestureTextParticle) :
   petits textes animés « CLAQUEMENT ! », « TÊTE ! »… ancrés sur le squelette.
   Séparés des particules (ne consomment pas le cap emoji). */
const MAX_CALLOUTS = 6;   // callouts simultanés max (les plus anciens sont remplacés)
const CALLOUT_MS = 1000;  // durée d'affichage
const CALLOUT_CD_MS = 1200; // cooldown entre deux callouts du MÊME geste

/** '#RRGGBB' → 'rgba(r, g, b, a)' ; null si la couleur n'est pas hexadécimale. */
function hexToRgba(hex, a) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/* AUD-07 : halo pré-rendu une fois par (couleur, rayon arrondi) sur un canvas
   hors écran — remplace le shadowBlur par particule (coûteux à chaque frame). */
const _spriteCache = new Map();
function dustSprite(color, radius) {
  const r = Math.max(1, Math.round(radius));
  const key = `${color}|${r}`;
  if (_spriteCache.has(key)) return _spriteCache.get(key);
  let sprite = null;
  try {
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const half = r + DUST_GLOW_PX;
      const c = document.createElement('canvas');
      c.width = half * 2;
      c.height = half * 2;
      const g = c.getContext?.('2d');
      const grad = g?.createRadialGradient?.(half, half, 0, half, half, half);
      if (grad) {
        const core = r / half;
        grad.addColorStop(0, color);
        grad.addColorStop(core, color);
        grad.addColorStop(core + (1 - core) * 0.35, hexToRgba(color, 0.35) || color);
        grad.addColorStop(1, hexToRgba(color, 0) || 'rgba(0, 0, 0, 0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, half * 2, half * 2);
        sprite = c;
      }
    }
  } catch { sprite = null; }
  if (_spriteCache.size >= SPRITE_CACHE_MAX) _spriteCache.clear();
  _spriteCache.set(key, sprite);
  return sprite;
}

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

  /** `k` = durée de la frame en « frames de référence 60 fps » (AUD-07 :
   *  physique indépendante du FPS). Défaut 1 = ancien comportement. */
  update(now, k = 1) {
    this.x += this.vx * k;
    this.y += this.vy * k;
    this.vy += 0.02 * k;
    this.vx *= Math.pow(0.98, k);
    this.rotation += this.rotationSpeed * k;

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

/** Poussière magique fluide : cercle coloré lumineux, ondulant (sin), très
 *  léger à rendre — import prototype AI Studio (FluidDustParticle). Se lit
 *  comme de la poussière magique, contrairement aux emojis miniatures. */
class FluidDustParticle {
  constructor(x, y, color = MOANA.lagoon, vx, vy) {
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

  update(now, k = 1) {
    // Note : le cycle de vie est géré par isDead() dans loop() (comme
    // MagicParticle) — update ne renvoie rien.
    const age = now - this.born;
    this.x += (this.vx + Math.sin(age * this.waveFreq) * this.waveAmp) * k;
    this.y += this.vy * k;
    const damp = Math.pow(0.96, k);
    this.vx *= damp;
    this.vy *= damp;
    const progress = age / this.lifetime;
    this.alpha = progress < 0.15 ? progress / 0.15 : 1 - (progress - 0.15) / 0.85;
  }

  draw(ctx) {
    const a = Math.max(0, this.alpha);
    if (a <= 0) return;
    ctx.globalAlpha = a;
    const sprite = dustSprite(this.color, this.radius);
    if (sprite) {
      // Halo pré-rendu (AUD-07) : un drawImage, aucun shadowBlur.
      ctx.drawImage(sprite, this.x - sprite.width / 2, this.y - sprite.height / 2);
    } else {
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  isDead(now) {
    return now - this.born > this.lifetime;
  }
}

/** Callout de geste : texte animé (pop-in, flottement, fade) ancré sur le squelette.
 *  `still` (mouvement réduit) : ni pop-in ni flottement, seulement le fondu. */
class MagicCallout {
  constructor(x, y, text, color, { still = false } = {}) {
    this.x = x;
    this.y = y;
    this.text = text;
    this.color = color;
    this.still = still;
    this.alpha = 1;
    this.scale = still ? 1 : 0.5;
    this.lifetime = CALLOUT_MS;
    this.born = performance.now();
  }

  update(now, k = 1) {
    const progress = (now - this.born) / this.lifetime;
    if (this.still) {
      this.scale = 1;
    } else {
      this.y -= 0.8 * k; // flottement vers le haut
      this.scale = progress < 0.2 ? 0.5 + progress * 2.5 : 1.0; // pop-in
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
    // Contour sombre (lisibilité sur la vidéo) au lieu d'un shadowBlur.
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(7, 20, 28, 0.85)';
    ctx.strokeText(this.text, 0, 0);
    ctx.fillStyle = this.color;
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
    this._dpr = 1;
    this._transform = null; // transform de surface (source unique de vérité)
    this._boxWidth = 0;     // largeur CSS de la surface (axe du miroir)
    this._ambientCount = 0; // particules ambiantes vivantes (budget AUD-08)
    this._lastCrownT = -1e9; // dernier halo couronne (cooldown AUD-08)
    this._lastFrameT = 0;   // horodatage de la frame précédente (physique en dt)
    this._rmMql = null;     // MediaQueryList prefers-reduced-motion (paresseux)
    this._intSmooth = {};   // intensité lissée par geste (EMA adaptative, anti-clignotement)
    this._ro = null;        // ResizeObserver (P1-5 : orientation / barre d'adresse)
    // AUD-15 : gestionnaires stables → posés une seule fois par canvas et
    // retirables quand le système change de canvas.
    this._onCtxLost = (e) => {
      e?.preventDefault?.();
      this._handleContextLost();
    };
    this._onCtxRestored = () => this._handleContextRestored();
    this._resetTracking();
  }

  /** AUD-14 : remet à zéro TOUT le suivi inter-frame de processLandmarks
   *  (positions précédentes, horloge, debounces, hystérésis, lissage). */
  _resetTracking() {
    // P1 : suivi inter-frame des joints — vitesses normalisées par dt réel.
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
    this._lastCrownT = -1e9;
    this._intSmooth = {};
  }

  /** I6 : le canvas magique n'est pas retourné par CSS — miroir des
   *  coordonnées quand le conteneur (#run-stage) porte la classe `mirrored`,
   *  ou quand setSurface a reçu `mirrored: true`. */
  _isMirrored() {
    if (this._mirror) return true;
    try {
      return !!this.canvas?.parentElement?.classList?.contains('mirrored');
    } catch {
      return false;
    }
  }

  /**
   * Projette un landmark normalisé en coordonnées CANVAS PHYSIQUES, aligné avec
   * la vidéo. Si une surface active est connue (via setSurface), utilise le
   * transform ; sinon repli sur la surface du canvas (dégradation propre).
   * Le miroir est appliqué ICI et une seule fois (x → largeur − x).
   */
  _anchor(lmPoint) {
    const cx = lmPoint?.x ?? 0.5, cy = lmPoint?.y ?? 0.5;
    if (!this.canvas) return { x: cx, y: cy };
    const cssW = this.canvas.width / this._dpr;
    const cssH = this.canvas.height / this._dpr;
    const tf = this._transform || computeVideoTransform({
      sourceWidth: video.videoWidth || 1,
      sourceHeight: video.videoHeight || 1,
      boxWidth: cssW,
      boxHeight: cssH,
      fit: this._fit || FIT.CONTAIN
    });
    const p = mapLandmark({ x: cx, y: cy }, { ...tf, mirrored: false });
    const boxW = this._transform && this._boxWidth > 0 ? this._boxWidth : cssW;
    const x = this._isMirrored() ? boxW - p.x : p.x;
    return { x: x * this._dpr, y: p.y * this._dpr };
  }

  /** Définit la surface (vidéo source + box CSS) pour ancrer les émojis sur le corps. */
  setSurface({ sourceWidth, sourceHeight, width, height, fit = FIT.CONTAIN, mirrored = false } = {}) {
    if (!(sourceWidth > 0) || !(width > 0)) return;
    this._transform = computeVideoTransform({
      sourceWidth, sourceHeight, boxWidth: width, boxHeight: height, fit, mirrored
    });
    this._boxWidth = width;
    this._fit = fit;
    this._mirror = mirrored;
  }

  /** Vrai quand une surface valide est connue (P0-5 : retry au tick sinon). */
  get hasTransform() {
    return !!this._transform;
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

  /** Remet à zéro le lissage des intensités ET tout le suivi inter-frame
   *  (positions, horloge, debounces) — appelé au début de run (AUD-14). */
  resetSmooth() {
    this._resetTracking();
  }

  /** AUD-09 : mouvement réduit = réglage de l'app (data-motion="reduced")
   *  OU préférence système prefers-reduced-motion. */
  _reducedMotion() {
    try {
      if (typeof document !== 'undefined' && document.documentElement?.dataset?.motion === 'reduced') {
        return true;
      }
      if (!this._rmMql && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        this._rmMql = window.matchMedia('(prefers-reduced-motion: reduce)');
      }
      return !!this._rmMql?.matches;
    } catch {
      return false;
    }
  }

  /** Nombre de particules effectif (≤ 20 % en mouvement réduit, au moins 1). */
  _n(n) {
    return this._reducedMotion() ? Math.max(1, Math.round(n * REDUCED_MOTION_FACTOR)) : n;
  }

  /** AUD-08 : ajoute une particule si le budget le permet. `cat` = 'ambient'
   *  (traînées/poussière, bornées à AMBIENT_MAX) ou 'signature' ; `reserve`
   *  garde des places pour l'émoji final d'un geste. */
  _push(p, cat = 'signature', reserve = 0) {
    if (this.particles.length >= MAX_PARTICLES - reserve) return false;
    if (cat === 'ambient') {
      if (this._ambientCount >= AMBIENT_MAX) return false;
      this._ambientCount++;
    }
    p.cat = cat;
    this.particles.push(p);
    return true;
  }

  /** Couleur d'un callout : variable CSS calculée sur le canvas (suit la
   *  palette et le scope « sur caméra »), repli Moana & Nacre. */
  _calloutColor(kind) {
    const [cssVar, fallback] = CALLOUT_COLORS[kind] || CALLOUT_COLORS.default;
    if (!cssVar) return fallback;
    try {
      if (typeof getComputedStyle === 'function') {
        const el = this.canvas || document.documentElement;
        const v = getComputedStyle(el).getPropertyValue(cssVar).trim();
        if (v) return v;
      }
    } catch { /* style indisponible : repli */ }
    return fallback;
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
    const isNew = this.canvas !== canvas;
    if (isNew && this.canvas) {
      // AUD-15 : l'ancien canvas ne garde pas d'écouteurs orphelins.
      try {
        this.canvas.removeEventListener?.('contextlost', this._onCtxLost);
        this.canvas.removeEventListener?.('contextrestored', this._onCtxRestored);
      } catch { /* ignore */ }
    }
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    if (isNew) {
      // Gestion perte/restauration contexte — une seule fois par canvas.
      canvas.addEventListener('contextlost', this._onCtxLost);
      canvas.addEventListener('contextrestored', this._onCtxRestored);
    }
    this.resize();
    this._observeHost();
    if (this.enabled && !this.raf) this.loop();
  }

  _spawn(x, y, count) {
    const pack = PACKS[this.currentPack] || PACKS.etoiles;
    const n = this._n(count);
    for (let i = 0; i < n; i++) {
      const emoji = pack.emojis[Math.floor(Math.random() * pack.emojis.length)];
      if (!this._push(new MagicParticle(x, y, emoji))) break;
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
    const n = this._n(this.funBoost
      ? this._sigCount(intensity, 6, 14)
      : this._sigCount(intensity, 3, 7));
    for (let i = 0; i < n; i++) {
      const emoji = pack.emojis[Math.floor(Math.random() * pack.emojis.length)];
      const p = new MagicParticle(x, y, emoji, { scale: 1.1 });
      p.vx = (Math.random() - 0.5) * 10;
      p.vy = -Math.random() * 8 - 4; // giclée dynamique vers le haut
      p.lifetime = 750 + Math.random() * 350;
      if (!this._push(p)) break;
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
    const n = this._n(this.funBoost
      ? this._sigCount(intensity, count, count * 2)
      : this._sigCount(intensity, Math.ceil(count / 2), count));
    for (let i = 0; i < n; i++) {
      const emoji = pack.emojis[Math.floor(Math.random() * pack.emojis.length)];
      const p = new MagicParticle(x, y, emoji, { scale: 1.25 });
      const angle = (i / n) * Math.PI * 2;
      const speed = 7 + Math.random() * 4;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 1;
      p.lifetime = 650 + Math.random() * 300;
      if (!this._push(p)) break;
    }
  }

  /** Explosion de claquement de mains — signature dorée (fusion prototype) :
   *  burst radial de poussière dorée + 1 emoji 👏 fixe. `intensity` 0..1
   *  (proportionnelle à la vitesse de rapprochement) → 6..16 cercles. */
  clapExplosion(lmPoint, intensity = 1) {
    if (!this.enabled || !this.canvas) return;
    const { x, y } = this._anchor(lmPoint);
    const palette = DUST_PALETTES.gold;
    const n = this._n(this.funBoost
      ? this._sigCount(intensity, 8, 20)  // Fun : 2× (CDC §13.6)
      : this._sigCount(intensity, 6, 16));
    for (let i = 0; i < n; i++) {
      const color = palette[i % palette.length];
      const p = new FluidDustParticle(x, y, color);
      const angle = (i / n) * Math.PI * 2;
      const speed = 4 + Math.random() * 3;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.lifetime = 600 + Math.random() * 300;
      if (!this._push(p, 'signature', 1)) break; // réserve pour 👏
    }
    this._push(new MagicParticle(x, y, '👏', { scale: 1.25 }));
  }

  /** Halo de couronne autour de la tête (geste tête) — fusion prototype :
   *  1 👑 + 4..10 cercles dorés orbitaux selon l'intensité. Cooldown
   *  CROWN_CD_MS (AUD-08) : un nez en mouvement continu ne déclenche plus un
   *  halo à chaque frame. */
  crownHalo(lmPoint, intensity = 1) {
    if (!this.enabled || !this.canvas || !lmPoint) return;
    const now = performance.now();
    if (now - this._lastCrownT < CROWN_CD_MS) return;
    this._lastCrownT = now;
    const { x, y } = this._anchor(lmPoint);
    const palette = DUST_PALETTES.gold;
    const n = this._n(this._sigCount(intensity, 4, 10));
    for (let i = 0; i < n; i++) {
      const color = palette[i % palette.length];
      const p = new FluidDustParticle(x, y - 10, color);
      const angle = (i / n) * Math.PI * 2;
      p.vx = Math.cos(angle) * 2.5;
      p.vy = Math.sin(angle) * 2.5 - 1.5;
      p.lifetime = 550 + Math.random() * 250;
      if (!this._push(p, 'signature', 1)) break;
    }
    this._push(new MagicParticle(x, y - 20, '👑', { scale: 1 }));
  }

  /** Étincelles bilatérales aux GENOUX (geste genoux) — fusion prototype :
   *  ⚡ gauche + ✨ droite + bursts lagon, 2..5 cercles par genou selon
   *  l'intensité. */
  kneeSparks(lmLeft, lmRight, intensity = 1) {
    if (!this.enabled || !this.canvas || !lmLeft || !lmRight) return;
    const { x: lx, y: ly } = this._anchor(lmLeft);
    const { x: rx, y: ry } = this._anchor(lmRight);
    const palette = DUST_PALETTES.leg;
    const per = this._n(this._sigCount(intensity, 2, 5));
    for (const [px, py, emoji] of [[lx, ly, '⚡'], [rx, ry, '✨']]) {
      for (let i = 0; i < per; i++) {
        const color = palette[(i + (px === lx ? 0 : 2)) % palette.length];
        const p = new FluidDustParticle(px, py, color);
        const angle = (i / per) * Math.PI * 2;
        const speed = 3 + Math.random() * 2.5;
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed;
        p.lifetime = 500 + Math.random() * 250;
        if (!this._push(p, 'signature', 2)) break;
      }
      this._push(new MagicParticle(px, py, emoji, { scale: 1 }));
    }
  }

  /** Sillage lumineux le long des bras écartés (geste bras écartés) — fusion
   *  prototype : 7 cercles lagon/corail le long du segment + 👐 au milieu. */
  armLine(lmLeft, lmRight) {
    if (!this.enabled || !this.canvas || !lmLeft || !lmRight) return;
    const { x: x1, y: y1 } = this._anchor(lmLeft);
    const { x: x2, y: y2 } = this._anchor(lmRight);
    const palette = DUST_PALETTES.arm;
    const pts = this._n(7);
    for (let i = 0; i < pts; i++) {
      const t = pts > 1 ? i / (pts - 1) : 0.5;
      const color = palette[i % palette.length];
      const p = new FluidDustParticle(
        x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, color);
      p.vx = (Math.random() - 0.5) * 2;
      p.vy = (Math.random() - 0.5) * 2;
      p.lifetime = 550 + Math.random() * 250;
      if (!this._push(p, 'signature', 1)) break;
    }
    this._push(new MagicParticle((x1 + x2) / 2, (y1 + y2) / 2, '👐', { scale: 1 }));
  }

  /** Implosion corail & lagon (geste bras resserrés) — fusion prototype :
   *  cercles qui convergent vers le point médian + 🤲. */
  armImplosion(lmPoint) {
    if (!this.enabled || !this.canvas || !lmPoint) return;
    const { x, y } = this._anchor(lmPoint);
    const palette = DUST_PALETTES.implode;
    const n = this._n(6);
    for (let i = 0; i < n; i++) {
      const color = palette[i % palette.length];
      const p = new FluidDustParticle(x, y, color);
      const angle = (i / n) * Math.PI * 2;
      p.vx = -Math.cos(angle) * 3;
      p.vy = -Math.sin(angle) * 3;
      p.lifetime = 500 + Math.random() * 200;
      if (!this._push(p, 'signature', 1)) break;
    }
    this._push(new MagicParticle(x, y, '🤲', { scale: 1 }));
  }

  /** Aura pulsante depuis le buste (geste tronc) — fusion prototype AI Studio
   *  (spawnTorsoGesture) : 4..10 cercles lagon/corail qui s'échappent du
   *  torse, selon l'intensité de l'inclinaison. */
  torsoAura(lmPoint, intensity = 1) {
    if (!this.enabled || !this.canvas || !lmPoint) return;
    const { x, y } = this._anchor(lmPoint);
    const palette = DUST_PALETTES.torso;
    const n = this._n(this._sigCount(intensity, 4, 10));
    for (let i = 0; i < n; i++) {
      const color = palette[i % palette.length];
      const p = new FluidDustParticle(x, y, color);
      p.vx = (Math.random() - 0.5) * 6;
      p.vy = (Math.random() - 0.5) * 4;
      p.lifetime = 550 + Math.random() * 250;
      if (!this._push(p)) break;
    }
  }

  /** Traînée de POUSSIÈRE COLORÉE (FluidDust) qui suit les bras et mains en
   *  mouvement — import prototype AI Studio. `count` = cercles par point
   *  (1-2), doublé en mode Fun. `zone` = palette (arm/leg/gold/default).
   *  Particules AMBIANTES (budget borné) ; aucune en mouvement réduit. */
  trail(lmPoint, count = 1, zone = 'default') {
    if (!this.enabled || !this.canvas || this._reducedMotion()) return;
    const { x, y } = this._anchor(lmPoint);
    const palette = DUST_PALETTES[zone] || DUST_PALETTES.default;
    const n = Math.max(1, Math.round(count)) * (this.funBoost ? 2 : 1);
    for (let i = 0; i < n; i++) {
      const color = palette[Math.floor(Math.random() * palette.length)];
      const p = new FluidDustParticle(x, y, color);
      p.vx = (Math.random() - 0.5) * 3;
      p.vy = (Math.random() - 0.5) * 3 - 1;
      p.lifetime = 400 + Math.random() * 250;
      if (!this._push(p, 'ambient')) break;
    }
  }

  /**
   * Callout texte ancré sur un landmark (import prototype AI Studio).
   * Debounce par geste (CALLOUT_CD_MS) : pas de spam en mouvement continu.
   * `color` absent → couleur du geste (palette Moana & Nacre, variables CSS).
   * Texte toujours dessiné à l'endroit (le canvas n'est jamais retourné).
   */
  callout(lmPoint, text, color, kind = 'default') {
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
    this.callouts.push(new MagicCallout(x, y - 20, text, color || this._calloutColor(kind), {
      still: this._reducedMotion()
    }));
  }

  /**
   * Poussière magique COLORÉE le long des BRAS et des JAMBES (demande §3.3 +
   * fusion prototype) : spawn de cercles FluidDust sur plusieurs joints en
   * mouvement en une seule frame (coudes/poignets pour les bras, chevilles
   * pour les jambes). `zone` = palette ('arm' sillage / 'leg' écume / défaut).
   * `intensity` 0..1 → 1..2 cercles par point (2..4 en Fun boosté).
   * Particules AMBIANTES (budget borné) ; aucune en mouvement réduit.
   * @param {Array<{x,y}>} points landmarks normalisés (projection _anchor).
   */
  dust(points, zone = 'default', intensity = 1) {
    if (!this.enabled || !this.canvas || !points?.length || this._reducedMotion()) return;
    const palette = DUST_PALETTES[zone] || DUST_PALETTES.default;
    const per = this._sigCount(intensity, 1, 2) * (this.funBoost ? 2 : 1);
    for (const pt of points) {
      const { x, y } = this._anchor(pt);
      for (let i = 0; i < per; i++) {
        const color = palette[Math.floor(Math.random() * palette.length)];
        const p = new FluidDustParticle(x, y, color);
        p.vx = (Math.random() - 0.5) * 4;
        p.vy = (Math.random() - 0.5) * 3 - 0.5; // flottement léger
        p.lifetime = 450 + Math.random() * 250;
        if (!this._push(p, 'ambient')) return;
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
              this.callout({ x: midHipX, y: midHipY }, 'FA’ARAPU !', null, 'hip');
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
      this.callout({ x: nose.x, y: nose.y }, 'TÊTE ! 👑', null, 'head');
    }

    // 3. Épaules — trail léger (sillage lagon). Densité proportionnelle à la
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
        this.callout({ x: cx, y: (sL.y + sR.y) / 2 }, 'TRONC & POSTURE ! 🔥', null, 'torso');
      }
      this._prevTorsoCx = cx;
    } else {
      this._prevTorsoCx = undefined;
      this.smooth('torso', 0);
    }

    // 4. Poussière magique COLORÉE par zone : BRAS (coudes 13/14 + poignets
    //    15/16 → sillage) et JAMBES (chevilles 27/28 → écume). Les GENOUX ont leur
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
      this.callout({ x: (lk.x + rk.x) / 2, y: (lk.y + rk.y) / 2 }, 'GENOUX ! ⚡', null, 'knee');
    }
    const legSpeedSum = la && ra ? speedOf(27) + speedOf(28) : 0;
    if (la && ra && legSpeedSum > 1.5) {
      this.callout({ x: (la.x + ra.x) / 2, y: (la.y + ra.y) / 2 }, 'JAMBES ! 💫', null, 'leg');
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
          this.callout({ x: midX, y: midY }, 'CLAQUEMENT ! 👏', null, 'clap');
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
        this.callout({ x: midX, y: midY }, 'BRAS ÉCARTÉS ! 👐', null, 'spread');
      } else if (this._wasArmSpread && closing && distN > 0.45 && distN < 0.85
                 && (now - this._lastArmContractT) > 750) {
        this._wasArmSpread = false;
        this._lastArmContractT = now;
        this.armImplosion({ x: midX, y: midY });
        this.callout({ x: midX, y: midY }, 'BRAS RESSERRÉS ! 🤲', null, 'contract');
      }
    } else {
      // Mains perdues → on oublie la distance précédente : pas de faux clap
      // à la réapparition (les mains réapparaissent souvent déjà proches).
      // L'intensité clap décroît aussi pendant la perte (cohérence avec le tronc).
      this._prevClapDistN = undefined;
      this.smooth('clap', 0);
    }

    // P0-04 : purge les joints invisibles pour éviter un _prev périmé (faux clap à la réapparition)
    for (const i of [0, 11, 12, 13, 14, 15, 16, 19, 20, 23, 24, 25, 26, 27, 28]) {
      const p = P(i);
      if (p) this._prev[i] = p; else delete this._prev[i];
    }
  }

  explosionAtNormalized(lmPoint, count = 12, intensity = 1) {
    if (!this.enabled || !this.canvas) return;
    const { x, y } = this._anchor(lmPoint);
    this.explosion(x, y, count, intensity);
  }

  /** Vide particules et callouts, remet tout le suivi à zéro (AUD-14) et
   *  efface réellement le canvas (AUD-06 : sinon la dernière frame restait
   *  figée à l'écran une fois la boucle arrêtée). */
  clear() {
    this.particles = [];
    this.callouts = [];
    this._lastCalloutT = {};
    this._ambientCount = 0;
    this._lastFrameT = 0;
    this._resetTracking();
    if (this.ctx && this.canvas) {
      try { this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); } catch { /* ignore */ }
    }
  }

  loop() {
    if (!this.enabled) return;
    // P2 audit : onglet caché → on garde le RAF vivant (reprise) mais on ne
    // dessine pas (zéro coût GPU/batterie hors écran).
    if (typeof document !== 'undefined' && document.hidden) {
      this._lastFrameT = 0; // pas de saut de physique à la reprise
      this.raf = requestAnimationFrame(() => this.loop());
      return;
    }
    const now = performance.now();
    // AUD-07 : physique intégrée en dt — k = durée de frame en frames 60 fps
    // (1 à 60 fps, 2 à 30 fps), plafonnée après une saccade.
    const k = this._lastFrameT
      ? Math.min(Math.max(now - this._lastFrameT, 0) / 1000, MAX_FRAME_DT_S) * REF_FPS
      : 1;
    this._lastFrameT = now;
    const ctx = this.ctx;
    if (ctx) {
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      let ambient = 0;
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.update(now, k);
        if (p.isDead(now)) {
          this.particles.splice(i, 1);
        } else {
          if (p.cat === 'ambient') ambient++;
          p.draw(ctx);
        }
      }
      this._ambientCount = ambient; // recompté à chaque frame (auto-correctif)
      ctx.globalAlpha = 1;
      // Callouts de gestes (import prototype AI Studio) — par-dessus les particules
      for (let i = this.callouts.length - 1; i >= 0; i--) {
        const c = this.callouts[i];
        c.update(now, k);
        if (c.isDead(now)) this.callouts.splice(i, 1);
        else c.draw(ctx);
      }
    }
    this.raf = requestAnimationFrame(() => this.loop());
  }
}

export const magic = new MagicSystem();
export { PACKS };
