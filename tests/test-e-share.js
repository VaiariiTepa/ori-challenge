/* ============================================================
   ORI-CHALLENGE — Lot E : partage (share.js)
   Exécution : node tests/test-e-share.js
   DAT-05 : pas de bascule en téléchargement sur simple délai ;
            repli seulement si share() rejette (hors AbortError) ou
            est absent ; retour {ok, method:'share'|'download'|'clipboard', reason}.
   DAT-15 : toBlob null → erreur gérée.
   DAT-17 : nom de fichier daté en jour Tahiti.
   AUD-18 / UI-22 : pas de grade arcade, palette Moana & Nacre,
            letterSpacing réinitialisé, roundRect avec repli.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Canvas espion ---------- */
let ctxOpts = { roundRect: true };
let blobMode = 'ok';
let log = null;
function makeCtx() {
  log = { texts: [], styles: [], spacing: [] };
  const grad = () => ({ addColorStop: (_o, c) => log.styles.push(String(c).toUpperCase()) });
  const noop = () => {};
  const target = {
    letterSpacing: '0px',
    fillText(t) { log.texts.push({ text: String(t), letterSpacing: this.letterSpacing }); },
    measureText: (t) => ({ width: String(t).length * 10 }),
    createLinearGradient: grad, createRadialGradient: grad,
    fillRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, quadraticCurveTo: noop,
    arcTo: noop, arc: noop, rect: noop, closePath: noop, fill: noop, stroke: noop,
    save: noop, restore: noop, translate: noop, rotate: noop, setTransform: noop
  };
  if (ctxOpts.roundRect) target.roundRect = noop;
  return new Proxy(target, {
    set(o, k, v) {
      if (k === 'fillStyle' || k === 'strokeStyle' || k === 'shadowColor') log.styles.push(String(v).toUpperCase());
      if (k === 'letterSpacing') log.spacing.push(v);
      o[k] = v;
      return true;
    }
  });
}

const downloads = [];
globalThis.document = {
  createElement: (tag) => {
    if (tag === 'canvas') {
      return {
        width: 0, height: 0, style: {},
        getContext: () => makeCtx(),
        toBlob: (cb, type) => setTimeout(() => cb(blobMode === 'null' ? null : new Blob(['png'], { type })), 0)
      };
    }
    if (tag === 'a') return { href: '', download: '', click() { downloads.push(this.download); }, remove() {} };
    return { getContext: () => null, style: {}, classList: { add() {}, remove() {} } };
  },
  querySelectorAll: () => [],
  querySelector: () => null,
  addEventListener: () => {},
  dispatchEvent: () => true,
  body: { appendChild: () => {} }
};
globalThis.URL.createObjectURL = () => 'blob:fake';
globalThis.URL.revokeObjectURL = () => {};
globalThis.window = globalThis;
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 16);
globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
globalThis.HTMLVideoElement = function () {};
globalThis.screen = { orientation: {} };
globalThis.location = { origin: 'http://localhost', pathname: '/ori-challenge/' };
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

function setNavigator(nav) {
  Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: {}, ...nav }, configurable: true, writable: true });
}
setNavigator({});

const { shareCard, shareVideo, shareVsChallenge } = await import('../modules/share.js');

console.log('Test lot E — share.js (DAT-05/15/17, AUD-18/UI-22)');

const result = { mode: 'challenge', score: 42, avg: 2.4, reg: 0.81, duration: 15000, date: '2026-08-06T22:00:00.000Z', recordBreak: true, cadence: 4, metric: 'count' };
const tahitiDay = (() => {
  const p = {};
  for (const part of new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Tahiti', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())) p[part.type] = part.value;
  return `${p.year}-${p.month}-${p.day}`;
})();

/* --- 1. Feuille de partage lente : aucun téléchargement surprise --- */
{
  downloads.length = 0;
  let resolveShare;
  let sharedName = '';
  setNavigator({
    canShare: () => true,
    share: (data) => { sharedName = data.files?.[0]?.name || ''; return new Promise((r) => { resolveShare = r; }); }
  });
  const p = shareCard(result);
  await sleep(3000); // > ancien SHARE_TIMEOUT_MS (2,5 s)
  assert('pas de téléchargement pendant que la feuille est ouverte', downloads.length === 0, JSON.stringify(downloads));
  resolveShare();
  const res = await p;
  assert('partage réussi → {ok:true, method:"share"}', res?.ok === true && res.method === 'share', JSON.stringify(res));
  assert('nom de fichier daté en jour Tahiti', new RegExp(`^ori-challenge-story-${tahitiDay}-\\d{6}\\.png$`).test(sharedName), sharedName);
}

/* --- 2. Annulation : pas de repli --- */
{
  downloads.length = 0;
  setNavigator({ canShare: () => true, share: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); } });
  const res = await shareCard(result);
  assert('AbortError → {ok:false, reason:"cancelled"}', res?.ok === false && res.reason === 'cancelled', JSON.stringify(res));
  assert('AbortError → aucun téléchargement', downloads.length === 0);
}

/* --- 3. Échec réel → repli téléchargement --- */
{
  downloads.length = 0;
  setNavigator({ canShare: () => true, share: async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); } });
  const res = await shareCard(result);
  assert('rejet non-annulation → téléchargement', res?.ok === true && res.method === 'download' && downloads.length === 1, JSON.stringify(res));
}

/* --- 4. Web Share absent / fichiers non partageables → téléchargement --- */
{
  downloads.length = 0;
  setNavigator({});
  const r1 = await shareCard(result);
  setNavigator({ share: async () => {}, canShare: () => false });
  const r2 = await shareCard(result);
  assert('sans navigator.share → download', r1?.method === 'download');
  assert('canShare(files) faux → download', r2?.method === 'download' && downloads.length === 2);
}

/* --- 5. toBlob null → erreur gérée (pas de fichier vide) --- */
{
  downloads.length = 0;
  blobMode = 'null';
  setNavigator({});
  let err = null;
  try { await shareCard(result); } catch (e) { err = e; }
  blobMode = 'ok';
  assert('toBlob null → rejet explicite', err instanceof Error && /carte/i.test(err.message), String(err));
  assert('toBlob null → aucun téléchargement', downloads.length === 0);
}

/* --- 6. Contenu de la carte : pas de grade arcade, palette, letterSpacing --- */
{
  setNavigator({});
  await shareCard(result);
  const texts = log.texts.map((t) => t.text);
  const ranks = ['S+', 'S', 'A', 'B', 'C'];
  assert('aucun grade arcade (S+/S/A/B/C) dessiné', !texts.some((t) => ranks.includes(t.trim())), JSON.stringify(texts));
  assert('aucun titre de grade dessiné', !texts.some((t) => /TAOTE FA'ARAPU|DANSEUR ÉTOILE|ARI'I DU RYTHME|APPRENTI|ÉCHAUFFEMENT/.test(t)));
  assert('score dessiné', texts.includes('42'));
  const scoreEntry = log.texts.find((t) => t.text === '42');
  assert('letterSpacing réinitialisé après l\'en-tête', scoreEntry?.letterSpacing === '0px', String(scoreEntry?.letterSpacing));
  assert('fond Moana & Nacre (#07141C)', log.styles.includes('#07141C'), JSON.stringify(log.styles.slice(0, 6)));
  assert('primaire corail (#D14322) utilisé', log.styles.includes('#D14322'));
  assert('plus de rose néon (#FF2E7E)', !log.styles.some((c) => c.includes('#FF2E7E') || c.includes('255, 46, 126')), JSON.stringify(log.styles.filter((c) => c.includes('FF2E'))));
}

/* --- 7. roundRect absent → repli sans exception --- */
{
  ctxOpts = { roundRect: false };
  setNavigator({});
  let err = null;
  try { await shareCard(result); } catch (e) { err = e; }
  ctxOpts = { roundRect: true };
  assert('canvas sans roundRect → carte générée', !err, String(err));
}

/* --- 8. shareVsChallenge / shareVideo --- */
{
  setNavigator({ share: async () => {} });
  const r1 = await shareVsChallenge(result);
  assert('défi VS partagé → method "share"', r1?.ok === true && r1.method === 'share', JSON.stringify(r1));
  let copied = '';
  setNavigator({ clipboard: { writeText: async (t) => { copied = t; } } });
  const r2 = await shareVsChallenge(result);
  assert('défi VS sans Web Share → clipboard', r2?.ok === true && r2.method === 'clipboard' && copied.includes('vs=42'), JSON.stringify(r2));
  setNavigator({});
  const r3 = await shareVsChallenge(result);
  assert('ni share ni clipboard → reason explicite', r3?.ok === false && typeof r3.reason === 'string', JSON.stringify(r3));
  const r4 = await shareVideo(null);
  assert('vidéo absente → {ok:false, reason:"no-video"}', r4?.ok === false && r4.reason === 'no-video');
}

/* --- 9. SEC-09 : copie avec repli textarea + execCommand --- */
{
  const { copyText } = await import('../modules/share.js');
  assert('copyText exporté', typeof copyText === 'function');
  let written = '';
  setNavigator({ clipboard: { writeText: async (t) => { written = t; } } });
  const r1 = await copyText('lien-1');
  assert('API Clipboard disponible → copiée', r1?.ok === true && written === 'lien-1', JSON.stringify(r1));

  const appended = [];
  let removed = 0;
  let execArg = null;
  const prevCreate = document.createElement;
  document.createElement = (tag) => {
    if (tag !== 'textarea') return prevCreate(tag);
    const ta = { value: '', style: {}, setAttribute() {}, select() { this.selected = true; }, setSelectionRange() {}, remove() { removed++; } };
    appended.push(ta);
    return ta;
  };
  document.execCommand = (cmd) => { execArg = cmd; return appended.at(-1)?.selected === true; };
  setNavigator({ clipboard: { writeText: async () => { throw new Error('NotAllowedError'); } } });
  const r2 = await copyText('lien-2');
  assert('Clipboard refusée → repli execCommand("copy")', r2?.ok === true && execArg === 'copy' && appended.at(-1)?.value === 'lien-2', JSON.stringify(r2));
  assert('textarea temporaire retirée', removed === 1);
  document.execCommand = () => false;
  setNavigator({});
  const r3 = await copyText('lien-3');
  assert('aucun moyen de copie → {ok:false}', r3?.ok === false && typeof r3.reason === 'string', JSON.stringify(r3));
  document.execCommand = () => true;
  const r4 = await shareVsChallenge(result);
  assert('défi VS : repli execCommand → method "clipboard"', r4?.ok === true && r4.method === 'clipboard', JSON.stringify(r4));
  document.createElement = prevCreate;
  delete document.execCommand;
}

// Les cartes restent honnêtes pour les sessions écourtées et le mode Fun.
{
  setNavigator({});
  await shareCard({ ...result, completed: false, elapsedDuration: 1500, metricVersion: 2 });
  const texts = log.texts.map((item) => item.text);
  assert('carte écourtée : temps actif et état explicites', texts.includes('1.5s') && texts.includes('SESSION ÉCOURTÉE'));
  assert('carte écourtée : aucun record proclamé', !texts.some((text) => text.includes('NOUVEAU RECORD')));
  await shareCard({ ...result, mode: 'fun', metric: 'fun', score: 450, challengesWon: 2, boostMultiplier: 1.5 });
  const funTexts = log.texts.map((item) => item.text);
  assert('carte Fun : boost et défis plutôt que cadence ou régularité inventées', funTexts.includes('BOOST DU RUN') && funTexts.includes('×1.5') && !funTexts.includes('RÉGULARITÉ'));
}

// Une tentative arrêtée avant la durée prévue ne devient pas un défi comparable.
{
  let calls = 0;
  setNavigator({ share: async () => { calls++; } });
  const response = await shareVsChallenge({ ...result, completed: false, elapsedDuration: 1000 });
  assert('VS écourté : raison explicite', !response.ok && response.reason === 'incomplete-session');
  assert('VS écourté : aucune feuille de partage ouverte', calls === 0);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
