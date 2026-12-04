/* ============================================================
   ORI-CHALLENGE — Lot E : progression persistée non régressive
   Exécution : node tests/test-e-progress.js
   DAT-02 : records par metricKey, XP cumulée, total de sessions,
            meilleure série persistés (clé faarapu-progress), migration
            unique depuis l'historique, lectures = max(persisté, recalculé).
   DAT-03 : succès débloqués persistés, jamais retirés.
   DAT-13 : progression()/avgPerMode() filtrés par metricKey.
   DAT-16 : now() renvoie une copie (streak() ne mute plus l'horloge).
   UI-19  : « Explorateur », 🌅 pour « Oiseau matinal ».
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
  clear: () => { mem.clear(); }
};
// Pas d'IndexedDB : le localStorage seul assure le service (chemin dégradé réel).

const HISTORY_KEY = 'faarapu-history';
const PROGRESS_KEY = 'faarapu-progress';

const storage = await import('../modules/storage.js');
const stats = await import('../modules/stats.js');
const { saveSession, getRecord, getProgress, clearHistory, purgeAllData } = storage;
const { dancerPassport, masteryLevel, achievements, bestStreak, streak, progression, avgPerMode, records, __setNow } = stats;

console.log('Test lot E — progression persistée (DAT-02/03/13/16, UI-19)');

const sprint = (id, score, date) => ({ id, mode: 'challenge', score, count: score, duration: 15000, tempo: 'sprint', speed: 'standard', metric: 'count', date });
const endu = (id, score, date) => ({ id, mode: 'challenge', score, count: score, duration: 60000, tempo: 'endurance', speed: 'standard', metric: 'count', date });
const funS = (id, pts, date) => ({ id, mode: 'fun', score: pts, pointsFun: pts, duration: 30000, date });
const ryS = (id, score, date) => ({ id, mode: 'rythme', score, count: score, duration: 30000, date });
const SPRINT_KEY = 'challenge:sprint:15000:standard:count';

/* --- 1. Migration unique depuis l'historique existant --- */
{
  mem.clear();
  mem.set(HISTORY_KEY, JSON.stringify([
    { ...sprint('h1', 40, '2026-08-01T20:00:00.000Z'), metricKey: SPRINT_KEY },
    { ...endu('h2', 60, '2026-08-02T20:00:00.000Z'), metricKey: 'challenge:endurance:60000:standard:count' },
    { ...funS('h3', 100, '2026-08-03T20:00:00.000Z'), metricKey: 'fun:30000:points' }
  ]));
  assert('getProgress exporté', typeof getProgress === 'function');
  const p = getProgress();
  assert('migration : records par metricKey', p.records?.[SPRINT_KEY] === 40 && p.records?.['fun:30000:points'] === 100, JSON.stringify(p.records));
  assert('migration : XP = Σ(50 + score|pointsFun/2)', p.xp === (50 + 40) + (50 + 60) + (50 + 50), `xp=${p.xp}`);
  assert('migration : total sessions = 3', p.totalSessions === 3, `total=${p.totalSessions}`);
  assert('migration persistée dans faarapu-progress', mem.has(PROGRESS_KEY));
  const again = getProgress();
  assert('migration idempotente (pas de double comptage)', again.xp === p.xp && again.totalSessions === 3);
}

/* --- 2. Nouvelle session : incréments ; re-sauvegarde même id : aucun incrément --- */
{
  saveSession(sprint('n1', 45, '2026-08-04T20:00:00.000Z'));
  let p = getProgress();
  assert('nouvelle session : record sprint 45', p.records[SPRINT_KEY] === 45);
  assert('nouvelle session : XP +95', p.xp === 300 + 95, `xp=${p.xp}`);
  assert('nouvelle session : total 4', p.totalSessions === 4);
  saveSession({ ...sprint('n1', 45, '2026-08-04T20:00:00.000Z'), shared: true });
  p = getProgress();
  assert('re-sauvegarde du même id : pas de double comptage', p.xp === 395 && p.totalSessions === 4, `xp=${p.xp} total=${p.totalSessions}`);
}

/* --- 3. Non-régression quand l'historique est tronqué / évincé --- */
{
  const xpBefore = dancerPassport().totalXP;
  const sessionsBefore = masteryLevel().sessions;
  // Simule l'éviction (borne 200 / nettoyage navigateur) : il ne reste qu'une session.
  mem.set(HISTORY_KEY, JSON.stringify([{ ...funS('h3', 100, '2026-08-03T20:00:00.000Z'), metricKey: 'fun:30000:points' }]));
  assert('record sprint conservé après éviction', getRecord('challenge', SPRINT_KEY) === 45, `rec=${getRecord('challenge', SPRINT_KEY)}`);
  assert('record sans clé (max du mode) conservé', getRecord('challenge') === 60, `rec=${getRecord('challenge')}`);
  assert('carte Home moteur v2 séparée des anciens records v1', records().challenge === 0);
  assert('XP du passeport non régressive', dancerPassport().totalXP === xpBefore && xpBefore === 395, `${dancerPassport().totalXP} vs ${xpBefore}`);
  assert('maîtrise : nombre de sessions non régressif', masteryLevel().sessions === sessionsBefore && sessionsBefore === 4, `${masteryLevel().sessions}`);
}

/* --- 4. Meilleure série persistée --- */
{
  mem.clear();
  // 3 jours Tahiti consécutifs (10:00 Tahiti = 20:00Z)
  saveSession(sprint('s1', 10, '2026-08-01T20:00:00.000Z'));
  saveSession(sprint('s2', 11, '2026-08-02T20:00:00.000Z'));
  saveSession(sprint('s3', 12, '2026-08-03T20:00:00.000Z'));
  __setNow('2026-08-03T22:00:00.000Z');
  assert('bestStreak exporté', typeof bestStreak === 'function');
  assert('meilleure série = 3', bestStreak() === 3, `best=${bestStreak()}`);
  // Éviction des 2 plus anciennes, et le temps passe (série courante cassée)
  mem.set(HISTORY_KEY, JSON.stringify(JSON.parse(mem.get(HISTORY_KEY)).slice(-1)));
  __setNow('2026-08-20T22:00:00.000Z');
  assert('série courante retombée à 0', streak() === 0, `streak=${streak()}`);
  assert('meilleure série persistée (3) après éviction', bestStreak() === 3, `best=${bestStreak()}`);
  __setNow(null);
}

/* --- 5. Succès persistés, jamais retirés (DAT-03) + libellés UI-19 --- */
{
  mem.clear();
  saveSession(sprint('a1', 5, '2026-08-01T20:00:00.000Z'));
  saveSession(funS('a2', 5, '2026-08-02T20:00:00.000Z'));
  saveSession(ryS('a3', 5, '2026-08-03T17:00:00.000Z')); // 07:00 Tahiti → Oiseau matinal
  const acc = achievements();
  const explorer = acc.unlocked.find((a) => a.id === 'exploreur');
  assert('Explorateur débloqué (3 modes)', !!explorer);
  assert('libellé « Explorateur » (UI-19)', explorer?.label === 'Explorateur', explorer?.label);
  const matinal = acc.unlocked.find((a) => a.id === 'matinal');
  assert('Oiseau matinal débloqué avec 🌅', matinal?.icon === '🌅', matinal?.icon);
  const prog = getProgress();
  assert('ids de succès persistés', Array.isArray(prog.achievements) && prog.achievements.includes('exploreur') && prog.achievements.includes('matinal'), JSON.stringify(prog.achievements));
  // Éviction : il ne reste qu'une session challenge (plus que 1 mode)
  mem.set(HISTORY_KEY, JSON.stringify(JSON.parse(mem.get(HISTORY_KEY)).slice(0, 1)));
  const acc2 = achievements();
  assert('Explorateur toujours débloqué après éviction', acc2.unlocked.some((a) => a.id === 'exploreur'));
  assert('total déblocable inchangé (15)', acc2.total === 15 && acc2.count === acc2.unlocked.length);
}

/* --- 6. Vider l'historique / purge : la progression est effacée (action explicite) --- */
{
  assert('progression présente avant clearHistory', mem.has(PROGRESS_KEY));
  await clearHistory();
  assert('clearHistory efface la progression', !mem.has(PROGRESS_KEY));
  assert('record nul après clearHistory', getRecord('challenge', SPRINT_KEY) === 0);
  saveSession(sprint('z1', 9, '2026-08-01T20:00:00.000Z'));
  achievements();
  assert('progression recréée', mem.has(PROGRESS_KEY));
  await purgeAllData();
  assert('purgeAllData efface la progression', !mem.has(PROGRESS_KEY));
}

/* --- 7. DAT-13 : moyennes et courbe filtrées par metricKey --- */
{
  mem.clear();
  saveSession(sprint('m1', 40, '2026-08-06T20:00:00.000Z'));
  saveSession(endu('m2', 120, '2026-08-06T21:00:00.000Z'));
  saveSession(funS('m3', 600, '2026-08-06T21:30:00.000Z'));
  const avg = avgPerMode({ challenge: SPRINT_KEY });
  assert('moyenne Challenge = clé sprint par défaut (40), pas (40+120)/2', avg.challenge === 40, `avg=${avg.challenge}`);
  __setNow('2026-08-06T22:00:00.000Z');
  const curveSprint = progression(7, SPRINT_KEY);
  assert('courbe filtrée par clé (sprint = 40)', curveSprint[curveSprint.length - 1].score === 40, JSON.stringify(curveSprint.at(-1)));
  const curveFun = progression(7, 'fun:30000:points');
  assert('courbe Fun = 600 (pas de mélange d\'unités)', curveFun.at(-1).score === 600);
  saveSession(sprint('m4', 50, '2026-08-06T21:45:00.000Z'));
  const curveDefault = progression(7);
  assert('courbe par défaut = clé la plus pratiquée (sprint : 45)', curveDefault.at(-1).score === 45, JSON.stringify(curveDefault.at(-1)));
  __setNow(null);
}

/* --- 8. DAT-16 : now() renvoie une copie — streak() ne décale plus l'horloge --- */
{
  mem.clear();
  saveSession(sprint('t1', 5, '2026-08-05T20:00:00.000Z'));
  saveSession(sprint('t2', 5, '2026-08-06T20:00:00.000Z'));
  __setNow('2026-08-06T22:00:00.000Z');
  const a = streak();
  const b = streak();
  const c = streak();
  assert('streak() stable sur appels répétés', a === 2 && b === 2 && c === 2, `${a},${b},${c}`);
  const curve = progression(7, SPRINT_KEY);
  assert('courbe toujours ancrée sur le jour injecté', curve.at(-1).date === '2026-08-06', curve.at(-1).date);
  __setNow(null);
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
