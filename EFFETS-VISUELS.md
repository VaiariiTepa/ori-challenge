# EFFETS VISUELS & PARTICULES — Ori-Challenge

> Effets visuels pour le Mode Magique, transitions SVG, filtres.
> Basé sur GSAP + Canvas 2D natif (GSAP est la bibliothèque d'animation unique du projet).

---

## 1. MODE MAGIQUE — EFFETS VISUELS

### 1.1 Système de particules (Canvas 2D + GSAP)

```js
// Configuration
const PARTICLE_CONFIG = {
  count: 50,
  maxCount: 200,
  spawnRate: 5, // par frame
  lifetime: 800, // ms
  gravity: 0.02,
  friction: 0.98
};

class MagicParticle {
  constructor(x, y, emoji) {
    this.x = x;
    this.y = y;
    this.emoji = emoji;
    this.vx = (Math.random() - 0.5) * 8;
    this.vy = -Math.random() * 6 - 2;
    this.scale = 0;
    this.targetScale = 1;
    this.alpha = 1;
    this.rotation = Math.random() * Math.PI * 2;
    this.rotationSpeed = (Math.random() - 0.5) * 0.2;
    this.lifetime = PARTICLE_CONFIG.lifetime;
    this.born = performance.now();
  }

  update(now) {
    this.x += this.vx;
    this.y += this.vy;
    this.vy += PARTICLE_CONFIG.gravity;
    this.vx *= PARTICLE_CONFIG.friction;
    this.rotation += this.rotationSpeed;

    const age = now - this.born;
    const progress = age / this.lifetime;

    // Scale animation
    if (progress < 0.2) {
      this.scale = progress * 5; // 0 → 1 in first 20%
    } else {
      this.scale = 1;
    }

    // Fade out
    if (progress > 0.7) {
      this.alpha = 1 - (progress - 0.7) / 0.3;
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);
    ctx.scale(this.scale, this.scale);
    ctx.globalAlpha = this.alpha;
    ctx.font = '24px "Noto Color Emoji", "Apple Color Emoji"';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.emoji, 0, 0);
    ctx.restore();
  }

  isDead(now) {
    return now - this.born > this.lifetime;
  }
}

// Particle system (lecture frame via requestAnimationFrame)
class ParticleSystem {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.packs = {
      stars: ['✨', '🌟', '⭐', '💫'],
      fire: ['🔥', '💥', '⚡', '☄️'],
      ocean: ['🌊', '🐚', '🐬', '💧'],
      flower: ['🌸', '🌺', '🦋', '🍃'],
      rainbow: ['🌈', '💎', '🔮', '✨'],
      fun: ['🎉', '🥳', '🤩', '😎'],
      halloween: ['👻', '🎃', '🦇', '💀'],
      christmas: ['🎄', '❄️', '🎁', '⭐'],
      premium: ['💎', '👑', '🏆', '💰']
    };
    this.currentPack = 'stars';
  }

  spawn(x, y, count = 1) {
    const emojis = this.packs[this.currentPack];
    for (let i = 0; i < count; i++) {
      const emoji = emojis[Math.floor(Math.random() * emojis.length)];
      this.particles.push(new MagicParticle(x, y, emoji));
    }
  }

  spawnExplosion(x, y, pack) {
    const emojis = this.packs[pack] || this.packs.stars;
    for (let i = 0; i < 12; i++) {
      const emoji = emojis[Math.floor(Math.random() * emojis.length)];
      const angle = (i / 12) * Math.PI * 2;
      const p = new MagicParticle(x, y, emoji);
      p.vx = Math.cos(angle) * 6;
      p.vy = Math.sin(angle) * 6;
      this.particles.push(p);
    }
  }

  update(now) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      this.particles[i].update(now);
      if (this.particles[i].isDead(now)) {
        this.particles.splice(i, 1);
      }
    }
  }

  draw(now) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (const p of this.particles) {
      p.draw(ctx);
    }
  }

  setPack(pack) {
    this.currentPack = pack;
  }

  clear() {
    this.particles = [];
  }
}

// Boucle de rendu (Canvas 2D natif)
const system = new ParticleSystem(document.getElementById('magic-layer'));
function magicLoop(now) {
  system.update(now);
  system.draw(now);
  requestAnimationFrame(magicLoop);
}
requestAnimationFrame(magicLoop);

// Aperçu de secousse/explosion avec GSAP (élément DOM flottant, si besoin hors canvas)
gsap.to('.emoji', {
  scale: 0,
  opacity: 0,
  duration: 0.4
});
```

### 1.2 Effets par événement

| Événement | Effet | Pack |
|-----------|-------|------|
| **Roulement** | Spawn 1-3 emojis depuis hanches | Actif |
| **Dizaine** | Explosion 12 emojis | Actif |
| **Record** | Explosion 20 emojis + glow | Actif |
| **Accélération** | Trainée continue | Actif |
| **Fin session** | Explosion finale massive | Actif |

---

## 2. TRANSITIONS SVG

### 2.1 Morphing bouton → modal (FAM)

```html
<!-- SVG avec path morphable -->
<svg id="fab-svg" viewBox="0 0 48 48" class="fab-svg">
  <path id="fab-path" d="M24 4 L40 24 L24 44 L8 24 Z" fill="#E11D48">
    <animate id="morph-in" attributeName="d" 
      from="M24 4 L40 24 L24 44 L8 24 Z"
      to="M4 4 L44 4 L44 44 L4 44 Z"
      dur="0.4s" fill="freeze" begin="indefinite" />
    <animate id="morph-out" attributeName="d"
      from="M4 4 L44 4 L44 44 L4 44 Z"
      to="M24 4 L40 24 L24 44 L8 24 Z"
      dur="0.3s" fill="freeze" begin="indefinite" />
  </path>
</svg>
```

```js
function morphFabToModal() {
  document.getElementById('morph-in').beginElement();
}

function morphModalToFab() {
  document.getElementById('morph-out').beginElement();
}
```

### 2.2 Morphing carte → détail (Hero Transition)

```html
<!-- SVG avec path morphable -->
<svg id="card-svg" viewBox="0 0 320 180" class="card-svg">
  <path id="card-path" 
    d="M10 10 L310 10 Q320 10 320 20 L320 160 Q320 170 310 170 L10 170 Q0 170 0 160 L0 20 Q0 10 10 10"
    fill="#1A1A1A">
    <animate id="expand" attributeName="d"
      from="M10 10 L310 10 Q320 10 320 20 L320 160 Q320 170 310 170 L10 170 Q0 170 0 160 L0 20 Q0 10 10 10"
      to="M0 0 L384 0 Q384 0 384 0 L384 1080 Q384 1080 384 1080 L0 1080 Q0 1080 0 1080 L0 0 Q0 0 0 0"
      dur="0.5s" fill="freeze" begin="indefinite" />
  </path>
</svg>
```

### 2.3 Checkmark animé (succès)

```svg
<svg id="check-svg" viewBox="0 0 48 48" width="48" height="48">
  <circle cx="24" cy="24" r="20" fill="none" stroke="#22C55E" stroke-width="3" 
    stroke-dasharray="126" stroke-dashoffset="126">
    <animate attributeName="stroke-dashoffset" from="126" to="0" dur="0.4s" fill="freeze" />
  </circle>
  <path d="M14 24 L21 31 L34 17" fill="none" stroke="#22C55E" stroke-width="3"
    stroke-dasharray="30" stroke-dashoffset="30">
    <animate attributeName="stroke-dashoffset" from="30" to="0" dur="0.2s" begin="0.4s" fill="freeze" />
  </path>
</svg>
```

---

## 3. FILTRES & EFFETS SVG

### 3.1 Glow (lueur)

```svg
<svg width="0" height="0">
  <defs>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="4" result="blur" />
      <feComposite in="SourceGraphic" in2="blur" operator="over" />
    </filter>
    <filter id="glow-strong" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="8" result="blur" />
      <feComposite in="SourceGraphic" in2="blur" operator="over" />
    </filter>
  </defs>
</svg>
```

```css
.glow {
  filter: url(#glow);
}

.glow-strong {
  filter: url(#glow-strong);
}
```

### 3.2 Grain (texture papier)

> Utilisé sur les fonds **accueil / stats** (mode clair) pour la texture subtile — décision documentation 2026-08-05.

```svg
<svg width="0" height="0">
  <defs>
    <filter id="grain">
      <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="3" stitchTiles="stitch" />
      <feColorMatrix type="saturate" values="0" />
      <feBlend in="SourceGraphic" mode="multiply" />
    </filter>
  </defs>
</svg>
```

```css
.grain {
  filter: url(#grain);
}
```

---

## 4. ANIMATIONS LOGO & SPLASH

### 4.1 Logo animé (onde/vague)

```svg
<svg id="logo" viewBox="0 0 120 120" width="120" height="120">
  <defs>
    <linearGradient id="wave-grad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#E11D48" />
      <stop offset="100%" stop-color="#FB7185" />
    </linearGradient>
  </defs>
  <path id="wave-path" d="M10 60 C 30 30, 50 30, 70 60 S 110 90, 110 60" 
    fill="none" stroke="url(#wave-grad)" stroke-width="8" stroke-linecap="round">
    <animate attributeName="d" 
      values="M10 60 C 30 30, 50 30, 70 60 S 110 90, 110 60;
              M10 60 C 30 90, 50 90, 70 60 S 110 30, 110 60;
              M10 60 C 30 30, 50 30, 70 60 S 110 90, 110 60"
      dur="3s" repeatCount="indefinite" />
  </path>
</svg>
```

### 4.2 Splash loader

```svg
<svg id="splash-loader" viewBox="0 0 200 40" width="200" height="40">
  <rect x="0" y="15" width="4" height="10" rx="2" fill="#E11D48">
    <animate attributeName="height" values="10;20;10" dur="1s" repeatCount="indefinite" />
    <animate attributeName="y" values="15;10;15" dur="1s" repeatCount="indefinite" />
  </rect>
  <rect x="10" y="15" width="4" height="10" rx="2" fill="#E11D48">
    <animate attributeName="height" values="10;20;10" dur="1s" begin="0.2s" repeatCount="indefinite" />
    <animate attributeName="y" values="15;10;15" dur="1s" begin="0.2s" repeatCount="indefinite" />
  </rect>
  <rect x="20" y="15" width="4" height="10" rx="2" fill="#E11D48">
    <animate attributeName="height" values="10;20;10" dur="1s" begin="0.4s" repeatCount="indefinite" />
    <animate attributeName="y" values="15;10;15" dur="1s" begin="0.4s" repeatCount="indefinite" />
  </rect>
</svg>
```

---

## 5. TRAINÉES & RIPPLES

### 5.1 Trainée (trail effect)

```js
class Trail {
  constructor() {
    this.points = [];
    this.maxLength = 20;
  }
  
  add(x, y) {
    this.points.push({ x, y, alpha: 1 });
    if (this.points.length > this.maxLength) {
      this.points.shift();
    }
  }
  
  draw(ctx) {
    for (let i = 0; i < this.points.length; i++) {
      const p = this.points[i];
      const progress = i / this.points.length;
      ctx.beginPath();
      ctx.arc(p.x, p.y, progress * 10, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(225, 29, 72, ${progress * 0.5})`;
      ctx.fill();
    }
  }
}
```

### 5.2 Ripple (ondulation)

```js
class Ripple {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.radius = 0;
    this.maxRadius = 100;
    this.alpha = 1;
  }
  
  update() {
    this.radius += 3;
    this.alpha = 1 - this.radius / this.maxRadius;
  }
  
  draw(ctx) {
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(225, 29, 72, ${this.alpha})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  
  isDead() {
    return this.alpha <= 0;
  }
}
```

---

## 6. PERFORMANCE

### 6.1 Règles

| Règle | Application |
|-------|-------------|
| **requestAnimationFrame** | Pour toutes les animations |
| **will-change** | Sur éléments animés |
| **GPU acceleration** | `translate3d` au lieu de `translate` |
| **Limit particles** | Max 200 particules simultanées |
| **Offscreen canvas** | Pour effets complexes |

### 6.2 Code

```css
.magic-layer {
  will-change: transform, opacity;
  transform: translate3d(0, 0, 0);
}

.particle {
  will-change: transform;
}
```

---

## 7. REDUCED MOTION

### 7.1 Media query

```css
@media (prefers-reduced-motion: reduce) {
  .particle,
  .emoji,
  .confetti,
  .trail,
  .ripple {
    display: none !important;
  }
  
  .glow,
  .glow-strong {
    filter: none !important;
  }
}
```

### 7.2 JS

```js
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (reducedMotion) {
  particleSystem.clear();
}
```

---

## 8. CHECKLIST PRÉ-LIVRAISON

### Particules
- [ ] Spawn depuis points squelettiques
- [ ] Explosion dizaine/record
- [ ] Trainée accélération
- [ ] Max 200 particules

### Transitions SVG
- [ ] FAB → Modal
- [ ] Card → Detail
- [ ] Checkmark succès

### Filtres
- [ ] Glow (score, record)
- [ ] Grain (texture, fonds accueil/stats)

### Performance
- [ ] 60fps sur animations
- [ ] will-change sur éléments animés
- [ ] Pas de jank

### Accessibilité
- [ ] prefers-reduced-motion respecté
- [ ] Effets non essentiels désactivables

---

*Mis à jour le 2026-08-05 — Ori-Challenge • Paea, Tahiti*
