# DESIGN SYSTEM UI/UX — Ori-Challenge

> CDC UI/UX pour une application AAA fullscreen immersive.
> Orientation : TikTok/Stories, gesture-first, premium, accessible.

---

## 0. AHI FLOW — direction active (9 décembre 2026)

Cette direction **prévaut** sur les choix esthétiques décrits ci-dessous. Elle est
implémentée par la couche `styles/ahi-flow.css`, chargée après les feuilles
historiques. Distinction cible / implémentation / preuves :

| Niveau | Contenu |
|---|---|
| **Cible** | [AHI-FLOW-UI-UX.md](AHI-FLOW-UI-UX.md) — palette volcan/corail/or/nacre, rayons inspirés d'iOS, surfaces pleines, mouvement intentionnel, trois destinations. |
| **Implémentation** | Tokens `--af-*` (rayons, espacements, mouvement, ombres), palette additive `[data-palette="ahi"]` (sombre et clair), `--primary-ink`, `--af-focus-ring`, `--glass-blur: none` pour toutes les palettes, boutons capsules, cartes pleines, feuilles et dialogues arrondis, ordre de la calibration, HUD du direct, cadre de replay. Les quatre palettes existantes, leurs identifiants stockés et le mode clair sont conservés. |
| **Preuves** | `audit-a11y.py` A5b étendu aux 5 palettes (6/6), `audit-css.py` (0 classe morte), 58 suites / 1 537 assertions, 8 scénarios navigateur, captures avant/après dans `output/ahi-flow/` (hors Git). |

Ce que la direction change dans le document ci-dessous : le style « Liquid Glass »
(§1.1) n'est plus l'orientation par défaut — les surfaces pleines le remplacent ;
le relief « tapa gravé » (§8.1) est neutralisé par les boutons Ahi Flow ; les
palettes (§8.2) restent, avec une cinquième entrée `ahi`. Les contrats techniques
(contraste, focus, reduced-motion, safe areas) restent valides.

---

## 1. FONDATIONS VISUELLES

### 1.1 Style : Liquid Glass

| Aspect | Description |
|--------|-------------|
| **Style** | Liquid Glass (verre fluide, morphing, transitions lisses) |
| **Mood** | Premium, fluide, immersif, AAA |
| **Usage** | Boutons, cards, overlays, modals |
| **Performance** | Moderate-Poor (blur cost) — flous plafonnés à 24 px ; sur mobile, pas de `backdrop-filter` par rangée/toggle/tuile |
| **Accessibilité** | Attention au contraste texte sur verre |

### 1.2 Palette de couleurs — thème par défaut « Moana & Nacre »

La refonte Moana & Nacre (lagon nuit, corail, cyan, nacre dorée) est le thème
par défaut. Son identifiant de stockage reste `data-palette="hibiscus"`
(compatibilité des réglages déjà enregistrés) ; la pastille s'appelle
**Nacre** dans Réglages → Apparence. Source de vérité :
`styles/design-system.css`.

#### Mode sombre (par défaut)

| Rôle | Valeur | Token |
|------|--------|-------|
| Background | `#07141C` | `--bg` |
| Background gradient | `linear-gradient(180deg, #07141C, #0A2230)` | `--bg-grad` |
| Surface | `rgba(13,37,51,0.45)` | `--surface` |
| Surface solid | `#0D222E` | `--surface-solid` |
| Surface élevée | `#132E3E` | `--surface-elevated` (alias `--surface-raised`) |
| Primary (corail) | `#D14322` | `--primary` |
| Primary gradient | `linear-gradient(135deg, #B23417, #D14322)` | `--primary-grad` |
| Secondary (cyan) | `#00E5FF` | `--secondary` |
| Texte accent | `#FF7253` | `--accent-text` |
| Accent sur caméra | `#FF7253` | `--accent-on-dark` (jamais redéfini par le thème clair) |
| Nacre dorée | `#E5B869` | `--accent-gold` |
| Text | `#F8F9FA` | `--text` |
| Text muted | `#8EA1B0` | `--text-muted` |
| Success / fond plein | `#22C55E` / `#15803D` | `--success` / `--success-solid` |
| Warning | `#F59E0B` | `--warning` |
| Border | `rgba(255,255,255,0.12)` | `--border` |

#### Mode clair

| Rôle | Valeur | Token |
|------|--------|-------|
| Background | `#FAFAFA` (dégradé → `#EEF5F8`) | `--bg` / `--bg-grad` |
| Surface | `rgba(0,0,0,0.04)` | `--surface` |
| Surface solid / élevée | `#FFFFFF` | `--surface-solid` / `--surface-elevated` |
| Primary | `#D14322` (dégradé `#B23417 → #D14322`) | `--primary` / `--primary-grad` |
| Secondary (lagon profond) | `#00697F` | `--secondary` |
| Texte accent (corail profond) | `#B23417` | `--accent-text` |
| Text | `#0A0A0A` | `--text` |
| Text muted | `#525252` | `--text-muted` |
| Border | `rgba(0,0,0,0.1)` | `--border` |
| Toggle éteint / allumé | `#7A8B97` / `#15803D → #166534` | `--toggle-off-bg` / `--toggle-on-bg` |

#### Écrans caméra (calibration, run)

`#screen-calibration` et `#screen-run` forcent des tokens clair-sur-sombre
quel que soit le thème (`--text #F8F9FA`, `--text-muted #C2CFD8`,
`--accent-text: var(--accent-on-dark)` ; en thème clair, surfaces, gravure et
verre reprennent leurs valeurs sombres). Les HUD utilisent `--hud-scrim`
(`rgba(0,0,0,.7)`), `--hud-glass` / `--hud-glass-strong` (lagon `.65` / `.82`)
et `--on-camera-warning #FFC857` / `--on-camera-danger #FF8F75`.

### 1.3 Typographie

| Élément | Police | Poids | Usage |
|---------|--------|-------|-------|
| **Display** | Archivo | 850 | Titres, splash |
| **Score** | Archivo | 850, wdth 125 | Score live, résultat |
| **Headline** | Archivo | 700 | Titres de section |
| **Body** | Archivo | 400 | Texte courant |
| **Caption** | Archivo | 500, uppercase | Labels, badges |
| **Mono** | JetBrains Mono | 400 | Timer, données numériques |

---

## 2. RÈGLES UX AAA

### 2.1 Accessibilité (CRITIQUE)

| Règle | Standard | Application |
|-------|----------|-------------|
| **Contraste texte** | ≥ 4.5:1 (AA), ≥ 7:1 (AAA) | `#F8F9FA` sur `#07141C` = 17.7:1 ✓ |
| **Contraste large** | ≥ 3:1 | Score, timer sur fond sombre |
| **Contraste non textuel** | ≥ 3:1 | Rails de toggle, curseur, bordures d'état |
| **Touch target** | ≥ 44×44px | Tous boutons, toggles |
| **Focus visible** | `outline: 3px solid var(--primary)` | Navigation clavier (pastilles de palette incluses) |
| **Reduced motion** | `@media (prefers-reduced-motion)` + `html[data-motion="reduced"]` | Durées ET délais neutralisés, entrées décoratives retirées |
| **Transparence réduite** | `@media (prefers-reduced-transparency)` | Verre opaque, aucun `backdrop-filter` |
| **Contraste renforcé** | `@media (prefers-contrast: more)` | Bordures/muted renforcés, flous retirés, contours sur les contrôles |
| **Couleurs forcées** | `@media (forced-colors: active)` | Contours `ButtonText`, état allumé/sélectionné en `Highlight` |
| **Aria-label** | Boutons icônes uniquement | Jamais sur un élément dont le texte visible suffit, ni sur un `div` sans rôle |

### 2.2 Touch & Interaction (CRITIQUE)

| Règle | Application |
|-------|-------------|
| **Touch target** | ≥ 44×44px, espacement ≥ 8px |
| **Tap delay** | `touch-action: manipulation` pour éviter 300ms |
| **Haptique** | Vibration sur événements clés (roulement, record, fin) |
| **Gesture conflict** | Pas de swipe horizontal sur contenu principal |
| **Pull-to-refresh** | Désactivé (`overscroll-behavior: contain`) |

### 2.3 Performance (HAUTE)

| Règle | Application |
|-------|-------------|
| **Animations** | Uniquement `transform` + `opacity` |
| **Layout shift** | Réserver l'espace pour contenu asynchrone |
| **Frame rate** | 60fps cible, budget 16ms/frame |
| **Will-change** | Sur éléments animés (score, transitions) |
| **Backdrop blur** | Utiliser avec modération (cost) |

### 2.4 Animation (MOYENNE)

| Règle | Application |
|-------|-------------|
| **Durée** | 150-300ms micro-interactions, ≤ 400ms transitions |
| **Easing** | `ease-out` entrée, `ease-in` sortie, `spring` rebond |
| **Exit faster** | Sortie 60-70% de la durée d'entrée |
| **Stagger** | 30-50ms entre éléments de liste |
| **Interruptible** | Animations annulables par tap |
| **No blocking** | Jamais bloquer l'input pendant animation |

---

## 3. ARCHITECTURE DES ÉCRANS

### 3.1 Splashscreen

| Aspect | Spécification |
|--------|---------------|
| **Fond** | Dégradé sombre (`--bg-grad`) |
| **Logo** | Animé (float + pulse glow) |
| **Titre** | Archivo, 850, `--text` |
| **Loader** | Barre horizontale animée (`--primary-grad`) |
| **Version** | Discret en bas, `--text-muted` (surchargé par `settings.js` VERSION) |
| **Durée** | ~800 ms (P2.F, préchauffage idle — pas 2-3 s) |

### 3.2 Home (Accueil)

| Aspect | Spécification |
|--------|---------------|
| **Header** | Brand + bouton Réglages |
| **Modes** | Cards swipeables, sélection = gradient primary |
| **Défi du jour** | Bandeau CTA rose |
| **Footer** | Stats, Historique, Magique |

> **Note** : Pas de caméra sur la Home. L'utilisateur sait déjà que la caméra fonctionnera — la Home est un écran d'accueil pour orienter l'utilisateur vers ce qu'il veut faire.

### 3.3 Configuration

| Aspect | Spécification |
|--------|---------------|
| **Sélection durée** | Pills 15s/30s/60s |
| **Sélection vitesse** | Pills Standard/Rapide/Turbo |
| **Mode Magique** | Toggle (selon mode) |
| **Record** | Affichage avec icône |
| **CTA** | Bouton "Lancer" large |

### 3.4 Calibration

| Aspect | Spécification |
|--------|---------------|
| **Caméra** | Fullscreen, overlay squelette |
| **Checks** | 5 indicateurs (pose, angle, frame, lumière, immobilité) |
| **Progression** | Barre 0/5, 1/5, 2/5, 3/5, 4/5, 5/5 |
| **Départ direct** | Bouton discret si déjà calibré |

### 3.5 Run (Session)

| Aspect | Spécification |
|--------|---------------|
| **Caméra** | Fullscreen, overlay semi-transparent |
| **Score** | Géant, glow effect, animation pop |
| **Timer** | JetBrains Mono, overlay bas |
| **Contrôles** | Flottants bas (Stop, Flip, Magique) |
| **Points Fun** | Compteur overlay (mode Fun) |
| **BPM** | Visualisation (mode Rythmé) |

### 3.6 Résultat

| Aspect | Spécification |
|--------|---------------|
| **Replay** | Vidéo boucle, mute défaut |
| **Score** | Animé (count up) |
| **Record** | Badge + confettis |
| **Stats** | Cadence, régularité |
| **Actions** | Partager, Rejouer, Home, Stats |
| **Carte** | Preview PNG stylisé (`share-card`) |
| **Partage vidéo** | Web Share du replay ; téléchargement uniquement si Web Share est absent ou refuse |

### 3.7 Stats

| Aspect | Spécification |
|--------|---------------|
| **Records** | Tableau par mode |
| **Courbe** | Progression 7j/30j/90j |
| **Succès** | Grille de **15 succès déblocables** (+1 spécial « météo » réservé, exclu du total) |
| **Streak** | Compteur jours consécutifs |
| **Export** | Bouton PDF/CSV |

### 3.8 Historique

| Aspect | Spécification |
|--------|---------------|
| **Liste** | Chronologique, pastille emoji par mode (pas de miniatures vidéo) |
| **Filtres** | Par mode |
| **Suppression** | Bouton dans le détail (`detail-delete`) |
| **Detail** | Tap = replay vidéo plein écran |

### 3.9 Paramètres

| Aspect | Spécification |
|--------|---------------|
| **Sections** | Calibration, Audio, Vidéo, Accessibilité, Données |
| **Toggles** | Composant toggle animé |
| **Actions** | Destructives en bas (avec confirm) |
| **Version** | Discret en bas |

---

## 4. COMPOSANTS UI

### 4.1 Bouton Principal (CTA)

```css
.btn-primary {
  background: var(--primary-grad);
  color: white;
  padding: 16px 32px;
  border-radius: var(--radius-md);
  font-weight: 700;
  font-size: 16px;
  min-height: 54px;
  transition: transform var(--dur-fast) var(--ease-spring);
}
.btn-primary:active {
  transform: scale(0.97);
}
```

### 4.2 Bouton Icône Flottant

```css
.btn-icon {
  width: 48px;
  height: 48px;
  border-radius: var(--radius-full);
  background: rgba(255,255,255,0.15);
  backdrop-filter: blur(10px);
  display: grid;
  place-items: center;
}
.btn-icon:active {
  transform: scale(0.9);
}
```

### 4.3 Card Mode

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
.mode-card:active {
  transform: scale(0.98);
}
.mode-card.selected {
  background: var(--primary-grad);
  border-color: var(--primary);
}
```

### 4.4 Toggle

```css
.toggle {
  width: 48px;
  height: 28px;
  border-radius: var(--radius-full);
  background: var(--toggle-off-bg);   /* clair : #7A8B97 (3.52:1) */
  position: relative;
  transition: background var(--dur-fast) var(--ease-out);
}
.toggle[aria-checked="true"] {
  background: var(--toggle-on-bg);    /* clair : #15803D → #166534 */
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

### 4.5 Score Display

```css
.score-display {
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
@keyframes scoreHit {
  0% { transform: scale(1); }
  40% { transform: scale(1.3); }
  100% { transform: scale(1); }
}
```

### 4.6 Timer (`#run-timer`, `styles/feature2.css`)

```css
.run-timer {
  position: absolute;
  /* centrage SANS transform : l'animation timerPulse (scale) ne le décentre pas */
  inset-inline: 0;
  margin-inline: auto;
  width: fit-content;
  font-family: var(--font-mono);
  color: var(--text);
  background: var(--hud-glass);
  font-variant-numeric: tabular-nums;
}
.run-timer.warning { color: var(--on-camera-warning); background: var(--hud-glass-strong); }
.run-timer.danger  { color: var(--on-camera-danger); font-weight: 700; background: var(--hud-glass-strong); }
```

Les états warning (< 5 s) / danger (< 3 s) se distinguent par la couleur du
texte, la bordure, le rythme de pulsation et la graisse — pas seulement par
une couleur de bordure (WCAG 1.4.1).

### 4.7 Bottom Sheet

```css
.sheet-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0,0,0,0.5);
  z-index: 100;
  animation: fadeIn var(--dur-fast) var(--ease-out);
}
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
  transition: transform var(--dur-normal) var(--ease-out);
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

### 4.8 Toast

```css
.toast {
  position: fixed;
  top: calc(var(--safe-top) + var(--space-lg));
  left: 50%;
  transform: translateX(-50%) translateY(-100px);
  opacity: 0;
  visibility: hidden;          /* masqué = hors de l'arbre d'accessibilité */
  background: var(--toast-bg);
  border: 1px solid var(--toast-border);
  color: var(--text);
  transition: transform var(--dur-normal) var(--ease-spring-standard),
    opacity var(--dur-fast) var(--ease-out),
    visibility 0s linear var(--dur-normal);
}
.toast.show {
  transform: translateX(-50%) translateY(0);
  opacity: 1;
  visibility: visible;
}
```

---

## 5. MODE MAGIQUE — UI

### 5.1 Règles par mode

| Mode | Mode Magique | UI |
|------|--------------|-----|
| **Fun** | Non désactivable | Pas de bouton, toujours actif |
| **Challenge** | Activable (défaut OFF) | Bouton ON/OFF visible pendant le live |
| **Rythmé** | Activable (défaut ON) | Bouton ON/OFF visible pendant le live |

### 5.2 Packs d'effets (personnalisation)

| Pack | Emojis |
|------|--------|
| Étoiles | ✨ 🌟 ⭐ 💫 |
| Feu | 🔥 💥 ⚡ ☄️ |
| Océan | 🌊 🐚 🐬 💧 |
| Fleur | 🌸 🌺 🦋 🍃 |
| Arc-en-ciel | 🌈 💎 🔮 ✨ |
| Fun | 🎉 🥳 🤩 😎 |
| Halloween | 👻 🎃 🦇 💀 |
| Noël | 🎄 ❄️ 🎁 ⭐ |
| Premium | 💎 👑 🏆 💰 |

---

## 6. TOKENS CSS (extrait — la référence complète est `styles/design-system.css`)

```css
:root {
  /* Couleurs mode sombre (par défaut : Moana & Nacre) */
  --bg: #07141C;
  --bg-grad: linear-gradient(180deg, #07141C 0%, #0A2230 100%);
  --surface: rgba(13,37,51,0.45);
  --surface-solid: #0D222E;
  --surface-elevated: #132E3E;
  --surface-raised: var(--surface-elevated);
  --primary: #D14322;
  --primary-grad: linear-gradient(135deg, #B23417 0%, #D14322 100%);
  --secondary: #00E5FF;
  --accent-text: #FF7253;
  --accent-on-dark: #FF7253;
  --accent-gold: #E5B869;
  --text: #F8F9FA;
  --text-muted: #8EA1B0;
  --success: #22C55E;
  --success-solid: #15803D;
  --warning: #F59E0B;
  --border: rgba(255,255,255,0.12);

  /* HUD caméra */
  --hud-scrim: rgba(0,0,0,0.7);
  --hud-glass: rgba(7,20,28,0.65);
  --hud-glass-strong: rgba(7,20,28,0.82);
  --on-camera-warning: #FFC857;
  --on-camera-danger: #FF8F75;

  /* Toggles */
  --toggle-off-bg: var(--glass-bg-elevated);
  --toggle-on-bg: linear-gradient(135deg, #22C55E, #4ADE80);

  /* Typographie */
  --font-display: 'Archivo', sans-serif;
  --font-body: 'Archivo', sans-serif;
  --font-mono: 'JetBrains Mono', monospace;

  /* Espacement */
  --space-xs: 4px;
  --space-sm: 8px;
  --space-md: 16px;
  --space-lg: 24px;
  --space-xl: 32px;
  --space-2xl: 48px;

  /* Bordures */
  --radius-md: 12px;
  --radius-lg: 14px;
  --radius-xl: 24px;
  --radius-pill: 99px;
  --radius-full: 9999px;

  /* Ombres */
  --shadow-sm: 0 2px 8px rgba(0,0,0,0.25);
  --shadow-md: 0 4px 20px rgba(0,0,0,0.3);
  --shadow-lg: 0 8px 40px rgba(0,0,0,0.5);
  --shadow-glow: 0 0 30px rgba(0,229,255,0.25);

  /* Verre : flous plafonnés à 24 px */
  --glass-blur: blur(24px) saturate(200%);
  --glass-blur-heavy: blur(24px) saturate(220%);
  --glass-blur-soft: blur(8px) saturate(150%);

  /* Animations */
  --dur-fast: 150ms;
  --dur-normal: 300ms;
  --dur-slow: 500ms;
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-in: cubic-bezier(0.7, 0, 0.84, 0);
  --ease-spring-expressive: cubic-bezier(0.34, 1.56, 0.64, 1);
  --ease-spring-standard: cubic-bezier(0.2, 0, 0, 1);
}

[data-theme="light"] {
  --bg: #FAFAFA;
  --bg-grad: linear-gradient(180deg, #FAFAFA 0%, #EEF5F8 100%);
  --surface: rgba(0,0,0,0.04);
  --surface-solid: #FFFFFF;
  --surface-elevated: #FFFFFF;
  --primary: #D14322;
  --primary-grad: linear-gradient(135deg, #B23417 0%, #D14322 100%);
  --secondary: #00697F;
  --accent-text: #B23417;
  --text: #0A0A0A;
  --text-muted: #525252;
  --border: rgba(0,0,0,0.1);
  --toggle-off-bg: #7A8B97;
  --toggle-on-bg: linear-gradient(135deg, #15803D, #166534);
  --shadow-md: 0 4px 20px rgba(0,0,0,0.08);
  --shadow-lg: 0 8px 40px rgba(0,0,0,0.12);
  /* + gravure (--carve-*) et reflet (--glass-spectral) nacrés */
}
```

> Ordre de cascade : `:root` → `[data-palette=…]` → `[data-theme="light"]` →
> `[data-theme="light"][data-palette=…]`. Le thème clair redéfinissant
> `--primary`/`--secondary`/`--accent-text`/gravure/reflet, chaque palette
> les redéclare dans sa variante claire.

---

## 7. CHECKLIST PRÉ-LIVRAISON AAA

### Visuel
- [ ] Pas d'emojis comme icônes (SVG uniquement)
- [ ] Icônes cohérentes (même famille)
- [ ] États hover/pressed/disabled distincts
- [ ] Transitions fluides (150-300ms)

### Interaction
- [ ] Touch targets ≥ 44×44px
- [ ] Feedback visuel sur tap (scale 0.97)
- [ ] Gestes intuitifs (swipe, tap, long press)
- [ ] Haptique sur événements clés

### Accessibilité
- [ ] Contraste ≥ 4.5:1 (texte), ≥ 3:1 (large)
- [ ] prefers-reduced-motion respecté
- [ ] aria-label sur boutons icônes
- [ ] Navigation clavier complète

### Performance
- [ ] Animations uniquement transform/opacity
- [ ] Pas de layout shift
- [ ] 60fps sur animations
- [ ] Chargement < 2s

---

*Mis à jour le 2026-10-29 (thème Moana & Nacre, accessibilité) — Ori-Challenge • Paea, Tahiti*

## 8. TAPA GRAVÉ & PALETTES (2026-08-16)

### 8.1 Direction « Tapa gravé » — composants

Les boutons/cartes/pills/nav ont un **relief sculpté** (étude tactile 2026-08-16,
direction C retenue) :

- **Repos** : lumière rasante en haut (`radial-gradient` + `inset` sombre),
  **épaisseur physique** = bande dure de 3px sous l'élément (`0 3px 0
  var(--carve-edge)`), motif gravé diagonal très subtil sur le CTA
  (`.btn-primary::before`, masqué vers le bas).
- **Pressé** (règle NN/g < 100-150 ms → transitions 100-120 ms) :
  `translateY(2-3px)` — le bouton S'ENFONCE dans son socle — inversion des
  inset (l'ombre interne prend le dessus) et la bande d'épaisseur passe de 3px
  à 1px. Plus aucun `scale()` seul.
- **Haptique synchronisée** : `main.js` émet `navigator.vibrate(8)` sur
  `pointerdown` de tout élément interactif (respecte le toggle « Retour
  haptique » ; les bursts de packs gardent leur motif propre).
- **Grain de fond** : supprimé (2026-10-29). Le `body::before` à
  `z-index: -1` était entièrement recouvert par les écrans `.screen`
  (fond opaque) et n'était jamais visible.
- `prefers-reduced-motion` / `data-motion="reduced"` : le kill-switch global
  neutralise durées ET délais des transitions/animations (changement d'état
  instantané conservé) et retire les entrées décoratives de l'accueil.

### 8.2 Palettes de couleurs

4 ambiances sélectionnables dans **Réglages → Apparence** (radiogroup
`.palette-swatch`). Mécanisme : `<html data-palette="…">` surcharge les tokens
(comme `data-theme` pour sombre/clair). Persistée dans `ori-settings.palette`,
assainie à la lecture (`storage.js` — valeur inconnue → `hibiscus`, c'est-à-
dire le défaut Nacre).

| Palette (identifiant) | `--bg` sombre | `--primary` | `--accent-text` (sombre) | `--accent-text` (clair) | Ambiance |
|---|---|---|---|---|---|
| **Nacre** (`hibiscus`, défaut) | `#07141C` | `#D14322` | `#FF7253` | `#B23417` | lagon nuit, corail, cyan, nacre |
| **Moana** (`moana`) | `#061614` | `#0F766E` | `#2DD4BF` | `#0F766E` | lagon turquoise, nuit vert d'eau |
| **'Afi** (`afi`) | `#140C07` | `#C2410C` | `#FDBA74` | `#C2410C` | coucher de soleil, nuit ambrée |
| **Fetia** (`fetia`) | `#0D0A18` | `#6D28D9` | `#C4B5FD` | `#6D28D9` | ciel étoilé, nuit violette |

Chaque palette redéfinit tout le fond, pas seulement les boutons : `--bg`,
`--bg-grad` (départ = son `--bg`), `--surface`, `--surface-solid`,
`--surface-elevated`, `--text-muted`, `--toast-bg`, `--toast-border`,
`--primary`, `--primary-grad`, `--secondary`, `--accent-text`,
`--accent-on-dark`, `--shadow-glow`, `--glass-spectral` et les tokens gravés
`--carve-grad` / `--carve-edge` / `--carve-text` / `--carve-glow`. La
déclinaison claire `[data-theme="light"][data-palette=…]` redéclare primaire,
secondaire, accent, dégradé de fond, gravure et reflet.

**Contrastes — calculés avec la formule WCAG 2.x (luminance relative)**, et
partiellement vérifiés en CI (`audit-a11y.py` A5/A5b) :

| Palette | Thème | texte/bg | texte/surface | muted/bg | muted/surface | muted/élevé | accent/bg | accent/élevé | secondaire/bg | blanc/primaire | blanc/borne grad | carve-text/carve |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Nacre | sombre | 17.69 | 15.50 | 6.99 | 6.13 | 5.29 | 6.91 | 5.23 | 12.13 | 4.63 | 6.18 | 14.49 |
| Nacre | clair | 18.97 | 19.80 | 7.49 | 7.81 | 7.81 | 5.92 | 6.18 | 6.05 | 4.63 | 6.18 | 11.92 |
| Moana | sombre | 17.59 | 15.78 | 8.13 | 7.29 | 6.52 | 9.96 | 7.98 | 9.96 | 5.47 | 7.58 | 13.86 |
| Moana | clair | 18.97 | 19.80 | 7.49 | 7.81 | 7.81 | 5.24 | 5.47 | 5.24 | 5.47 | 7.58 | 8.68 |
| 'Afi | sombre | 18.35 | 17.07 | 8.00 | 7.44 | 6.93 | 11.47 | 9.94 | 11.47 | 5.18 | 7.31 | 14.12 |
| 'Afi | clair | 18.97 | 19.80 | 7.49 | 7.81 | 7.81 | 4.96 | 5.18 | 4.96 | 5.18 | 7.31 | 8.59 |
| Fetia | sombre | 18.55 | 17.39 | 7.69 | 7.21 | 6.66 | 10.59 | 9.17 | 10.59 | 7.10 | 8.98 | 13.57 |
| Fetia | clair | 18.97 | 19.80 | 7.49 | 7.81 | 7.81 | 6.81 | 7.10 | 6.81 | 7.10 | 8.98 | 9.85 |

(« surface » = `--surface-solid`, « élevé » = `--surface-elevated`, « borne
grad » = borne foncée de `--primary-grad`, « carve » = borne la plus défavorable
de `--carve-grad`.)

Composants sensibles (pire cas : image caméra blanche derrière un voile) :
badge « Défi validé » blanc/`#15803D` 5.02:1 ; paliers de combo sur
`--hud-glass-strong` 7.09 / 4.57 / 9.61:1 ; timer 5.54:1 (repos), warning
7.09:1, danger 4.90:1 ; avertissement lumière 7.09:1 ; texte muted caméra sur
`--hud-scrim` 5.36:1 ; toggles clairs : rail éteint 3.52:1, curseur allumé
5.02:1 (contraste non textuel ≥ 3:1).

### 8.3 Couleurs teintées : `color-mix`

Les usages décoratifs (lueurs, fonds teintés, bordures) ne codent plus le
rose en dur : `color-mix(in srgb, var(--primary) X%, transparent)` suit la
palette active (43 usages migrés dans screens/feature2/feature6/components).
Baseline navigateur identique à `@property` déjà requis (Safari 16.4+).
