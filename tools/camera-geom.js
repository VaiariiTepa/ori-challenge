/* ============================================================
   ORI-CHALLENGE — outil de diagnostic géométrique caméra
   ------------------------------------------------------------
   Calcule, pour chaque combinaison (source caméra × boîte écran),
   la part de l'image réellement montrée à l'utilisateur et la
   part rognée par `object-fit: cover` / letterboxée par `contain`.

   Exécution :
     node tools/camera-geom.js

   Pourquoi cet outil existe :
   `modules/video.js` choisit le fit avec `resolveCameraFit()` et
   les feuilles de style appliquent ensuite `object-fit`. Les tests
   de cadrage de `modules/modes.js` (buildSignal) raisonnent, eux,
   dans le repère de l'image source. Ce script rend visible l'écart
   entre les deux repères — la cause racine C1 de l'audit
   `docs/AUDIT-CAMERA-POSE.md`.

   Règle actuelle (alignée sur modules/video.js, P4-0) :
   `resolveCameraFit()` renvoie TOUJOURS 'contain' (dimensions connues
   ou non) : le corps entier est visible, aucun rognage, et le repère
   affiché coïncide avec le repère source (letterbox uniquement).
   L'ancienne règle « cover si ratio ≤ 0,82 » est historique ; la
   colonne `cover (historique)` n'est affichée qu'à titre de
   comparaison.

   À relancer après toute modification de :
     - modules/video.js      resolveCameraFit() / buildCameraConstraintProfiles()
     - modules/transform.js  computeVideoTransform()
     - styles/*.css          .portrait-camera-frame / .run-stage
   ============================================================ */
function xform(srcW, srcH, boxW, boxH, fit) {
  const s = fit === 'cover' ? Math.max(boxW / srcW, boxH / srcH) : Math.min(boxW / srcW, boxH / srcH);
  const dw = srcW * s, dh = srcH * s;
  return { s: s, dw: dw, dh: dh, offX: (boxW - dw) / 2, offY: (boxH - dh) / 2 };
}
// Miroir de resolveCameraFit() (modules/video.js) : toujours CONTAIN.
function resolveFit() { return 'contain'; }
// Part rognée qu'aurait produite l'ancienne règle COVER (comparaison).
function legacyCoverCrop(sw, sh, bw, bh) {
  var t = xform(sw, sh, bw, bh, 'cover');
  return {
    l: 1 - Math.min(1, bw / (t.s * sw)),
    h: 1 - Math.min(1, bh / (t.s * sh))
  };
}

// Boîte réelle = width: min(100vw, 100dvh*9/16); height: 100%
var boxes = [
  ['iPhone 9:19.5 plein ecran', 390, 844],
  ['Android 9:20 plein ecran', 360, 800],
  ['Ecran 9:16 strict', 360, 640]
];
var sources = [
  ['Frontale portrait 720x1280', 720, 1280],
  ['Frontale portrait 4:3 480x640', 480, 640],
  ['Frontale portrait 1080x1920', 1080, 1920],
  ['Webcam PC 1280x720 paysage', 1280, 720],
  ['Webcam PC 640x480 paysage', 640, 480],
  ['iOS natif paysage 1920x1080', 1920, 1080]
];

boxes.forEach(function (b) {
  var bw = b[1], bh = b[2];
  console.log('\n===== ' + b[0] + '  boite ' + bw + 'x' + bh + ' (ratio ' + (bw / bh).toFixed(3) + ') =====');
  sources.forEach(function (src) {
    var sw = src[1], sh = src[2];
    var fit = resolveFit(sw, sh);
    var t = xform(sw, sh, bw, bh, fit);
    // fraction de l'image SOURCE réellement visible
    var vw = Math.min(1, bw / (t.s * sw));
    var vh = Math.min(1, bh / (t.s * sh));
    var legacy = legacyCoverCrop(sw, sh, bw, bh);
    console.log('  ' + src[0].padEnd(30) + ' fit=' + fit.padEnd(8) +
      ' visible=' + (vw * 100).toFixed(0).padStart(3) + '%L x ' + (vh * 100).toFixed(0).padStart(3) + '%H' +
      '  cropL=' + ((1 - vw) * 100).toFixed(0).padStart(3) + '%' +
      '  cropH=' + ((1 - vh) * 100).toFixed(0).padStart(3) + '%' +
      '  imgH=' + t.dh.toFixed(0).padStart(5) + 'px/' + bh +
      '  | cover (historique) cropL=' + (legacy.l * 100).toFixed(0).padStart(3) + '%' +
      ' cropH=' + (legacy.h * 100).toFixed(0).padStart(3) + '%');
  });
});

/* Conséquence sur le cadrage : le test fullBodyFramed exige nez.y<0.18 ET cheville.y>0.75
   dans le repère SOURCE. En CONTAIN (règle actuelle), toute la source est visible :
   rect visible = [0,1] × [0,1], la zone demandée est celle que l'utilisateur voit.
   (Sous l'ancienne règle COVER, le haut/bas rogné rendait cette zone invisible.) */
console.log('\n--- Zone source requise par fullBodyFramed vs zone visible (Android 9:20) ---');
var bw = 360, bh = 800;
[[720, 1280], [480, 640], [1280, 720]].forEach(function (s) {
  var sw = s[0], sh = s[1];
  var fit = resolveFit(sw, sh);
  var t = xform(sw, sh, bw, bh, fit);
  // rectangle visible en coords source normalisées
  var x0 = -t.offX / (t.s * sw), x1 = (bw - t.offX) / (t.s * sw);
  var y0 = -t.offY / (t.s * sh), y1 = (bh - t.offY) / (t.s * sh);
  console.log('  source ' + sw + 'x' + sh + ' fit=' + fit +
    ' -> rect visible source  x[' + x0.toFixed(2) + ',' + x1.toFixed(2) + ']  y[' + y0.toFixed(2) + ',' + y1.toFixed(2) + ']');
  console.log('     test app: nez.y<0.18 (haut) ET cheville.y>0.75 (bas) -> exigence calculee sur la SOURCE entiere ;' +
    ' part de la source visible a l ecran : y[' + Math.max(0, y0).toFixed(2) + ',' + Math.min(1, y1).toFixed(2) + ']' +
    ' (valeurs hors [0,1] = bandes letterbox)');
});

/* Taille du sujet apres redimensionnement MediaPipe (detector 224x224, landmarker 256x256) */
console.log('\n--- Taille du sujet en entree du reseau (detector 224x224) ---');
console.log('  MediaPipe redimensionne la SOURCE entiere vers 224x224 (detector) puis 256x256 (landmarker).');
[[720, 1280, 0.9], [720, 1280, 0.6], [720, 1280, 0.35], [1280, 720, 0.35]].forEach(function (r) {
  var sh = r[1], frac = r[2];
  var px = sh * frac;                 // hauteur du corps en pixels source
  var at224 = px * (224 / sh);        // apres downscale vers 224 cote court
  console.log('  source ' + r[0] + 'x' + sh + ', corps = ' + (frac * 100) + '% de la hauteur -> ' +
    px.toFixed(0) + ' px source, ~' + at224.toFixed(0) + ' px cote court apres resize 224');
});
