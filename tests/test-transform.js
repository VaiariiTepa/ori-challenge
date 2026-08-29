/* ============================================================
   ORI-CHALLENGE — Tests unitaires du transformateur (P0.A)
   Exécution : node tests/test-transform.js
   Vérifie computeVideoTransform/mapLandmark sur les ratios
   imposés (16:9, 4:3, 9:16), box portrait/paysage, avec/sans miroir.
   ============================================================ */
import { computeVideoTransform, mapLandmark, visibleSourceRect, FIT } from '../modules/transform.js';

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}
function near(a, b, eps = 0.001) { return Math.abs(a - b) <= eps; }

console.log('Test transformateur — ratios 16:9, 4:3, 9:16, box portrait/paysage, miroir');

/* --- 1. contain : la vidéo tient entière dans la box (centrée) --- */
{
  // vidéo 16:9 dans box portrait 16:9 → scale identique, pas d'offset
  const t = computeVideoTransform({ sourceWidth: 1920, sourceHeight: 1080, boxWidth: 540, boxHeight: 960, fit: FIT.CONTAIN });
  assert('contain 16:9→540x960: scale = min(540/1920,960/1080)=0.28125', near(t.scale, 540 / 1920), `scale=${t.scale}`);
  assert('contain: drawHeight = 1080*scale=303.75', near(t.drawHeight, 303.75), `dh=${t.drawHeight}`);
  assert('contain: drawWidth = boxWidth (540)', near(t.drawWidth, 540), `dw=${t.drawWidth}`);
  assert('contain: offsetY centré = (960-303.75)/2', near(t.offsetY, 328.125), `oy=${t.offsetY}`);
}
{
  const t = computeVideoTransform({ sourceWidth: 720, sourceHeight: 1280, boxWidth: 540, boxHeight: 960, fit: FIT.CONTAIN });
  assert('contain 9:16 pixel-part 720x1280 dans 540x960: scale=0.75', near(t.scale, 540 / 720), `scale=${t.scale}`);
  assert('contain 9:16: aucune barre (plein)', near(t.offsetX, 0) && near(t.offsetY, 0));
}
{
  // vidéo 640x480 (4:3) dans box portrait 540x960 : ratio 4:3 (1.333) > portrait
  // → la LARGEUR est le facteur limitant : offsetX=0, offsetY>0 (barres haut/bas)
  const t = computeVideoTransform({ sourceWidth: 640, sourceHeight: 480, boxWidth: 540, boxHeight: 960, fit: FIT.CONTAIN });
  assert('contain 4:3 box portrait: scale=min(540/640,960/480)=0.84375', near(t.scale, 0.84375), `scale=${t.scale}`);
  assert('contain 4:3: offsetX=0 (pleine largeur), offsetY>0 (barres haut/bas)', near(t.offsetX, 0) && t.offsetY > 0, `ox=${t.offsetX} oy=${t.offsetY}`);
}

/* --- 2. cover : remplit la box (crop) --- */
{
  const t = computeVideoTransform({ sourceWidth: 1920, sourceHeight: 1080, boxWidth: 540, boxHeight: 960, fit: FIT.COVER });
  assert('cover: scale = max(540/1920, 960/1080)=0.8889', near(t.scale, 960 / 1080), `scale=${t.scale}`);
  assert('cover: offsetX<0 (vidéo plus large que la box → crop latéral)', t.offsetX < 0, `ox=${t.offsetX}`);
  assert('cover: drawWidth > boxWidth', t.drawWidth > 540);
}

/* --- 3. mapLandmark au centre et aux coins → même zone que la vidéo --- */
{
  // vidéo 1920x1080 contain dans box 960x540 (16:9) → landmark (0.5,0.5) au centre de la box
  const t = computeVideoTransform({ sourceWidth: 1920, sourceHeight: 1080, boxWidth: 960, boxHeight: 540, fit: FIT.CONTAIN });
  const c = mapLandmark({ x: 0.5, y: 0.5 }, t);
  assert('centre (0.5,0.5) → (480,270)', near(c.x, 480) && near(c.y, 270), `x=${c.x} y=${c.y}`);
  // coins de l'image → coins de la vidéo contenue (dans la box)
  const tl = mapLandmark({ x: 0, y: 0 }, t);
  assert('coin (0,0) → (0,0) (pas d\'offset en 16:9 plein)', near(tl.x, 0) && near(tl.y, 0));
}

/* --- 4. Non-régression : coin mapLandmark avec offset (contain 4:3 en portrait) --- */
{
  const t = computeVideoTransform({ sourceWidth: 640, sourceHeight: 480, boxWidth: 540, boxHeight: 960, fit: FIT.CONTAIN });
  const cx = mapLandmark({ x: 0.5, y: 0.5 }, t);
  const expectedX = t.offsetX + 0.5 * t.drawWidth;
  const expectedY = t.offsetY + 0.5 * t.drawHeight;
  assert('coin centre respecte offsetX + 0.5*drawWidth', near(cx.x, expectedX) && near(cx.y, expectedY));
  // le centre du corps doit être au centre de la box (symétrie)
  assert('centre vidéo = centre box (offset compensé)', near(cx.x, boxCenterX(t)) && near(cx.y, boxCenterY(t)));
}

/* --- 5. Miroir (caméra frontale) --- */
{
  const t = computeVideoTransform({ sourceWidth: 1920, sourceHeight: 1080, boxWidth: 960, boxHeight: 540, fit: FIT.CONTAIN, mirrored: true });
  const c = mapLandmark({ x: 0.25, y: 0.5 }, t); // 25% depuis gauche
  // Sans miroir : x = 0 + 0.25*960 = 240. Avec miroir : x = boxWidth - 240 = 720
  assert('miroir: x(0.25) → 720 (reflet horizontal)', near(c.x, 720), `x=${c.x}`);
  assert('miroir: y inchangé (270)', near(c.y, 270), `y=${c.y}`);
  // La médiane du miroir doit se comporter pareil : un point à gauche devient à droite.
  // Comparer x=0.8 sans miroir → position, et x=0.2 avec miroir → même position.
  const plain = computeVideoTransform({ sourceWidth: 1920, sourceHeight: 1080, boxWidth: 960, boxHeight: 540, fit: FIT.CONTAIN, mirrored: false });
  const flipped = computeVideoTransform({ sourceWidth: 1920, sourceHeight: 1080, boxWidth: 960, boxHeight: 540, fit: FIT.CONTAIN, mirrored: true });
  const p1 = mapLandmark({ x: 0.8, y: 0.5 }, plain);   // sans miroir : 768
  const p2 = mapLandmark({ x: 0.2, y: 0.5 }, flipped); // avec miroir : 960-192=768
  assert('miroir conserve le mapping bilatéral', near(p1.x, p2.x), `${p1.x} vs ${p2.x}`);
}

/* Helpers */
function boxCenterX(t) { return (t.boxWidth || (t.offsetX * 2 + t.drawWidth)) / 2; }
function boxCenterY(t) { return (t.boxHeight || (t.offsetY * 2 + t.drawHeight)) / 2; }
function transform(props) { return computeVideoTransform(props); }

/* visibleSourceRect : le rectangle de la source réellement montré à l'écran.
   Repère de vérité pour les décisions de cadrage (P0-1, cause C1). */

const cover720 = visibleSourceRect({ sourceWidth: 720, sourceHeight: 1280, boxWidth: 360, boxHeight: 800, fit: FIT.COVER });
assert('cover 720x1280 dans 360x800 → 80 % de la largeur visible', Math.abs((cover720.x1 - cover720.x0) - 0.8) < 0.01, JSON.stringify(cover720));
assert('cover 720x1280 → 20 % rogné en X', Math.abs(cover720.croppedX - 0.2) < 0.01);
assert('cover 720x1280 → rien de rogné en Y', cover720.croppedY < 0.001);
assert('cover 720x1280 → bande centrée', Math.abs(cover720.x0 - 0.1) < 0.01 && Math.abs(cover720.x1 - 0.9) < 0.01);

const contain = visibleSourceRect({ sourceWidth: 1280, sourceHeight: 720, boxWidth: 360, boxHeight: 800, fit: FIT.CONTAIN });
assert('contain → toute la source visible', contain.croppedX < 0.001 && contain.croppedY < 0.001, JSON.stringify(contain));
assert('contain → rectangle plein', Math.abs(contain.x1 - 1) < 0.001 && Math.abs(contain.y1 - 1) < 0.001);

const exact = visibleSourceRect({ sourceWidth: 720, sourceHeight: 1280, boxWidth: 360, boxHeight: 640, fit: FIT.COVER });
assert('source et boîte au même ratio → aucun rognage', exact.croppedX < 0.001 && exact.croppedY < 0.001, JSON.stringify(exact));

assert('géométrie inconnue → null', visibleSourceRect({ sourceWidth: 0, sourceHeight: 0, boxWidth: 360, boxHeight: 800, fit: FIT.COVER }) === null);
assert('boîte vide → null', visibleSourceRect({ sourceWidth: 720, sourceHeight: 1280, boxWidth: 0, boxHeight: 0, fit: FIT.COVER }) === null);

// Le rectangle doit rester dans [0,1] même quand la source déborde largement.
const wide = visibleSourceRect({ sourceWidth: 1920, sourceHeight: 1080, boxWidth: 360, boxHeight: 800, fit: FIT.COVER });
assert('débordement → rectangle borné à [0,1]', wide.x0 >= 0 && wide.x1 <= 1 && wide.y0 >= 0 && wide.y1 <= 1, JSON.stringify(wide));

// Cohérence : le rectangle doit se déduire du même transform que le rendu.
assert('le rect expose le transform de rendu', cover720.transform && cover720.transform.scale > 0);
assert('cover → scale = max(box/source)', near(cover720.transform.scale, Math.max(360 / 720, 800 / 1280)));

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
