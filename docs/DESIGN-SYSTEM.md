# DESIGN SYSTEM UI/UX — Ori-Challenge

> CDC UI/UX pour une application AAA fullscreen immersive.
> Orientation : TikTok/Stories, gesture-first, premium, accessible.

---

## 1. FONDATIONS VISUELLES

### 1.1 Style : Liquid Glass

| Aspect | Description |
|--------|-------------|
| **Style** | Liquid Glass (verre fluide, morphing, transitions lisses) |
| **Mood** | Premium, fluide, immersif, AAA |
| **Usage** | Boutons, cards, overlays, modals |
| **Performance** | Moderate-Poor (blur cost) — optimiser avec `will-change` |
| **Accessibilité** | Attention au contraste texte sur verre |

### 1.2 Palette de couleurs

#### Mode sombre (par défaut — sessions)

| Rôle | Hex | Token |
|------|-----|-------|
| Background | `#0A0A0A` | `--bg` |
| Surface | `rgba(255,255,255,0.06)` | `--surface` |
| Surface solid | `#1A1A1A` | `--surface-solid` |
| Primary | `#E11D48` | `--primary` |
| Primary gradient | `linear-gradient(135deg, #E11D48, #FB7185)` | `--primary-grad` |
| Secondary | `#FB7185` | `--secondary` |
| Text | `#FAFAFA` | `--text` |
| Text muted | `#A3A3A3` | `--text-muted` |
| Success | `#22C55E` | `--success` |
| Warning | `#F59E0B` | `--warning` |
| Border | `rgba(255,255,255,0.1)` | `--border` |

#### Mode clair (accueil, stats)

| Rôle | Hex | Token |
|------|-----|-------|
| Background | `#FAFAFA` | `--bg` |
| Surface | `rgba(0,0,0,0.04)` | `--surface` |
| Surface solid | `#FFFFFF` | `--surface-solid` |
| Text | `#0A0A0A` | `--text` |
| Text muted | `#525252` | `--text-muted` |
| Border | `rgba(0,0,0,0.1)` | `--border` |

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
| **Contraste texte** | ≥ 4.5:1 (AA), ≥ 7:1 (AAA) | `#FAFAFA` sur `#0A0A0A` = 18:1 ✓ |
| **Contraste large** | ≥ 3:1 | Score, timer sur fond sombre |
| **Touch target** | ≥ 44×44px | Tous boutons, toggles |
| **Focus visible** | `outline: 3px solid var(--primary)` | Navigation clavier |
| **Reduced motion** | `@media (prefers-reduced-motion)` | Désactiver animations |
| **Aria-label** | Obligatoire | Boutons icônes uniquement |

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
| **Partage vidéo** | Téléchargement / Web Share du replay (fallback 2,5 s) |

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
  background: var(--surface);
  position: relative;
  transition: background var(--dur-fast) var(--ease-out);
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

### 4.6 Timer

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
```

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
  top: var(--space-lg);
  left: 50%;
  transform: translateX(-50%) translateY(-100px);
  background: var(--surface-solid);
  color: var(--text);
  padding: var(--space-md) var(--space-lg);
  border-radius: var(--radius-full);
  box-shadow: var(--shadow-lg);
  z-index: 200;
  transition: transform var(--dur-normal) var(--ease-spring);
  max-width: 90vw;
  text-align: center;
}
.toast.show {
  transform: translateX(-50%) translateY(0);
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

## 6. TOKENS CSS COMPLETS

```css
:root {
  /* Couleurs mode sombre (par défaut) */
  --bg: #0A0A0A;
  --bg-grad: linear-gradient(180deg, #0A0A0A 0%, #1A0A1A 100%);
  --surface: rgba(255,255,255,0.06);
  --surface-solid: #1A1A1A;
  --primary: #E11D48;
  --primary-grad: linear-gradient(135deg, #E11D48 0%, #FB7185 100%);
  --secondary: #FB7185;
  --text: #FAFAFA;
  --text-muted: #A3A3A3;
  --success: #22C55E;
  --warning: #F59E0B;
  --border: rgba(255,255,255,0.1);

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
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-xl: 24px;
  --radius-full: 9999px;

  /* Ombres */
  --shadow-md: 0 4px 20px rgba(0,0,0,0.3);
  --shadow-lg: 0 8px 40px rgba(0,0,0,0.5);
  --shadow-glow: 0 0 30px rgba(225,29,72,0.4);

  /* Animations */
  --dur-fast: 150ms;
  --dur-normal: 300ms;
  --dur-slow: 500ms;
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-in: cubic-bezier(0.7, 0, 0.84, 0);
  --ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
}

[data-theme="light"] {
  --bg: #FAFAFA;
  --bg-grad: linear-gradient(180deg, #FAFAFA 0%, #FFF1F2 100%);
  --surface: rgba(0,0,0,0.04);
  --surface-solid: #FFFFFF;
  --text: #0A0A0A;
  --text-muted: #525252;
  --border: rgba(0,0,0,0.1);
  --shadow-md: 0 4px 20px rgba(0,0,0,0.08);
  --shadow-lg: 0 8px 40px rgba(0,0,0,0.12);
}
```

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

*Mis à jour le 2026-08-05 — Ori-Challenge • Paea, Tahiti*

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
- **Grain de fond** : `body::before` — tuile SVG `feTurbulence` statique,
  opacité 4 %, `z-index: -1`, **sans** mix-blend-mode (aucun coût pendant le
  run caméra).
- `prefers-reduced-motion` / `data-motion="reduced"` : le kill-switch global
  neutralise les transitions (changement d'état instantané conservé).

### 8.2 Palettes de couleurs

4 ambiances sélectionnables dans **Réglages → Apparence** (radiogroup
`.palette-swatch`). Mécanisme : `<html data-palette="…">` surcharge les tokens
(comme `data-theme` pour sombre/clair). Persistée dans `ori-settings.palette`,
assainie à la lecture (`storage.js` — valeur inconnue → `hibiscus`).

| Palette | `--primary` | `--accent-text` (sombre) | `--accent-text` (clair) | Ambiance |
|---|---|---|---|---|
| **Hibiscus** (défaut) | `#E11D48` | `#FB7185` | `#BE123C` | rose 'ōhi'a, nuit prune |
| **Moana** (océan) | `#0F766E` | `#2DD4BF` | `#0F766E` | lagon turquoise, nuit bleu-vert |
| **'Afi** (feu) | `#C2410C` | `#FDBA74` | `#C2410C` | coucher de soleil, nuit ambrée |
| **Fetia** (étoile) | `#6D28D9` | `#C4B5FD` | `#6D28D9` | ciel étoilé, nuit violette |

Chaque palette redéfinit : `--primary`, `--primary-grad`, `--secondary`,
`--accent-text`, `--bg-grad` (teinte de fond), `--shadow-glow`,
`--glass-spectral` (2 arrêts teintés) et les tokens gravés
`--carve-grad` / `--carve-edge` / `--carve-text` / `--carve-glow`
(déclinaison claire incluse via `[data-theme="light"][data-palette=…]`).

**Contrastes — vérifiés par math WCAG réelle ET en CI** (`audit-a11y.py`
étape A5b) :

| Contrainte | Hibiscus | Moana | 'Afi | Fetia |
|---|---|---|---|---|
| blanc sur `--primary` (CTA) | 4.70:1 | 5.47:1 | 5.18:1 | 7.10:1 |
| `--accent-text` sur `#0A0A0A` | 7.36:1 | 10.64:1 | 11.74:1 | 10.72:1 |
| `--accent-text` clair sur `#FAFAFA` | 6.02:1 | 5.24:1 | 4.96:1 | 6.81:1 |
| `--carve-text` sur carve sombre | 13.63:1 | 12.09:1 | 13.03:1 | 12.58:1 |

### 8.3 Couleurs teintées : `color-mix`

Les usages décoratifs (lueurs, fonds teintés, bordures) ne codent plus le
rose en dur : `color-mix(in srgb, var(--primary) X%, transparent)` suit la
palette active (43 usages migrés dans screens/feature2/feature6/components).
Baseline navigateur identique à `@property` déjà requis (Safari 16.4+).
