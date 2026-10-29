/* Client Worker MediaPipe : une seule ImageBitmap en vol, pas de file infinie.
   TÂCHE 2 : timeout, abandon frame sans empilement, terminaison propre.

   Lot C (audit 2026-10-29) :
   - CAM-05 : tout message (result / frame-error) reçu après stop() est ignoré.
   - CAM-06 : un crash du Worker (onerror) est signalé comme erreur FATALE
     (`error.fatal = true`) : l'appelant bascule immédiatement sur le thread
     principal au lieu d'attendre une deuxième erreur qui ne viendra jamais.
   - CAM-09 : timeout adaptatif = max(250, 3 × p95 des latences observées),
     plafonné à 1000 ms. Après un timeout, aucune nouvelle frame n'est envoyée
     tant que le Worker n'a pas rendu la frame en retard ou que le délai
     d'expiration (une durée de timeout supplémentaire) n'est pas écoulé :
     on n'empile jamais de frames dans un Worker lent.
   - CAM-10 : `ready` attendu au plus 15 s ; stop() rejette un `ready` en
     attente. Les appelants ne restent jamais suspendus indéfiniment.
   - CAM-11 : aucune ImageBitmap n'est créée tant que la vidéo n'a pas de
     frame (readyState < 2 ou videoWidth nul). Ces rejets — et un échec
     local de createImageBitmap — ne sont PAS des erreurs Worker : ils ne
     doivent pas déclencher le disjoncteur de repli.
   - CAM-14 : l'ImageBitmap est réduite à 640 px de grand côté (ratio
     conservé) — MediaPipe redimensionne de toute façon vers 256 px ; copier
     une frame 1080p à chaque inférence ne coûtait que du temps et de la RAM.
   - SEC-01 : installNetworkGuard() neutralise les requêtes réseau hors
     origine (client de journalisation MediaPipe) ; utilisé par le Worker et
     par le repli thread principal de modes.js. */

const WORKER_READY_TIMEOUT_MS = 15000;
const FRAME_TIMEOUT_MIN_MS = 250;
const FRAME_TIMEOUT_MAX_MS = 1000;
const FRAME_TIMEOUT_P95_FACTOR = 3;
const LATENCY_SAMPLES = 30;
const LATENCY_P95 = 0.95;
const MAX_BITMAP_SIDE = 640;
const HAVE_CURRENT_DATA = 2; // HTMLMediaElement.readyState : une frame est décodée
const TIMED_OUT_TOKENS_MAX = 32;
const TIMED_OUT_TOKENS_KEEP = 16;

const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

/** Dimensions d'ImageBitmap bornées à `maxSide` px de grand côté (null = taille native). */
function bitmapSize(width, height, maxSide = MAX_BITMAP_SIDE) {
  if (!(width > 0) || !(height > 0)) return null;
  const longSide = Math.max(width, height);
  if (longSide <= maxSide) return null;
  const scale = maxSide / longSide;
  return {
    resizeWidth: Math.max(1, Math.round(width * scale)),
    resizeHeight: Math.max(1, Math.round(height * scale))
  };
}

export class PoseWorkerClient {
  constructor({
    wasmUrl, modelUrl, onResult, onError, onReady, onTimeout,
    readyTimeoutMs = WORKER_READY_TIMEOUT_MS,
    frameTimeoutMinMs = FRAME_TIMEOUT_MIN_MS,
    frameTimeoutMaxMs = FRAME_TIMEOUT_MAX_MS
  } = {}) {
    this.wasmUrl = wasmUrl;
    this.modelUrl = modelUrl;
    this.onResult = onResult;
    this.onError = onError;
    this.onReady = onReady;
    // P0-1 : notifié quand le worker ne répond pas dans le délai. Sans ce
    // rappel, l'appelant ne peut pas libérer le verrou d'inférence et
    // l'analyse reste figée pour toute la session.
    this.onTimeout = onTimeout;
    this.readyTimeoutMs = readyTimeoutMs;
    this.frameTimeoutMinMs = frameTimeoutMinMs;
    this.frameTimeoutMaxMs = frameTimeoutMaxMs;
    this.worker = null;
    this.pending = false;
    this.token = 0;
    this.droppedFrames = 0;
    this.localRejects = 0;
    this.sentAt = 0;
    this.closed = false;
    this._readyPromise = null;
    this._readyResolve = null;
    this._readyReject = null;
    this._readyTimer = null;
    // TÂCHE 2 : timeout et génération de session
    this._currentToken = 0;
    this._timeoutId = null;
    // P0-1 : tokens ayant dépassé le délai → instant d'envoi. Leur résultat
    // tardif est ignoré (le verrou d'inférence a déjà été libéré par
    // onTimeout) mais sa latence alimente le timeout adaptatif (CAM-09).
    this._timedOutTokens = new Map();
    // CAM-09 : frame expirée que le Worker traite encore.
    this._busyToken = null;
    this._busyUntil = 0;
    this._latencies = [];
    this._resizeUnsupported = false;
    // P0-01/P0-02 : dernier token en erreur (frame-error synchrone, pas de
    // timeout). Transmis à onError pour permettre au scheduler de se déverrouiller.
    this._lastErrorToken = null;
  }

  start() {
    if (this._readyPromise) return this._readyPromise;
    if (this.worker) return Promise.resolve();
    if (typeof Worker !== 'function' || typeof createImageBitmap !== 'function') {
      return Promise.reject(new Error('Worker vidéo non supporté'));
    }
    this.closed = false;
    this._readyPromise = new Promise((resolve, reject) => {
      this._readyResolve = resolve;
      this._readyReject = reject;
      // CAM-10 : jamais d'attente infinie du message `ready`.
      this._readyTimer = setTimeout(() => {
        this._readyTimer = null;
        this._fail(new Error('Le Worker MediaPipe n’a pas démarré à temps.'));
      }, this.readyTimeoutMs);
      try {
        this.worker = new Worker(new URL('./pose-worker.js', import.meta.url), { type: 'module' });
        this.worker.onmessage = (event) => this._message(event.data || {});
        this.worker.onerror = (event) => this._fail(new Error(event?.message || 'Worker vidéo indisponible'));
        this.worker.postMessage({ type: 'init', wasmUrl: this.wasmUrl, modelUrl: this.modelUrl });
      } catch (error) {
        this._fail(error);
      }
    });
    // Le rejet est consommé par l'appelant de start() ; on évite seulement
    // qu'une promesse mémorisée non attendue produise un rejet non géré.
    this._readyPromise.catch(() => {});
    return this._readyPromise;
  }

  _clearReadyTimer() {
    if (this._readyTimer !== null) {
      clearTimeout(this._readyTimer);
      this._readyTimer = null;
    }
  }

  _message(data) {
    // CAM-05 : après stop(), seul l'ACK de fermeture est encore utile.
    if (this.closed) {
      if (data.type === 'closed') this._finishStop();
      return;
    }
    if (data.type === 'ready') {
      this._clearReadyTimer();
      this._readyResolve?.();
      this._readyResolve = this._readyReject = null;
      this.onReady?.();
      return;
    }
    if (data.type === 'error') {
      this._fail(new Error(data.message || 'Worker MediaPipe indisponible'));
      return;
    }
    // TÂCHE 2 : ignorer les résultats d'une session précédente
    // P0-03 : tester la sentinelle _timedOutTokens AVANT le check token !== current.
    // Un token expiré reste dans la table même s'il n'est plus current ; l'ordre
    // inverse laisserait passer ce résultat tardif comme "périmé" sans nettoyer
    // la table, et masquerait le double endInference.
    if (data.type === 'result') {
      // P0-1 : résultat arrivé APRÈS le timeout. Le scheduler a déjà été
      // libéré par onTimeout ; rejouer ce résultat appellerait endInference
      // une deuxième fois et injecterait une pose périmée.
      if (this._timedOutTokens.has(data.token)) {
        this._recordLatency(now() - this._timedOutTokens.get(data.token));
        this._timedOutTokens.delete(data.token);
        // CAM-09 : le Worker a rendu la frame en retard → il est libre.
        if (this._busyToken === data.token) this._busyToken = null;
        return;
      }
      if (data.token !== this._currentToken) {
        // Résultat périmé — l'abandonner silencieusement
        return;
      }
      this.pending = false;
      this._clearTimeout();
      this._recordLatency(now() - this.sentAt);
      this.onResult?.({ ...data, sentAt: this.sentAt });
      return;
    }
    if (data.type === 'frame-error') {
      if (this._timedOutTokens.has(data.token)) {
        // Erreur d'une frame déjà expirée : le Worker est libre, rien d'autre à faire.
        this._timedOutTokens.delete(data.token);
        if (this._busyToken === data.token) this._busyToken = null;
        return;
      }
      this.pending = false;
      this._clearTimeout();
      // P0-01/P0-02 : frame-error synchrone (OOM WASM / bitmap détachée) ne
      // déclenche pas le timeout → le scheduler resterait verrouillé
      // (inferenceInFlight=true) à vie. On mémorise le token et on le
      // transmet à onError pour que l'appelant puisse libérer endInference
      // avant tout fallback.
      this._lastErrorToken = data.token ?? this._currentToken ?? null;
      const err = new Error(data.message || 'Erreur d\'analyse vidéo');
      // Attache le token à l'erreur pour diagnostic, sans casser l'API existante
      try { err.token = this._lastErrorToken; } catch { /* non critique */ }
      this.onError?.(err, this._lastErrorToken);
      return;
    }
    if (data.type === 'closed') {
      this._finishStop();
    }
  }

  _fail(error) {
    if (this.closed) return; // déjà arrêté : plus personne à prévenir
    this._clearReadyTimer();
    // CAM-06 : le Worker est perdu (crash, init ratée, ready expiré).
    try { error.fatal = true; } catch { /* objet d'erreur gelé */ }
    const reject = this._readyReject;
    this._readyResolve = this._readyReject = null;
    reject?.(error);
    this.onError?.(error);
    this.stop();
  }

  /** CAM-09 : enregistre une latence aller-retour (envoi → réponse). */
  _recordLatency(ms) {
    if (!Number.isFinite(ms) || ms < 0) return;
    this._latencies.push(ms);
    if (this._latencies.length > LATENCY_SAMPLES) this._latencies.shift();
  }

  /** CAM-09 : délai de réponse accordé au Worker pour la prochaine frame. */
  currentTimeoutMs() {
    if (!this._latencies.length) return this.frameTimeoutMinMs;
    const sorted = [...this._latencies].sort((a, b) => a - b);
    const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(LATENCY_P95 * sorted.length) - 1)];
    return Math.min(this.frameTimeoutMaxMs, Math.max(this.frameTimeoutMinMs, FRAME_TIMEOUT_P95_FACTOR * p95));
  }

  /** CAM-14 : ImageBitmap réduite (repli taille native si options non supportées). */
  async _createBitmap(video) {
    const size = this._resizeUnsupported ? null : bitmapSize(video.videoWidth, video.videoHeight);
    if (!size) return createImageBitmap(video);
    try {
      return await createImageBitmap(video, size);
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      this._resizeUnsupported = true; // navigateur sans resizeWidth/resizeHeight
      return createImageBitmap(video);
    }
  }

  /**
   * Envoie une frame au worker pour inférence.
   * @returns {Promise<boolean>} true si la frame a été envoyée, false sinon (worker fermé, busy, ou bitmap invalide).
   * Note : async → retourne toujours une Promise (truthy) même pour `false`. L'appelant doit donc tester
   * `result.then(sent => { if (!sent) scheduler.endInference(...) })` et ne jamais faire `if (!request(...))`.
   * @P1 : documentation explicite du type de retour pour éviter le piège `Promise<false>` truthy.
   */
  async request(video, timestamp) {
    if (!this.worker || this.closed) return false;
    if (this.pending) {
      this.droppedFrames++;
      return false;
    }
    // CAM-09 : le Worker traite encore une frame expirée → ne rien empiler.
    if (this._busyToken !== null) {
      if (now() < this._busyUntil) {
        this.droppedFrames++;
        return false;
      }
      this._busyToken = null; // expiration : on considère la frame perdue
    }
    // CAM-11 : pas de frame décodée → pas d'ImageBitmap (rejet local).
    if (!video || !(video.readyState >= HAVE_CURRENT_DATA) || !(video.videoWidth > 0) || !(video.videoHeight > 0)) {
      this.localRejects++;
      return false;
    }
    this.pending = true;
    this.sentAt = now();
    this._currentToken = ++this.token;
    const token = this._currentToken;
    let bitmap;
    try {
      bitmap = await this._createBitmap(video);
    } catch {
      // CAM-11 : échec local (frame indisponible) — pas une erreur Worker.
      this.pending = false;
      this.localRejects++;
      return false;
    }
    if (!this.worker || this.closed) {
      bitmap?.close?.();
      this.pending = false;
      return false;
    }
    // Timeout adaptatif — si le worker ne répond pas, abandonner la frame.
    // P0-1 : on prévient l'appelant. Il DOIT libérer le verrou d'inférence
    // du scheduler, sinon aucune frame ne repart jamais (le résultat
    // n'arrivant pas, onResult n'est jamais appelé).
    const timeoutMs = this.currentTimeoutMs();
    const sentAt = this.sentAt;
    this._timeoutId = setTimeout(() => {
      this.pending = false;
      this.droppedFrames++;
      this._timeoutId = null;
      this._timedOutTokens.set(token, sentAt);
      if (this._timedOutTokens.size > TIMED_OUT_TOKENS_MAX) {
        // Borné : un token n'est consulté qu'une fois, on garde la table petite.
        this._timedOutTokens = new Map([...this._timedOutTokens].slice(-TIMED_OUT_TOKENS_KEEP));
      }
      this._busyToken = token;
      this._busyUntil = now() + timeoutMs;
      try { this.onTimeout?.(token); } catch { /* rappel facultatif */ }
    }, timeoutMs);
    try {
      this.worker.postMessage(
        { type: 'frame', token, timestamp, bitmap },
        [bitmap]
      );
      return true;
    } catch (error) {
      this.pending = false;
      this._clearTimeout();
      bitmap?.close?.();
      this.onError?.(error);
      return false;
    }
  }

  _clearTimeout() {
    if (this._timeoutId !== null) {
      clearTimeout(this._timeoutId);
      this._timeoutId = null;
    }
  }

  stop() {
    if (this.closed && !this.worker) return;
    this.closed = true;
    this.pending = false;
    this._clearTimeout();
    this._clearReadyTimer();
    // CAM-10 : un démarrage en attente ne doit jamais rester suspendu.
    const reject = this._readyReject;
    this._readyResolve = this._readyReject = null;
    reject?.(new Error('Worker MediaPipe arrêté avant d’être prêt.'));
    const worker = this.worker;
    this.worker = null;
    if (!worker) return;
    try {
      worker.postMessage({ type: 'close' });
    } catch { /* worker déjà arrêté */ }
    this._stopTimer = setTimeout(() => this._terminateWorker(worker), 500);
    this._closedWorkerRef = worker;
  }

  _finishStop() {
    if (this._stopTimer) { clearTimeout(this._stopTimer); this._stopTimer = null; }
    const worker = this._closedWorkerRef;
    this._closedWorkerRef = null;
    if (worker) this._terminateWorker(worker);
  }

  _terminateWorker(worker) {
    if (this._stopTimer) { clearTimeout(this._stopTimer); this._stopTimer = null; }
    this._closedWorkerRef = null;
    try { worker?.terminate?.(); } catch { /* nettoyage best effort */ }
  }

  stats() {
    return {
      pending: this.pending,
      droppedFrames: this.droppedFrames,
      localRejects: this.localRejects,
      token: this.token,
      timeoutMs: this.currentTimeoutMs()
    };
  }
}

/* ---------- SEC-01 : garde réseau ----------
   MediaPipe tasks-vision 1.0.1 embarque un client de journalisation qui
   poste des statistiques d'usage vers https://odml.pa.googleapis.com/v1/log
   (classe interne du bundle : `fetch(t.url, { method: 'POST', … })`, flush
   toutes les 60 s). Le transport réel est `fetch`, résolu sur l'objet global
   au moment de l'appel : envelopper `scope.fetch` avant que MediaPipe ne
   s'exécute suffit à le couvrir. XMLHttpRequest et sendBeacon sont gardés
   par précaution (transports alternatifs d'éventuelles versions futures).
   Refus silencieux : la promesse est rejetée comme une erreur réseau, que
   le client MediaPipe intercepte (il désactive alors sa journalisation).
   Seules l'origine de l'application et les schémas locaux (blob:, data:)
   restent autorisés. */

const LOCAL_SCHEMES = new Set(['blob:', 'data:']);
const BLOCKED_MESSAGE = 'Requête réseau hors origine bloquée (ORI-CHALLENGE, aucune donnée ne quitte l’appareil).';

function requestUrl(input) {
  if (input && typeof input === 'object' && 'url' in input) return input.url;
  return input;
}

/**
 * Installe la garde réseau sur `scope` (self dans le Worker, globalThis sur
 * le thread principal). Idempotent. Renvoie true si la garde est active.
 */
export function installNetworkGuard(scope = globalThis) {
  if (!scope) return false;
  if (scope.__oriNetworkGuard) return true;
  const base = scope.location?.href;
  const origin = scope.location?.origin;
  if (!base || !origin || origin === 'null') return false;

  const isAllowed = (input) => {
    try {
      const url = new URL(String(requestUrl(input)), base);
      return url.origin === origin || LOCAL_SCHEMES.has(url.protocol);
    } catch {
      return false; // URL illisible : refusée
    }
  };

  if (typeof scope.fetch === 'function') {
    const originalFetch = scope.fetch;
    scope.fetch = function guardedFetch(input, init) {
      if (!isAllowed(input)) return Promise.reject(new TypeError(BLOCKED_MESSAGE));
      return originalFetch.call(scope, input, init);
    };
  }

  const Xhr = scope.XMLHttpRequest;
  if (typeof Xhr === 'function' && Xhr.prototype) {
    const originalOpen = Xhr.prototype.open;
    const originalSend = Xhr.prototype.send;
    Xhr.prototype.open = function guardedOpen(method, url, ...rest) {
      this.__oriBlocked = !isAllowed(url);
      return originalOpen.call(this, method, url, ...rest);
    };
    Xhr.prototype.send = function guardedSend(...args) {
      if (!this.__oriBlocked) return originalSend.apply(this, args);
      // Aucun octet ne part : on signale un échec réseau ordinaire.
      setTimeout(() => {
        try { this.dispatchEvent?.(new Event('error')); } catch { /* Event indisponible */ }
        try { this.dispatchEvent?.(new Event('loadend')); } catch { /* idem */ }
      }, 0);
      return undefined;
    };
  }

  const nav = scope.navigator;
  if (nav && typeof nav.sendBeacon === 'function') {
    const originalBeacon = nav.sendBeacon;
    try {
      nav.sendBeacon = function guardedBeacon(url, data) {
        if (!isAllowed(url)) return false;
        return originalBeacon.call(nav, url, data);
      };
    } catch { /* navigator non modifiable : couvert par la CSP connect-src */ }
  }

  try {
    Object.defineProperty(scope, '__oriNetworkGuard', { value: true, configurable: false });
  } catch {
    scope.__oriNetworkGuard = true;
  }
  return true;
}

export default PoseWorkerClient;
