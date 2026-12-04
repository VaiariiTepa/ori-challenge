/* ============================================================
   ORI-CHALLENGE — Lot E : export complet / import validé
   Exécution : node tests/test-e-import.js
   DAT-11 / DAT-12 / SEC-10 : export (format, version, historique,
   réglages, calibrations, nom, cumul Fun, progression ; sans vidéos),
   import borné (2 Mo, format/version, dates ISO, valeurs bornées,
   chaînes tronquées), remplacement validé AVANT d'écraser, erreur
   réelle remontée.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

const mem = new Map();
const lsFail = { quotaKeys: new Set() };
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => {
    if (lsFail.quotaKeys.has(k)) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    mem.set(k, String(v));
  },
  removeItem: (k) => { mem.delete(k); },
  clear: () => { mem.clear(); }
};
globalThis.document = { dispatchEvent: () => true };

const S = await import('../modules/storage.js');
const { exportStatsPayload, importStatsPayload, parseStatsFile, saveSession, getHistory, KEYS,
  saveSettings, getSettings, setName, getName, saveCalibration, getProgress, MAX_IMPORT_BYTES } = S;
const { achievements } = await import('../modules/stats.js');

console.log('Test lot E — export complet / import validé (DAT-11/12, SEC-10)');

const iso = (d) => new Date(d).toISOString();
const base = (over = {}) => ({ id: 'x', mode: 'challenge', score: 10, date: '2026-08-01T10:00:00.000Z', ...over });

/* --- 1. Export complet --- */
{
  mem.clear();
  await saveSession(base({ id: 'e1', score: 12 }));
  saveSettings({ sound: false });
  setName('Vaiarii');
  saveCalibration({ calAmp: 0.2, deviceId: 'cam', cameraKey: 'device:cam' });
  mem.set(KEYS.funTotal, '340');
  const p = await exportStatsPayload();
  assert('format + version 3', p.format === 'ori-challenge-stats' && p.version === 3, `${p.format} v${p.version}`);
  assert('exportedAt ISO', typeof p.exportedAt === 'string' && iso(p.exportedAt) === p.exportedAt);
  assert('historique exporté', Array.isArray(p.history) && p.history.length === 1);
  assert('réglages exportés (écarts)', p.settings && p.settings.sound === false);
  assert('calibrations exportées', p.calibrations && p.calibrations.cam?.calAmp === 0.2, JSON.stringify(p.calibrations));
  assert('nom exporté', p.name === 'Vaiarii');
  assert('cumul Fun exporté', p.funTotal === 340, String(p.funTotal));
  assert('progression exportée', p.progress && p.progress.totalSessions === 1);
  assert('aucune vidéo exportée', !('videos' in p) && !JSON.stringify(p).includes('blob'));
}

/* --- 2. parseStatsFile : taille max 2 Mo + JSON invalide --- */
{
  assert('MAX_IMPORT_BYTES = 2 Mo', MAX_IMPORT_BYTES === 2 * 1024 * 1024);
  let err = null;
  try { parseStatsFile('x'.repeat(MAX_IMPORT_BYTES + 1)); } catch (e) { err = e.message; }
  assert('fichier > 2 Mo refusé', !!err && /2 Mo/.test(err), err);
  err = null;
  try { parseStatsFile('{pas du json'); } catch (e) { err = e.message; }
  assert('JSON invalide → message explicite', !!err && /illisible/i.test(err), err);
  assert('JSON valide parsé', parseStatsFile('{"a":1}').a === 1);
  assert('readStatsFile exporté', typeof S.readStatsFile === 'function');
  let read = false;
  err = null;
  try { await S.readStatsFile({ size: MAX_IMPORT_BYTES + 1, text: async () => { read = true; return '{}'; } }); } catch (e) { err = e.message; }
  assert('fichier > 2 Mo refusé AVANT lecture', !!err && /2 Mo/.test(err) && read === false, `${err} read=${read}`);
  const parsed = await S.readStatsFile({ size: 10, text: async () => '{"format":"x"}' });
  assert('fichier valide lu et parsé', parsed.format === 'x');
}

/* --- 3. Validation format / version --- */
{
  mem.clear();
  const reject = async (payload) => { try { await importStatsPayload(payload); return null; } catch (e) { return e.message; } };
  assert('format absent refusé', !!(await reject({ history: [base()] })));
  assert('format étranger refusé', !!(await reject({ format: 'autre', version: 1, history: [base()] })));
  assert('version inconnue refusée', !!(await reject({ format: 'ori-challenge-stats', version: 99, history: [base()] })));
  assert('date invalide refusée', !!(await reject({ format: 'ori-challenge-stats', version: 1, history: [base({ date: 'n’importe quoi' })] })));
  const ok = await importStatsPayload({ format: 'ori-challenge-stats', version: 1, history: [base({ id: 'v1' })] });
  assert('version 1 (exports existants) acceptée', ok?.ok === true && getHistory().length === 1);
}

/* --- 4. Normalisation : dates ISO, bornes, troncature --- */
{
  mem.clear();
  const res = await importStatsPayload({
    format: 'ori-challenge-stats', version: 2,
    history: [base({
      id: 'I'.repeat(200), date: '2026-08-02', score: 1e12, count: -5, regularity: 7,
      cadence: 1e9, duration: 1e12, tempo: 'T'.repeat(200), challengesWon: 1e9
    })]
  });
  const s = getHistory()[0];
  assert('import OK', res?.ok === true);
  assert('date convertie en ISO', s.date === '2026-08-02T00:00:00.000Z', s.date);
  assert('id tronqué (≤ 64)', s.id.length <= 64, String(s.id.length));
  assert('tempo tronqué (≤ 24)', s.tempo.length <= 24, String(s.tempo.length));
  assert('score borné', s.score <= 100000, String(s.score));
  assert('count négatif → 0', s.count === 0);
  assert('régularité bornée à 1', s.regularity === 1);
  assert('cadence bornée', s.cadence <= 20, String(s.cadence));
  assert('durée bornée (≤ 10 min)', s.duration <= 600000, String(s.duration));
  assert('défis bornés', s.challengesWon <= 1000, String(s.challengesWon));
}

/* --- 5. Remplacement : liste validée AVANT d'écraser ; échec d'écriture = rien perdu --- */
{
  mem.clear();
  await saveSession(base({ id: 'keep1', score: 33 }));
  await saveSession(base({ id: 'keep2', score: 34, date: '2026-08-03T10:00:00.000Z' }));
  const before = mem.get(KEYS.history);
  let err = null;
  try {
    await importStatsPayload({ format: 'ori-challenge-stats', version: 2, history: [base({ id: 'n1' }), { mode: 'fun' }] });
  } catch (e) { err = e.message; }
  assert('liste invalide → historique local intact', !!err && mem.get(KEYS.history) === before);
  lsFail.quotaKeys.add(KEYS.history);
  err = null;
  try {
    await importStatsPayload({ format: 'ori-challenge-stats', version: 2, history: [base({ id: 'n2' })] });
  } catch (e) { err = e.message; }
  lsFail.quotaKeys.clear();
  assert('stockage plein → erreur réelle remontée', !!err && /plein/i.test(err), err);
  assert('stockage plein → historique local NON vidé', mem.get(KEYS.history) === before && getHistory().length === 2);
  const res = await importStatsPayload({ format: 'ori-challenge-stats', version: 2, history: [base({ id: 'n3' })] });
  assert('remplacement valide : ok + nombre remplacé', res?.ok === true && res.replaced === 2 && getHistory().length === 1 && getHistory()[0].id === 'n3', JSON.stringify(res));
}

/* --- 6. Fusion : dédoublonnage par id, données existantes prioritaires --- */
{
  mem.clear();
  await saveSession(base({ id: 'm1', score: 50 }));
  const res = await importStatsPayload({
    format: 'ori-challenge-stats', version: 2,
    history: [base({ id: 'm1', score: 1 }), base({ id: 'm2', mode: 'rythme', score: 8, date: '2026-08-05T10:00:00.000Z' })]
  }, { merge: true });
  assert('fusion : ok + merged', res?.ok === true && res.merged === true, JSON.stringify(res));
  assert('fusion : 2 sessions, pas de doublon', getHistory().length === 2);
  assert('fusion : la session locale m1 est conservée', getHistory().find((s) => s.id === 'm1')?.score === 50);
}

/* --- 7. Progression et données annexes : non régressif, validé --- */
{
  mem.clear();
  await saveSession(base({ id: 'p1', score: 40, tempo: 'sprint', speed: 'standard', metric: 'count', duration: 15000 }));
  mem.set(KEYS.funTotal, '100');
  const key = 'challenge:sprint:15000:standard:count';
  await importStatsPayload({
    format: 'ori-challenge-stats', version: 2,
    history: [base({ id: 'p9', score: 5 })],
    progress: { records: { [key]: 90, 'evil<script>': 'x' }, xp: 5000, totalSessions: 80, bestStreak: 12, achievements: ['feu', 'inconnu', '<img onerror=1>'] },
    funTotal: 900,
    name: 'N'.repeat(80),
    settings: { sound: false, inconnu: 1, musicVolume: 42 }
  });
  const prog = getProgress();
  assert('progression : record importé fusionné au max', prog.records[key] === 90, JSON.stringify(prog.records));
  assert('progression : clés non conformes ignorées', !('evil<script>' in prog.records));
  assert('progression : XP / sessions / série au max', prog.xp >= 5000 && prog.totalSessions >= 80 && prog.bestStreak === 12);
  assert('progression : ids de succès mal formés rejetés', prog.achievements.includes('feu') && !prog.achievements.some((id) => id.includes('<')), JSON.stringify(prog.achievements));
  const acc = achievements();
  assert('succès importé affiché, id inconnu jamais affiché', acc.unlocked.some((a) => a.id === 'feu') && !acc.unlocked.some((a) => a.id === 'inconnu') && acc.count <= acc.total);
  assert('cumul Fun : max(local, fichier)', Number(mem.get(KEYS.funTotal)) === 900);
  assert('nom importé tronqué à 24', getName().length === 24);
  const st = getSettings();
  assert('réglages importés validés (inconnu purgé, volume borné)', st.sound === false && !('inconnu' in st) && st.musicVolume === 1, JSON.stringify(st));
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
