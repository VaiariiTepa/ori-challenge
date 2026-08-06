/* ============================================================
   ORI-CHALLENGE — ROUTER
   Source : ROADMAP (module router.js), TRANSITIONS.md §2
   Navigation entre écrans (forward/back), historique, transitions.
   ============================================================ */

import { state } from './state.js';

// Ordre de navigation du stack (TRANSITIONS §2.1)
const STACK_ORDER = ['splash', 'home', 'config', 'calibration', 'run', 'result'];

// Écrans transitoires : on n'y "retourne" jamais via back
const TRANSIENT = new Set(['countdown', 'run']);
// Écrans actifs/terminaux : le back abandonne la session → retour accueil
const TERMINAL = new Set(['countdown', 'run', 'result']);

class Router {
  constructor() {
    this._history = []; // pile des écrans visités
    this._current = null;
    this._cleanups = new Map(); // id écran -> [fn, ...] (nettoyage au back)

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

    // Pile d'historique : on ne pousse QUE lors d'une navigation avant.
    // Un retour vers l'accueil vide la pile (reset propre).
    const goingBack = transition === 'back';
    if (!replace && !goingBack && this._current) {
      this._history.push(this._current);
      this._pushState(id);
    } else if (goingBack && id === 'home') {
      this._history = [];
      this._replaceState(id);
    } else if (goingBack || replace) {
      this._replaceState(id);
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
    // Écran actif ou terminal (countdown/run/résultat) : back = abandon → accueil.
    // show('home', {back}) vide la pile (reset) et remplace l'entrée navigateur.
    if (TERMINAL.has(this._current)) {
      this._cleanup(this._current);
      this.show('home', { transition: 'back' });
      return;
    }

    // On ne "retourne" jamais sur un écran transitoire
    let prev;
    while ((prev = this._history.pop()) && TRANSIENT.has(prev)) {}

    this._cleanup(this._current);

    if (prev) {
      this.show(prev, { transition: 'back' });
    } else if (this._current !== 'home') {
      // Pile vide : retour garanti à l'accueil
      this.show('home', { transition: 'back' });
    }
    // Déjà sur l'accueil : no-op (back non stop → on y reste)
  }

  get current() {
    return this._current;
  }
}

export const router = new Router();
