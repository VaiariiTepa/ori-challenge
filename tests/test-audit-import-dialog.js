/* DATA-02 : les trois issues du vrai composant dialog restent distinctes. */
import strictAssert from 'node:assert/strict';
let passed = 0;
const assert = new Proxy(strictAssert, {
  apply(target, self, args) { Reflect.apply(target, self, args); passed++; },
  get(target, key) { return (...args) => { target[key](...args); passed++; }; }
});

class Element extends EventTarget {
  constructor(id = '') {
    super(); this.id = id; this.children = []; this.attrs = {}; this.disabled = false;
    const classes = new Set();
    this.classList = { add: (v) => classes.add(v), remove: (v) => classes.delete(v), contains: (v) => classes.has(v) };
  }
  get isConnected() { return true; }
  append(...children) { for (const child of children) { child.parentNode = this; this.children.push(child); } }
  insertBefore(child, before) { child.parentNode = this; this.children.splice(this.children.indexOf(before), 0, child); }
  remove() { this.parentNode.children = this.parentNode.children.filter((child) => child !== this); }
  all() { return this.children.flatMap((child) => [child, ...child.all()]); }
  querySelector(selector) { return this.all().find((el) => `#${el.id}` === selector) || null; }
  querySelectorAll() { return this.all().filter((el) => el.id.startsWith('confirm-') && ['cancel', 'accept', 'merge'].some((s) => el.id.endsWith(s))); }
  getClientRects() { return [1]; }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  getAttribute(key) { return this.attrs[key] ?? null; }
  hasAttribute(key) { return key in this.attrs; }
  focus() { document.activeElement = this; }
  closest() { return null; }
  contains(el) { return this === el || this.all().includes(el); }
  click() { this.dispatchEvent(new Event('click')); }
}
const body = new Element('body');
const overlay = new Element('confirm-overlay');
const actions = new Element('actions');
const cancel = new Element('confirm-cancel');
const accept = new Element('confirm-accept');
actions.append(cancel, accept);
overlay.append(new Element('confirm-title'), new Element('confirm-text'), actions);
body.append(overlay);
globalThis.document = { body, activeElement: body, querySelector: (s) => body.querySelector(s), createElement: () => new Element() };
globalThis.window = new EventTarget();
window.confirm = () => true;
const { chooseImportMode, confirmDialog, cancelPendingConfirmation } = await import('../modules/confirm.js');
const { closeActiveModal } = await import('../modules/modal.js');

let choice = chooseImportMode({ text: 'Une sauvegarde', empty: true });
assert.equal(accept.textContent, 'Restaurer le profil');
assert.equal(document.activeElement, cancel);
cancel.click(); assert.equal(await choice, null);
assert(overlay.classList.contains('hidden'));
assert.equal(body.querySelector('#confirm-merge'), null);

choice = chooseImportMode();
const escape = new Event('keydown', { cancelable: true });
Object.defineProperty(escape, 'key', { value: 'Escape' });
window.dispatchEvent(escape); assert.equal(await choice, null);

choice = chooseImportMode();
closeActiveModal(); assert.equal(await choice, null);
choice = chooseImportMode();
assert(cancelPendingConfirmation()); assert.equal(await choice, null);

choice = chooseImportMode();
body.querySelector('#confirm-merge').click(); assert.equal(await choice, 'merge');
choice = chooseImportMode();
assert.equal(accept.textContent, 'Remplacer');
accept.click(); assert.equal(await choice, 'replace');

choice = chooseImportMode();
assert.equal(await confirmDialog({ title: 'Effacer toutes les données ?' }), false);
assert(!overlay.classList.contains('hidden'));
cancel.click(); assert.equal(await choice, null);

let confirmed = confirmDialog();
assert.equal(body.querySelector('#confirm-merge'), null);
accept.click(); assert.equal(await confirmed, true);
confirmed = confirmDialog(); cancel.click(); assert.equal(await confirmed, false);
assert.equal(cancelPendingConfirmation(), false);

overlay.remove();
assert.equal(await confirmDialog(), true);
assert.equal(await chooseImportMode(), null);
console.log(`RÉSULTAT : ${passed} OK, 0 FAIL`);
