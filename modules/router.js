/* ============================================================
   ORI-CHALLENGE — ROUTER
   Source : ROADMAP (module router.js), TRANSITIONS.md §2
   Navigation entre écrans (forward/back), historique, transitions.
   ============================================================ */

import { state } from './state.js';

// Ordre de navigation du stack (TRANSITIONS §2.1)
const STACK_ORDER = ['splash', 'home', 'config', 'calibration', 'run', 'result'];

class Router {
  constructor() {
    this._history = []; // pile des écrans visités
    this._current = null;
  }

  _el(id) {
    return document.getElementById(`screen-${id}`);
  }

  _getScreenId(section) {
    // Retourne l'id court depuis l'élément #screen-xxx
    return section && section.id ? section.id.replace('screen-', '') : null;
  }

  show(id, { transition = 'forward', replace = false } = {}) {
    const target = this._el(id);
    if (!target) {
      console.warn(`[router] écran introuvable: ${id}`);
      return;
    }

    const prevEl = this._current ? this._el(this._current) : null;

    // Désactiver tout écran actif (couvre le splash initial au 1er show)
    document.querySelectorAll('.screen.active').forEach((el) => {
      if (el !== target) el.classList.remove('active');
    });

    // Gérer la pile d'historique
    if (!replace && this._current) {
      this._history.push(this._current);
    } else if (replace) {
      // on remplace le sommet sans pousser
    }

    // Mettre à jour l'état
    this._current = id;
    state.set({ currentScreen: id });

    // Désactiver l'écran précédent avec transition sortie
    if (prevEl && prevEl !== target) {
      prevEl.classList.remove('active');
      // classes de sortie de transition
      const exitCls =
        transition === 'back' ? 'screen-exit-back'
        : transition === 'fade' ? 'screen-fade'
        : 'screen-exit-forward';
      const enterCls =
        transition === 'back' ? 'screen-enter-back'
        : transition === 'fade' ? 'screen-fade'
        : 'screen-enter-forward';

      // Animation d'entrée sur le nouveau
      target.classList.remove('screen-enter-forward', 'screen-enter-back', 'screen-fade',
        'screen-exit-forward', 'screen-exit-back');
      // forcer reflow pour relancer animation
      void target.offsetWidth;
      target.classList.add(enterCls);
    }

    target.classList.add('active');
  }

  back() {
    if (this._history.length === 0) {
      this.show('home', { transition: 'back' });
      return;
    }
    const prev = this._history.pop();
    this.show(prev, { transition: 'back' });
  }

  get current() {
    return this._current;
  }
}

export const router = new Router();