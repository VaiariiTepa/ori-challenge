# Runbook d'Exécution Chirurgical — 'Ori Challenge (Spécial Agent Flash)

> **Archive datée.** Ce document décrit une revue antérieure. Pour les défauts ouverts, les correctifs actuels et les tests réellement exécutés, lire [STATUS.md](STATUS.md). Les mentions de clôture ci-dessous restent limitées à leur date et à leur périmètre.

Ce document est conçu comme un **guide d'exécution déterministe, étape par étape**, permettant à un agent **Gemini Flash** d'appliquer l'intégralité des correctifs issus de l'audit du 23/10/2026 **sans aucune régression** sur les suites de tests unitaires, statiques et E2E Playwright.

---

## ⚠️ 0. Règles d'Or & Gardes-Fous de Non-Régression (À LIRE AVANT TOUTE ÉDITION)

1. **Reconstruction obligatoire (`node build.js`)** :
   - Dès que tu modifies un fichier dans `modules/*.js`, `styles/*.css`, `index.template.html` ou `sw.template.js`, tu **DOIS** exécuter `node build.js` avant de lancer `npm run test:ci`. Sinon, `node build.js --check` échouera sur l'empreinte SHA-256 de `sw.js` ou de `styles/app.css`.
2. **Ancres de tests Playwright à ne JAMAIS altérer** :
   - Dans `modules/modes.js`, les tests `tests/test-fun-rythme-e2e.py` et `tests/test-fun-fps-e2e.py` injectent leurs mocks par remplacement de chaîne exact sur :
     - `'function detect(timestamp) {'`
     - `'function loadModel(onProgress) {'`
     $\rightarrow$ **Ne modifie jamais ces deux lignes de signature.**
   - Dans `modules/pose-scheduler.js`, `tests/test-worker-cap.py` et `tests/test-perf-render.py` patchent la ligne exacte :
     - `'export const scheduler = new PoseScheduler();'`
   - Dans `modules/pose-worker-client.js`, `tests/test-worker-cap.py` patche la ligne exacte :
     - `'  async request(video, timestamp) {'`
3. **Contrat `tests/test-fun-move-types.js` dans `modules/move-types.js`** :
   - Le test unitaire `tests/test-fun-move-types.js` (lignes 67-68 et 123) vérifie explicitement que déplacer les poignets (`[15, 16]`) active **à la fois** `'bras'` et `'mains'`. **Ne retire pas `15, 16` de `MOVE_JOINTS.bras`**.
   - Pour filtrer les joints invisibles dans `vel(i)` sans casser les fixtures synthétiques, utilise toujours `(a.visibility ?? 1) < 0.35 || (b.visibility ?? 1) < 0.35`.
4. **Synchronisation `tests/audit-exports.py` et `tests/audit-css.py`** :
   - Tout symbole exporté par un module `modules/*.js` doit être importé quelque part (ou retiré s'il est mort).
   - Quand tu importes `getStorageEstimate` dans `modules/settings.js`, retire `'getStorageEstimate'` de `WHITELIST` dans `tests/audit-exports.py` (ligne 31).
   - Toute classe CSS ajoutée ou supprimée dans `styles/*.css` doit correspondre aux classes réellement utilisées dans `index.template.html` et `modules/*.js`.

---

## 🔴 LOT 1 — Correctifs Fonctionnels Critiques (P0)

### 1.1. `modules/challenge.js` : Squelette live, Ghost, Explosion finale, Grades `S+`/`S`, Release Replay & Garde `visMin` / `res.cached`

#### A. Importer `setSharedLm` dans `modules/challenge.js` (ligne 47)
- **Avant** :
```javascript
import { getSharedLm } from './pose-share.js';
```
- **Après** :
```javascript
import { getSharedLm, setSharedLm } from './pose-share.js';
```

#### B. Mettre à jour `tickRun` dans `modules/challenge.js` (lignes 743-775)
- **Pourquoi** : Appeler `setSharedLm(lm)` pour alimenter le squelette live, le Ghost et l'explosion finale ; ne pas quitter `tickRun` avec `return` quand `!sig` ou `sig.visMin < 0.35` (pour ne pas figer `#run-timer` et `paintRec`) ; ne pousser dans `counter.push` que si `!res.cached`.
- **Avant** :
```javascript
function tickRun(t) {
  const fps = getFps(t);
  const res = detect(t);
  const lm = res?.landmarks;
  setLastLandmarks(lm);
  let hit = false;
  let p2p = 0;
  if (lm) {
    const sig = buildSignal(lm, res.worldLandmarks, currentVisibleView());
    if (!sig) {
      drawOverlay();
      return;
    }
    // P1-06 : garde visibilité minimale en run — évite les faux positifs quand la pose est partielle
    if (sig.visMin < 0.35) {
      drawOverlay();
      return;
    }
    const out = counter.push(t, sig.signalA, sig.signalB, sig.visAvg, false);
    hit = out.hit;
    p2p = out.p2p;

    // P0-5 : surface magique réessayée tant que la vidéo n'a pas de dimensions
    if (video.videoWidth > 0 && !magic.hasTransform) updateMagicSurface();

    // Déclencheurs gestuels magiques (hanches, mains, clap, poussière bras+jambes)
    if (magic.enabled) {
      magic.processLandmarks(lm);
    }
  }
```
- **Après** :
```javascript
function tickRun(t) {
  const fps = getFps(t);
  const res = detect(t);
  const lm = res?.landmarks;
  setLastLandmarks(lm);
  setSharedLm(lm);
  let hit = false;
  let p2p = 0;
  if (lm) {
    const sig = buildSignal(lm, res.worldLandmarks, currentVisibleView());
    // P1-06 : garde visibilité minimale en run sans interrompre le timer ni paintRec
    if (sig && sig.visMin >= 0.35 && !res.cached) {
      const out = counter.push(t, sig.signalA, sig.signalB, sig.visAvg, false);
      hit = out.hit;
      p2p = out.p2p;
    }

    // P0-5 : surface magique réessayée tant que la vidéo n'a pas de dimensions
    if (video.videoWidth > 0 && !magic.hasTransform) updateMagicSurface();

    // Déclencheurs gestuels magiques (hanches, mains, clap, poussière bras+jambes)
    if (magic.enabled && sig && sig.visMin >= 0.35) {
      magic.processLandmarks(lm);
    }
  }
```

#### C. Enrichir `session.result` et `showResult` dans `modules/challenge.js` (lignes 856-890)
- **Pourquoi** : Permettre à `renderArcadeRank(r)` et `shareCard(r)` d'accéder à `r.cadence` et `r.recordBreak` pour débloquer les rangs `S+` et `S`, et réinitialiser l'état visuel `.is-active` des boutons `.speed-pill` à `1x`.
- **Avant** :
```javascript
  const rec = getRecord('challenge', r.metricKey);
  const isRecord = r.score > rec;

  $('#result-score').textContent = '0';
  animateScore(r.metric === 'peak' ? r.score : r.score, r.metric === 'peak');
  renderArcadeRank(r);
  renderCoach({ ...r, recordBreak: isRecord, reg: r.reg });
```
- **Après** :
```javascript
  const rec = getRecord('challenge', r.metricKey);
  const isRecord = r.score > 0 && r.score > rec;
  r.cadence = r.avg;
  r.recordBreak = isRecord;

  $('#result-score').textContent = '0';
  animateScore(r.metric === 'peak' ? r.score : r.score, r.metric === 'peak');
  renderArcadeRank(r);
  renderCoach({ ...r, recordBreak: isRecord, reg: r.reg });
```

#### D. Libérer l'Object URL au clic sur `#result-retry` et supprimer l'appel redondant `closeCamera()` dans `onFlipCamera` (`modules/challenge.js`, lignes 996-1007 et 1148-1151)
- **Avant (lignes 996-1007)** :
```javascript
  if (router.current === 'run') {
    setVisibilityActive(false);
    stopRunLoop();
    void stopRec().catch(() => {});
    closeCamera();
    showToast('Caméra changée — recalibration nécessaire.');
    enterCalibration(true);
  } else if (router.current === 'calibration') {
    closeCamera();
    enterCalibration(true);
  }
```
- **Après (lignes 996-1007)** :
```javascript
  if (router.current === 'run') {
    runRunning = false;
    setPwaSessionActive(false);
    setVisibilityActive(false);
    stopRunLoop();
    void stopRec().catch(() => {});
    showToast('Caméra changée — recalibration nécessaire.');
    enterCalibration(true);
  } else if (router.current === 'calibration') {
    enterCalibration(true);
  }
```
- **Avant (lignes 1148-1151)** :
```javascript
  $('#result-retry')?.addEventListener('click', guarded(() => {
    closeCamera();
    enterCalibration(true); // remplace le résultat : la pile reste bornée
  }));
```
- **Après (lignes 1148-1151)** :
```javascript
  $('#result-retry')?.addEventListener('click', guarded(onRetry));
```

---

### 1.2. `modules/rythme.js` : Squelette/Ghost (`withOverlay`), Audio Silence-Fade, Grades `S+`/`S` & Bouton `#result-retry`

#### A. Attacher `#overlay` au stage dans `modules/rythme.js` (lignes 351-354)
- **Avant** :
```javascript
function attachVideoToStage() {
  coreAttachVideoToStage(video, overlay);
}
```
- **Après** :
```javascript
function attachVideoToStage() {
  coreAttachVideoToStage(video, overlay, { withOverlay: true });
}
```

#### B. Corriger `liveCadence()` et `tickRythme()` dans `modules/rythme.js` (lignes 732-807)
- **Pourquoi** :
  1. `liveCadence(t)` doit retourner `0` si aucun tour n'a été détecté depuis plus de `2000 ms` (`t - counter.last > 2000`), sinon la cadence reste figée > 0 après 2 tours.
  2. Dans `tickRythme(t)`, appeler `resumeAudioFromMovement()` **avant** `markMovement(t)` (car `markMovement` remet `silenceFadeStarted = false`).
  3. Ne pas faire de `return` anticipé sur `!sig` ou `sig.visMin < 0.35`.
- **Avant** :
```javascript
function liveCadence() {
  const cycles = counter.cycles;
  if (cycles.length < 2) return 0;
  const last = cycles.slice(-3).map((c) => c.iv).filter(Boolean);
  if (!last.length) return 0;
  const avgIv = last.reduce((s, x) => s + x, 0) / last.length;
  return 1000 / avgIv; // tours/s
}

function tickRythme(t) {
  const fps = getRythmeFps(t);
  const res = detect(t);
  const lm = res?.landmarks;
  setLastLandmarks(lm);
  setSharedLm(lm);
  let hit = false;
  let p2p = 0;
  if (lm) {
    const sig = buildSignal(lm, res.worldLandmarks, currentVisibleView());
    if (!sig) return;
    // P1-06 : garde visibilité minimale en run
    if (sig.visMin < 0.35) return;
    const out = counter.push(t, sig.signalA, sig.signalB, sig.visAvg, false);
    hit = out.hit;
    p2p = out.p2p;

    // P0-5 : surface magique réessayée tant que la vidéo n'a pas de dimensions
    if (video.videoWidth > 0 && !magic.hasTransform) updateMagicSurface();

    // Déclencheurs gestuels magiques (hanches, mains, clap, poussière bras+jambes)
    if (magic.enabled) {
      magic.processLandmarks(lm);
    }
  }

  // Squelette néon géré par paintRec() pendant le run

  drawOverlay();

  // Score
  const count = counter.count;
  $('#run-score').textContent = String(count);
  const curElapsed = Math.max(1, (Date.now() - rythme.startAt) / 1000);
  updateLiveCombo({ count, cadence: count / curElapsed });

  // Mode Magique : spawn sur roulement (intensité cadence)
  if (magic.enabled && lm && hit) {
    const intensity = Math.min(5, Math.max(1, Math.round(p2p / (counter.calAmp || 0.05))));
    magic.trigger(lm[23], intensity);
  }

  // Timer
  const remain = Math.max(0, rythme.duration - (Date.now() - rythme.startAt));
  const timer = $('#run-timer');
  timer.textContent = (remain / 1000).toFixed(1) + 's';
  timer.classList.toggle('warning', remain < 5000 && remain >= 3000);
  timer.classList.toggle('danger', remain < 3000);

  // Mapping cadence → BPM live (le danseur est DJ) + fade de silence (§9 audit)
  const cad = liveCadence();
  if (cad > 0) {
    markMovement(t);
    resumeAudioFromMovement();
```
- **Après** :
```javascript
function liveCadence(t = performance.now()) {
  const cycles = counter.cycles;
  if (cycles.length < 2) return 0;
  if (counter.last && t - counter.last > 2000) return 0;
  const last = cycles.slice(-3).map((c) => c.iv).filter(Boolean);
  if (!last.length) return 0;
  const avgIv = last.reduce((s, x) => s + x, 0) / last.length;
  return 1000 / avgIv; // tours/s
}

function tickRythme(t) {
  const fps = getRythmeFps(t);
  const res = detect(t);
  const lm = res?.landmarks;
  setLastLandmarks(lm);
  setSharedLm(lm);
  let hit = false;
  let p2p = 0;
  if (lm) {
    const sig = buildSignal(lm, res.worldLandmarks, currentVisibleView());
    // P1-06 : garde visibilité minimale en run sans bloquer timer/audio/paintRec
    if (sig && sig.visMin >= 0.35 && !res.cached) {
      const out = counter.push(t, sig.signalA, sig.signalB, sig.visAvg, false);
      hit = out.hit;
      p2p = out.p2p;
    }

    // P0-5 : surface magique réessayée tant que la vidéo n'a pas de dimensions
    if (video.videoWidth > 0 && !magic.hasTransform) updateMagicSurface();

    // Déclencheurs gestuels magiques (hanches, mains, clap, poussière bras+jambes)
    if (magic.enabled && sig && sig.visMin >= 0.35) {
      magic.processLandmarks(lm);
    }
  }

  // Squelette néon et Ghost sur l'overlay live
  drawOverlay();

  // Score
  const count = counter.count;
  $('#run-score').textContent = String(count);
  const curElapsed = Math.max(1, (Date.now() - rythme.startAt) / 1000);
  updateLiveCombo({ count, cadence: count / curElapsed });

  // Mode Magique : spawn sur roulement (intensité cadence)
  if (magic.enabled && lm && hit) {
    const intensity = Math.min(5, Math.max(1, Math.round(p2p / (counter.calAmp || 0.05))));
    magic.trigger(lm[23], intensity);
  }

  // Timer
  const remain = Math.max(0, rythme.duration - (Date.now() - rythme.startAt));
  const timer = $('#run-timer');
  timer.textContent = (remain / 1000).toFixed(1) + 's';
  timer.classList.toggle('warning', remain < 5000 && remain >= 3000);
  timer.classList.toggle('danger', remain < 3000);

  // Mapping cadence → BPM live (le danseur est DJ) + fade de silence (§9 audit)
  const cad = liveCadence(t);
  if (cad > 0) {
    resumeAudioFromMovement();
    markMovement(t);
```

#### C. Ajouter `cadence` et `recordBreak` dans `finishRythme` et câbler `#result-retry` dans `modules/rythme.js` (lignes 872-895 et 1112-1118)
- **Avant (lignes 872-895)** :
```javascript
  const isRecord = m.count > rec;

  const result = {
    id: sessionId,
    mode: 'rythme',
    score: m.count,
    metric: 'count',
    count: m.count,
    peak: m.peak,
    avg: m.avg,
    reg: m.reg,
    duration: rythme.duration,
    date: new Date().toISOString(),
    track: rythme.trackId,
    metricKey: metricKeyOf({ mode: 'rythme', duration: rythme.duration }),
    audioIncluded: rythme.audioIncluded,
    blob
  };
```
- **Après (lignes 872-895)** :
```javascript
  const isRecord = m.count > 0 && m.count > rec;

  const result = {
    id: sessionId,
    mode: 'rythme',
    score: m.count,
    metric: 'count',
    count: m.count,
    peak: m.peak,
    avg: m.avg,
    cadence: m.avg,
    reg: m.reg,
    recordBreak: isRecord,
    duration: rythme.duration,
    date: new Date().toISOString(),
    track: rythme.trackId,
    metricKey: metricKeyOf({ mode: 'rythme', duration: rythme.duration }),
    audioIncluded: rythme.audioIncluded,
    blob
  };
```
- **Avant (lignes 1112-1118)** :
```javascript
  $('#result-home')?.addEventListener('click', guarded(() => {
    releaseRythmeReplay(); // critère 12 : zéro URL orpheline (show() direct ≠ onBack)
    closeCamera();
    stopPlayback();
    router.show('home', { transition: 'back' });
  }));
```
- **Après (lignes 1112-1118)** :
```javascript
  $('#result-retry')?.addEventListener('click', guarded(() => {
    releaseRythmeReplay();
    closeCamera();
    stopPlayback();
    enterRythmeCalibration(true);
  }));
  $('#result-home')?.addEventListener('click', guarded(() => {
    releaseRythmeReplay(); // critère 12 : zéro URL orpheline (show() direct ≠ onBack)
    closeCamera();
    stopPlayback();
    router.show('home', { transition: 'back' });
  }));
```

#### D. Réinitialiser `masterGain.gain` dans `modules/audio.js` (lignes 303-312)
- **Avant** :
```javascript
function playTrack(trackId, { userTrack = null, loopStart = 0, loopEnd = null, rate = 1.0 } = {}) {
  const c = ensureCtx();
  if (!c) return false;
  stopPlayback();
```
- **Après** :
```javascript
function playTrack(trackId, { userTrack = null, loopStart = 0, loopEnd = null, rate = 1.0 } = {}) {
  const c = ensureCtx();
  if (!c) return false;
  stopPlayback();
  if (masterGain) {
    try {
      masterGain.gain.cancelScheduledValues(c.currentTime);
      masterGain.gain.setValueAtTime(1.0, c.currentTime);
    } catch {
      masterGain.gain.value = 1.0;
    }
  }
```

---

### 1.3. `modules/fun.js` : Garde `visMin` / `res.cached`, Token `calSessionToken`, `recordBreak` & Bouton `#share-vs`

#### A. Corriger le token de relance calibration dans `modules/fun.js` (lignes 506-512)
- **Avant** :
```javascript
      if (!summary.ok) {
        // médiane invalide → on recommence proprement
        calPhase = 'failed';
        setCalStatus('Mouvements trop irréguliers. Recommence plus lentement et plus amplement.', true);
        setTimeout(() => { if (calSessionToken) enterFunCalibration(true); }, 1200);
        return;
      }
```
- **Après** :
```javascript
      if (!summary.ok) {
        // médiane invalide → on recommence proprement
        calPhase = 'failed';
        setCalStatus('Mouvements trop irréguliers. Recommence plus lentement et plus amplement.', true);
        const failTok = calSessionToken;
        setTimeout(() => { if (failTok === calSessionToken) enterFunCalibration(true); }, 1200);
        return;
      }
```

#### B. Ne pas quitter `tickFun` sur `!sig` ou `sig.visMin < 0.35` et ignorer `res.cached` pour la détection dans `modules/fun.js` (lignes 697-735)
- **Attention** : Entourer le bloc de détection/scoring (`lines 697-817`) d'une garde `if (lm && !res.cached)` et remplacer les `return` internes (lignes 703, 708, 710) par une condition structurée afin que `drawOverlay()`, `#run-timer`, `paintRec()` et `if (remain <= 0) finishFun()` s'exécutent à chaque tick.

#### C. Câbler `#share-vs` et `recordBreak` dans `modules/fun.js` (lignes 892-911 et 1098-1106)
- Importer `shareVsChallenge` depuis `./share.js` (ligne 21 de `modules/fun.js` : `import { shareCard, shareVideo, shareVsChallenge } from './share.js';`).
- Ajouter `recordBreak: isRecord` dans `result` (ligne 894 de `modules/fun.js`, avec `const isRecord = total > 0 && total > rec;`).
- Ajouter le listener `#share-vs` dans `initFun()` (après `#share-card`, ligne 1105 de `modules/fun.js`) :
```javascript
  $('#share-vs')?.addEventListener('click', guarded(async () => {
    if (!fun.result) return;
    try {
      const res = await shareVsChallenge(fun.result);
      if (res.method === 'clipboard') {
        showToast('Lien de défi copié ! Envoie-le à tes amis ⚔️');
      } else if (res.ok) {
        showToast('Défi partagé avec succès ! 🔥');
      }
    } catch { showToast('Impossible de générer le lien de défi.'); }
  }));
```

---

### 1.4. `modules/calibration.js` : Correction de `needsRecalibration` et `normalizeCalibration` avec `deviceId`

- **Localisation** : `modules/calibration.js` (lignes 106-117 et 162-176)
- **Avant (lignes 106-117)** :
```javascript
  return {
    schemaVersion: CAL_SCHEMA_VERSION,
    calAmp: amp,
    quality: Number.isFinite(raw.quality) ? Math.max(0, Math.min(1, Number(raw.quality))) : 1,
    timestamp: Number(raw.timestamp) || Date.now(),
    cameraKey: normalizedKey,
    facingMode: raw.facingMode || null,
    videoWidth: Number(raw.videoWidth) || 0,
    videoHeight: Number(raw.videoHeight) || 0,
    modelVersion: raw.modelVersion || CAL_MODEL_VERSION
  };
```
- **Après (lignes 106-118)** :
```javascript
  return {
    schemaVersion: CAL_SCHEMA_VERSION,
    calAmp: amp,
    quality: Number.isFinite(raw.quality) ? Math.max(0, Math.min(1, Number(raw.quality))) : 1,
    timestamp: Number(raw.timestamp) || Date.now(),
    cameraKey: normalizedKey,
    deviceId: raw.deviceId || null,
    facingMode: raw.facingMode || null,
    videoWidth: Number(raw.videoWidth) || 0,
    videoHeight: Number(raw.videoHeight) || 0,
    modelVersion: raw.modelVersion || CAL_MODEL_VERSION
  };
```
- **Avant (lignes 168-175)** :
```javascript
  if (vw > 0 && vh > 0) {
    return !isCalibrationValidForCamera(cal, {
      facingMode: facing,
      videoWidth: vw,
      videoHeight: vh
    });
  }
```
- **Après (lignes 168-176)** :
```javascript
  if (vw > 0 && vh > 0) {
    return !isCalibrationValidForCamera(cal, {
      deviceId: cam?.deviceId || null,
      facingMode: facing,
      videoWidth: vw,
      videoHeight: vh
    });
  }
```
- **Vérification immédiate** : `node tests/test-calibration.js` doit afficher `29 OK, 0 FAIL`.

---

### 1.5. `modules/settings.js` & `tests/audit-exports.py` : Import de `getStorageEstimate`

1. Dans `modules/settings.js` (lignes 11-18), ajouter `getStorageEstimate` à l'import depuis `./storage.js` :
```javascript
import {
  getSettings,
  saveSettings,
  clearHistory,
  getHistory,
  getStorageEstimate,
  downloadStats,
  importStatsPayload
} from './storage.js';
```
2. Dans `tests/audit-exports.py` (ligne 31), retirer `'getStorageEstimate'` de `WHITELIST` :
```python
WHITELIST = {
    # API publique du module modes (comptage / tempo / profils de vitesse)
    'FaarapuCounter', 'OneEuro', 'tempos', 'speedProfiles',
    # Utilitaires caméra / replay / partage disponibles pour extensions
    'captureSnapshot', 'shareVideo',
}
```
3. **Vérification immédiate** : `python tests/audit-exports.py` doit afficher `OK : 0 export(s) mort(s)`.

---

## 🟠 LOT 2 — Pipeline Caméra, Pose, Worker & Algorithmes (P0 / P1)

### 2.1. `modules/pose-scheduler.js` : Restaurer `DEFAULT_TARGET_HZ` dans `reset()`
- **Localisation** : `modules/pose-scheduler.js` (lignes 145-156)
- **Avant** :
```javascript
  reset() {
    this.lastInferenceAt = -Infinity;
    this.inferenceInFlight = false;
    this._currentToken = 0;
    this._timedOutTokens.clear();
    this._inferenceTimes = [];
    this._durationSamples = [];
    this._thermalThrottled = false;
    this._belowThresholdCount = 0;
    this._aboveThresholdCount = 0;
    this.rejectedSamples = 0;
  }
```
- **Après** :
```javascript
  reset() {
    this.setTargetHz(DEFAULT_TARGET_HZ);
    this.lastInferenceAt = -Infinity;
    this.inferenceInFlight = false;
    this._currentToken = 0;
    this._timedOutTokens.clear();
    this._inferenceTimes = [];
    this._durationSamples = [];
    this._thermalThrottled = false;
    this._belowThresholdCount = 0;
    this._aboveThresholdCount = 0;
    this.rejectedSamples = 0;
  }
```
- **Vérification immédiate** : `node tests/test-pose-scheduler.js`.

### 2.2. `modules/move-types.js` : Filtrer les joints à faible `visibility` sans casser `test-fun-move-types.js`
- **Localisation** : `modules/move-types.js` (lignes 59-65)
- **Avant** :
```javascript
  const vel = (i) => {
    const a = state.prevLm[i];
    const b = lm[i];
    if (!a || !b) return 0;
    const dist = Math.hypot(b.x - a.x, b.y - a.y) / torso;
    return dist / dt; // vitesse /s, indépendante du nombre de frames/s
  };
```
- **Après** :
```javascript
  const vel = (i) => {
    const a = state.prevLm[i];
    const b = lm[i];
    if (!a || !b) return 0;
    if ((a.visibility ?? 1) < 0.35 || (b.visibility ?? 1) < 0.35) return 0;
    const dist = Math.hypot(b.x - a.x, b.y - a.y) / torso;
    return dist / dt; // vitesse /s, indépendante du nombre de frames/s
  };
```
- **Vérification immédiate** : `node tests/test-fun-move-types.js` doit afficher `14 OK, 0 FAIL`.

### 2.3. `modules/video.js` : Sécuriser `stopRec()`, `nextCamera()` et `resolveFacing()`
1. Dans `resolveFacing(track, fallback)` (`modules/video.js`, lignes 189-198), ajouter la détection du label arrière avant le fallback :
```javascript
function resolveFacing(track, fallback = 'user') {
  const settings = safeTrackSettings(track);
  const mode = String(settings.facingMode || '').toLowerCase();
  if (mode.includes('environment') || mode.includes('rear') || mode.includes('back')) {
    return 'environment';
  }
  if (mode.includes('user') || mode.includes('front')) {
    return 'user';
  }
  if (isBack(track?.label)) return 'environment';
  if (isFront(track?.label)) return 'user';
  return fallback;
}
```
2. Dans `nextCamera()` (`modules/video.js`, lignes 534-540), capturer `const gen = cameraGeneration;` avant `stopStream()`, vérifier `if (gen !== cameraGeneration) return null;` après `await new Promise((r) => setTimeout(r, 250));`, et passer `facing: targetFacing` à `openCamera({ deviceId: next.deviceId, facing: targetFacing })`.
3. Dans `stopRec()` (`modules/video.js`, lignes 997-999), remplacer le callback du timer de sécurité :
- **Avant** :
```javascript
    const safety = setTimeout(() => {
      try { if (rec && rec.state !== 'inactive') rec.stop(); } catch { done(null); }
    }, 1500);
```
- **Après** :
```javascript
    const safety = setTimeout(() => {
      done(recording.chunks.length ? new Blob(recording.chunks, { type: rec.mimeType || 'video/webm' }) : null);
    }, 1500);
```
- **Vérification immédiate** : `node tests/test-stoprec.js && node tests/test-camera-cancel.js`.

### 2.4. `modules/pose-worker.js` : Inclure `token` dans `frame-error`
- **Localisation** : `modules/pose-worker.js` (lignes 59-63)
- **Avant** :
```javascript
    } catch (error) {
      try { data.bitmap?.close?.(); } catch { /* ignore */ }
      self.postMessage({ type: 'frame-error', message: error?.message || String(error) });
    }
```
- **Après** :
```javascript
    } catch (error) {
      try { data.bitmap?.close?.(); } catch { /* ignore */ }
      self.postMessage({ type: 'frame-error', token: data.token, message: error?.message || String(error) });
    }
```

---

## 🟡 LOT 3 — CSS, UI/UX, Accessibilité & Service Worker (P1 / P2)

### 3.1. `styles/design-system.css` & `styles/animations.css` : Définir les variables et `@keyframes` manquants
1. Dans `styles/design-system.css` (dans `:root`, vers la ligne 72), ajouter :
```css
  --surface-raised: var(--bg-elevated);
  --shadow-sm: 0 2px 8px rgba(0, 0, 0, 0.25);
  --text-primary: var(--text);
```
2. Dans `styles/animations.css`, ajouter l'alias `@keyframes pulse` (utilisé par `.home-vs-banner`) :
```css
@keyframes pulse {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.02); opacity: 0.92; }
}
```

### 3.2. `styles/screens.css` : Restaurer le design des 3 cartes de mode sur l'accueil et le contraste en thème clair
1. Dans `styles/screens.css` (lignes 516-526), remplacer `#screen-home .mode-card` par `.mode-card` (pour abaisser la spécificité de `(1,1,0)` à `(0,1,0)` et laisser `.mode-strip .mode-card[data-mode="..."]` appliquer ses dégradés dédiés) :
- **Avant** :
```css
#screen-home .mode-card {
  position: relative;
  overflow: hidden;
  border-radius: 26px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.04);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.25), inset 0 1px 1px rgba(255, 255, 255, 0.15);
  transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), border-color 0.2s, background 0.2s;
}
```
- **Après** :
```css
.mode-card {
  position: relative;
  overflow: hidden;
  border-radius: 26px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.04);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.25), inset 0 1px 1px rgba(255, 255, 255, 0.15);
  transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), border-color 0.2s, background 0.2s;
}
```
2. Dans `styles/screens.css` (ligne 988), remplacer `color: #FFF;` sur `.vs-banner-title` par `color: var(--text);`.

### 3.3. `sw.template.js` : Corriger la clé `cache.put(cacheRequest, copy)`
- **Localisation** : `sw.template.js` (ligne 83)
- **Avant** :
```javascript
          caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
```
- **Après** :
```javascript
          caches.open(CACHE).then((c) => c.put(cacheRequest, copy)).catch(() => {});
```

---

## 🟢 LOT 4 — CI, Tests & Scripts NPM (P2)

### 4.1. `.github/workflows/test.yml` : Déclencher la CI sur `master` et `main`
- **Localisation** : `.github/workflows/test.yml` (lignes 3-7)
- **Avant** :
```yaml
on:
  push:
    branches: [main]
  pull_request:
```
- **Après** :
```yaml
on:
  push:
    branches: [main, master]
  pull_request:
```

### 4.2. `tests/audit-a11y.py` : Naviguer vers chaque écran dans le test B2 (Zoom 200 %)
- **Localisation** : `tests/audit-a11y.py` (lignes 358-368)
- Appeler `reach(target)` avant de vérifier `if active_screen(page) != target: continue`, et supprimer les lignes mortes 293-296 après `return`.

### 4.3. `package.json` : Inclure tous les modules dans `lint:modules` et les tests unitaires
- Ajouter `&& node --check modules/camera-debug.js && node --check modules/move-types.js` à la fin de `lint:modules`.
- Ajouter `&& node tests/test-camera-cancel.js && node tests/test-mediapipe-validation.js` à la fin de `test:unit`.

---

## ✅ Checklist de Validation Finale (À exécuter dans cet ordre exact)

```powershell
# 1. Régénérer sw.js, index.html et styles/app.css avec la nouvelle empreinte SHA-256
node build.js

# 2. Vérifier le build, la syntaxe de tous les modules et les 20 suites unitaires Node
npm run test:ci

# 3. Exécuter les audits statiques Python (0 export mort, 0 classe CSS orpheline, version alignée)
python tests/audit-exports.py
python tests/audit-css.py
python tests/test-version.py

# 4. Exécuter les suites Playwright E2E / Accessibilité / Visuelles
python tests/check-boot.py
python tests/audit-a11y-overlays.py
python tests/test-modal-flows.py
python tests/test-history-ux.py
python tests/test-settings-effects.py
python tests/test-fun-rythme-e2e.py
python tests/test-fun-fps-e2e.py
python tests/test-worker-cap.py
python tests/test-ux-visual.py
```
