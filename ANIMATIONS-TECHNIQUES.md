# ANIMATIONS TECHNIQUES — Ori-Challenge

> Animations complexes avec GSAP (timelines, staggering, path morphing).
> GSAP est la bibliothèque d'animation unique du projet (décision documentation 2026-08-05).
> Pour les scores, calibration, transitions et Mode Magique.

---

## 1. TIMELINES COMPLEXES

### 1.1 Animation d'accueil (Home Entry)

```js
const homeEntry = gsap.timeline({
  defaults: { ease: "elastic.out(1, 0.3)" }
});

homeEntry
  .to(".home-header", {
    y: -30,
    autoAlpha: 0,
    duration: 0.6
  }, 0)
  .to(".home-header", {
    y: 0,
    autoAlpha: 1,
    duration: 0.6
  })
  .to(".mode-card", {
    y: 50,
    autoAlpha: 0,
    duration: 0.6
  }, 0.2)
  .to(".mode-card", {
    y: 0,
    autoAlpha: 1,
    duration: 0.6,
    stagger: 0.1
  })
  .to(".daily-challenge", {
    scale: 0.9,
    autoAlpha: 0,
    duration: 0.4
  }, 0.4)
  .to(".daily-challenge", {
    scale: 1,
    autoAlpha: 1,
    duration: 0.4
  });
```

### 1.2 Animation de résultat (Result Entry)

```js
const resultEntry = gsap.timeline({
  defaults: { ease: "elastic.out(1, 0.3)" }
});

resultEntry
  .fromTo(".score-display",
    { scale: 0.3, autoAlpha: 0 },
    { scale: 1.2, autoAlpha: 1, duration: 0.8 })
  .to(".score-display", {
    scale: 1,
    duration: 0.4
  })
  .fromTo(".result-badge",
    { scale: 0, rotation: -180, autoAlpha: 0 },
    { scale: 1, rotation: 0, autoAlpha: 1, duration: 0.6 },
    "-=0.4")
  .fromTo(".result-stats",
    { y: 20, autoAlpha: 0 },
    { y: 0, autoAlpha: 1, duration: 0.4, stagger: 0.05 },
    "-=0.2");
```

### 1.3 Animation de calibration

```js
const calibrationEntry = gsap.timeline({
  defaults: { ease: "elastic.out(1, 0.3)" }
});

calibrationEntry
  .fromTo(".calibration-frame",
    { scale: 0.8, autoAlpha: 0 },
    { scale: 1, autoAlpha: 1, duration: 0.5 })
  .fromTo(".check-item",
    { scale: 0, autoAlpha: 0 },
    { scale: 1, autoAlpha: 1, duration: 0.4, stagger: 0.08 },
    "-=0.3");
```

---

## 2. STAGGERING

### 2.1 Liste de modes (Home)

```js
gsap.fromTo(".mode-card",
  { y: 30, autoAlpha: 0 },
  {
    y: 0,
    autoAlpha: 1,
    delay: 0.2,
    stagger: 0.1,
    ease: "elastic.out(1, 0.3)",
    duration: 0.6
  });
```

### 2.2 Liste historique

```js
gsap.fromTo(".history-item",
  { x: -50, autoAlpha: 0 },
  {
    x: 0,
    autoAlpha: 1,
    stagger: 0.06,
    ease: "elastic.out(1, 0.3)",
    duration: 0.5
  });
```

### 2.3 Succès débloqués (Stats)

```js
gsap.fromTo(".success-badge",
  { scale: 0, rotation: -180, autoAlpha: 0 },
  {
    scale: 1,
    rotation: 0,
    autoAlpha: 1,
    delay: 0.5,
    stagger: 0.08,
    ease: "elastic.out(1, 0.5)",
    duration: 0.6
  });
```

### 2.4 Packs d'effets (Mode Magique)

```js
gsap.fromTo(".pack-item",
  { y: 20, autoAlpha: 0 },
  {
    y: 0,
    autoAlpha: 1,
    stagger: 0.05,
    ease: "elastic.out(1, 0.3)",
    duration: 0.4
  });
```

---

## 3. SCORE ANIMATIONS

### 3.1 Count Up (début de session)

```js
function scoreCountUp(target) {
  const obj = { value: 0 };
  gsap.to(obj, {
    value: target,
    duration: 2,
    ease: "expo.out",
    onUpdate: () => {
      document.querySelector(".score-display").textContent =
        Math.round(obj.value);
    }
  });
}
```

### 3.2 Score Hit (chaque roulement)

```js
function scoreHit() {
  gsap.fromTo(".score-display",
    { scale: 1 },
    {
      scale: 1.3,
      yoyo: true,
      repeat: 1,
      duration: 0.15,
      ease: "elastic.out(1, 0.3)"
    });
}
```

### 3.3 Dizaine (10, 20, 30...)

```js
function scoreDizaine() {
  gsap.timeline()
    .to(".score-display", {
      scale: 1.5,
      textShadow: "0 0 60px rgba(225,29,72,0.8)",
      duration: 0.25,
      ease: "power2.out"
    })
    .to(".score-display", {
      scale: 1,
      textShadow: "0 0 30px rgba(225,29,72,0.4)",
      duration: 0.25,
      ease: "elastic.out(1, 0.3)"
    });
}
```

### 3.4 Record battu

```js
function scoreRecord() {
  const tl = gsap.timeline({
    defaults: { ease: "elastic.out(1, 0.3)" }
  });

  tl.to(".score-display", {
    scale: 1.3,
    duration: 0.2
  })
  .to(".score-display", {
    scale: 0.9,
    duration: 0.15
  })
  .to(".score-display", {
    scale: 1.1,
    duration: 0.15
  })
  .to(".score-display", {
    scale: 1,
    duration: 0.15
  })
  .fromTo(".record-badge",
    { scale: 0, rotation: -180, autoAlpha: 0 },
    { scale: 1, rotation: 0, autoAlpha: 1, duration: 0.6 },
    "-=0.4");
}
```

---

## 4. TIMER ANIMATIONS

### 4.1 Countdown (3, 2, 1, GO!)

```js
const countdown = gsap.timeline({
  defaults: { ease: "power2.out" }
});

countdown
  .fromTo(".countdown-number",
    { scale: 2, autoAlpha: 0 },
    { scale: 1, autoAlpha: 1, duration: 0.5 })
  .to(".countdown-number", {
    scale: 2,
    autoAlpha: 0,
    duration: 0.5
  })
  .fromTo(".countdown-go",
    { scale: 0.5, autoAlpha: 0 },
    {
      scale: 1.5,
      autoAlpha: 1,
      duration: 0.4
    })
  .to(".countdown-go", {
    autoAlpha: 0,
    duration: 0.4
  });
```

### 4.2 Timer warning (< 5s)

```js
function timerWarning() {
  gsap.to(".timer", {
    scale: 1.05,
    repeat: -1,
    yoyo: true,
    duration: 0.25,
    ease: "sine.inOut"
  });
}
```

### 4.3 Timer danger (< 3s)

```js
function timerDanger() {
  gsap.to(".timer", {
    scale: 1.1,
    color: "#E11D48",
    repeat: -1,
    yoyo: true,
    duration: 0.15,
    ease: "sine.inOut"
  });
}
```

---

## 5. CALIBRATION ANIMATIONS

### 5.1 Progression (0/3 → 3/3)

```js
function calibrationProgress(current, total) {
  gsap.to(".calibration-bar", {
    width: `${(current / total) * 100}%`,
    duration: 0.5,
    ease: "power2.out"
  });

  gsap.fromTo(`.check-item:nth-child(${current})`,
    { scale: 0, backgroundColor: "#1A1A1A" },
    {
      scale: 1.2,
      backgroundColor: "#22C55E",
      duration: 0.2,
      ease: "elastic.out(1, 0.3)"
    })
    .to(`.check-item:nth-child(${current})`, {
      scale: 1,
      duration: 0.2
    });
}
```

### 5.2 Succès calibration

```js
function calibrationSuccess() {
  const tl = gsap.timeline();

  tl.to(".calibration-frame", {
    borderColor: "#22C55E",
    duration: 0.3
  })
  .to(".check-item", {
    scale: 1.3,
    stagger: 0.05,
    duration: 0.15,
    yoyo: true,
    repeat: 1
  }, "-=0.2");
}
```

### 5.3 Échec calibration

```js
function calibrationFail() {
  gsap.to(".calibration-frame", {
    x: 0,
    keyframes: [
      { x: -10, duration: 0.05 },
      { x: 10, duration: 0.1 },
      { x: -10, duration: 0.1 },
      { x: 10, duration: 0.1 },
      { x: 0, duration: 0.05 }
    ],
    borderColor: "#E11D48",
    duration: 0.4,
    ease: "sine.inOut"
  });
}
```

---

## 6. MODE MAGIQUE — ANIMATIONS

### 6.1 Apparition emoji (depuis point squelette)

```js
function spawnEmoji(x, y, emoji) {
  const el = document.createElement('div');
  el.className = 'emoji';
  el.textContent = emoji;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  document.querySelector('.stage').appendChild(el);

  gsap.fromTo(el,
    {
      scale: 0,
      rotation: gsap.utils.random(-30, 30),
      y: 0,
      autoAlpha: 0
    },
    {
      scale: 1.2,
      y: -50,
      autoAlpha: 1,
      duration: 0.4,
      ease: "elastic.out(1, 0.5)"
    })
    .to(el, {
      autoAlpha: 0,
      duration: 0.4,
      onComplete: () => el.remove()
    });
}
```

### 6.2 Explosion d'emojis (dizaine, record)

```js
function emojiExplosion(x, y, pack) {
  const emojis = pack || ['✨', '🌟', '⭐', '💫'];

  emojis.forEach((emoji, i) => {
    const el = document.createElement('div');
    el.className = 'emoji';
    el.textContent = emoji;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    document.querySelector('.stage').appendChild(el);

    gsap.fromTo(el,
      {
        x: 0,
        y: 0,
        scale: 0,
        rotation: 0,
        autoAlpha: 0
      },
      {
        x: gsap.utils.random(-100, 100),
        y: gsap.utils.random(-100, -50),
        scale: 1.5,
        rotation: gsap.utils.random(-180, 180),
        autoAlpha: 1,
        duration: 0.5,
        delay: i * 0.05,
        ease: "power2.out"
      })
      .to(el, {
        autoAlpha: 0,
        duration: 0.5,
        onComplete: () => el.remove()
      });
  });
}
```

### 6.3 Pack transition

```js
function switchPack(packName) {
  gsap.timeline()
    .to(".emoji-container", {
      scale: 0,
      autoAlpha: 0,
      duration: 0.2,
      ease: "power2.in",
      onComplete: () => {
        // Changer le pack
      }
    })
    .fromTo(".emoji-container",
      { scale: 0, autoAlpha: 0 },
      {
        scale: 1,
        autoAlpha: 1,
        duration: 0.3,
        ease: "elastic.out(1, 0.3)"
      });
}
```

---

## 7. TRANSITIONS ENTRE ÉCRANS

### 7.1 Slide Forward

```js
function transitionForward(outEl, inEl) {
  const tl = gsap.timeline();

  tl.to(outEl, {
    x: "-100%",
    autoAlpha: 0,
    duration: 0.3,
    ease: "power2.in"
  })
  .fromTo(inEl,
    { x: "100%", autoAlpha: 0 },
    { x: 0, autoAlpha: 1, duration: 0.3, ease: "power2.out" },
    "-=0.3");
}
```

### 7.2 Slide Back

```js
function transitionBack(outEl, inEl) {
  const tl = gsap.timeline();

  tl.to(outEl, {
    x: "100%",
    autoAlpha: 0,
    duration: 0.3,
    ease: "power2.in"
  })
  .fromTo(inEl,
    { x: "-100%", autoAlpha: 0 },
    { x: 0, autoAlpha: 1, duration: 0.3, ease: "power2.out" },
    "-=0.3");
}
```

### 7.3 Fade + Scale (Modal)

```js
function openModal(modal) {
  gsap.fromTo(modal,
    { scale: 0.9, autoAlpha: 0 },
    { scale: 1, autoAlpha: 1, duration: 0.3, ease: "elastic.out(1, 0.3)" });
}

function closeModal(modal) {
  gsap.to(modal, {
    scale: 0.9,
    autoAlpha: 0,
    duration: 0.2,
    ease: "power2.in"
  });
}
```

---

## 8. PATH MORPHING SVG

### 8.1 Logo animé (Splash)

```js
gsap.to(".logo-path", {
  attr: {
    d: "M10 80 C 40 10, 65 10, 95 80 S 150 150, 180 80"
  },
  duration: 2,
  repeat: -1,
  yoyo: true,
  ease: "sine.inOut"
});
```

### 8.2 Icône check (succès)

```js
gsap.timeline()
  .fromTo(".check-circle",
    { strokeDashoffset: 126 },
    { strokeDashoffset: 0, duration: 0.4, ease: "power2.out" })
  .fromTo(".check-path",
    { strokeDashoffset: 30 },
    { strokeDashoffset: 0, duration: 0.2, ease: "power2.out" },
    "-=0.2");
```

---

## 9. EASING PERSONNALISÉ

### 9.1 Courbes disponibles (GSAP)

| Nom | Usage | Valeur |
|-----|-------|--------|
| **Elastic** | Interactions physiques (bounce) | `elastic.out(1, 0.3)` |
| **Back** | Overshoot léger | `back.out(1.7)` |
| **Power 2 Out** | Entrée douce | `power2.out` |
| **Power 2 In** | Sortie douce | `power2.in` |
| **Sine InOut** | Pulse | `sine.inOut` |
| **Expo Out** | Count-up / progression | `expo.out` |

### 9.2 Code

```js
// Elastic (bounce prononcé)
gsap.to(el, { x: 100, ease: "elastic.out(1, 0.3)" });

// Back (overshoot léger)
gsap.to(el, { scale: 1, ease: "back.out(1.7)" });

// Stagger avec elastic
gsap.fromTo(".item",
  { y: 30, autoAlpha: 0 },
  { y: 0, autoAlpha: 1, delay: 0.1, stagger: 0.1, ease: "elastic.out(1, 0.3)" });
```

---

## 10. PERFORMANCE

### 10.1 Règles

| Règle | Application |
|-------|-------------|
| **will-change** | Sur éléments animés |
| **transform/opacity** | Uniquement ces propriétés (autoAlpha GSAP gère opacity+visibility) |
| **requestAnimationFrame** | GSAP utilise RAF nativement |
| **GPU acceleration** | `translate3d` au lieu de `translate` |

### 10.2 Code

```css
.animated {
  will-change: transform, opacity;
}

.score-display {
  transform: translate3d(0, 0, 0);
}
```

---

## 11. REDUCED MOTION

### 11.1 Media query

```css
@media (prefers-reduced-motion: reduce) {
  .score-hit,
  .score-dizaine,
  .score-record,
  .emoji,
  .confetti {
    animation: none !important;
  }
}
```

### 11.2 JS

```js
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (reducedMotion) {
  gsap.globalTimeline.clear();
}
```

---

## 12. CHECKLIST PRÉ-LIVRAISON

### Timelines
- [ ] Home entry : header → cards → défi
- [ ] Result entry : score → badge → stats
- [ ] Calibration : frame → checks → progression

### Staggering
- [ ] Cards modes (100ms)
- [ ] Historique (60ms)
- [ ] Succès (80ms)
- [ ] Packs effets (50ms)

### Score
- [ ] Count up (2000ms)
- [ ] Hit (300ms)
- [ ] Dizaine (500ms)
- [ ] Record (800ms)

### Mode Magique
- [ ] Spawn emoji (800ms)
- [ ] Explosion (1000ms)
- [ ] Pack transition (500ms)

### Performance
- [ ] will-change sur éléments animés
- [ ] transform/opacity uniquement
- [ ] 60fps sur animations
- [ ] Pas de jank

---

*Mis à jour le 2026-08-05 — Ori-Challenge • Paea, Tahiti*
