# EFFETS VISUELS & PARTICULES — Ori-Challenge

> Effets visuels pour le Mode Magique, transitions, filtres.
> Implémentation réelle : **Canvas 2D natif + requestAnimationFrame**
> (modules/magic.js) et CSS keyframes (styles/animations.css). Aucun GSAP —
> voir CODE-DOCUMENTATION-DELTA.md. Le système de particules décrit ici est
> l'état réel (classes `MagicParticle`, `FluidDustParticle`, `MagicCallout`).

---

## 1. MODE MAGIQUE — EFFETS VISUELS

### 1.1 Système de particules (Canvas 2D + RAF, modules/magic.js)

```js
// Config réelle (constantes de magic.js)
const MAX_PARTICLES = 200;   // cap partagé particules (pas de spawnRate global :
                             // le spawn est PILOTÉ PAR ÉVÉNEMENT / geste)

class MagicParticle {        // emoji miniature (cœur du système)
  constructor(x, y, emoji, { scale = 1, intensity = 1 } = {}) {
    this.x = x; this.y = y; this.emoji = emoji;
    this.vx = (Math.random() - 0.5) * 8;
    this.vy = -Math.random() * 6 - 2;
    this.scale = 0;
    this.targetScale = scale * (0.8 + Math.random() * 0.4);
    this.alpha = 1;
    this.rotation = Math.random() * Math.PI * 2;
    this.rotationSpeed = (Math.random() - 0.5) * 0.2;
    this.lifetime = 700 + Math.random() * 300;   // ms
    this.born = performance.now();
    this.intensity = intensity;
  }
  update(now) { /* gravité 0.02, friction 0.98, scale 0→target (20 %), fade > 70 % */ }
  draw(ctx)   { /* translate/rotate/scale + fillText(emoji) — police emoji */ }
  isDead(now) { return now - this.born > this.lifetime; }
}

class FluidDustParticle {    // poussière magique colorée (fusion prototype AI Studio)
  constructor(x, y, color = '#00FF41', vx, vy) { /* rayon 2.5-6.5, alpha, onde sin */ }
  update(now) { /* x += vx + sin(age*freq)*amp ; friction 0.96 ; fade 15-100 % */ }
  draw(ctx)   { /* ctx.arc + fillStyle = couleur de palette */ }
  isDead(now) { return now - this.born > this.lifetime; }
}

class MagicCallout {         // texte de geste « CLAQUEMENT ! 👏 » (pop-in, float, fade)
  constructor(x, y, text, color) { /* CALLOUT_MS = 1000 */ }
  update(now) { /* scale 0.5→1 (pop-in 20 %), fade après 60 % */ }
  draw(ctx)   { /* fillText 900 16px Archivo + shadowBlur */ }
  isDead(now) { return now - this.born > this.lifetime; }
}

// Boucle unique : clearRect → update/draw chaque particule → re-RAF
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

Packs réels : 9 (`PACKS` de magic.js) — `etoiles, feu, ocean, fleur, arc, fun,
halloween, noel, premium` (id court), sélectionnés par `setPack()`.

### 1.2 Effets par événement

| Événement | Effet | Pack |
|-----------|-------|------|
| **Roulement** | Spawn 1-3 emojis depuis hanches | Actif |
| **Dizaine** | Explosion 12 emojis | Actif |
| **Record** | Explosion 20 emojis + glow | Actif |
| **Accélération** | Trainée continue | Actif |
| **Fin session** | Explosion finale massive | Actif |

### 1.3 Callouts de gestes (texte animé ancré sur le squelette)

> Importé du prototype AI Studio (`GestureTextParticle`) — petit texte animé qui
> nomme le geste reconnu, ancré sur le squelette (pop-in, flottement, fade).
> Implémentation réelle : `modules/magic.js` (classe `MagicCallout`).

| Geste | Texte | Couleur | Geste `kind` (debounce) |
|-------|-------|---------|--------------------------|
| Changement de direction hanches (fa'arapu) | `FA'ARAPU !` | rose `#FB7185` | `hip` |
| Tête rapide (nez) | `TÊTE ! 👑` | ambre `#FBBF24` | `head` |
| Genoux rapides | `GENOUX ! ⚡` | vert `#00FF41` | `knee` |
| Chevilles/jambes rapides | `JAMBES ! 💫` | bleu `#38BDF8` | `leg` |
| Claquement de mains | `CLAQUEMENT ! 👏` | orange `#F59E0B` | `clap` |

Règles de comportement (testées dans `tests/test-magic-triggers.js`) :

- **Cooldown par geste** `CALLOUT_CD_MS = 1200` : un même geste n'affiche pas deux
  callouts à moins de 1,2 s — pas de spam en mouvement continu ;
- **Cap** `MAX_CALLOUTS = 6` simultanés : le plus ancien est remplacé ;
- **Durée** `CALLOUT_MS = 1000` : pop-in 0-20 %, fade out après 60 % ;
- Les callouts sont **séparés du cap emoji** (200 particules) — ils vivent dans
  leur propre tableau `callouts`, dessinés par-dessus les particules dans `loop()` ;
- `clear()` (au disable / fin de session) vide particules **et** callouts.

### 1.4 Fusion prototype AI Studio — signatures d'effets par geste (2026-08-07)

> Implémenté dans `modules/magic.js`. Principe retenu : la couche DÉTECTION reste
> la nôtre (vitesses normalisées par dt → FPS-indépendant, clap robuste, seuils
> validés E2E), la couche DISTRIBUTION reprend les idées du prototype :
> **un geste = une signature visuelle unique** (emoji fixe + poussière colorée).

**Nouveau type de particule — `FluidDustParticle`** : cercle coloré lumineux,
ondulant (`sin`), très léger à rendre. Remplace les emojis miniatures (échelle
0,6) de `dust()`/`trail()`. Même cap partagé de 200 particules. Palettes par zone :

| Zone | Palette | Usage |
|------|---------|-------|
| `arm` | néon `#00FF41 #38BDF8 #FB7185 #A855F7` | poussière des bras + ligne bras écartés |
| `leg` | cyan `#38BDF8 #00FF41` | poussière des jambes + étincelles genoux |
| `gold` | doré `#F59E0B #FBBF24 #FFFFFF #00FF41` | clap + halo couronne |
| `implode` | violet `#A855F7 #00FF41 #FB7185` | bras resserrés |
| `torso` | vert/rouge/bleu `#00FF41 #E11D48 #38BDF8` | aura pulsante du buste |
| `default` | rose/vert/doré/cyan/rouge | traînées épaules |

**Signatures par geste** (remplacent les spawns génériques d'emojis du pack) :

| Geste | Effet composé | Méthode |
|-------|---------------|---------|
| **Claquement** | burst radial doré + 1 emoji `👏` fixe | `clapExplosion(lm, intensité)` |
| **Tête rapide** | halo de couronne : 4-10 cercles dorés orbitaux + `👑` | `crownHalo(lm, intensité)` |
| **Genoux rapides** | étincelles bilatérales : `⚡` gauche + `✨` droite + 2-5 bursts vert/cyan par genou | `kneeSparks(l, r, intensité)` |
| **Bras écartés** | ligne néon de 7 cercles le long du segment mains + `👐` au milieu | `armLine()` |
| **Bras resserrés** | implosion violette convergente + `🤲` | `armImplosion()` |
| **Tronc / buste** | aura pulsante vert/rouge/bleu, 4-10 cercles selon l'inclinaison | `torsoAura(lm, intensité)` |
| **Hanches** | jet d'emojis 3-7 (6-14 en Fun) selon la vélocité + callout FA'ARAPU | `hipJet(lm, intensité)` |
| **Bras/jambes en mouvement** | poussière colorée par zone (néon bras / cyan jambes), 1-2 cercles par point | `dust(points, zone, intensité)` |

**Densité proportionnelle à l'intensité du geste** (helpers `_normalizeSpeed` / `_sigCount`) :
chaque signature reçoit une intensité 0..1 = vitesse normalisée du geste, et le
nombre de cercles varie linéairement dans sa fourchette — un clap FORT (vitesse
de rapprochement élevée) produit plus de cercles dorés qu'un clap léger :

| Geste | Fourchette de vitesse (u/s) → intensité | Fourchette de cercles |
|-------|----------------------------------------|----------------------|
| Claquement | `closingSpeed` 0,35 → 12 | 6-16 (8-20 en Fun) + 👏 |
| Tête | nez 0,55 → 4 | 4-10 + 👑 |
| Genoux | somme genoux 1,5 → 8 | 2-5 par genou + ⚡/✨ |
| Tronc | centre épaules 0,85 → 4 | 4-10 |
| Hanches (demi-tour) | `\|vx\|/dt` 0,5 → 4 | 3-7 émojis (6-14 en Fun) |
| Hanches (roulis) | `hipSpeed` 0,9 → 4 | 3-7 émojis (6-14 en Fun) |
| Épaules (trail) | vitesse 0,8 → 2 | 1-3 cercles par point (épaississement visible dès ~1,1 u/s) |
| Bras/jambes | vitesse max de la zone 0,45 → 3 | 1-2 cercles par point |
| Dizaine Fun | effort = vitesse max du joint (0,5→3 u/s) | explosion 50-100 % du count (100-200 % Fun) |
| Explosion finale (record) | ratio score/record (0→1 ; record battu ou 1er run → 1) | explosion 50-100 % du count |

> **Lissage temporel ADAPTATIF** : chaque intensité de geste est lissée par une
> moyenne glissante exponentielle à **alpha dynamique** (`smooth(key, raw)`,
> état `_intSmooth`) — un geste irrégulier fait osciller la vitesse d'une frame
> à l'autre, ce qui ferait CLIGNOTER la densité (ex. dust 1..2 cercles alternés).
> L'alpha s'adapte à la cohérence du geste via un rapport signal/bruit : on suit
> `trend` (EMA du delta, direction persistante) et `jitter` (EMA de |delta|,
> activité totale) → `conf = min(1, |trend|/(jitter+1e-6))` →
> `alpha = 0.15 + 0.6*conf`. (Ne PAS utiliser |trend|/(|trend|+jitter) : par
> l'inégalité triangulaire |EMA(d)| ≤ EMA(|d|), ce rapport plafonne à 0,5 →
> alpha 0,45, le « décisif → alpha haut » ne serait pas délivré.)
> **Geste décisif** (le brut accélère dans le même sens) → conf ≈ 1 → alpha HAUT (0,75) :
> l'effort est suivi immédiatement. **Geste hésitant** (le brut oscille) → alpha
> BAS (0,15) : les oscillations sont absorbées, la densité reste stable. La
> valeur retombe progressivement vers 0 quand le geste s'arrête (raw=0) et le
> 1er geste d'un run passe à pleine force (seed `?? raw`, pas de ramp-in).
> Appliqué à : clap, tête, genoux, bras, jambes, épaules, roulis + demi-tour
> hanches, tronc, et l'effort du spawn de score Fun (`magic.smooth('effort')`,
> reset via `resetSmooth()` au startRun). Purement VISUEL — le score n'en
> dépend pas (test-fun-fps-e2e : écart 0,00 %).

> Plages LARGES volontairement : `dt` est clampé à max 1/8 s et un clap traverse
> ≥ 0,4 unités → la vitesse réelle dépasse presque toujours 3 u/s ; un max trop
> bas saturerait l'intensité à 1,0 (clap binaire). Les max ci-dessus gardent la
> gamme visible (clap lent ≈ 6-8 cercles, clap sec ≈ 16).

Le cap 200 reste partagé et borné (réserves pour les emojis fixes 👏/👑/⚡/✨).

**Nouveaux gestes détectés — bras écartés / resserrés** (`processLandmarks` §6) :

- **Détection posture, pas vitesse** : `distN = distance(mains) / largeur épaules`
  (normalisée → indépendante de la distance à la caméra et du FPS) ;
- **Direction imposée** : écartement seulement si `distN` croît (les mains
  s'écartent), resserré seulement si `distN` décroît — un clap parti depuis
  l'état « écarté » ne déclenche jamais d'implosion pendant la réouverture ;
- **Hystérésis** : l'écartement se déclenche à `distN > 1.5` seulement si les mains
  étaient revenues sous `1.45` (pas de re-tirage de la ligne néon toutes les 750 ms
  bras ouverts) ;
- **Resserré** dans la zone `0.45 < distN < 0.85` (hors zone clap `< 0.45`) ;
- **Debounce 750 ms** par geste ; l'état machine `_wasArmSpread` impose
  écartement → resserré dans l'ordre ;
- **Tronc (7e geste)** : inclinaison du buste détectée par le déplacement du
  **centre des épaules** (11/12) — vitesse normalisée par dt > 0,85 u/s + debounce
  800 ms → aura pulsante + callout « TRONC & POSTURE ! 🔥 » (#00FF41). Seuil en
  unités/s (le prototype par-frame 0,032 ≈ 0,96 u/s à 30 fps était FPS-dépendant) ;
  un seuil trop bas (0,5) spammerait l'aura car le tronc suit les hanches en
  continu. Épaules perdues → centre oublié (pas de faux geste à la réapparition) ;
- Couverture test : `tests/test-magic-triggers.js` (45 assertions — clap, tête,
  genoux, chevilles, hanches, tronc (+ réapparition sans faux positif), bras
  écartés/resserrés, direction, hystérésis, debounce, poussière colorée par zone,
  **densité vs intensité** (clap fort > léger, halo/sparks/aura/dust croissants),
  cap 200).

---

## 2. TRANSITIONS (état réel — CSS, pas de SMIL SVG)

### 2.1 Morphing écran Réglages ↔ Home

> Le morphing « bouton → écran » réel est un **clip-path animé** (grammaire
> iOS), pas un morphing SVG : le router écrit `--morph-x/--morph-y` (origine
> du clic) et bascule `screen-morph-enter` / `screen-morph-exit`
> (`animations.css` : `screenMorphIn/Out`, cercle 0 → 160vmax, 420/380 ms).
> Détails : ANIMATIONS-TECHNIQUES.md §3.

### 2.2 Carte → détail

> Aucun morphing SVG : le détail d'historique est un écran plein (router),
> la vidéo replay est affichée en `<video>` avec l'ObjectURL du blob.

### 2.3 Checkmark / succès

> Pas de check SVG animé : les succès sont des cartes de la grille Stats
> (`.stats-achievements`) rendues par views.js — sans animation SVG dédiée.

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

### 4.1 Logo animé (onde/vague) — CSS `d: path()`

> État réel (animations.css) : l'onde est animée par **CSS `d: path()`**
> (Chrome/Edge/Firefox) avec un **fallback Safari** en float (SVG `<path>`
> statique + `logoFloat` translateY).

```css
.logo-path {
  animation: logoWave 3s ease-in-out infinite;
}
@keyframes logoWave {
  0%, 100% { d: path("M10 60 C 30 30, 50 30, 70 60 S 110 90, 110 60"); }
  50%      { d: path("M10 60 C 30 90, 50 90, 70 60 S 110 30, 110 60"); }
}
/* Fallback Safari : .splash-logo svg { animation: logoFloat 3s ... infinite; } */
```

### 4.2 Splash loader — barre CSS

> État réel : barre horizontale animée par keyframe `splashLoad`
> (screens.css, translateX -100 % → 350 %), durée du splash ~800 ms (P2.F
> préchauffage idle — pas 2-3 s).

```css
@keyframes splashLoad {
  0%   { transform: translateX(-100%); }
  100% { transform: translateX(350%); }
}
```

---

## 5. TRAINÉES (état réel — FluidDustParticle)

> Il n'existe **pas** de classes `Trail` / `Ripple` dans le code : les
> traînées de poussière des bras/jambes et les bursts sont portés par
> `FluidDustParticle` (cercles colorés) et `MagicParticle` (emojis) — voir
> §1.4 (signatures par geste, palettes `DUST_PALETTES`) et §1.1 ci-dessus.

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
