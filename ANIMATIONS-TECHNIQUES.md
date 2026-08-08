# ANIMATIONS TECHNIQUES — Ori-Challenge

> Animations du projet : **CSS keyframes + requestAnimationFrame natifs**.
> Aucune bibliothèque d'animation (GSAP n'est PAS utilisé — vérifié dans le
> code réel ; voir CODE-DOCUMENTATION-DELTA.md). Cette doc décrit l'état réel.

---

## 1. PRINCIPE D'ARCHITECTURE

| Brique | Usage | Fichier |
|--------|-------|---------|
| **CSS @keyframes** | Entrées d'écran, micro-interactions, pulses, glass, particules DOM | `styles/animations.css` (18+), `styles/screens.css`, `styles/feature2.css` |
| **Classes de transition** | Transitions entre écrans pilotées par le router | `modules/router.js` + classes `screen-*` |
| **RAF natif** | Mode Magique (Canvas 2D), boucles de run, scheduler | `modules/magic.js`, `modules/challenge.js`, `modules/fun.js`, `modules/rythme.js` |
| **Tokens** | Durées + easings centralisés | `:root` de `design-system.css` (`--dur-*`, `--ease-*`) |

Réduction de mouvement : `@media (prefers-reduced-motion: reduce)` dans les
CSS coupe les animations (`.score-*`, `.emoji`, `.confetti` → `none !important`)
et le réglage « Réduire les animations » des Paramètres force la même classe.

---

## 2. ENTRÉES D'ÉCRAN (CSS keyframes)

### 2.1 Home (animations.css)

```css
#screen-home.active .home-header {
  animation: homeIn var(--dur-slow) var(--ease-spring-standard) both;
}
#screen-home.active .mode-card {
  animation: modeIn var(--dur-slow) var(--ease-spring-standard) both;
}
#screen-home.active .mode-card:nth-child(1) { animation-delay: 0.15s; }
#screen-home.active .mode-card:nth-child(2) { animation-delay: 0.25s; }
#screen-home.active .mode-card:nth-child(3) { animation-delay: 0.35s; }
#screen-home.active .daily-challenge  { animation: modeIn ...; animation-delay: 0.45s; }
#screen-home.active .home-footer     { animation: modeIn ...; animation-delay: 0.55s; }

@keyframes homeIn {
  from { opacity: 0; transform: translateY(-14px); }
  to   { opacity: 1; transform: translateY(0); }
}
@keyframes modeIn {
  from { opacity: 0; transform: translateY(24px) scale(0.97); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}
```

Le **stagger** est exprimé par des `animation-delay` en cascade (150→550 ms),
pas par une timeline JS.

### 2.2 Résultat, calibration, packs

- Résultat / calibration : mêmes motifs `screen.active → keyframes` (entrée
  décalée par éléments).
- Packs (sheet) : `.pack-item` animé à l'ouverture du sheet.

---

## 3. TRANSITIONS ENTRE ÉCRANS (router.js + CSS)

Le router (modules/router.js) bascule des classes sur les `.screen` ; les
keyframes correspondantes vivent dans `screens.css` et `animations.css`.

| Transition | Classe posée | Keyframe | Durée |
|------------|--------------|----------|-------|
| **Forward** | `screen-enter-forward` | `slideInFromRight` | 300ms `--ease-out` |
| **Back** | `screen-enter-back` | `slideInFromLeft` | 300ms |
| **Fade** | `screen-fade` | `crossFade` | 200ms |
| **Morph réglages** | `screen-morph-enter` / `screen-morph-exit` | `screenMorphIn/Out` (clip-path cercle) | 420ms / 380ms |

```css
/* screens.css */
@keyframes slideInFromRight {
  from { transform: translateX(100%); opacity: 0; }
  to   { transform: translateX(0);     opacity: 1; }
}
@keyframes slideInFromLeft {
  from { transform: translateX(-100%); opacity: 0; }
  to   { transform: translateX(0);     opacity: 1; }
}
@keyframes crossFade { from { opacity: 0; } to { opacity: 1; } }
```

**Morphing « grammaire iOS »** (Réglages ←→ Home) : le router écrit
`--morph-x` / `--morph-y` (origine du clic) puis applique un `clip-path:
circle(...)` animé — réveil GPU minimal, pas de layout shift :

```css
/* animations.css */
.screen-morph-enter { animation: screenMorphIn 420ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }
@keyframes screenMorphIn {
  0%   { clip-path: circle(0px at var(--morph-x, 90%) var(--morph-y, 40px));
         transform: scale(0.92) rotate(-8deg); opacity: 0.3; filter: blur(8px); }
  100% { clip-path: circle(160vmax at var(--morph-x, 90%) var(--morph-y, 40px));
         transform: scale(1) rotate(0deg); opacity: 1; filter: blur(0px); }
}
```

Le router nettoie les classes précédentes à chaque `show()` et garde un
`setTimeout` pour retirer les classes d'exit (400–420 ms) — aucune timeline
JS à synchroniser.

---

## 4. SCORE / TIMER / COUNTDOWN

### 4.1 Countdown (3, 2, 1, GO!)

Le countdown est piloté en JS (challenge/fun/rythme) avec **reflow forcé**
pour relancer l'animation à chaque chiffre :

```js
el.classList.remove('count-pop');
void el.offsetWidth;                 // reflow → relance l'animation CSS
el.classList.add('count-pop');       // 3, 2, 1
// puis :
el.classList.add('count-go');        // GO !
```

```css
/* feature2.css */
.countdown-num.count-pop { animation: countPop 800ms var(--ease-spring-expressive); }
.countdown-num.count-go  { color: var(--accent-text); animation: countGo 500ms var(--ease-spring-expressive); }
@keyframes countPop {
  0% { transform: scale(0.4); opacity: 0; }
  /* ... pop + fade */
}
```

Annulation : un token (`countdownToken`) invalide le tick si Back pendant
3/2/1/GO (P0 5.2) — testé par `test-countdown.js`.

### 4.2 Timer warning / danger

```js
timer.classList.toggle('warning', remain < 5000 && remain >= 3000);
timer.classList.toggle('danger',  remain < 3000);
```

```css
.timer.warning { color: var(--warning); animation: timerPulse 1s infinite; }
.timer.danger  { color: var(--primary); animation: timerPulse 0.5s infinite; }
@keyframes timerPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.05); } }
```

### 4.3 Score

Le score est mis à jour par la boucle RAF du run (pas de count-up JS séparé).
Les effets « hit / dizaine / record » sont portés par :
- les **toasts** (`🎉 +10 dizaine !`) ;
- les **explosions magiques** du Mode Magique (`magic.explosion(...)` au
  record / dizaine, densité proportionnelle à l'effort) ;
- le badge `🏆 Nouveau record !` sur l'écran résultat.

---

## 5. MODE MAGIQUE — CANVAS 2D + RAF (modules/magic.js)

Le système de particules est **Canvas 2D natif** piloté par une boucle RAF
unique (pas de GSAP, pas de DOM par particule) :

```js
class MagicParticle {          // emoji miniature (cœur du système)
  constructor(x, y, emoji, { scale = 1, intensity = 1 } = {}) { ... }
  update(now) { /* physique : gravité 0.02, friction 0.98, scale 0→target, fade > 70% */ }
  draw(ctx)   { ctx.translate/rotate/scale; ctx.fillText(emoji, 0, 0); }
}
class FluidDustParticle {      // poussière magique colorée (fusion prototype)
  update(now) { /* ondulation sin, friction 0.96, fade */ }
  draw(ctx)   { ctx.arc(radius 2.5–6.5) + fillStyle palette }
}
class MagicCallout {           // textes de geste « CLAQUEMENT ! 👏 »…
  update(now) { /* pop-in, flottement, fade */ }
}
```

```js
loop() {
  if (!this.enabled) return;
  if (document.hidden) { this.raf = requestAnimationFrame(() => this.loop()); return; }
  const now = performance.now();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.update(now);
    if (p.isDead(now)) particles.splice(i, 1); else p.draw(ctx);
  }
  /* callouts par-dessus */
  this.raf = requestAnimationFrame(() => this.loop());
}
```

- **Cap** : `MAX_PARTICLES = 200`, `MAX_CALLOUTS = 6`, callout debounce 1200 ms.
- **Signature par geste** : clap (burst doré + 👏), tête (👑 + halo orbital),
  genoux (⚡/✨ bilatéraux), bras écartés (ligne néon + 👐), bras resserrés
  (implosion violette + 🤲), tronc (aura pulsante + « TRONC & POSTURE ! 🔥 »),
  poussière bras/jambes (`trail`/`dust`, palettes `DUST_PALETTES`).
- **Intensité** : vitesse normalisée par le dt réel → densité proportionnelle
  au geste (fort = dense), lissée par EMA adaptative (`smooth()`) — voir
  EFFETS-VISUELS.md §1.4.

---

## 6. LIQUID GLASS (refonte iOS 26, animations.css)

| Effet | Keyframe | Usage |
|-------|----------|-------|
| **Respiration** | `glassBreath` 4.2s (box-shadow) | `.glass-breath` |
| **Bordure spectrale** | `spectralRotate` 8s (conic gradient) | `.glass-spectral-anim::before` |
| **Reflet traversant** | `glassShimmer` 5s (skewX) | `.glass-shimmer` |

Cap mobile : `@media (hover: none) and (max-width: 900px)` coupe la rotation
spectrale + le reflet (GPU), le verre reste intact.

---

## 7. EASINGS & TOKENS (design-system.css)

| Token | Valeur | Usage |
|-------|--------|-------|
| `--ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | Entrées |
| `--ease-in` | `cubic-bezier(0.7, 0, 0.84, 0)` | Sorties |
| `--ease-spring` / `--ease-spring-standard` / `--ease-spring-expressive` | courbes overshoot | Micro-interactions |
| `--dur-fast` 150ms · `--dur-normal` 300ms · `--dur-slow` 500ms | — | Durées |

Pas de `elastic.out(…)` / `power2` : les équivalents physiques sont les
courbes `cubic-bezier` à overshoot des tokens.

---

## 8. PERFORMANCE

| Règle | Application réelle |
|-------|--------------------|
| **transform/opacity uniquement** | Tous les keyframes (sauf box-shadow de respiration) |
| **Reveal GPU** | `translate3d` / `transform` ; `will-change` sur `.pack-burst-particle` |
| **RAF unique** | magic.loop() = 1 RAF pour toutes les particules (pas de RAF par particule) |
| **Tabs cachés** | magic.loop() ne dessine pas quand `document.hidden` |
| **Budget rendu** | `test-perf-render.py` : p95 ≤ 42 ms, rendu qui ticke |

---

## 9. CHECKLIST PRÉ-LIVRAISON

- [ ] Entrées d'écran : header → cards → défi (delays 150–550 ms)
- [ ] Transitions forward/back/fade/morph cohérentes (300–420 ms)
- [ ] Countdown pop/go relancé par reflow (`void offsetWidth`)
- [ ] Timer warning < 5 s, danger < 3 s (pulse)
- [ ] Mode Magique : boucle RAF unique, cap 200, signature par geste
- [ ] prefers-reduced-motion respecté (CSS + réglage)
- [ ] 60 fps : transform/opacity, will-change ciblé

---

*Réécrit le 2026-08-07 (état réel, sans GSAP) — Ori-Challenge • Paea, Tahiti*
