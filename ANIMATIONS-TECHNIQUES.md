# ANIMATIONS TECHNIQUES — Ori-Challenge

> Animations complexes avec Anime.js (timelines, staggering, path morphing).
> Pour les animations de score, calibration, transitions et Mode Magique.

---

## 1. TIMELINES COMPLEXES

### 1.1 Animation d'accueil (Home Entry)

```js
const homeEntry = anime.timeline({
  easing: "spring(1, 80, 10, 0)",
  duration: 800
});

homeEntry
  .add({
    targets: ".home-header",
    translateY: [-30, 0],
    opacity: [0, 1],
    duration: 600
  })
  .add({
    targets: ".mode-card",
    translateY: [50, 0],
    opacity: [0, 1],
    delay: anime.stagger(100),
    duration: 600
  }, "-=400")
  .add({
    targets: ".daily-challenge",
    scale: [0.9, 1],
    opacity: [0, 1],
    duration: 400
  }, "-=200");
```

### 1.2 Animation de résultat (Result Entry)

```js
const resultEntry = anime.timeline({
  easing: "spring(1, 80, 10, 0)",
  duration: 1000
});

resultEntry
  .add({
    targets: ".score-display",
    scale: [0.3, 1.2, 1],
    opacity: [0, 1],
    duration: 800
  })
  .add({
    targets: ".result-badge",
    scale: [0, 1],
    rotate: [-180, 0],
    duration: 600
  }, "-=400")
  .add({
    targets: ".result-stats",
    translateY: [20, 0],
    opacity: [0, 1],
    delay: anime.stagger(50),
    duration: 400
  }, "-=200");
```

### 1.3 Animation de calibration

```js
const calibrationEntry = anime.timeline({
  easing: "spring(1, 80, 10, 0)",
  duration: 600
});

calibrationEntry
  .add({
    targets: ".calibration-frame",
    scale: [0.8, 1],
    opacity: [0, 1],
    duration: 500
  })
  .add({
    targets: ".check-item",
    scale: [0, 1],
    delay: anime.stagger(80),
    duration: 400
  }, "-=300");
```

---

## 2. STAGGERING

### 2.1 Liste de modes (Home)

```js
anime({
  targets: ".mode-card",
  translateY: [30, 0],
  opacity: [0, 1],
  delay: anime.stagger(100, { start: 200 }),
  easing: "spring(1, 80, 10, 0)",
  duration: 600
});
```

### 2.2 Liste historique

```js
anime({
  targets: ".history-item",
  translateX: [-50, 0],
  opacity: [0, 1],
  delay: anime.stagger(60),
  easing: "spring(1, 80, 10, 0)",
  duration: 500
});
```

### 2.3 Succès débloqués (Stats)

```js
anime({
  targets: ".success-badge",
  scale: [0, 1],
  rotate: [-180, 0],
  delay: anime.stagger(80, { start: 500 }),
  easing: "spring(1, 60, 10, 0)",
  duration: 600
});
```

### 2.4 Packs d'effets (Mode Magique)

```js
anime({
  targets: ".pack-item",
  translateY: [20, 0],
  opacity: [0, 1],
  delay: anime.stagger(50),
  easing: "spring(1, 80, 10, 0)",
  duration: 400
});
```

---

## 3. SCORE ANIMATIONS

### 3.1 Count Up (début de session)

```js
const scoreCountUp = anime({
  targets: ".score-display",
  innerHTML: [0, 42],
  round: 1,
  easing: "easeOutExpo",
  duration: 2000,
  update: function() {
    document.querySelector(".score-display").innerHTML = 
      Math.round(scoreCountUp.animations[0].currentValue);
  }
});
```

### 3.2 Score Hit (chaque roulement)

```js
function scoreHit() {
  anime({
    targets: ".score-display",
    scale: [1, 1.3, 1],
    duration: 300,
    easing: "spring(1, 80, 10, 0)"
  });
}
```

### 3.3 Dizaine (10, 20, 30...)

```js
function scoreDizaine() {
  anime.timeline()
    .add({
      targets: ".score-display",
      scale: [1, 1.5],
      textShadow: [
        "0 0 30px rgba(225,29,72,0.4)",
        "0 0 60px rgba(225,29,72,0.8)"
      ],
      duration: 250,
      easing: "easeOutQuad"
    })
    .add({
      targets: ".score-display",
      scale: [1.5, 1],
      textShadow: [
        "0 0 60px rgba(225,29,72,0.8)",
        "0 0 30px rgba(225,29,72,0.4)"
      ],
      duration: 250,
      easing: "spring(1, 80, 10, 0)"
    });
}
```

### 3.4 Record battu

```js
function scoreRecord() {
  const tl = anime.timeline({
    easing: "spring(1, 80, 10, 0)"
  });
  
  tl.add({
    targets: ".score-display",
    scale: [1, 1.3, 0.9, 1.1, 1],
    duration: 800
  }).add({
    targets: ".record-badge",
    scale: [0, 1],
    rotate: [-180, 0],
    opacity: [0, 1],
    duration: 600
  }, "-=400");
}
```

---

## 4. TIMER ANIMATIONS

### 4.1 Countdown (3, 2, 1, GO!)

```js
const countdown = anime.timeline({
  easing: "easeOutQuad"
});

countdown
  .add({
    targets: ".countdown-number",
    scale: [2, 1],
    opacity: [0, 1],
    duration: 500
  })
  .add({
    targets: ".countdown-number",
    scale: [1, 2],
    opacity: [1, 0],
    duration: 500
  })
  .add({
    targets: ".countdown-go",
    scale: [0.5, 1.5],
    opacity: [0, 1, 0],
    duration: 800
  });
```

### 4.2 Timer warning (< 5s)

```js
function timerWarning() {
  anime({
    targets: ".timer",
    scale: [1, 1.05, 1],
    duration: 500,
    loop: true,
    easing: "easeInOutSine"
  });
}
```

### 4.3 Timer danger (< 3s)

```js
function timerDanger() {
  anime({
    targets: ".timer",
    scale: [1, 1.1, 1],
    color: ["#FAFAFA", "#E11D48", "#FAFAFA"],
    duration: 300,
    loop: true,
    easing: "easeInOutSine"
  });
}
```

---

## 5. CALIBRATION ANIMATIONS

### 5.1 Progression (0/3 → 3/3)

```js
function calibrationProgress(current, total) {
  anime({
    targets: ".calibration-bar",
    width: [`${(current / total) * 100}%`],
    duration: 500,
    easing: "easeOutQuad"
  });
  
  anime({
    targets: `.check-item:nth-child(${current})`,
    scale: [0, 1.2, 1],
    backgroundColor: ["#1A1A1A", "#22C55E"],
    duration: 400,
    easing: "spring(1, 80, 10, 0)"
  });
}
```

### 5.2 Succès calibration

```js
function calibrationSuccess() {
  const tl = anime.timeline();
  
  tl.add({
    targets: ".calibration-frame",
    borderColor: ["rgba(255,255,255,0.1)", "#22C55E"],
    duration: 300
  }).add({
    targets: ".check-item",
    scale: [1, 1.3, 1],
    delay: anime.stagger(50),
    duration: 300
  }, "-=200");
}
```

### 3.3 Échec calibration

```js
function calibrationFail() {
  anime({
    targets: ".calibration-frame",
    translateX: [0, -10, 10, -10, 10, 0],
    borderColor: ["rgba(255,255,255,0.1)", "#E11D48", "rgba(255,255,255,0.1)"],
    duration: 400,
    easing: "easeInOutSine"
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
  
  anime({
    targets: el,
    scale: [0, 1.2, 1],
    translateY: [0, -50],
    opacity: [0, 1, 0],
    rotate: [anime.random(-30, 30), 0],
    duration: 800,
    easing: "spring(1, 60, 10, 0)",
    complete: () => el.remove()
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
    
    anime({
      targets: el,
      translateX: [0, anime.random(-100, 100)],
      translateY: [0, anime.random(-100, -50)],
      scale: [0, 1.5, 0],
      opacity: [0, 1, 0],
      rotate: [0, anime.random(-180, 180)],
      duration: 1000,
      delay: i * 50,
      easing: "easeOutQuad",
      complete: () => el.remove()
    });
  });
}
```

### 6.3 Pack transition

```js
function switchPack(packName) {
  anime.timeline()
    .add({
      targets: ".emoji-container",
      scale: [1, 0],
      opacity: [1, 0],
      duration: 200,
      easing: "easeInQuad",
      complete: () => {
        // Changer le pack
      }
    })
    .add({
      targets: ".emoji-container",
      scale: [0, 1],
      opacity: [0, 1],
      duration: 300,
      easing: "spring(1, 80, 10, 0)"
    });
}
```

---

## 7. TRANSITIONS ENTRE ÉCRANS

### 7.1 Slide Forward

```js
function transitionForward(outEl, inEl) {
  const tl = anime.timeline();
  
  tl.add({
    targets: outEl,
    translateX: [0, "-100%"],
    opacity: [1, 0],
    duration: 300,
    easing: "easeInQuad"
  }).add({
    targets: inEl,
    translateX: ["100%", 0],
    opacity: [0, 1],
    duration: 300,
    easing: "easeOutQuad"
  }, "-=300");
}
```

### 7.2 Slide Back

```js
function transitionBack(outEl, inEl) {
  const tl = anime.timeline();
  
  tl.add({
    targets: outEl,
    translateX: [0, "100%"],
    opacity: [1, 0],
    duration: 300,
    easing: "easeInQuad"
  }).add({
    targets: inEl,
    translateX: ["-100%", 0],
    opacity: [0, 1],
    duration: 300,
    easing: "easeOutQuad"
  }, "-=300");
}
```

### 7.3 Fade + Scale (Modal)

```js
function openModal(modal) {
  anime({
    targets: modal,
    scale: [0.9, 1],
    opacity: [0, 1],
    duration: 300,
    easing: "spring(1, 80, 10, 0)"
  });
}

function closeModal(modal) {
  anime({
    targets: modal,
    scale: [1, 0.9],
    opacity: [1, 0],
    duration: 200,
    easing: "easeInQuad"
  });
}
```

---

## 8. PATH MORPHING SVG

### 8.1 Logo animé (Splash)

```js
anime({
  targets: ".logo-path",
  d: [
    { value: "M10 80 C 40 10, 65 10, 95 80 S 150 150, 180 80" },
    { value: "M10 80 C 40 10, 65 10, 95 80 S 150 150, 180 80" }
  ],
  duration: 2000,
  loop: true,
  direction: "alternate",
  easing: "easeInOutQuad"
});
```

### 8.2 Icône check (succès)

```js
anime.timeline()
  .add({
    targets: ".check-circle",
    strokeDashoffset: [anime.setDashoffset, 0],
    duration: 400,
    easing: "easeOutQuad"
  })
  .add({
    targets: ".check-path",
    strokeDashoffset: [anime.setDashoffset, 0],
    duration: 200,
    easing: "easeOutQuad"
  }, "-=200");
```

---

## 9. EASING PERSONNALISÉ

### 9.1 Courbes disponibles

| Nom | Usage | Valeur |
|-----|-------|--------|
| **Spring** | Interactions physiques | `spring(1, 80, 10, 0)` |
| **Elastic** | Bounce prononcé | `elastic.out(1, 0.3)` |
| **Ease Out Quad** | Entrée douce | `easeOutQuad` |
| **Ease In Quad** | Sortie douce | `easeInQuad` |
| **Ease InOut Sine** | Pulse | `easeInOutSine` |
| **Linear** | Progression | `linear` |

### 9.2 Code

```js
// Spring (défaut)
anime({ targets: ".el", x: 100, easing: "spring(1, 80, 10, 0)" });

// Elastic (bounce)
anime({ targets: ".el", scale: 1, easing: "elastic.out(1, 0.3)" });

// Stagger avec spring
anime({
  targets: ".item",
  translateY: [30, 0],
  delay: anime.stagger(100),
  easing: "spring(1, 80, 10, 0)"
});
```

---

## 10. PERFORMANCE

### 10.1 Règles

| Règle | Application |
|-------|-------------|
| **will-change** | Sur éléments animés |
| **transform/opacity** | Uniquement ces propriétés |
| **requestAnimationFrame** | Anime.js utilise RAF nativement |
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
  anime.remove(".animated");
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
