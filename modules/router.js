/* ============================================================
   ORI-CHALLENGE — ROUTER
   Source : ROADMAP (module router.js), TRANSITIONS.md §2
   Navigation entre écrans (forward/back), historique, transitions.
   ============================================================ */

import { state } from './state.js';
import { confirmDialog, cancelPendingConfirmation } from './confirm.js';

// Ordre de navigation du stack (TRANSITIONS §2.1)
const STACK_ORDER = ['splash', 'home', 'config', 'calibration', 'run', 'result'];

// Écrans transitoires : on n'y "retourne" jamais via back
const TRANSIENT = new Set(['countdown', 'run']);
// Écrans actifs/terminaux : le back abandonne la session → retour accueil
const ACTIVE_SESSION = new Set(['countdown', 'run']);
const TERMINAL = new Set(['countdown', 'run']);

class Router {
  constructor() {
    this._history = []; // pile des écrans visités
    this._current = null;
    this._cleanups = new Map(); // id écran -> [fn, ...] (nettoyage au back)
    this._confirmingAbandon = false;

    // Bouton back matériel / geste navigateur (Android, iOS) → back() interne.
    // Sans URL : on interprète le retour navigateur comme un back d'écran.
    window.addEventListener('popstate', () => this.back());

    // État de base pour que le 1er back matériel soit intercepté
    try { history.replaceState({ screen: null }, ''); } catch { /* ignore */ }

    // Hook debug/tests (cohérent avec window.__lastLm)
    if (typeof window !== 'undefined') window.__router = this;
  }

  _el(id) {
    return document.getElementById(`screen-${id}`);
  }

  _getScreenId(section) {
    // Retourne l'id court depuis l'élément #screen-xxx
    return section && section.id ? section.id.replace('screen-', '') : null;
  }

  /** Enregistre un nettoyage exécuté quand on quitte cet écran via back(). */
  onBack(id, fn) {
    const list = this._cleanups.get(id) || [];
    list.push(fn);
    this._cleanups.set(id, list);
  }

  _cleanup(id) {
    for (const fn of this._cleanups.get(id) || []) {
      try { fn(); } catch { /* le cleanup ne doit jamais casser la navigation */ }
    }
  }

  _pushState(id) { try { history.pushState({ screen: id }, ''); } catch { /* ignore */ } }
  _replaceState(id) { try { history.replaceState({ screen: id }, ''); } catch { /* ignore */ } }

  show(id, { transition = 'forward', replace = false, origin = null } = {}) {
    const target = this._el(id);
    if (!target) {
      console.warn(`[router] écran introuvable: ${id}`);
      return;
    }

    const prevEl = this._current ? this._el(this._current) : null;
    const isMorphing = transition === 'morph' || transition === 'morph-back';

    // Position du point d'origine du morphing (bouton cliqué)
    if (origin) {
      target.style.setProperty('--morph-x', `${origin.x}px`);
      target.style.setProperty('--morph-y', `${origin.y}px`);
      if (prevEl) {
        prevEl.style.setProperty('--morph-x', `${origin.x}px`);
        prevEl.style.setProperty('--morph-y', `${origin.y}px`);
      }
    }

    // Retirer active des autres écrans (sauf en cas de morphing pour superposition pendant l'anim)
    document.querySelectorAll('.screen.active').forEach((el) => {
      if (el !== target && !isMorphing) el.classList.remove('active');
    });

    const goingBack = transition === 'back' || transition === 'morph-back';
    if (!replace && !goingBack && this._current) {
      this._history.push(this._current);
      this._pushState(id);
    } else if (goingBack && id === 'home') {
      this._history = [];
      this._replaceState(id);
    } else if (goingBack || replace) {
      this._replaceState(id);
    }

    this._current = id;
    state.set({ currentScreen: id });

    // Nettoyer les classes de transitions précédentes
    document.querySelectorAll('.screen').forEach((el) => {
      if (el !== target && !isMorphing) el.classList.remove('active');
      el.classList.remove(
        'screen-enter-forward', 'screen-enter-back', 'screen-fade',
        'screen-exit-forward', 'screen-exit-back',
        'screen-morph-enter', 'screen-morph-exit'
      );
    });

    if (prevEl && prevEl !== target) {
      if (transition === 'morph') {
        prevEl.classList.add('active');
        target.classList.add('active', 'screen-morph-enter');
        setTimeout(() => {
          if (this._current === id) {
            prevEl.classList.remove('active');
          }
        }, 420);
      } else if (transition === 'morph-back') {
        target.classList.add('active');
        prevEl.classList.add('active', 'screen-morph-exit');
        setTimeout(() => {
          prevEl.classList.remove('active', 'screen-morph-exit');
        }, 400);
      } else {
        prevEl.classList.remove('active');
        const enterCls =
          transition === 'back' ? 'screen-enter-back'
          : transition === 'fade' ? 'screen-fade'
          : 'screen-enter-forward';
        void target.offsetWidth;
        target.classList.add('active', enterCls);
      }
    } else {
      target.classList.add('active');
    }

    document.dispatchEvent(new CustomEvent('ori-route-changed', { detail: { screen: id } }));
  }

  async _confirmAbandon() {
    if (this._confirmingAbandon) return;
    this._confirmingAbandon = true;
    const leave = await confirmDialog({
      title: 'Abandonner la session ?',
      text: 'Ta session en cours et son replay ne seront pas conservés.',
      confirmLabel: 'Abandonner'
    });
    this._confirmingAbandon = false;
    if (!leave || !ACTIVE_SESSION.has(this._current)) return;
    this._cleanup(this._current);
    this.show('home', { transition: 'back' });
  }

  back() {
    if (cancelPendingConfirmation()) return;
    const isSettings = this._current === 'settings';

    if (TERMINAL.has(this._current)) {
      void this._confirmAbandon();
      return;
    }

    let prev;
    while ((prev = this._history.pop()) && TRANSIENT.has(prev)) {}

    this._cleanup(this._current);

    const backTrans = isSettings ? 'morph-back' : 'back';

    if (prev) {
      this.show(prev, { transition: backTrans });
    } else if (this._current !== 'home') {
      this.show('home', { transition: backTrans });
    }
  }

  get current() {
    return this._current;
  }
}

export const router = new Router();
