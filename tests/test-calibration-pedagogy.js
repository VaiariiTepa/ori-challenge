/* ============================================================
   ORI-CHALLENGE — Test pédagogie de calibration (L6)
   Exécution : node tests/test-calibration-pedagogy.js
   Vérifie les textes partagés de calibration (guide 4 repères,
   note, messages d'état) et leur dérivation des constantes CAL,
   sans modifier aucun seuil. Garde-fou : les anciens messages
   « Fais 3… » ne doivent pas réapparaître dans les trois modes.
   ============================================================ */

import { readFileSync } from 'node:fs';

const { CAL, CAL_STATUS, calibrationGuideSteps, calibrationGuideNote, calibrationStartMessage } = await import('../modules/cal-constants.js');

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

console.log('Test pédagogie de calibration — guide, note et messages partagés');

/* --- 1. Guide en 4 repères (CALIBRATION-PEDAGOGY.md) --- */
{
  const steps = calibrationGuideSteps();
  assert('guide : exactement 4 repères', steps.length === 4, `n=${steps.length}`);
  assert('repère 1 : téléphone stable et recul', steps[0].includes('stable') && steps[0].includes('tête') && steps[0].includes('pieds'));
  assert('repère 2 : face caméra et lumière régulière', steps[1].includes('face à la caméra') && steps[1].includes('lumière régulière'));
  assert('repère 3 : immobilité avant le mouvement', steps[2].includes('immobile') && steps[2].includes('signal'));
  assert('repère 4 : cible dérivée de TARGET_CYCLES', steps[3].includes(`${CAL.TARGET_CYCLES} cycles`), steps[3]);
  assert('repère 4 : mouvements naturels, sans forcer', steps[3].includes('naturels et réguliers'));
  assert('guide : nouvel appel, nouvel tableau (pas de mutation partagée)', calibrationGuideSteps() !== steps);
}

/* --- 2. Note sous le guide --- */
{
  const note = calibrationGuideNote();
  assert('note : minimum dérivé de MIN_CYCLES', note.includes(`${CAL.MIN_CYCLES} cycles peuvent suffire`), note);
  assert('note : repère pour cet appareil', note.includes('repère pour cet appareil'));
  assert('note : ne juge pas la danse', note.includes('ne juge pas ta danse'));
}

/* --- 3. Messages d'état harmonisés --- */
{
  assert('attente : pas de mouvement avant le signal', CAL_STATUS.wait.includes('Attends le signal'));
  assert('apprentissage : cible dérivée de TARGET_CYCLES', calibrationStartMessage().includes(`${CAL.TARGET_CYCLES} fa’arapu`));
  assert('apprentissage : suffixe mains libres conservé', calibrationStartMessage(' ou lève les 2 mains 🙌 pour lancer').endsWith('pour lancer.'));
  assert('mains levées : conditionnel à une calibration valide', CAL_STATUS.handsUpNeedsCalibration.includes('calibration valide'));
  assert('irrégulier : pas de diagnostic de geste fautif', CAL_STATUS.irregular.includes('signal') && !CAL_STATUS.irregular.includes('lentement'));
  assert('aucun cycle : vérifier cadrage et lumière', CAL_STATUS.noCycle.includes('cadrage') && CAL_STATUS.noCycle.includes('lumière'));
  assert('réussite : préparation au départ', CAL_STATUS.success.includes('Calibration réussie'));
  assert('cadrage : tête, hanches et pieds', CAL_STATUS.framing.includes('tête') && CAL_STATUS.framing.includes('hanches') && CAL_STATUS.framing.includes('pieds'));
}

/* --- 4. Garde-fous sur les sources des trois modes --- */
{
  const modes = ['challenge', 'fun', 'rythme'];
  for (const mode of modes) {
    const src = readFileSync(new URL(`../modules/${mode}.js`, import.meta.url), 'utf8');
    assert(`${mode} : plus de « Fais 3 » avant le signal`, !src.includes('Fais 3 fa’arapu naturels') && !src.includes('Fais 3 fa’arapu amples') && !src.includes('Fais 3 à 5'));
    assert(`${mode} : messages partagés utilisés`, src.includes('CAL_STATUS.wait') && src.includes('calibrationStartMessage('));
    assert(`${mode} : pas de réécriture si message identique`, src.includes('el.textContent === msg'));
  }
  const fun = readFileSync(new URL('../modules/fun.js', import.meta.url), 'utf8');
  assert('fun : aucun raccourci mains levées affiché', !fun.includes('handsUpNeedsCalibration') && !fun.includes('handsHint'));
  const controller = readFileSync(new URL('../modules/camera-controller.js', import.meta.url), 'utf8');
  assert('camera-controller : guide rendu depuis les textes partagés', controller.includes('calibrationGuideSteps()') && controller.includes('calibrationGuideNote()'));
  const template = readFileSync(new URL('../index.template.html', import.meta.url), 'utf8');
  assert('template : note du guide présente dans le DOM', template.includes('id="cal-guide-note"'));
  const onboarding = readFileSync(new URL('../modules/onboarding.js', import.meta.url), 'utf8');
  assert('onboarding : cible et minimum dérivés de CAL', onboarding.includes('CAL.TARGET_CYCLES') && onboarding.includes('CAL.MIN_CYCLES'));
}

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
