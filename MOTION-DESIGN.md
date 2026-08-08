# MOTION DESIGN — Ori-Challenge

> Micro-interactions et morphing en **CSS + RAF natif** (aucun GSAP — voir
> CODE-DOCUMENTATION-DELTA.md). Basé sur Material Design 3 Expressive et la
> « grammaire iOS » (springs physiques exprimés en cubic-bezier à overshoot).

---

## 1. SPRING PHYSICS

### 1.1 Principe

| Type | Usage | Token CSS |
|------|-------|-----------|
| **Spatial** | Déplacement, scale, rotation (avec overshoot) | `--ease-spring` (overshoot prononcé) |
| **Effects** | Couleur, opacité (sans overshoot) | `--ease-out` |
| **Spatial Medium** | Overshoot plus doux (sheets, drawers) | `--ease-spring-standard` / `--ease-spring-expressive` |

### 1.2 Tokens (design-system.css)

```css
:root {
  /* Spatial (avec overshoot) */
  --ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
  --ease-spring-standard: cubic-bezier(0.2, 0.9, 0.3, 1.2);
  --ease-spring-expressive: cubic-bezier(0.22, 1.4, 0.36, 1);

  /* Effects (sans overshoot) */
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-in: cubic-bezier(0.7, 0, 0.84, 0);

  /* Durées */
  --dur-fast: 150ms;
  --dur-normal: 300ms;
  --dur-slow: 500ms;
}
```

### 1.3 Code réel (CSS)

```css
/* Spatial (avec overshoot) */
.el {
  transition: transform var(--dur-normal) var(--ease-spring);
}

/* Effects (sans overshoot) */
.el {
  transition: opacity var(--dur-fast) var(--ease-out);
}

/* Spatial Medium (overshoot doux) — sheets, drawers */
.sheet {
  transition: transform var(--dur-normal) var(--ease-spring-standard);
}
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

| Événement | Animation réelle |
|-----------|------------------|
| **Roulement** | Score mis à jour par la boucle RAF du run (pas de keyframe dédiée) |
| **Dizaine** | Toast `🎉 +10 dizaine !` + explosion magique (Mode Magique) |
| **Record** | Badge `🏆 Nouveau record !` + explosion magique au résultat |

> **Note** : les classes `.score-hit` / `.score-dizaine` / `.score-record`
> (et leurs keyframes) **n'existent pas** dans le code réel (grep styles/*.css
> = 0 résultat) — le style du score est `font-variation-settings wdth 125` +
> `text-shadow: var(--shadow-glow)`, les célébrations passent par les toasts
> et le Mode Magique (voir ANIMATIONS-TECHNIQUES.md §4.3).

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
// Morphing réel : clip-path + variables d'origine (router.js, animations.css)
// Le router écrit --morph-x/--morph-y (origine du clic) puis bascule la classe.
fab.style.setProperty('--morph-x', `${origin.x}px`);
fab.style.setProperty('--morph-y', `${origin.y}px`);
fab.classList.add('screen-morph-enter');
// → keyframe screenMorphIn : clip-path: circle(0px → 160vmax) + scale/opacity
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

> **Non implémenté** : le morphing bouton → checkmark n'existe pas dans le
> code réel (pas de `.btn-success` / `btnSuccess`). Le CTA « Lancer » utilise
> `:active { transform: scale(0.97) }` + le focus `outline` — le success est
> la transition d'écran vers countdown/run.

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
