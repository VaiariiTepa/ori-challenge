/* ============================================================
   ORI-CHALLENGE — Test P0 5.1 : stopRec idempotent
   Exécution : node tests/test-stoprec.js
   Vérifie que tous les appels simultanés partagent la même
   promesse, qu'un recorder inactif renvoie null, et que
   l'onstop n'est pas écrasé par un second appel.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* Faux MediaRecorder (simule les transitions d'état synchrones) */
class FakeRecorder {
  constructor(chunks = []) {
    this.state = 'recording';
    this.mimeType = 'video/webm';
    this.chunks = chunks;
    this.onstop = null;
    this.onerror = null;
    this.stopCalls = 0;
  }
  stop() {
    this.stopCalls++;
    if (this.state === 'inactive') return;
    this.state = 'inactive';
    // onstop est déclenché de façon async (microtask) comme le vrai MediaRecorder
    Promise.resolve().then(() => { if (this.onstop) this.onstop(); });
  }
}

/* On importe video.js avec un DOM factice minimal (document/video/Blob/URL) */
globalThis.document = { createElement: () => ({ getContext: () => null, style: {}, classList: { add(){}, remove(){} } }), querySelectorAll: () => [] };
globalThis.Blob = class { constructor(parts, opts) { this.size = parts.reduce((s, p) => s + (p.size ?? 0), 0); this.type = opts?.type || ''; } };
globalThis.URL = { createObjectURL: () => 'blob:fake', revokeObjectURL: () => {} };
Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: {} }, configurable: true });
globalThis.window = globalThis;
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 16);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
globalThis.HTMLVideoElement = function() {};
globalThis.screen = { orientation: {} };

const { stopRec, startRec } = await import('../modules/video.js');

/* Réinitialise l'état interne de recording pour chaque test */
function resetRecording(videoModule) {
  const r = videoModule.recording;
  r.on = true;
  r.recorder = null;
  r.chunks = [];
  r.lastBlob = null;
  r.lastUrl = null;
  r.canvas = null;
  r.ctx = null;
  r.captureStream = null;
  return r;
}

console.log('Test P0 5.1 — stopRec idempotent');

/* --- 1. Double Stop → même promesse, stop() appelé une fois --- */
{
  const m = await import('../modules/video.js');
  const r = resetRecording(m);
  const fake = new FakeRecorder();
  r.recorder = fake;
  r.canvas = { width: 540, height: 960 };
  const p1 = stopRec();
  const p2 = stopRec();
  assert('stopRec() × 2 → même promesse', p1 === p2);
  await p1;
  assert('recorder.stop() appelé une seule fois', fake.stopCalls === 1, `stopCalls=${fake.stopCalls}`);
  assert('recorder libéré après stop', r.recorder === null);
}

/* --- 2. Recorder inactif → résout null --- */
{
  const m = await import('../modules/video.js');
  const r = resetRecording(m);
  r.recorder = null;
  const blob = await stopRec();
  assert('stopRec sans recorder → null', blob === null);
}

/* --- 3. stopRec après stop → nouvelle promesse (null), pas l'ancienne --- */
{
  const m = await import('../modules/video.js');
  const r = resetRecording(m);
  const fake = new FakeRecorder();
  r.recorder = fake;
  r.canvas = { width: 540, height: 960 };
  const p1 = stopRec();
  await p1;                       // recorder maintenant null
  const p2 = stopRec();           // nouvel appel → nouveau path (inactif)
  const b2 = await p2;
  assert('stopRec après fin → null (nouvelle promesse)', b2 === null && p2 !== p1);
}

/* --- 4. Les chunks sont bien agrégés dans le blob final --- */
{
  const m = await import('../modules/video.js');
  const r = resetRecording(m);
  r.chunks = [{ size: 5000 }, { size: 2000 }]; // remplis par ondataavailable en réel
  const fake = new FakeRecorder();
  r.recorder = fake;
  r.canvas = { width: 540, height: 960 };
  const blob = await stopRec();
  assert('blob final non null quand chunks > 1000', blob !== null);
}

/* --- 5. Le flux captureStream est arrêté avec le recorder --- */
{
  const m = await import('../modules/video.js');
  const r = resetRecording(m);
  const track = { stopCalls: 0, stop() { this.stopCalls++; } };
  r.captureStream = { getTracks: () => [track] };
  r.chunks = [{ size: 2000 }];
  const fake = new FakeRecorder();
  r.recorder = fake;
  r.canvas = { width: 540, height: 960 };
  await stopRec();
  assert('captureStream arrêté après stop', track.stopCalls === 1, `stopCalls=${track.stopCalls}`);
  assert('captureStream libéré après stop', r.captureStream === null);
}

/* --- 6. Un container vidéo non vide reste partageable même s'il est court --- */
{
  const m = await import('../modules/video.js');
  const r = resetRecording(m);
  r.chunks = [{ size: 128 }];
  const fake = new FakeRecorder();
  r.recorder = fake;
  r.canvas = { width: 540, height: 960 };
  const blob = await stopRec();
  assert('petit blob vidéo non vide conservé', blob !== null);
}

/* --- 7. P4 : stopRec vide les chunks (le blob fusionné les porte) --- */
{
  const m = await import('../modules/video.js');
  const r = resetRecording(m);
  r.chunks = [{ size: 5000 }, { size: 2000 }];
  const fake = new FakeRecorder();
  r.recorder = fake;
  r.canvas = { width: 540, height: 960 };
  const blob = await stopRec();
  assert('blob produit', blob !== null && blob.size === 7000, `size=${blob?.size}`);
  assert('chunks vidés après stop (P4 quota RAM)', r.chunks.length === 0, `chunks=${r.chunks.length}`);
}

/* --- 8. P4 : releaseRecordingBlob libère lastBlob + chunks --- */
{
  const m = await import('../modules/video.js');
  const r = resetRecording(m);
  r.lastBlob = { size: 9999 };
  r.chunks = [{ size: 100 }];
  m.releaseRecordingBlob();
  assert('releaseRecordingBlob → lastBlob null', r.lastBlob === null);
  assert('releaseRecordingBlob → chunks vidés', r.chunks.length === 0);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
