# RESOURCE-LIFECYCLE — ORI-CHALLENGE

> Inventaire des ressources, de leur propriétaire et de leur chemin de cleanup,
> vérifié dans le code réel (2026-08-15, passe audit + calibration Worker).

## Règle appliquée
Toute ressource créée a un propriétaire et un cleanup : stream, track, RAF,
VFC, timeout, interval, AudioNode, MediaRecorder, Object URL, DB, listener.

| Ressource | Créée par | Propriétaire | Cleanup | Vérifié |
|---|---|---|---|---|
| MediaStream caméra | `video.js openCamera` | module `video.js` | `closeCamera()` → `track.stop()` sur toutes les pistes + `srcObject=null` ; appelé au back (calibration/countdown/run), avant résultat (3 modes), au retry/home | ✓ |
| Fin de piste caméra | `video.js attachTrackLifecycle` | module `video.js` | listener `ended` détaché par `closeCamera()` ; événement utilisateur `camera-failure` → Réessayer/Abandonner | ✓ |
| Double ouverture caméra | — | `openPromise` | Une seule ouverture à la fois ; l'ancien stream est stoppé avant la nouvelle | ✓ (test-stoprec/back-full) |
| `loadedmetadata` timeout | `openCamera` | closure locale | `setTimeout(resolve, 1500)` — résout (ne bloque jamais) | ✓ |
| `video.play()` refusé | `openCamera` | — | `p.catch(()=>{})` — jamais bloquant | ✓ |
| Plein écran + rotation portrait | `requestPortraitMode` / `lockPortrait` | — | demande au geste de lancement ; `unlock` + sortie plein écran dans `closeCamera` ; fallback CSS si l'onglet refuse le verrouillage | ✓ |
| Boucle calibration (VFC/RAF) | `challenge/fun/rythme` | `calVfc/calRaf` + token | `stopCalLoop()` : cancel VFC + RAF ; appelé au back, au retry, à la fin | ✓ |
| RAF overlay dessin (challenge) | `scheduleOverlayDraw` | `pendingOverlayRaf` | cancel dans `stopCalLoop` | ✓ (A-07) |
| Boucle run (VFC/RAF) | `challenge/fun/rythme` | `session.raf/vfc`, `fun.raf/vfc`, `rythme.raf/vfc` | `stop*Loop()` : cancel ; `runRunning=false` coupe la reprogrammation ; back run → stop + stopRec | ✓ (P1.D testé) |
| Countdown `setTimeout` | 3 modes | token `*CountdownToken` + `alive()` (écran+mode+token) | Back/retry → callbacks ignorés, Run jamais lancé | ✓ (test-countdown 6/6) |
| Timers calibration (`setTimeout` réussite/échec) | 3 modes | token `calSessionToken` | callbacks périmés ignorés | ✓ (P0.B) |
| Toast timer | `toast.js showToast` | `_timer` | `clearTimeout` avant chaque nouveau toast | ✓ |
| MediaRecorder | `video.js startRec` | `recording.recorder` | `stopRec()` : stopPromise partagée, onstop unique, timeout 1,5 s, onerror, `null` si aucun chunk | ✓ (test-stoprec 6/6) |
| Pistes audio du flux recorder | `startRec(audioStream)` | `recording.recorder` | livrées au blob ; flux détruit avec le recorder | ✓ (A-04) |
| AudioContext / masterGain | `audio.js ensureCtx` | singleton module | persiste (léger) ; `stopPlayback` : source.stop+disconnect, gain disconnect ; `stopAudioCapture` | ✓ |
| AudioBufferSourceNode | `playTrack` | `playback.source` | `stopPlayback` → stop + disconnect + null ; jamais recréé par frame | ✓ (test-audio-loop) |
| GainNode playback | `playTrack` | `playback.gain` | `stopPlayback` → disconnect + null | ✓ |
| Earcon gains | `earcon` | closures | disconnect à +800 ms | ✓ |
| Chime packs | `packs.js playPackChime` | closure | `ctx.close()` à +600 ms | ✓ |
| Object URL replay | 3 modes | `lastReplayUrl` | révoquée au remplacement + au back du résultat + `src=''` | ✓ (P0 5.4) |
| Object URL partage fallback | `share.js shareFiles` | closure | anchor retirée + `URL.revokeObjectURL` à +1,5 s | ✓ |
| Focus des modales | `modal.js openModal` | dialogue actif | focus initial, boucle Tab/Shift+Tab, Escape et restauration du focus précédent | ✓ (test-modal-flows) |
| IndexedDB connexion | `storage.js openDB` | par opération | `db.close()` sur succès, erreur et abort de chaque transaction | ✓ |
| Vidéos IndexedDB | `saveVideo` | `trimVideos(5)` | les plus anciennes supprimées au-delà de 5 | ✓ (test-storage) |
| Event listeners permanents | `init*` | module concerné | listeners sur éléments statiques (jamais retirés — cohérent, l'app vit tant que la page vit) | ✓ |
| Listener temporaire swipe pack | `packs.js enableSwipeDown` | closure | `removeEventListener` à la fin du geste | ✓ |
| Boucle magic | `magic.setEnabled(true)` | `magic.raf` | `setEnabled(false)` → cancel + clear ; skip dessin si `document.hidden` | ✓ (test-magic) |
| Scheduler inférence | `pose-scheduler` | `inferenceInFlight` | `endInference` dans `finally` de `detect` | ✓ (test-pose-scheduler) |
| État de pose fraîche | `pose-state.js` | `PoseState` | expiration automatique à 400 ms + `clear()` à la fermeture caméra | ✓ (test-pose-state) |
| Worker MediaPipe | `pose-worker.js` / `pose-worker-client.js` | client Worker | `stop()` + `terminate()` à la fermeture caméra ; une seule ImageBitmap en vol | ✓ |
| Prompt installation PWA | `pwa.js` | `deferredInstallPrompt` | consommé après clic ; vidé sur `appinstalled` ; jamais automatique | ✓ (test-pwa-install) |

## Fuites restantes (connues, documentées)
1. **masterGain** : créé une fois, jamais fermé (contexte réutilisable — pas
   une fuite : c'est le bus audio de l'app).

## Politique par écran au `visibilitychange`
Le module `visibility-pause.js` suspend le traitement, l'audio, l'enregistrement
et la piste caméra pendant un passage en arrière-plan. Au retour, l'utilisateur
choisit explicitement « Reprendre » ou « Abandonner » ; le temps de pause est
retiré du chronomètre et aucune reprise automatique de caméra n'est imposée.
Si la reprise vidéo échoue, la session est interrompue automatiquement. Dans les
deux cas d'abandon, caméra, audio et enregistreur sont fermés sans créer de
session historique ni de record.

Une piste caméra terminée ou une erreur de détection ouvre aussi un dialogue
explicite. La reprise est déclenchée uniquement par le bouton utilisateur ; une
reprise impossible abandonne proprement la session sans record.
