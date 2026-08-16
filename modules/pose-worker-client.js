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
      this.onResult?.(data);
      return;
    }
    if (data.type === 'frame-error') {
      this.pending = false;
      this.onError?.(new Error(data.message || 'Erreur d’analyse vidéo'));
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
    this.closed = true;
    this.pending = false;
    try { this.worker?.postMessage({ type: 'close' }); } catch { /* worker déjà arrêté */ }
    try { this.worker?.terminate?.(); } catch { /* nettoyage best effort */ }
    this.worker = null;
  }

  stats() {
    return { pending: this.pending, droppedFrames: this.droppedFrames, token: this.token };
  }
}

export default PoseWorkerClient;
