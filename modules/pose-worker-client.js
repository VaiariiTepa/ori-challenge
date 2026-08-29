/* Client Worker MediaPipe : une seule ImageBitmap en vol, pas de file infinie.
   TÂCHE 2 : timeout 250ms, abandon frame sans empilement, terminaison propre. */

export class PoseWorkerClient {
  constructor({ wasmUrl, modelUrl, onResult, onError, onReady, onTimeout } = {}) {
    this.wasmUrl = wasmUrl;
    this.modelUrl = modelUrl;
    this.onResult = onResult;
    this.onError = onError;
    this.onReady = onReady;
    // P0-1 : notifié quand le worker ne répond pas dans le délai. Sans ce
    // rappel, l'appelant ne peut pas libérer le verrou d'inférence et
    // l'analyse reste figée pour toute la session.
    this.onTimeout = onTimeout;
    this.worker = null;
    this.pending = false;
    this.token = 0;
    this.droppedFrames = 0;
    this.sentAt = 0;
    this.closed = false;
    this._readyResolve = null;
    this._readyReject = null;
    // TÂCHE 2 : timeout et génération de session
    this._currentToken = 0;
    this._timeoutId = null;
    this._sessionGen = 0;
    // P0-1 : tokens ayant dépassé le délai. Leur résultat tardif doit être
    // ignoré (le verrou d'inférence a déjà été libéré par onTimeout).
    this._timedOutTokens = new Set();
  }

  start() {
    if (this.worker) return Promise.resolve();
    if (typeof Worker !== 'function' || typeof createImageBitmap !== 'function') {
      return Promise.reject(new Error('Worker vidéo non supporté'));
    }
    this.closed = false;
    return new Promise((resolve, reject) => {
      this._readyResolve = resolve;
      this._readyReject = reject;
      try {
        this.worker = new Worker(new URL('./pose-worker.js', import.meta.url), { type: 'module' });
        this.worker.onmessage = (event) => this._message(event.data || {});
        this.worker.onerror = (event) => this._fail(new Error(event.message || 'Worker vidéo indisponible'));
        this.worker.postMessage({ type: 'init', wasmUrl: this.wasmUrl, modelUrl: this.modelUrl });
      } catch (error) {
        this._fail(error);
      }
    });
  }

  _message(data) {
    if (data.type === 'ready') {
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
    if (data.type === 'result') {
      if (data.token !== this._currentToken) {
        // Résultat périmé — l'abandonner silencieusement
        return;
      }
      // P0-1 : résultat arrivé APRÈS le timeout. Le scheduler a déjà été
      // libéré par onTimeout ; rejouer ce résultat appellerait endInference
      // une deuxième fois et injecterait une pose périmée (> 250 ms).
      if (this._timedOutTokens?.has(data.token)) {
        this._timedOutTokens.delete(data.token);
        return;
      }
      this.pending = false;
      this._clearTimeout();
      this.onResult?.({ ...data, sentAt: this.sentAt });
      return;
    }
    if (data.type === 'frame-error') {
      this.pending = false;
      this._clearTimeout();
      this.onError?.(new Error(data.message || 'Erreur d\'analyse vidéo'));
      return;
    }
    if (data.type === 'closed') {
      this._finishStop();
      return;
    }
  }

  _fail(error) {
    this._readyReject?.(error);
    this._readyResolve = this._readyReject = null;
    this.onError?.(error);
    this.stop();
  }

  async request(video, timestamp) {
    if (!this.worker || this.closed) return false;
    if (this.pending) {
      this.droppedFrames++;
      return false;
    }
    this.pending = true;
    this.sentAt = performance && performance.now ? performance.now() : Date.now();
    this._currentToken = ++this.token;
    try {
      const bitmap = await createImageBitmap(video);
      if (!this.worker || this.closed) {
        bitmap.close?.();
        this.pending = false;
        return false;
      }
      // TÂCHE 2 : timeout 250 ms — si le worker ne répond pas, abandonner.
      // P0-1 : on prévient l'appelant. Il DOIT libérer le verrou d'inférence
      // du scheduler, sinon aucune frame ne repart jamais (le résultat
      // n'arrivant pas, onResult n'est jamais appelé).
      const token = this._currentToken;
      this._timeoutId = setTimeout(() => {
        this.pending = false;
        this.droppedFrames++;
        this._timeoutId = null;
        this._timedOutTokens.add(token);
        if (this._timedOutTokens.size > 32) {
          // Borné : un token n'est consulté qu'une fois, on garde le tas petit.
          this._timedOutTokens = new Set([...this._timedOutTokens].slice(-16));
        }
        try { this.onTimeout?.(token); } catch { /* rappel facultatif */ }
      }, 250);
      this.worker.postMessage(
        { type: 'frame', token: this._currentToken, timestamp, bitmap },
        [bitmap]
      );
      return true;
    } catch (error) {
      this.pending = false;
      this._clearTimeout();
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
    return { pending: this.pending, droppedFrames: this.droppedFrames, token: this.token };
  }
}

export default PoseWorkerClient;