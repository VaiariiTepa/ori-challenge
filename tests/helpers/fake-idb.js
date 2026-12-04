/**
 * Faux IndexedDB transactionnel : requêtes en microtâches, transaction
 * terminée (complete) quand plus aucune requête n'est en attente — y compris
 * en lecture seule, comme le vrai IndexedDB. Échec d'une requête → abort.
 */
export function makeIDB({ failOpen = false, failClear = false, failPut = false } = {}) {
  const storeVideos = new Map();
  const storeHistory = new Map();
  const stores = { videos: storeVideos, history: storeHistory, state: new Map() };
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const makeTx = (names) => {
    const list = Array.isArray(names) ? names : [names];
    const snap = new Map(list.map((n) => [n, new Map(stores[n])]));
    const tx = { error: null, oncomplete: null, onerror: null, onabort: null, done: false };
    let timer = null;
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => { if (tx.done) return; tx.done = true; tx.oncomplete && tx.oncomplete(); }, 0); };
    tx.abort = () => {
      if (tx.done) return;
      tx.done = true; clearTimeout(timer);
      for (const [n, s] of snap) { stores[n].clear(); for (const [k, v] of s) stores[n].set(k, v); }
      tx.error = tx.error || new Error('aborted');
      queueMicrotask(() => tx.onabort && tx.onabort());
    };
    const req = (fn) => {
      const r = { result: undefined, error: null, onsuccess: null, onerror: null };
      arm();
      queueMicrotask(() => {
        if (tx.done) return;
        try { r.result = fn(); r.onsuccess && r.onsuccess({ target: r }); }
        catch (e) { r.error = e; tx.error = e; r.onerror && r.onerror({ target: r }); tx.onerror && tx.onerror(); tx.abort(); }
        arm();
      });
      return r;
    };
    arm();
    tx.objectStore = (name) => {
      const data = stores[name];
      return {
        put: (rec) => req(() => { if (failPut) throw new Error('put failed'); data.set(String(rec.id), rec); return rec.id; }),
        delete: (id) => req(() => { data.delete(String(id)); }),
        clear: () => req(() => { if (failClear && name === 'videos') throw new Error('QuotaExceededError simulé'); data.clear(); }),
        index: () => ({ getAllKeys: () => req(() => [...data.entries()].sort((a, b) => cmp(a[1].date, b[1].date)).map((e) => e[0])) }),
        get: (id) => req(() => data.get(String(id))),
        getAllKeys: () => req(() => [...data.keys()]),
        getAll: () => req(() => [...data.values()]),
        count: () => req(() => data.size),
        openCursor: () => {
          const entries = [...data.entries()];
          let i = 0;
          const r = { result: null, error: null, onsuccess: null, onerror: null };
          const step = () => {
            arm();
            queueMicrotask(() => {
              if (tx.done) return;
              if (i < entries.length) { const [key, value] = entries[i++]; r.result = { key, value, continue: step }; }
              else r.result = null;
              r.onsuccess && r.onsuccess({ target: r });
              arm();
            });
          };
          step();
          return r;
        }
      };
    };
    return tx;
  };
  const db = {
    objectStoreNames: {
      contains: (name) => name === 'videos' || name === 'history' || name === 'state'
    },
    close: () => {},
    transaction: (name) => makeTx(name)
  };
  globalThis.indexedDB = {
    open: () => {
      const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, transaction: null };
      Promise.resolve().then(() => {
        if (failOpen) {
          req.error = new Error('open failed');
          if (req.onerror) req.onerror();
        } else {
          req.result = db;
          req.transaction = makeTx(['history', 'videos']);
          if (req.onupgradeneeded) req.onupgradeneeded({ oldVersion: 1 });
          if (req.onsuccess) req.onsuccess();
        }
      });
      return req;
    }
  };
  return { db, storeVideos, storeHistory };
}

