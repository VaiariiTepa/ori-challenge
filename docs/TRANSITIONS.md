# TRANSITIONS & NAVIGATION — Ori-Challenge

> Système de transitions, navigation et gestes.
> Basé sur les principes Apple Design (fluidité, interruptibilité, velocity handoff).
> Implémentation : classes CSS `screen-*` pilotées par `modules/router.js`
> (aucun GSAP — voir CODE-DOCUMENTATION-DELTA.md).

---

## 1. PRINCIPES FONDAMENTAUX

### 1.1 Response — feedback instantané

| Règle | Application |
|-------|-------------|
| **Pointer-down, pas pointer-up** | Highlight instantané sur tap |
| **Feedback continu** | Pendant le drag, pas juste à la fin |
| **Zéro latence** | Pas de debounce artificiel |

```css
/* Feedback instantané sur press */
.btn:active {
  transform: scale(0.97);
  transition: transform 100ms ease-out;
}
```

### 1.2 Direct manipulation — 1:1 tracking

| Règle | Application |
|-------|-------------|
| **Pointer Events** | `setPointerCapture` pour tracking continu |
| **Grab offset** | Respecter l'endroit où l'utilisateur attrape |
| **Velocity history** | Tracker les dernières positions pour calculer vitesse |

### 1.3 Interruptibility — animations interruptibles

| Règle | Application |
|-------|-------------|
| **Jamais de lock input** | L'utilisateur peut toujours interagir |
| **Animate from current** | Depuis la valeur live, pas la cible |
| **Springs > CSS transitions** | Les springs sont interruptibles naturellement |
| **Blend velocity** | Ne pas couper la vitesse lors d'un reverse |

### 1.4 Velocity handoff — continuité geste→animation

```
relativeVelocity = gestureVelocity / (targetValue − currentValue)
```

Quand le doigt se relâche, l'animation continue à la vitesse exacte du doigt.

### 1.5 Momentum projection — projeter la position finale

```js
function project(initialVelocity, decelerationRate = 0.998) {
  return (initialVelocity / 1000) * decelerationRate / (1 - decelerationRate);
}
```

Projeter le point d'arrivée basé sur la vitesse, puis snap au point le plus proche.

---

## 2. TRANSITIONS ENTRE ÉCRANS

### 2.1 Navigation Stack

```
Home → Config → Calibration → Run → Résultat
  ↓        ↓         ↓        ↓
Retour   Retour    Retour   Retour
(gauche) (gauche) (gauche) (Home)
```

### 2.2 Types de transitions

| Transition | Direction | Technique | Durée |
|------------|-----------|-----------|-------|
| **Forward** (entrée) | Gauche → Droite | Slide + fade | 300ms |
| **Back** (retour) | Droite → Gauche | Slide + fade | 300ms |
| **Modal** (sheet) | Bas → Haut | Spring (damping 0.8) | 400ms |
| **Dismiss** (fermeture) | Haut → Bas | Spring (damping 0.8) | 300ms |
| **Splash → Home** | Fade | Cross-fade | 500ms |
| **Shape Morphing (Réglages, Stats, Historique)** | Bouton source → Plein écran | Clip-path expansion + fluid spring | 400ms (in) / 360ms (out) |

### 2.3 Hero & Morphing Transitions

| Élément | Écran source | Écran cible | Technique |
|---------|--------------|-------------|-----------|
| **⚙️ Réglages** | Header Home | Réglages | Shape Morphing (expansion depuis le bouton haut-droit) |
| **📊 Stats** | Footer Home (gauche) | Stats | Shape Morphing (expansion depuis le bouton bas-gauche) |
| **🕘 Historique** | Footer Home (centre) | Historique | Shape Morphing (expansion depuis le bouton bas-centre) |
| **Carte mode** | Home | Config | FLIP (scale + translate) |
| **Bouton Lancer** | Config | Run | Scale + fade overlay |
| **Score** | Run | Résultat | Translate up + scale down |
| **Vidéo** | Résultat | Replay plein écran | Aspect ratio morphing |

### 2.4 Code des transitions

```css
/* Forward (entrée) */
.screen-enter {
  animation: slideInFromRight 300ms var(--ease-out);
}
@keyframes slideInFromRight {
  0% { transform: translateX(100%); opacity: 0; }
  100% { transform: translateX(0); opacity: 1; }
}

/* Back (retour) */
.screen-exit {
  animation: slideOutToRight 300ms var(--ease-in);
}
@keyframes slideOutToRight {
  0% { transform: translateX(0); opacity: 1; }
  100% { transform: translateX(100%); opacity: 0; }
}

/* Modal (sheet) */
.sheet-enter {
  animation: sheetUp 400ms cubic-bezier(0.34, 1.56, 0.64, 1);
}
@keyframes sheetUp {
  0% { transform: translateY(100%); }
  100% { transform: translateY(0); }
}

/* Dismiss (fermeture) */
.sheet-exit {
  animation: sheetDown 300ms var(--ease-in);
}
@keyframes sheetDown {
  0% { transform: translateY(0); }
  100% { transform: translateY(100%); }
}
```

---

## 3. GESTES

### 3.1 Gestes principaux

| Geste | Contexte | Action | Feedback |
|-------|----------|--------|----------|
| **Tap** | Bouton, carte | Action principale | Scale 0.97 + ripple |
| **Double tap** | Caméra (Run) | Flip avant/arrière | Rotation 180° |
| **Long press** | Score (Résultat) | Correction manuelle | Scale 1.05 + menu |
| **Swipe horizontal** | Modes (Home) | Changer de mode | 1:1 tracking + snap |
| **Swipe up** | Résultat | Voir détails | Sheet spring |
| **Swipe down** | Sheet, overlay | Fermer | Sheet spring |
| **Pinch** | Vidéo replay | Zoom | Scale 1:1 |

### 3.2 Gestes avancés

| Geste | Contexte | Action |
|-------|----------|--------|
| **Pan** | Bottom sheet | Repositionner |
| **Flick** | Modes | Changement rapide avec momentum |
| **Edge swipe** | N'importe où | Retour en arrière |

### 3.3 Hysteresis (seuil de déclenchement)

```js
const HYSTERESIS = 10; // 10px avant de commit sur une direction

function handlePointerMove(e) {
  const dx = e.clientX - startX;
  const dy = e.clientY - startY;
  
  if (Math.abs(dx) > HYSTERESIS || Math.abs(dy) > HYSTERESIS) {
    // Commit sur une direction
    if (Math.abs(dx) > Math.abs(dy)) {
      // Horizontal
    } else {
      // Vertical
    }
  }
}
```

### 3.4 Rubber-banding (résistance progressive)

```js
function rubberband(overshoot, dimension, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

// Application : résistance en bord de liste
function handleScrollOvershoot(overshoot) {
  return rubberband(overshoot, viewportHeight);
}
```

---

## 4. SPRINGS — PARAMÈTRES

### 4.1 Valeurs par défaut

| Interaction | Damping | Response | Effet |
|-------------|---------|----------|-------|
| **Move / reposition** | 1.0 | 0.4 | Critically damped, pas de bounce |
| **Rotation** | 0.8 | 0.4 | Léger overshoot |
| **Drawer / sheet** | 0.8 | 0.3 | Bounce naturel |
| **Button press** | 1.0 | 0.1 | Instantané |
| **Score pop** | 0.6 | 0.2 | Bounce joyeux |
| **Confetti** | 0.7 | 0.5 | Chute naturelle |

### 4.2 Code réel des springs (CSS + transitions)

> Aucun GSAP : les springs sont des courbes `cubic-bezier` à overshoot des
> tokens (`--ease-spring*`) appliquées en `transition` CSS ou en keyframe.

```css
/* Critically damped (défaut) — y: 0 */
.el {
  transition: transform var(--dur-normal) var(--ease-out); /* 0.4s sans overshoot */
}

/* Momentum (flick) — x: target */
.el {
  transition: transform var(--dur-normal) var(--ease-spring-standard);
}

/* Sheet — montée avec bounce naturel */
.sheet {
  transition: transform var(--dur-normal) var(--ease-spring-standard);
}
.sheet.open { transform: translateY(0); }

/* Score pop — NON implémenté : pas de .score-pop dans styles/*.css.
   Le score est mis à jour par la RAF du run ; les célébrations passent par
   les toasts et les explosions du Mode Magique (ANIMATIONS-TECHNIQUES §4.3). */
```

---

## 5. SPATIAL CONSISTENCY

### 5.1 Règles

| Règle | Application |
|-------|-------------|
| **Chemin symétrique** | Entrée par la droite → sortie par la droite |
| **Anchor to source** | Un modal provient de son trigger |
| **Mirror easing** | Courbe inverse pour le retour |

### 5.2 Origines des transitions

| Écran d'origine | Écran cible | Origine |
|-----------------|-------------|---------|
| Home (carte mode) | Config | Centre de la carte |
| Config (bouton Lancer) | Run | Centre du bouton |
| Run (score) | Résultat | Position du score |
| Résultat (vidéo) | Replay | Centre de la vidéo |

---

## 6. MATERIALS & DEPTH

### 6.1 Hiérarchie des matériaux

| Niveau | Matériau | Usage |
|--------|----------|-------|
| **Background** | `#0A0A0A` | Fond principal |
| **Surface** | `rgba(255,255,255,0.06)` | Cards, overlays |
| **Floating** | `backdrop-filter: blur(20px)` | Toolbars, sheets |
| **Modal** | `backdrop-filter: blur(40px)` | Modals, dialogs |

### 6.2 Code des matériaux

```css
/* Surface */
.surface {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}

/* Floating toolbar */
.toolbar {
  background: rgba(255,255,255,0.6);
  backdrop-filter: blur(20px) saturate(180%);
  border-top: 1px solid rgba(255,255,255,0.4);
}

/* Modal */
.modal {
  background: rgba(0,0,0,0.5);
  backdrop-filter: blur(40px);
}

/* Sheet */
.sheet {
  background: var(--surface-solid);
  border-radius: var(--radius-xl) var(--radius-xl) 0 0;
  box-shadow: var(--shadow-lg);
}
```

### 6.3 Vibrancy (lisibilité sur translucide)

```css
/* Texte sur surface translucide */
.vibrant-text {
  color: var(--text);
  font-weight: 600;
  letter-spacing: 0.01em;
}

/* Pas de texte gris sur translucide */
.vibrant-text-muted {
  color: var(--text-muted);
  font-weight: 500;
}
```

---

## 7. REDUCED MOTION

### 7.1 Media queries

```css
/* Réduire les animations */
@media (prefers-reduced-motion: reduce) {
  .screen-enter,
  .screen-exit,
  .sheet-enter,
  .sheet-exit {
    animation: crossFade 200ms ease;
  }
  
  .btn:active {
    transition: opacity 100ms ease;
  }
  
  .btn:active {
    transform: none;
    opacity: 0.8;
  }
}

/* Réduire la transparence */
@media (prefers-reduced-transparency: reduce) {
  .toolbar {
    background: var(--surface-solid);
    backdrop-filter: none;
  }
}

/* Contraste élevé */
@media (prefers-contrast: more) {
  .surface {
    border-width: 2px;
    border-color: var(--text);
  }
}
```

### 7.2 Cross-fade (alternative au slide)

```css
@keyframes crossFade {
  0% { opacity: 0; }
  100% { opacity: 1; }
}
```

---

## 8. FEEDBACK MULTIMODAL

### 8.1 Règles

| Règle | Application |
|-------|-------------|
| **Causalité** | Le feedback doit être lié à l'action |
| **Harmonie** | Visuel + son + haptique sur le même frame |
| **Utility** | Feedback uniquement sur moments significatifs |

### 8.2 Moments de feedback

| Événement | Visuel | Son | Haptique |
|-----------|--------|-----|----------|
| **Roulement** | Score pop | Tick doux | 8ms |
| **Dizaine** | Score glow | Ding riche | 22ms |
| **Record** | Confettis + glow | Fanfare | [30,40,30]ms |
| **Fin session** | Fade out | Fin descendant | [30,60,30]ms |
| **Calibration OK** | Check vert | OK doux | 18ms |
| **Erreur** | Shake | Non grave | 2x court |

---

## 9. WAYFINDING

### 9.1 Règles

| Question | Réponse |
|----------|---------|
| **Où suis-je ?** | Header avec titre de l'écran |
| **Où puis-je aller ?** | Boutons d'action visibles |
| **Qu'y a-t-il ?** | Contenu principal |
| **Comment sortir ?** | Bouton retour universel |

### 9.2 Bouton retour universel

```css
.back-btn {
  position: absolute;
  top: var(--space-md);
  left: var(--space-md);
  width: 44px;
  height: 44px;
  border-radius: var(--radius-full);
  background: rgba(0,0,0,0.4);
  backdrop-filter: blur(10px);
  display: grid;
  place-items: center;
  z-index: 10;
}
```

---

## 10. CHECKLIST PRÉ-LIVRAISON

### Transitions
- [ ] Forward/backward symétriques
- [ ] Hero transitions fluides
- [ ] Pas de layout shift pendant transitions
- [ ] Interruptibles à tout moment

### Gestes
- [ ] 1:1 tracking sur drag
- [ ] Velocity handoff correct
- [ ] Hysteresis 10px
- [ ] Rubber-banding en bord

### Performance
- [ ] Animations uniquement transform/opacity
- [ ] will-change sur éléments animés
- [ ] 60fps sur animations
- [ ] Pas de jank

### Accessibilité
- [ ] prefers-reduced-motion respecté
- [ ] prefers-reduced-transparency respecté
- [ ] prefers-contrast respecté
- [ ] Cross-fade comme alternative

---

*Mis à jour le 2026-08-05 — Ori-Challenge • Paea, Tahiti*
