/* ============================================================
   ORI-CHALLENGE — Test déclencheurs magiques (PLAN-FIX-FONCTIONNEMENT §3.3/§3.4)
   Exécution : node tests/test-magic-triggers.js
   Prouve :
   - claquement de mains robuste : rapprochement rapide → explosion ;
     pas de franchissement du seuil → rien ; debounce 300 ms → 1 seul ;
   - poussière magique dust() multi-joints (bras + jambes) + cap 200 ;
   - trail() avec compte explicite ; hasTransform ; processLandmarks(null) sûr.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* ---------- Stubs DOM/RAF (mêmes que test-magic.js) ---------- */

let rafCounter = 0;
globalThis.requestAnimationFrame = () => ++rafCounter;
globalThis.cancelAnimationFrame = () => {};

const ctxStub = new Proxy({}, {
  get: (t, k) => (k in t ? t[k] : () => {}),
  set: (t, k, v) => { t[k] = v; return true; }
});

globalThis.document = {
  hidden: false,
  createElement: (tag) => {
    if (tag === 'video') {
      return { playsInline: false, muted: false, autoplay: false, style: {}, videoWidth: 0, videoHeight: 0, readyState: 0 };
    }
    if (tag === 'canvas') {
      return { width: 0, height: 0, style: {}, getContext: () => ctxStub };
    }
    return { style: {}, className: '', textContent: '' };
  },
  querySelectorAll: () => [],
  querySelector: () => null
};
globalThis.window = { devicePixelRatio: 1 };

const { magic } = await import('../modules/magic.js');

/* ---------- Fixture landmarks ---------- */
const mk = (x, y, v = 0.9) => ({ x, y, z: 0, visibility: v });

/** Pose neutre : épaules larges (0.30/0.70 → shw 0.4), mains écartées. */
function neutralPose(handLX = 0.35, handRX = 0.65) {
  const lm = [];
  for (let i = 0; i < 33; i++) lm.push(mk(0.5, 0.5));
  lm[0] = mk(0.5, 0.25);                       // nez
  lm[11] = mk(0.30, 0.35); lm[12] = mk(0.70, 0.35); // épaules
  lm[13] = mk(0.32, 0.40); lm[14] = mk(0.68, 0.40); // coudes
  lm[15] = mk(handLX, 0.45); lm[16] = mk(handRX, 0.45); // poignets
  lm[19] = mk(handLX, 0.48); lm[20] = mk(handRX, 0.48); // petits doigts
  lm[23] = mk(0.46, 0.60); lm[24] = mk(0.54, 0.60); // hanches
  lm[25] = mk(0.47, 0.72); lm[26] = mk(0.53, 0.72); // genoux
  lm[27] = mk(0.47, 0.90); lm[28] = mk(0.53, 0.90); // chevilles
  return lm;
}

const canvas = {
  width: 300, height: 500,
  parentElement: { getBoundingClientRect: () => ({ width: 300, height: 500 }) },
  getContext: () => ctxStub,
  // Le nouveau attach() enregistre la perte/restauration de contexte WebGL
  addEventListener: () => {}
};

function resetSystem() {
  magic.setEnabled(false);
  magic.particles = [];
  magic.callouts = [];
  magic._lastCalloutT = {};
  magic._prev = {};
  magic._procT = 0;
  magic._prevHipX = undefined;
  magic._prevHipVx = undefined;
  magic._prevClapDistN = undefined;
  magic._lastClapT = -1e9;
  magic._lastHipJetT = -1e9;
  magic._wasArmSpread = false;
  magic._lastArmSpreadT = -1e9;
  magic._lastArmContractT = -1e9;
  magic._prevTorsoCx = undefined;
  magic._lastTorsoT = -1e9;
  magic.setEnabled(true);
}

console.log('Test déclencheurs magiques — clap robuste, dust bras/jambes, trails');

/* --- 1. Claquement de mains : rapprochement RAPIDE → explosion --- */
{
  resetSystem();
  magic.attach(canvas);
  magic.processLandmarks(neutralPose());                 // frame 1 : mains écartées
  const before = magic.particles.length;
  magic.processLandmarks(neutralPose(0.49, 0.51));       // frame 2 : mains quasi jointes (dt réel ~0 → vitesse énorme)
  const grew = magic.particles.length - before;
  assert('clap rapide → explosion (particules ajoutées)', grew >= 10, `grew=${grew}`);
  assert('clap : _lastClapT posé', magic._lastClapT > 0, `t=${magic._lastClapT}`);
}

/* --- 2. Pas de franchissement du seuil → pas de clap --- */
{
  resetSystem();
  magic.attach(canvas);
  magic.processLandmarks(neutralPose());
  const before = magic.particles.length;
  magic._procT = performance.now() - 500; // dt 0.5 s → mouvement LENT
  magic.processLandmarks(neutralPose(0.40, 0.60));       // distN 0.5 (> 0.45 → pas de franchissement)
  const grew = magic.particles.length - before;
  assert('pas de franchissement → pas de clap', grew < 10, `grew=${grew}`);
  assert('pas de clap : _lastClapT inchangé', magic._lastClapT === -1e9, `t=${magic._lastClapT}`);
}

/* --- 3. Debounce 300 ms : 2 claps quasi simultanés → 1 seul --- */
{
  resetSystem();
  magic.attach(canvas);
  magic.processLandmarks(neutralPose());
  magic.processLandmarks(neutralPose(0.49, 0.51));       // 1er clap
  const t1 = magic._lastClapT;
  // Force le franchissement à nouveau immédiatement (debounce actif)
  magic._prevClapDistN = 0.75;
  magic.processLandmarks(neutralPose(0.49, 0.51));
  assert('debounce : pas de 2e clap (< 300 ms)', magic._lastClapT === t1, `t1=${t1} t2=${magic._lastClapT}`);
}

/* --- 4. dust() multi-joints (poussière bras + jambes) + cap 200 --- */
{
  resetSystem();
  magic.attach(canvas);
  const before = magic.particles.length;
  magic.dust([{ x: 0.5, y: 0.4 }, { x: 0.5, y: 0.7 }]);
  assert('dust 2 points → particules créées', magic.particles.length - before >= 2,
    `${before}->${magic.particles.length}`);
  magic.dust(Array.from({ length: 500 }, () => ({ x: Math.random(), y: Math.random() })));
  assert('dust plafonné à 200', magic.particles.length <= 200, `len=${magic.particles.length}`);
  magic.dust(null);
  magic.dust([]);
  assert('dust(null/[]) ne throw pas', true);
}

/* --- 5. trail() avec compte explicite + hasTransform --- */
{
  resetSystem();
  magic.attach(canvas);
  assert('hasTransform false sans surface', magic.hasTransform === false);
  magic.setSurface({ sourceWidth: 720, sourceHeight: 1280, width: 300, height: 500, fit: 'contain' });
  assert('hasTransform true après setSurface', magic.hasTransform === true);
  const before = magic.particles.length;
  magic.trail({ x: 0.5, y: 0.5 }, 3);
  const n = magic.particles.length - before;
  assert('trail(count=3) → 3 particules (sans boost)', n === 3, `n=${n}`);
}

/* --- 6. processLandmarks(null / landmarks partiels) ne throw pas --- */
{
  resetSystem();
  magic.attach(canvas);
  let threw = null;
  try { magic.processLandmarks(null); } catch (e) { threw = String(e); }
  try { magic.processLandmarks([{ x: 0.5, y: 0.5 }]); } catch (e) { threw = String(e); }
  assert('processLandmarks(null/partiel) ne throw pas', threw === null, threw);
}

/* --- 8. Callouts de gestes (import prototype AI Studio) --- */
{
  resetSystem();
  magic.attach(canvas);

  // callout() direct : texte ancré créé
  magic.callout({ x: 0.5, y: 0.5 }, 'TEST !', '#fff', 'test');
  assert('callout() crée un texte', magic.callouts.length === 1, `len=${magic.callouts.length}`);
  assert('callout : texte correct', magic.callouts[0].text === 'TEST !', magic.callouts[0].text);

  // Debounce par geste : 2e appel immédiat du MÊME geste → ignoré
  magic.callout({ x: 0.5, y: 0.5 }, 'TEST !', '#fff', 'test');
  assert('callout débouncé (même geste)', magic.callouts.length === 1, `len=${magic.callouts.length}`);

  // Borné à MAX_CALLOUTS (6) : on vide le cooldown entre chaque geste différent
  for (let i = 0; i < 10; i++) {
    magic._lastCalloutT[`g${i}`] = -1e9;
    magic.callout({ x: 0.5, y: 0.5 }, `GESTE ${i}`, '#fff', `g${i}`);
  }
  assert('callouts bornés à 6', magic.callouts.length <= 6, `len=${magic.callouts.length}`);

  // Claquement rapide → callout « CLAQUEMENT ! » ajouté
  magic.callouts = [];
  magic._lastCalloutT = {};
  magic._prev = {};
  magic._procT = 0;
  magic._prevClapDistN = undefined;
  magic.processLandmarks(neutralPose());
  magic.processLandmarks(neutralPose(0.49, 0.51));
  const clapCallout = magic.callouts.find((c) => c.text.includes('CLAQUEMENT'));
  assert('clap → callout CLAQUEMENT', !!clapCallout, JSON.stringify(magic.callouts.map((c) => c.text)));

  // Mains perdues puis réapparition proche → PAS de nouveau callout clap
  const before = magic.callouts.length;
  magic._prevClapDistN = 0.75;
  magic._lastCalloutT = {}; // contourne le debounce du callout (teste le reset de _prevClapDistN)
  magic.processLandmarks(neutralPose(0.49, 0.51));
  assert('réapparition mains proches → pas de clap', magic.callouts.length === before,
    `${before}->${magic.callouts.length}`);

  // Tête rapide → callout TÊTE ; genoux rapides → callout GENOUX
  resetSystem();
  magic.attach(canvas);
  magic.processLandmarks(neutralPose());
  const lmHead = neutralPose();
  lmHead[0] = mk(0.2, 0.25); // nez rapide
  magic._procT = performance.now();
  magic.processLandmarks(lmHead);
  assert('tête rapide → callout TÊTE', magic.callouts.some((c) => c.text.includes('TÊTE')),
    JSON.stringify(magic.callouts.map((c) => c.text)));

  resetSystem();
  magic.attach(canvas);
  magic.processLandmarks(neutralPose());
  const lmKnee = neutralPose();
  lmKnee[25] = mk(0.7, 0.72); lmKnee[26] = mk(0.3, 0.72); // genoux rapides
  magic._procT = performance.now();
  magic.processLandmarks(lmKnee);
  assert('genoux rapides → callout GENOUX', magic.callouts.some((c) => c.text.includes('GENOUX')),
    JSON.stringify(magic.callouts.map((c) => c.text)));

  // Changement de direction des hanches → callout FA'ARAPU (3 frames :
  // baseline → déplacement droite (_prevHipVx posé) → retour gauche (signe inverse))
  resetSystem();
  magic.attach(canvas);
  magic.processLandmarks(neutralPose());                    // baseline _prevHipX
  const lmHipR = neutralPose();
  lmHipR[23] = mk(0.60, 0.60); lmHipR[24] = mk(0.68, 0.60); // hanches vers la droite
  magic.processLandmarks(lmHipR);                           // _prevHipVx = +0.14
  const lmHipL = neutralPose();
  lmHipL[23] = mk(0.34, 0.60); lmHipL[24] = mk(0.42, 0.60); // hanches vers la gauche
  magic.processLandmarks(lmHipL);                           // vx négatif → FA'ARAPU
  assert('changement de direction → callout FA’ARAPU', magic.callouts.some((c) => c.text.includes('ARAPU')),
    JSON.stringify(magic.callouts.map((c) => c.text)));
  assert('fa\'arapu → jet hanches spawné (≥ 3 particules)', magic.particles.length >= 3,
    `len=${magic.particles.length}`);

  // Chevilles rapides → callout JAMBES (genoux immobiles : seul le callout leg doit sortir)
  resetSystem();
  magic.attach(canvas);
  magic.processLandmarks(neutralPose());
  const lmLeg = neutralPose();
  lmLeg[27] = mk(0.9, 0.90); lmLeg[28] = mk(0.1, 0.90);
  magic._procT = performance.now();
  magic.processLandmarks(lmLeg);
  assert('chevilles rapides → callout JAMBES', magic.callouts.some((c) => c.text.includes('JAMBES')),
    JSON.stringify(magic.callouts.map((c) => c.text)));

  // Bras ÉCARTÉS : distance mains normalisée épaules 0.75 → 2.0 (seuil 1.5,
  // hystérésis prev ≤ 1.45) → ligne néon + callout + _wasArmSpread posé
  resetSystem();
  magic.attach(canvas);
  magic.processLandmarks(neutralPose());
  const lmSpread = neutralPose();
  lmSpread[15] = mk(0.10, 0.45); lmSpread[16] = mk(0.90, 0.45); // mains très écartées
  lmSpread[19] = mk(0.10, 0.48); lmSpread[20] = mk(0.90, 0.48);
  magic.processLandmarks(lmSpread);
  assert('bras écartés → callout BRAS ÉCARTÉS', magic.callouts.some((c) => c.text.includes('ÉCARTÉS')),
    JSON.stringify(magic.callouts.map((c) => c.text)));
  assert('bras écartés → _wasArmSpread posé', magic._wasArmSpread === true);

  // Maintenu écarté : hystérésis (prev 2.0 > 1.45) → PAS de re-déclenchement
  const spreadCount = magic.callouts.length;
  magic.processLandmarks(lmSpread);
  assert('bras maintenus écartés → pas de re-spread (hystérésis)', magic.callouts.length === spreadCount,
    `${spreadCount}->${magic.callouts.length}`);

  // Bras RESSERRÉS : distN 2.0 → 0.5 (zone 0.45–0.85, hors clap) → implosion + callout
  const lmContract = neutralPose();
  lmContract[15] = mk(0.40, 0.45); lmContract[16] = mk(0.60, 0.45);
  lmContract[19] = mk(0.40, 0.48); lmContract[20] = mk(0.60, 0.48);
  magic.processLandmarks(lmContract);
  assert('bras resserrés → callout BRAS RESSERRÉS', magic.callouts.some((c) => c.text.includes('RESSERRÉS')),
    JSON.stringify(magic.callouts.map((c) => c.text)));
  assert('bras resserrés → _wasArmSpread retombé', magic._wasArmSpread === false);

  // Direction imposée : clap depuis l'état « écarté » (2.0 → 0.05 franchit la zone
  // resserré) → _wasArmSpread reste true, mais la RÉOUVERTURE (0.05 → 0.5, distN
  // qui CROÎT) ne doit PAS déclencher d'implosion (closing false)
  resetSystem();
  magic.attach(canvas);
  magic.processLandmarks(neutralPose());
  magic.processLandmarks(lmSpread);             // 0.75 → 2.0 : spread
  const lmClapFromSpread = neutralPose();
  lmClapFromSpread[15] = mk(0.49, 0.45); lmClapFromSpread[16] = mk(0.51, 0.45);
  lmClapFromSpread[19] = mk(0.49, 0.48); lmClapFromSpread[20] = mk(0.51, 0.48);
  magic.processLandmarks(lmClapFromSpread);     // 2.0 → 0.05 : clap (hors zone resserré)
  assert('clap depuis écarté : état spread conservé', magic._wasArmSpread === true);
  const beforeContract = magic.callouts.length;
  const lmReopen = neutralPose();
  lmReopen[15] = mk(0.40, 0.45); lmReopen[16] = mk(0.60, 0.45); // réouverture → distN 0.5
  lmReopen[19] = mk(0.40, 0.48); lmReopen[20] = mk(0.60, 0.48);
  magic.processLandmarks(lmReopen);             // 0.05 → 0.5 : opening → pas d'implosion
  assert('réouverture après clap → pas implosion (direction)',
    magic.callouts.length === beforeContract,
    `${beforeContract}->${magic.callouts.length}`);

  // dust COLORÉ par zone : 'leg' crée des FluidDustParticle (cercles, pas emoji)
  resetSystem();
  magic.attach(canvas);
  magic.dust([{ x: 0.5, y: 0.8 }], 'leg');
  const d = magic.particles[0];
  assert('dust zone leg → poussière colorée (radius, pas emoji)',
    d && typeof d.radius === 'number' && !('emoji' in d), JSON.stringify(d && Object.keys(d)));

  // crownHalo (tête) : 1 👑 + cercles dorés ; kneeSparks (genoux) : ⚡/✨
  resetSystem();
  magic.attach(canvas);
  magic.crownHalo({ x: 0.5, y: 0.2 });
  assert('crownHalo → particules créées (halo couronne)', magic.particles.length >= 6,
    `len=${magic.particles.length}`);
  resetSystem();
  magic.attach(canvas);
  magic.kneeSparks({ x: 0.4, y: 0.7 }, { x: 0.6, y: 0.7 });
  assert('kneeSparks → particules créées (éclairs genoux)', magic.particles.length >= 6,
    `len=${magic.particles.length}`);

  // TRONC — inclinaison du buste : le CENTRE des épaules (11/12) se déplace
  // latéralement → aura pulsante + callout (vitesse normalisée par dt)
  resetSystem();
  magic.attach(canvas);
  magic.torsoAura({ x: 0.5, y: 0.35 });
  assert('torsoAura → particules créées (aura buste)', magic.particles.length >= 6,
    `len=${magic.particles.length}`);
  resetSystem();
  magic.attach(canvas);
  magic.processLandmarks(neutralPose());            // centre épaules = 0.50
  const lmTorso = neutralPose();
  lmTorso[11] = mk(0.42, 0.35); lmTorso[12] = mk(0.78, 0.35); // centre = 0.60 → inclinaison
  magic.processLandmarks(lmTorso);                  // dt ~0 → vitesse énorme
  assert('inclinaison du buste → callout TRONC', magic.callouts.some((c) => c.text.includes('TRONC')),
    JSON.stringify(magic.callouts.map((c) => c.text)));

  // Épaules perdues (visibilité < 0.4) puis réapparition DÉCALÉE → PAS de faux
  // callout TRONC (le centre précédent est oublié, comme le clap)
  resetSystem();
  magic.attach(canvas);
  magic.processLandmarks(neutralPose());            // centre = 0.50, _prevTorsoCx posé
  const lmLost = neutralPose();
  lmLost[11] = mk(0.42, 0.35, 0.1); lmLost[12] = mk(0.78, 0.35, 0.1); // épaules invisibles
  magic.processLandmarks(lmLost);                   // _prevTorsoCx oublié
  const lmRespawn = neutralPose();
  lmRespawn[11] = mk(0.60, 0.35); lmRespawn[12] = mk(0.90, 0.35);    // réapparition décalée
  magic.processLandmarks(lmRespawn);                // centre 0.75 mais prev inconnu → pas de tronc
  assert('réapparition épaules décalées → pas de faux TRONC',
    !magic.callouts.some((c) => c.text.includes('TRONC')),
    JSON.stringify(magic.callouts.map((c) => c.text)));

  /* --- Intensité → densité : clap FORT = plus de cercles que clap LÉGER --- */
  resetSystem();
  magic.attach(canvas);
  magic.clapExplosion({ x: 0.5, y: 0.5 }, 0);   // léger : 6 cercles + 👏
  const clapLight = magic.particles.length;
  resetSystem();
  magic.attach(canvas);
  magic.clapExplosion({ x: 0.5, y: 0.5 }, 1);   // fort : 16 cercles + 👏
  const clapStrong = magic.particles.length;
  assert('clap fort → plus de cercles que clap léger', clapStrong > clapLight,
    `${clapLight} vs ${clapStrong}`);
  assert('clap léger ≥ 7 (min 6 + 👏)', clapLight >= 7, `light=${clapLight}`);
  assert('clap fort ≤ 17 (max 16 + 👏)', clapStrong <= 17, `strong=${clapStrong}`);

  // NOTE : pas de test « clap doux vs fort via processLandmarks » — dt est
  // clampé à max 1/8, donc un vrai clap lent ne peut pas être simulé par un
  // grand _procT ; la densité est testée par les appels directs ci-dessus
  // (clapExplosion intensité 0 vs 1) qui couvrent la gamme complète.

  // Autres signatures : densité croissante avec l'intensité
  resetSystem();
  magic.attach(canvas);
  magic.crownHalo({ x: 0.5, y: 0.2 }, 0);
  const crownLight = magic.particles.length;
  resetSystem();
  magic.attach(canvas);
  magic.crownHalo({ x: 0.5, y: 0.2 }, 1);
  const crownStrong = magic.particles.length;
  assert('halo tête fort > léger', crownStrong > crownLight, `${crownLight} vs ${crownStrong}`);

  resetSystem();
  magic.attach(canvas);
  magic.kneeSparks({ x: 0.4, y: 0.7 }, { x: 0.6, y: 0.7 }, 0);
  const kneeLight = magic.particles.length;
  resetSystem();
  magic.attach(canvas);
  magic.kneeSparks({ x: 0.4, y: 0.7 }, { x: 0.6, y: 0.7 }, 1);
  const kneeStrong = magic.particles.length;
  assert('sparks genoux fort > léger', kneeStrong > kneeLight, `${kneeLight} vs ${kneeStrong}`);

  resetSystem();
  magic.attach(canvas);
  magic.torsoAura({ x: 0.5, y: 0.35 }, 0);
  const torsoLight = magic.particles.length;
  resetSystem();
  magic.attach(canvas);
  magic.torsoAura({ x: 0.5, y: 0.35 }, 1);
  const torsoStrong = magic.particles.length;
  assert('aura tronc fort > léger', torsoStrong > torsoLight, `${torsoLight} vs ${torsoStrong}`);

  resetSystem();
  magic.attach(canvas);
  magic.dust([{ x: 0.5, y: 0.4 }], 'leg', 0);   // 1 cercle par point
  const dustLight = magic.particles.length;
  resetSystem();
  magic.attach(canvas);
  magic.dust([{ x: 0.5, y: 0.4 }], 'leg', 1);   // 2 cercles par point
  const dustStrong = magic.particles.length;
  assert('dust fort = 2× dust léger', dustStrong === dustLight * 2,
    `${dustLight} vs ${dustStrong}`);

  // hipJet (hanches) : densité proportionnelle à l'intensité (3..7 émojis)
  resetSystem();
  magic.attach(canvas);
  magic.hipJet({ x: 0.5, y: 0.6 }, 0);
  const hipLight = magic.particles.length;
  resetSystem();
  magic.attach(canvas);
  magic.hipJet({ x: 0.5, y: 0.6 }, 1);
  const hipStrong = magic.particles.length;
  assert('jet hanches fort > léger', hipStrong > hipLight, `${hipLight} vs ${hipStrong}`);
  assert('jet hanches léger ≥ 3 (min 3)', hipLight >= 3, `light=${hipLight}`);
  assert('jet hanches fort ≤ 7 (max 7)', hipStrong <= 7, `strong=${hipStrong}`);

  // Gamme Fun boostée (6..14) : proportionnalité conservée
  magic.setFunBoost(true);
  magic.hipJet({ x: 0.5, y: 0.6 }, 0);
  const hipBoostLight = magic.particles.length;
  resetSystem();
  magic.attach(canvas);
  magic.hipJet({ x: 0.5, y: 0.6 }, 1);
  const hipBoostStrong = magic.particles.length;
  magic.setFunBoost(false);
  assert('jet hanches Fun fort > léger', hipBoostStrong > hipBoostLight,
    `${hipBoostLight} vs ${hipBoostStrong}`);
  assert('jet hanches Fun léger ≥ 6 (min 6)', hipBoostLight >= 6, `light=${hipBoostLight}`);
  assert('jet hanches Fun fort ≤ 14 (max 14)', hipBoostStrong <= 14, `strong=${hipBoostStrong}`);

  // Vidés au disable
  magic.setEnabled(false);
  assert('callouts vidés après disable', magic.callouts.length === 0, `len=${magic.callouts.length}`);
  magic.callout({ x: 0.5, y: 0.5 }, 'X', '#fff', 'x');
  assert('aucun callout quand désactivé', magic.callouts.length === 0);
}

/* --- 9. Lissage temporel ADAPTATIF de l'intensité (anti-clignotement densité) --- */
{
  resetSystem();
  magic.attach(canvas);
  // Seed : le 1er échantillon passe à PLEINE force (pas de ramp-in sur le 1er
  // geste d'un run — le premier clap d'une session ne doit pas être atténué).
  const s1 = magic.smooth('k', 1.0);
  assert('smooth : 1er échantillon à pleine force (seed raw)', Math.abs(s1 - 1.0) < 1e-9, `s1=${s1}`);
  // Geste constant : reste constant (pas de clignotement)
  const s2 = magic.smooth('k', 1.0);
  assert('smooth : geste constant → valeur stable', Math.abs(s2 - 1.0) < 1e-9, `s2=${s2}`);
  // Geste irrégulier : un échantillon faible est ATTUÉNU (0.2 brut → lissé > 0.2)
  const s3 = magic.smooth('k', 0.2);
  assert('smooth : échantillon faible atténué (pas de chute brutale)',
    s3 > 0.2 && s3 < s2, `s3=${s3}`);
  // Inactif (0) → décroissance progressive vers 0
  const s4 = magic.smooth('k', 0);
  const s5 = magic.smooth('k', 0);
  assert('smooth : décroît quand inactif', s5 < s4 && s4 < s3, `s4=${s4} s5=${s5}`);
  // Clés indépendantes (un geste ne pollue pas l'autre)
  magic.smooth('k', 1.0);
  const other = magic.smooth('other', 1.0);
  assert('smooth : clés indépendantes', Math.abs(other - 1.0) < 1e-9, `other=${other}`);
  // Reset par clear() (disable) — pas d'intensité héritée d'un run précédent
  magic.clear();
  const afterClear = magic.smooth('k', 1.0);
  assert('smooth : repart à pleine force après clear (pas de mémoire inter-run)',
    Math.abs(afterClear - 1.0) < 1e-9, `afterClear=${afterClear}`);

  // --- ALPHA ADAPTATIF : geste HÉSITANT vs DÉCISIF ---
  // Hésitant : le brut oscille (0 → 1 → 0 → 1…) → trend ≈ 0, jitter élevé →
  // conf ≈ 0 → alpha BAS (0.15) : la valeur lissée reste proche de la moyenne
  // et n'amplifie pas les oscillations.
  resetSystem();
  magic.attach(canvas);
  let hes = 0.5;
  for (let i = 0; i < 12; i++) hes = magic.smooth('hes', i % 2 ? 1 : 0);
  assert('alpha adaptatif : geste hésitant → forte atténuation (reste ~0.5)',
    hes > 0.4 && hes < 0.6, `hes=${hes}`);

  // Décisif : le brut MONTE de façon monotone (0.1 → 1.0) → trend ≈ jitter →
  // conf = min(1, |trend|/jitter) ≈ 1 → alpha HAUT (0.75) : la valeur suit le
  // brut avec un retard minimal (lag ≈ pas×(1-α)/α ≈ 0.033 à α=0.75).
  resetSystem();
  magic.attach(canvas);
  let dec = 0;
  for (let i = 1; i <= 10; i++) dec = magic.smooth('dec', i / 10);
  assert('alpha adaptatif : geste décisif → suit le brut (≈1.0)',
    dec > 0.9, `dec=${dec}`);
  // ...et une fois le geste stabilisé (brut constant), la valeur s'y cale.
  // L'alpha retombe vers 0,15 à l'approche (delta → 0) : la convergence est
  // asymptotique (queue lente) — 25 échantillons avec tolérance 5e-3 (marge
  // anti-flake : un alpha bas en fin de course laisse une erreur résiduelle
  // qui ne doit pas faire échouer le test si la rampe se termine un peu bas).
  for (let i = 0; i < 25; i++) dec = magic.smooth('dec', 1.0);
  assert('alpha adaptatif : brut constant → convergence vers 1.0',
    Math.abs(dec - 1.0) < 5e-3, `dec=${dec}`);
}

/* --- 7. Traînée déclenchée par un mouvement rapide de cheville (jambes) --- */
{
  resetSystem();
  magic.attach(canvas);
  const lm1 = neutralPose();
  const lm2 = neutralPose();
  lm2[27] = mk(0.75, 0.90); // cheville gauche bouge vite
  magic.processLandmarks(lm1);
  magic._procT = performance.now() - 1000; // dt 1 s → vitesse modérée
  const before = magic.particles.length;
  magic.processLandmarks(lm2);
  // speedOf(27) = |0.75-0.47|/0.5s... dt=1s → 0.28/1 = 0.28 u/s < seuil 0.45 → pas de dust
  const grew = magic.particles.length - before;
  assert('cheville lente → pas de dust (seuil)', grew < 5, `grew=${grew}`);
  // Maintenant rapide : dt court
  magic._procT = performance.now();
  const lm3 = neutralPose();
  lm3[27] = mk(0.9, 0.90);
  magic.processLandmarks(lm3); // dt ~0 → vitesse énorme → dust
  assert('cheville rapide → dust (jambes)', magic.particles.length > before, `${before}->${magic.particles.length}`);
}

magic.setEnabled(false);

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
