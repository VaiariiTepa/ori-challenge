/* SW-02 : l'interface annonce le modèle réellement présent dans les caches. */
import strictAssert from 'node:assert/strict';
let passed = 0;
const assert = new Proxy(strictAssert, {
  apply(target, self, args) { Reflect.apply(target, self, args); passed++; },
  get(target, key) { return (...args) => { target[key](...args); passed++; }; }
});

const element = { textContent: '', dataset: {} };
globalThis.document = { querySelector: () => element };
globalThis.location = { protocol: 'https:' };
const pending = [];
const serviceWorker = { controller: { postMessage: (message, ports) => {
  assert.equal(message.type, 'GET_OFFLINE_STATUS');
  pending.push(ports[0]);
} } };
Object.defineProperty(globalThis, 'navigator', { value: { serviceWorker }, configurable: true });
const { refreshOfflineStatus } = await import('../modules/pwa.js');
const reply = (status) => pending.shift().postMessage({ type: 'OFFLINE_STATUS', ...status });

let result = refreshOfflineStatus('full');
reply({ shellReady: true, fullReady: false, missingCount: 0 });
await result;
assert.equal(element.dataset.ready, 'false');
assert.match(element.textContent, /Précis indisponible hors ligne/);
result = refreshOfflineStatus('lite');
reply({ shellReady: true, fullReady: false, missingCount: 0 });
await result;
assert.equal(element.dataset.ready, 'true');
assert.match(element.textContent, /Équilibré.*prêtes hors ligne/);
result = refreshOfflineStatus('full');
reply({ shellReady: true, fullReady: true, missingCount: 0 });
await result; assert.equal(element.dataset.ready, 'true');
result = refreshOfflineStatus();
reply({ shellReady: false, fullReady: true, missingCount: 1 });
await result;
assert.equal(element.dataset.ready, 'false');
assert.match(element.textContent, /1 fichier/);

const older = refreshOfflineStatus('lite');
const newer = refreshOfflineStatus('full');
reply({ shellReady: true, fullReady: false, missingCount: 0 });
reply({ shellReady: true, fullReady: false, missingCount: 0 });
await Promise.all([older, newer]);
assert.equal(element.dataset.ready, 'false');
assert.match(element.textContent, /Précis indisponible/);

serviceWorker.controller = null;
await refreshOfflineStatus();
assert.equal(element.dataset.ready, 'false');
assert.match(element.textContent, /en cours/);
console.log(`RÉSULTAT : ${passed} OK, 0 FAIL`);
