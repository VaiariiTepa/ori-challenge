# MOTION DESIGN — Ori-Challenge

> Micro-interactions, spring physics et morphing.
> Basé sur Material Design 3 Expressive (adapté vanilla JS).

---

## 1. SPRING PHYSICS

### 1.1 Principe

| Type | Usage | Easing |
|------|-------|--------|
| **Spatial** | Déplacement, scale, rotation (avec overshoot) | `elastic.out(amplitude, period)` |
| **Effects** | Couleur, opacité (sans overshoot) | `power3.out` |
| **Spatial Medium** | Overshoot plus doux (sheets, drawers) | `elastic.out(0.5, 0.3)` |

### 1.2 Tokens

```css
:root {
  /* Spatial (avec overshoot) */
  --spring-spatial-stiffness: 300;
  --spring-spatial-damping: 18;
  --spring-spatial-mass: 1;

  /* Spatial Medium (overshoot doux) */
  --spring-spatial-medium-stiffness: 200;
  --spring-spatial-medium-damping: 22;
  --spring-spatial-medium-mass: 1;

  /* Effects (sans overshoot) */
  --spring-effects-stiffness: 350;
  --spring-effects-damping: 35;
  --spring-effects-mass: 1;
}
```

### 1.3 Code GSAP

```js
// Spatial (avec overshoot)
gsap.to(el, {
  x: 100,
  ease: "elastic.out(1, 0.3)",
  duration: 0.8
});

// Effects (sans overshoot)
gsap.to(el, {
  opacity: 0,
  ease: "power3.out",
  duration: 0.3
});

// Spatial Medium (overshoot doux)
gsap.to(el, {
  y: 0,
  ease: "elastic.out(0.5, 0.3)",
  duration: 0.5
});
```

---

## 2. MICRO-INTERACTIONS

### 2.1 Boutons

| État | Animation | Durée |
|------|-----------|-------|
| **Default** | Scale 1, shadow normale | - |
| **Hover** | Scale 1.02, shadow +10% | 150ms |
| **Press** | Scale 0.97, ripple | 100ms |
| **Release** | Scale 1, spring back | 300ms |
| **Loading** | Spinner + disabled | - |
| **Success** | Scale 1.1 → checkmark | 400ms |

```css
.btn {
  transition: transform var(--dur-fast) var(--ease-spring),
              box-shadow var(--dur-fast) var(--ease-out);
}

.btn:hover {
  transform: scale(1.02);
  box-shadow: var(--shadow-md);
}

.btn:active {
  transform: scale(0.97);
}

.btn.loading {
  pointer-events: none;
  opacity: 0.7;
}

.btn.success {
  animation: btnSuccess 400ms var(--ease-spring);
}

@keyframes btnSuccess {
  0% { transform: scale(1); }
  50% { transform: scale(1.1); }
  100% { transform: scale(1); }
}
```

### 2.2 Toggle

| État | Animation |
|------|-----------|
| **Off → On** | Slide droite + couleur verte |
| **On → Off** | Slide gauche + couleur grise |

```css
.toggle {
  width: 48px;
  height: 28px;
  border-radius: var(--radius-full);
  background: var(--surface);
  position: relative;
  transition: background var(--dur-fast) var(--ease-out);
  cursor: pointer;
}

.toggle[aria-checked="true"] {
  background: var(--success);
}

.toggle::after {
  content: '';
  position: absolute;
  width: 22px;
  height: 22px;
  left: 3px;
  top: 3px;
  border-radius: 50%;
  background: white;
  transition: transform var(--dur-fast) var(--ease-spring);
}

.toggle[aria-checked="true"]::after {
  transform: translateX(20px);
}
```

### 2.3 Score Display

| Événement | Animation |
|-----------|-----------|
| **Roulement** | Scale 1.3 → 1 (pop) |
| **Dizaine** | Glow pulse + scale 1.5 |
| **Record** | Confettis + glow intense |

```css
.score {
  font-family: 'Archivo', sans-serif;
  font-size: clamp(6rem, 28vw, 12rem);
  font-weight: 850;
  font-variation-settings: "wdth" 125;
  color: var(--text);
  text-shadow: var(--shadow-glow);
  line-height: 0.8;
}

.score-hit {
  animation: scoreHit var(--dur-normal) var(--ease-spring);
}

.score-dizaine {
  animation: scoreDizaine 500ms var(--ease-spring);
}

.score-record {
  animation: scoreRecord 800ms var(--ease-spring);
}

@keyframes scoreHit {
  0% { transform: scale(1); }
  40% { transform: scale(1.3); }
  100% { transform: scale(1); }
}

@keyframes scoreDizaine {
  0% { transform: scale(1); text-shadow: var(--shadow-glow); }
  50% { transform: scale(1.5); text-shadow: 0 0 60px rgba(225,29,72,0.8); }
  100% { transform: scale(1); text-shadow: var(--shadow-glow); }
}

@keyframes scoreRecord {
  0% { transform: scale(1); }
  20% { transform: scale(1.2); }
  40% { transform: scale(0.9); }
  60% { transform: scale(1.1); }
  80% { transform: scale(0.95); }
  100% { transform: scale(1); }
}
```

### 2.4 Timer

| État | Animation |
|------|-----------|
| **Start** | Count down from 15/30/60 |
| **Warning (< 5s)** | Pulse jaune (class `.timer.warning`) |
| **Danger (< 3s)** | Pulse rouge (class `.timer.danger`) |
| **Fin** | Scale 0 + fade out |

**Seuils** : warning à < 5s, danger à < 3s (défini ici, référence unique).

```css
.timer {
  font-family: 'JetBrains Mono', monospace;
  font-size: clamp(2rem, 8vw, 3rem);
  font-weight: 700;
  color: var(--text);
  background: rgba(0,0,0,0.5);
  backdrop-filter: blur(10px);
  padding: 8px 16px;
  border-radius: var(--radius-md);
  font-variant-numeric: tabular-nums;
}

.timer.warning {
  color: var(--warning);
  animation: timerPulse 1s infinite;
}

.timer.danger {
  color: var(--primary);
  animation: timerPulse 0.5s infinite;
}

@keyframes timerPulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.05); }
}
```

### 2.5 Cards (Modes)

| État | Animation |
|------|-----------|
| **Default** | Scale 1, shadow normale |
| **Hover** | Scale 1.02, shadow +10% |
| **Press** | Scale 0.98 |
| **Selected** | Gradient primary, scale 1.02 |

```css
.mode-card {
  display: flex;
  align-items: center;
  gap: var(--space-md);
  padding: var(--space-md);
  border-radius: var(--radius-lg);
  background: var(--surface);
  border: 1px solid var(--border);
  transition: all var(--dur-normal) var(--ease-spring);
}

.mode-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-md);
}

.mode-card:active {
  transform: scale(0.98);
}

.mode-card.selected {
  background: var(--primary-grad);
  border-color: var(--primary);
  transform: scale(1.02);
}
```

### 2.6 Bottom Sheet

| État | Animation |
|------|-----------|
| **Open** | Slide up + spring (damping 0.8) |
| **Close** | Slide down + spring |
| **Drag** | 1:1 tracking + rubber-band |

```css
.sheet {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  background: var(--surface-solid);
  border-radius: var(--radius-xl) var(--radius-xl) 0 0;
  padding: var(--space-lg);
  padding-bottom: calc(var(--space-lg) + env(safe-area-inset-bottom));
  transform: translateY(100%);
  transition: transform var(--dur-normal) var(--ease-spring);
  z-index: 101;
  max-height: 80dvh;
  overflow-y: auto;
}

.sheet.open {
  transform: translateY(0);
}

.sheet-handle {
  width: 40px;
  height: 4px;
  background: var(--border);
  border-radius: var(--radius-full);
  margin: 0 auto var(--space-md);
}
```

---

## 3. SHAPE MORPHING

### 3.1 Bouton → Modal (FAB)

| Étape | Forme | Taille | Durée |
|-------|-------|--------|-------|
| **1** | Cercle | 48px | - |
| **2** | Rectangle arrondi | 28px | 400ms |
| **3** | Modal plein écran | 100% | 300ms |

```js
// GSAP Flip
const state = Flip.getState(fab);
fab.classList.add('expanded');
Flip.from(state, {
  duration: 0.6,
  ease: "power3.inOut"
});
```

### 3.2 Carte → Détail (Hero)

| Étape | Forme | Durée |
|-------|-------|-------|
| **1** | Card (16:9) | - |
| **2** | Plein écran (9:16) | 500ms |

```js
// View Transition API (Chrome 111+)
document.startViewTransition(() => {
  card.classList.add('fullscreen');
});
```

### 3.3 Bouton Valider → Checkmark

| Étape | Forme | Couleur | Durée |
|-------|-------|---------|-------|
| **1** | Rectangle XL | Primary | - |
| **2** | Cercle | Success | 400ms |
| **3** | Checkmark | White | 200ms |

```js
gsap.to(btn, {
  scale: 0.8,
  duration: 0.2,
  ease: "power2.in",
  onComplete: () => {
    gsap.to(btn, {
      scale: 1.2,
      backgroundColor: "#22C55E",
      duration: 0.3,
      ease: "elastic.out(1, 0.3)"
    });
  }
});
```

---

## 4. COMPOSANTS M3 ADAPTÉS

### 4.1 Bouton Validation XL (CTA Lancer)

| Aspect | Spécification |
|--------|---------------|
| **Forme** | Rectangle XL → Cercle |
| **Couleur** | Primary → Success |
| **Animation** | Scale 0.8 → 1.2 → 1 + couleur |
| **Durée** | 600ms total |

### 4.2 FAB Menu (Mode Magique)

| Aspect | Spécification |
|--------|---------------|
| **Forme** | Cercle 48px → Rectangle XL |
| **Contenu** | ⭐ → Packs d'effets |
| **Animation** | Staggered (0.05s par item) |
| **Durée** | 400ms |

### 4.3 Select List Item (Historique)

| Aspect | Spécification |
|--------|---------------|
| **Forme** | Coins md → full (gauche) |
| **Couleur** | Transparent → Primary Container |
| **Animation** | Morphing asymétrique |
| **Durée** | 300ms |

### 4.4 Filter Button Group (Stats)

| Aspect | Spécification |
|--------|---------------|
| **Effet** | Collision élastique |
| **Animation** | Scale push réactif |
| **Durée** | 200ms |

### 4.5 Sync Progress (Calibration)

| Aspect | Spécification |
|--------|---------------|
| **Forme** | Barre de progression |
| **Couleur** | Vert → Orange → Rouge |
| **Animation** | Overshoot (waveform) |
| **Durée** | 500ms |

### 4.6 Split Button (Partage)

| Aspect | Spécification |
|--------|---------------|
| **Forme** | Conteneur pivot 15° |
| **Contenu** | Partager → Vidéo + PNG |
| **Animation** | Rotation + translation |
| **Durée** | 400ms |

---

## 5. MODE MAGIQUE — ANIMATIONS

### 5.1 Apparition des emojis

| Type | Animation | Durée |
|------|-----------|-------|
| **Scale** | 0 → 1.2 → 1 | 300ms |
| **Rotation** | -180° → 0° | 400ms |
| **Translation** | Depuis point squelette | 500ms |
| **Fade** | 0 → 1 → 0 | 800ms |

```css
.emoji {
  position: absolute;
  font-size: 2rem;
  animation: emojiAppear 800ms var(--ease-spring) forwards;
}

@keyframes emojiAppear {
  0% {
    transform: scale(0) rotate(-180deg);
    opacity: 0;
  }
  50% {
    transform: scale(1.2) rotate(0deg);
    opacity: 1;
  }
  100% {
    transform: scale(1) rotate(0deg) translateY(-50px);
    opacity: 0;
  }
}
```

### 5.2 Packs d'effets

| Pack | Animation spécifique |
|------|----------------------|
| **Étoiles** | Rotation continue + scale pulse |
| **Feu** | Scale Y oscillation + couleur |
| **Océan** | Translation Y vague |
| **Fleur** | Rotation + scale staggered |
| **Fun** | Bounce + rotation aléatoire |

---

## 6. CONFETTIS

### 6.1 Animation

```css
.confetti {
  position: absolute;
  width: 8px;
  height: 8px;
  animation: confettiFall 2s ease-out forwards;
}

@keyframes confettiFall {
  0% {
    transform: translateY(0) rotate(0deg);
    opacity: 1;
  }
  100% {
    transform: translateY(100vh) rotate(720deg);
    opacity: 0;
  }
}
```

### 6.2 Variantes

| Type | Forme | Couleur |
|------|-------|---------|
| **Cercle** | `border-radius: 50%` | Primary |
| **Carré** | `border-radius: 0` | Secondary |
| **Triangle** | `clip-path: triangle` | Accent |

---

## 7. RIPPLE EFFECT

### 7.1 Animation

```css
.ripple {
  position: absolute;
  border-radius: 50%;
  background: rgba(255,255,255,0.3);
  transform: scale(0);
  animation: ripple 600ms linear;
  pointer-events: none;
}

@keyframes ripple {
  to {
    transform: scale(4);
    opacity: 0;
  }
}
```

### 7.2 Code JS

```js
function createRipple(e) {
  const btn = e.currentTarget;
  const ripple = document.createElement('span');
  const rect = btn.getBoundingClientRect();
  
  ripple.className = 'ripple';
  ripple.style.left = `${e.clientX - rect.left}px`;
  ripple.style.top = `${e.clientY - rect.top}px`;
  
  btn.appendChild(ripple);
  ripple.addEventListener('animationend', () => ripple.remove());
}
```

---

## 8. SKELETON SCREENS

### 8.1 Animation

```css
.skeleton {
  background: linear-gradient(
    90deg,
    var(--surface) 25%,
    var(--border) 50%,
    var(--surface) 75%
  );
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
}

@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
```

### 8.2 Usage

| Écran | Skeleton |
|-------|----------|
| **Stats** | Cards records + courbe |
| **Historique** | Liste sessions |
| **Home** | Cards modes |

---

## 9. REDUCED MOTION

### 9.1 Media query

```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
  
  .score-hit,
  .score-dizaine,
  .score-record {
    animation: none !important;
  }
  
  .confetti,
  .emoji {
    display: none;
  }
}
```

---

## 10. CHECKLIST PRÉ-LIVRAISON

### Micro-interactions
- [ ] Boutons : hover, press, loading, success
- [ ] Toggle : slide + couleur
- [ ] Score : pop, dizaine, record
- [ ] Timer : pulse warning/danger
- [ ] Cards : hover, press, selected
- [ ] Sheet : slide + spring

### Morphing
- [ ] FAB → Modal
- [ ] Card → Detail
- [ ] Bouton → Checkmark

### Performance
- [ ] Animations uniquement transform/opacity
- [ ] will-change sur éléments animés
- [ ] 60fps sur animations
- [ ] Pas de jank

### Accessibilité
- [ ] prefers-reduced-motion respecté
- [ ] Animations non essentielles désactivables
- [ ] Feedback non-visuel (haptique, son)

---

*Mis à jour le 2026-08-05 — Ori-Challenge • Paea, Tahiti*
