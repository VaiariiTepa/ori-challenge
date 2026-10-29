/* ============================================================
   ORI-CHALLENGE — Test LOT D / MOD-16 : pile de modales
   Exécution : node tests/test-d-modal-stack.js
   Vérifie qu'ouvrir B au-dessus de A conserve A, que fermer B
   restaure le piège de focus et le focus de A, que le focus de
   retour ne tombe jamais sur un bouton désactivé, et qu'un seul
   écouteur clavier est posé quelle que soit la profondeur.
   ============================================================ */

let passed = 0, failed = 0;
function assert(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail}`); }
}

/* ---------- DOM factice minimal ---------- */
class El {
  constructor(id, { focusable = false, visible = true, cls = '' } = {}) {
    this.id = id;
    this.attrs = {};
    this.children = [];
    this.parent = null;
    this.focusableTag = focusable;
    this.visible = visible;
    this.disabled = false;
    this.cls = cls;
  }
  get isConnected() { return true; }
  append(...kids) { for (const k of kids) { k.parent = this; this.children.push(k); } return this; }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  querySelectorAll() { return this.all().filter((e) => e.focusableTag && !e.disabled); }
  querySelector(sel) { return this.all().find((e) => `#${e.id}` === sel) || null; }
  getClientRects() { return this.visible ? [1] : []; }
  hasAttribute(n) { return n in this.attrs; }
  setAttribute(n, v) { this.attrs[n] = String(v); }
  getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }
  focus() { globalThis.document.activeElement = this; }
  contains(el) { for (let e = el; e; e = e.parent) if (e === this) return true; return false; }
  closest(sel) {
    for (let e = this; e; e = e.parent) if (sel === '.screen' && e.cls === 'screen') return e;
    return null;
  }
}

const listeners = [];
globalThis.window = {
  addEventListener: (type, fn) => listeners.push({ type, fn }),
  removeEventListener: (type, fn) => {
    const i = listeners.findIndex((l) => l.type === type && l.fn === fn);
    if (i >= 0) listeners.splice(i, 1);
  }
};
const body = new El('body');
globalThis.document = { activeElement: body, body };

function key(k, shiftKey = false) {
  const ev = { key: k, shiftKey, prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() {} };
  for (const l of [...listeners]) if (l.type === 'keydown') l.fn(ev);
  return ev;
}

const { openModal, closeModal, hasActiveModal, closeActiveModal } = await import('../modules/modal.js');

/* Écran avec un bouton déclencheur */
const screen = new El('screen-home', { cls: 'screen' });
const trigger = new El('trigger', { focusable: true });
screen.append(trigger);
body.append(screen);

/* Modale A : deux boutons ; modale B : un bouton */
const A = new El('A');
const a1 = new El('a1', { focusable: true });
const a2 = new El('a2', { focusable: true });
A.append(a1, a2);
const B = new El('B');
const b1 = new El('b1', { focusable: true });
B.append(b1);
body.append(A, B);

console.log('Test LOT D — MOD-16 pile de modales');

/* 1. A puis B : A est conservée sous B */
trigger.focus();
let escA = 0, escB = 0;
openModal(A, { initialFocus: '#a2', onEscape: () => { escA++; } });
assert('A ouverte → focus initial sur a2', document.activeElement === a2);
openModal(B, { initialFocus: '#b1', onEscape: () => { escB++; } });
assert('B ouverte → focus sur b1', document.activeElement === b1);
assert('un seul écouteur keydown malgré 2 modales', listeners.filter((l) => l.type === 'keydown').length === 1,
  `n=${listeners.filter((l) => l.type === 'keydown').length}`);

/* 2. Échap cible la modale du dessus */
key('Escape');
assert('Échap → onEscape de B seulement', escB === 1 && escA === 0, `escA=${escA} escB=${escB}`);

/* 3. Fermer B restaure le focus et le piège de A */
closeModal(B);
assert('après fermeture de B : une modale reste active', hasActiveModal());
assert('focus restauré sur a2 (élément de A focalisé avant B)', document.activeElement === a2,
  `actif=${document.activeElement?.id}`);
a2.focus();
const tab = key('Tab');
assert('Tab depuis le dernier élément de A → boucle sur a1 (piège de A)', tab.prevented && document.activeElement === a1,
  `actif=${document.activeElement?.id}`);

/* 4. closeActiveModal ne ferme que le sommet */
openModal(B, { initialFocus: '#b1' });
assert('closeActiveModal → true', closeActiveModal() === true);
assert('A toujours active après closeActiveModal', hasActiveModal());
closeModal(A);
assert('plus aucune modale après fermeture de A', !hasActiveModal());
assert('écouteur keydown retiré quand la pile est vide', listeners.filter((l) => l.type === 'keydown').length === 0);
assert('focus revenu sur le déclencheur', document.activeElement === trigger, `actif=${document.activeElement?.id}`);

/* 5. Focus de retour jamais sur un bouton désactivé */
trigger.focus();
openModal(A, { initialFocus: '#a1' });
trigger.disabled = true;
closeModal(A);
assert('déclencheur désactivé → focus ailleurs que sur lui', document.activeElement !== trigger,
  `actif=${document.activeElement?.id}`);
assert('repli sur le conteneur d’écran', document.activeElement === screen, `actif=${document.activeElement?.id}`);
trigger.disabled = false;

/* 6. Fermer A (dessous) pendant que B est ouverte : B reste au sommet et,
      à sa fermeture, le focus revient au déclencheur d'origine de A. */
trigger.focus();
openModal(A, { initialFocus: '#a1' });
openModal(B, { initialFocus: '#b1' });
A.visible = false; // A masquée : ses éléments ne sont plus focalisables
a1.visible = false; a2.visible = false;
closeModal(A);
assert('B toujours active après fermeture de A dessous', hasActiveModal());
assert('focus resté dans B', document.activeElement === b1);
closeModal(B);
assert('fermeture de B → focus sur le déclencheur d’origine de A', document.activeElement === trigger,
  `actif=${document.activeElement?.id}`);
assert('pile vide', !hasActiveModal());

/* 7. Rouvrir la même modale ne l'empile pas deux fois */
openModal(B, { initialFocus: '#b1' });
openModal(B, { initialFocus: '#b1' });
closeModal(B);
assert('rouvrir la même modale ne crée pas de doublon', !hasActiveModal());

console.log(`\nRÉSULTAT : ${passed} OK, ${failed} FAIL`);
if (failed) process.exit(1);
