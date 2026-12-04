import assert from 'node:assert/strict';
import { moduleContext } from './helpers/module-vm.js';
import { createDOM } from './helpers/mini-dom.js';
import { formatScore, scoreUnit, formatSessionDuration } from '../modules/vs-challenge.js';

let passed = 0;
const check = async (label, fn) => { await fn(); passed++; console.log(`  ✓ ${label}`); };

function harness({ confirm = true, sessionError = null, videoError = null } = {}) {
  const { document, add } = createDOM(); globalThis.document = document;
  const wrap = add('history-list');
  const row = add('', 'div', wrap); row.className = 'history-item swiping-out';
  row.dataset.id = 'session-1'; row.style.transform = 'translateX(-72px)';
  const remove = add('detail-delete', 'button');
  const video = add('detail-video-el', 'video'); video.src = 'blob:replay';
  const calls = { session: [], video: [], order: [], back: 0, pause: 0, revoke: [], confirm: [], toasts: [] };
  video.pause = () => { calls.pause++; };
  const session = { id: 'session-1', mode: 'challenge', duration: 15000, score: 20, date: '2026-12-03T20:00:00Z' };
  const rows = [session];
  const api = moduleContext(new URL('../modules/history.js', import.meta.url), {
    document, URL: { revokeObjectURL: (url) => calls.revoke.push(url) },
    MODE_LABELS: { challenge: 'Ori Challenge' }, formatScore, scoreUnit, formatSessionDuration,
    confirmDialog: async (options) => { calls.confirm.push(options); return confirm; },
    showToast: (message) => calls.toasts.push(message),
    deleteSession: async (id) => { calls.session.push(id); calls.order.push('session'); if (sessionError) throw sessionError; rows.length = 0; return { ok: true }; },
    deleteVideo: async (id) => { calls.video.push(id); calls.order.push('video'); if (videoError) throw videoError; },
    listVideos: async () => videoError ? [{ id: session.id }] : [],
    sessionsByMode: () => rows,
    router: { back: () => { calls.back++; }, onBack() {} }
  }, ['onDelete', 'initHistory',
    'seed: (session) => { detailSession = session; currentVideos = [{ id: session.id }]; detailVideoUrl = "blob:replay"; }',
    'detail: () => detailSession']);
  api.seed(session); api.initHistory();
  return { api, row, rows, calls, session, detailDelete: () => remove.listeners.click[0]() };
}

await check('échec session depuis liste : message exact, ligne restaurée, replay intact', async () => {
  const message = 'Suppression non enregistrée : stockage indisponible.';
  const h = harness({ sessionError: new Error(message) });
  await h.api.onDelete(h.session);
  assert.deepEqual(h.calls.session, ['session-1']); assert.deepEqual(h.calls.video, []);
  assert.deepEqual(h.calls.toasts, [message]); assert.equal(h.calls.back, 0);
  assert.equal(h.row.classList.contains('swiping-out'), false); assert.equal(h.row.style.transform, '');
  assert.equal(h.rows.length, 1);
});
await check('échec session depuis détail : aucun rejet ni navigation, vidéo conservée', async () => {
  const message = 'Suppression non enregistrée : stockage indisponible.';
  const h = harness({ sessionError: new Error(message) });
  await h.detailDelete();
  assert.deepEqual(h.calls.toasts, [message]); assert.deepEqual(h.calls.video, []);
  assert.equal(h.calls.back, 0); assert.equal(h.calls.pause, 0); assert.deepEqual(h.calls.revoke, []);
  assert.equal(h.api.detail().id, 'session-1');
});
await check('échec vidéo depuis liste : détail supprimé et résultat partiel annoncé', async () => {
  const h = harness({ videoError: new Error('IndexedDB unavailable') });
  await h.api.onDelete(h.session);
  assert.deepEqual(h.calls.session, ['session-1']); assert.deepEqual(h.calls.video, ['session-1']);
  assert.equal(h.rows.length, 0);
  assert.match(h.calls.toasts[0], /Détail de session supprimé, mais le replay n’a pas pu être effacé/);
  assert.match(h.calls.toasts[0], /cumuls et records sont conservés/);
});
await check('échec vidéo depuis détail : retour historique et annonce de la suppression partielle', async () => {
  const h = harness({ videoError: new Error('IndexedDB unavailable') });
  await h.detailDelete();
  assert.equal(h.calls.back, 1); assert.equal(h.calls.pause, 1); assert.deepEqual(h.calls.revoke, ['blob:replay']);
  assert.equal(h.api.detail(), null);
  assert.match(h.calls.toasts[0], /replay n’a pas pu être effacé/);
});
await check('suppression réussie : session avant replay et conservation des cumuls explicitée', async () => {
  const h = harness();
  await h.detailDelete();
  assert.deepEqual(h.calls.session, ['session-1']); assert.deepEqual(h.calls.video, ['session-1']);
  assert.deepEqual(h.calls.order, ['session', 'video']);
  assert.equal(h.calls.back, 1);
  assert.match(h.calls.confirm[0].text, /cumuls, XP et records sont conservés/);
  assert.equal(h.calls.toasts[0], 'Détail de session supprimé. Tes cumuls et records sont conservés.');
});
await check('annulation depuis liste et détail : aucune mutation, ligne rétablie', async () => {
  for (const fromDetail of [false, true]) {
    const h = harness({ confirm: false });
    await (fromDetail ? h.detailDelete() : h.api.onDelete(h.session));
    assert.deepEqual(h.calls.session, []); assert.deepEqual(h.calls.video, []); assert.deepEqual(h.calls.toasts, []);
    assert.equal(h.calls.back, 0); assert.equal(h.calls.pause, 0);
    if (!fromDetail) assert.equal(h.row.classList.contains('swiping-out'), false);
  }
});
console.log(`\nRÉSULTAT : ${passed} OK, 0 FAIL`);
