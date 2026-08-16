/* Client Worker MediaPipe : une seule ImageBitmap en vol, pas de file infinie. */

export class PoseWorkerClient {
  constructor({ wasmUrl, modelUrl, onResult, onError, onReady } = {}) {
    this.wasmUrl = wasmUrl;
    this.modelUrl = modelUrl;
    this.onResult = onResult;
    this.onError = onError;
    this.onReady = onReady;
    this.worker = null;
    this.pending = false;
    this.token = 0;
    this.droppedFrames = 0;
    this.sentAt = 0; // horloge d'envoi (durée aller-retour pour les métriques)
    this.closed = false;
    this._readyResolve = null;
    this._readyReject = null;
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
    if (data.type === 'result') {
      this.pending = false;
      // sentAt : horloge d'envoi — le consommateur (scheduler) mesure la durée
      // aller-retour worker comme coût d'inférence (métriques p50/p95).
      this.onResult?.({ ...data, sentAt: this.sentAt });
      return;
    }
    if (data.type === 'frame-error') {
      this.pending = false;
      this.onError?.(new Error(data.message || 'Erreur d’analyse vidéo'));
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
    try {
      const bitmap = await createImageBitmap(video);
      if (!this.worker || this.closed) {
        bitmap.close?.();
        this.pending = false;
        return false;
      }
      this.worker.postMessage({ type: 'frame', token: ++this.token, timestamp, bitmap }, [bitmap]);
      return true;
    } catch (error) {
      this.pending = false;
      this.onError?.(error);
      return false;
    }
  }

  stop() {
    if (this.closed && !this.worker) return;
    this.closed = true;
    this.pending = false;
    const worker = this.worker;
    this.worker = null;
    if (!worker) return;
    try {
      worker.postMessage({ type: 'close' });
    } catch { /* worker déjà arrêté */ }
    // Attend l'ACK 'closed' pour que le worker ait le temps d'appeler
    // landmarker.close() (libération WASM/GPU) AVANT terminate(). Filet de
    // sécurité : on termine quoi qu'il arrive après 500 ms, pour ne jamais
    // laisser un worker zombie si le message 'closed' se perd.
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
