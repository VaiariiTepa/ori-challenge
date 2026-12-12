import assert from 'node:assert/strict';
import { createDOM, Element } from './helpers/mini-dom.js';
import { renderChoicePills, initRadioKeyboard, syncRadioGroups } from '../modules/ui-controls.js';

const { document, add } = createDOM(); globalThis.document = document;
let passed = 0;
const check = (label, fn) => { fn(); passed++; console.log(`  ✓ ${label}`); };

const choices = add('choices');
let selected = 15;
const render = () => renderChoicePills(choices, [15, 30, 60].map((value) => ({ value, label: `${value}s` })),
  (value) => value === selected, (value) => { selected = value; render(); });
render();
check('choix sélectionné et focus conservé après reconstruction', () => {
  choices.children[2].focus(); choices.children[2].click();
  assert.equal(selected, 60);
  assert.equal(document.activeElement, choices.children[2]);
  assert.equal(choices.children[2].getAttribute('aria-pressed'), 'true');
  assert.equal(choices.children[0].getAttribute('aria-pressed'), 'false');
});
check('un rendu en arrière-plan ne vole pas le focus', () => {
  const elsewhere = add('elsewhere', 'button'); elsewhere.focus(); render();
  assert.equal(document.activeElement, elsewhere);
});

const group = add('radio-group'); group.setAttribute('role', 'radiogroup');
const radios = [0, 1, 2].map((n) => {
  const radio = add(`radio-${n}`, 'button', group); radio.setAttribute('role', 'radio');
  radio.setAttribute('aria-checked', String(n === 0));
  radio.addEventListener('click', () => radios.forEach((item) => item.setAttribute('aria-checked', String(item === radio))));
  return radio;
});
initRadioKeyboard();
const key = (radio, name) => { const event = { type: 'keydown', key: name, target: radio }; radio.dispatchEvent(event); return event; };
check('un seul arrêt Tab par groupe radio', () => assert.deepEqual(radios.map((radio) => radio.tabIndex), [0, -1, -1]));
check('flèche droite choisit et focalise le suivant', () => {
  radios[0].focus(); const event = key(radios[0], 'ArrowRight');
  assert.equal(document.activeElement, radios[1]); assert.equal(event.defaultPrevented, true);
  assert.equal(radios[1].getAttribute('aria-checked'), 'true');
});
check('flèches bouclent et Home/End fonctionnent', () => {
  key(radios[1], 'End'); assert.equal(document.activeElement, radios[2]);
  key(radios[2], 'ArrowDown'); assert.equal(document.activeElement, radios[0]);
  key(radios[0], 'ArrowLeft'); assert.equal(document.activeElement, radios[2]);
  key(radios[2], 'Home'); assert.equal(document.activeElement, radios[0]);
});
check('radio désactivé ignoré et clic souris resynchronisé', () => {
  radios[1].disabled = true; key(radios[0], 'ArrowRight');
  assert.equal(document.activeElement, radios[2]);
  radios[0].click(); assert.equal(radios[0].tabIndex, 0); assert.equal(radios[2].tabIndex, -1);
  syncRadioGroups();
});

// Router réel, horloge de transition contrôlée : la vérification porte aussi
// sur l'état intermédiaire, pas seulement sur l'écran une fois stabilisé.
const window = new Element('window'); globalThis.window = window;
window.matchMedia = () => ({ matches: false });
globalThis.history = { replaceState() {}, pushState() {}, go() {} };
globalThis.CustomEvent = class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } };
globalThis.requestAnimationFrame = (fn) => { fn(); return 1; };
const timers = new Map(); let timerId = 0;
const nativeTimeout = globalThis.setTimeout, nativeClear = globalThis.clearTimeout;
globalThis.setTimeout = (fn) => { timers.set(++timerId, fn); return timerId; };
globalThis.clearTimeout = (id) => timers.delete(id);
const screens = {};
for (const id of ['splash', 'home', 'settings', 'stats']) {
  const screen = add(`screen-${id}`, 'section'); screen.className = `screen${id === 'splash' ? ' active' : ''}`; screens[id] = screen;
}
const { router } = await import('../modules/router.js');
check('initialisation : seuls le splash et ses contrôles sont exposés', () => {
  assert.equal(screens.splash.hidden, false); assert.equal(screens.splash.inert, false);
  assert.equal(screens.home.hidden, true); assert.equal(screens.home.inert, true);
});
router.show('home');
check('navigation simple : accueil actif et ancien écran masqué', () => {
  assert.equal(screens.home.hidden, false); assert.equal(screens.home.inert, false);
  assert.equal(screens.splash.hidden, true); assert.equal(screens.splash.getAttribute('aria-hidden'), 'true');
  assert.equal(document.activeElement, screens.home);
});
router.show('settings', { transition: 'morph' });
const staleTimer = [...timers.values()][0];
check('pendant morph : ancien écran visible mais inert et aria-hidden', () => {
  assert.equal(screens.home.hidden, false); assert.equal(screens.home.inert, true);
  assert.equal(screens.home.getAttribute('aria-hidden'), 'true');
  assert.equal(screens.settings.inert, false); assert.equal(document.activeElement, screens.settings);
});
router.show('home', { transition: 'morph-back' });
staleTimer();
check('ancienne transition ne masque pas un écran redevenu actif', () => {
  assert.equal(screens.home.hidden, false); assert.equal(screens.home.inert, false);
});
for (const callback of timers.values()) callback();
check('après morph : tous les écrans inactifs sont masqués et inert', () => {
  for (const [id, screen] of Object.entries(screens)) {
    assert.equal(screen.hidden, id !== 'home'); assert.equal(screen.inert, id !== 'home');
  }
});
globalThis.setTimeout = nativeTimeout; globalThis.clearTimeout = nativeClear;
console.log(`\nRÉSULTAT : ${passed} OK, 0 FAIL`);
