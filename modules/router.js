/* ============================================================
   ORI-CHALLENGE — ROUTER
   Source : ROADMAP (module router.js), TRANSITIONS.md §2
   Navigation entre écrans (forward/back), historique, transitions.
   ============================================================ */

import { state } from './state.js';
import { confirmDialog, cancelPendingConfirmation } from './confirm.js';
import { hasActiveModal, closeActiveModal } from './modal.js';

// Ordre de navigation du stack (TRANSITIONS §2.1)
const STACK_ORDER = ['splash', 'home', 'config', 'calibration', 'run', 'result'];

// Libellés d'écran annoncés aux lecteurs d'écran à chaque navigation (P3d).
const SCREEN_LABELS = {
  splash: 'Écran d’accueil',
  home: 'Accueil',
  config: 'Configuration du Challenge',
  'rythme-config': 'Configuration du Rythme',
  'fun-config': 'Configuration du Fun',
  calibration: 'Calibration',
  countdown: 'Compte à rebours',
  run: 'Session en cours',
  result: 'Résultat',
  stats: 'Statistiques',
  history: 'Historique',
  'history-detail': 'Détail de la session',
  settings: 'Réglages'
};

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
    this._morphOrigins = new Map(); // id écran -> { x, y } (point d'origine du morphing)
    this._confirmingAbandon = false;
    this._transitionTimer = null;
    this._navigationId = 0;
    this._standalone = Boolean(window.matchMedia?.('(display-mode: standalone)').matches
      || (typeof navigator !== 'undefined' && navigator.standalone));
    document.querySelectorAll('.screen').forEach((el) => {
      const visible = el.classList.contains('active');
      this._setScreenState(el, visible, visible);
    });
    // MOD-13 : nombre d'entrées d'historique navigateur au-dessus de l'entrée
    // absorbante. Invariant visé : sur l'accueil, exactement 1 (accueil posé
    // au-dessus de l'entrée absorbante). Un retour UI vers l'accueil rembobine
    // l'historique navigateur au lieu d'y laisser des entrées périmées qu'un
    // back matériel « consommait » ensuite sans effet visible.
    this._depth = 0;
    this._rewinding = false;

    // État de base pour que le 1er back matériel soit intercepté
    try { history.replaceState({ screen: null }, ''); } catch { /* ignore */ }

    // P3b : entrée « absorbante » au démarrage. Sans elle, le back matériel
    // pendant l'onboarding/splash (une seule entrée d'historique) ferait
    // quitter la page (vraie navigation) au lieu d'être intercepté.
    try { history.pushState({ screen: null, absorb: true }, ''); } catch { /* ignore */ }

    // Bouton back matériel / geste navigateur (Android, iOS) → back() interne.
    // Sans URL : on interprète le retour navigateur comme un back d'écran.
    // NB : popstate livre l'état de l'entrée ATTEINTE (pas celle quittée).
    window.addEventListener('popstate', (e) => {
      // 0) Fin d'un rembobinage déclenché par un retour UI vers l'accueil :
      //    l'entrée atteinte devient l'accueil, ce n'est pas un back utilisateur.
      if (this._rewinding) {
        this._rewinding = false;
        this._depth = 1;
        this._replaceState(this._current);
        return;
      }
      this._depth = Math.max(0, this._depth - 1);
      // 1) Un overlay est ouvert (onboarding, sheet packs, launch sheet) : le
      //    back le ferme au lieu de naviguer derrière. On re-pousse l'état
      //    courant pour que le prochain back matériel reste interceptable.
      if (closeActiveModal()) {
        this._pushState(this._current);
        return;
      }
      // 2) Racine : une PWA installée conserve l'accueil. Dans un onglet
      //    classique, le retour retrouve la page visitée avant l'application.
      if (e.state?.absorb && this._history.length === 0) {
        if (!this._standalone) {
          // Deux entrées internes séparent encore cette garde de la page
          // précédente. Dans un onglet, Retour doit pouvoir quitter l’app.
          try { history.go(-2); } catch { /* historique précédent absent */ }
          return;
        }
        try { history.pushState({ screen: null, absorb: true }, ''); } catch { /* ignore */ }
        this._depth = 1;
        return;
      }
      this.back();
    });

    // Région live globale : annonce le changement d'écran aux lecteurs d'écran
    // (P3d) — aucun écran ne peut être focus sans qu'on sache où on est.
    this._live = document.createElement('div');
    this._live.id = 'route-announcer';
    this._live.setAttribute('aria-live', 'polite');
    this._live.setAttribute('role', 'status');
    this._live.style.cssText = 'position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;';
    (document.body || document.documentElement).appendChild(this._live);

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

  _pushState(id) {
    try { history.pushState({ screen: id }, ''); this._depth++; } catch { /* ignore */ }
  }
  _replaceState(id) { try { history.replaceState({ screen: id }, ''); } catch { /* ignore */ } }

  /** MOD-13 : ramène l'historique navigateur à « accueil au-dessus de l'entrée
   *  absorbante » après un retour UI (bouton, abandon, résultat → accueil). */
  _rewindToHome() {
    if (this._depth <= 1 || this._rewinding) return;
    const steps = this._depth - 1;
    this._rewinding = true;
    try { history.go(-steps); } catch { this._rewinding = false; }
  }

  show(id, { transition = 'forward', replace = false, origin = null } = {}) {
    const target = this._el(id);
    if (!target) {
      console.warn(`[router] écran introuvable: ${id}`);
      return;
    }

    const prevEl = this._current ? this._el(this._current) : null;
    const isMorphing = transition === 'morph' || transition === 'morph-back';

    // Position du point d'origine du morphing (bouton cliqué ou mémorisé)
    const effectiveOrigin = origin || this._morphOrigins.get(id) || null;
    if (origin) {
      this._morphOrigins.set(id, origin);
    }
    if (effectiveOrigin) {
      target.style.setProperty('--morph-x', `${effectiveOrigin.x}px`);
      target.style.setProperty('--morph-y', `${effectiveOrigin.y}px`);
      if (prevEl) {
        prevEl.style.setProperty('--morph-x', `${effectiveOrigin.x}px`);
        prevEl.style.setProperty('--morph-y', `${effectiveOrigin.y}px`);
      }
    }

    const goingBack = transition === 'back' || transition === 'morph-back';
    if (!replace && !goingBack && this._current) {
      this._history.push(this._current);
      this._pushState(id);
    } else if (goingBack && id === 'home') {
      this._history = [];
      // Sur l'entrée absorbante elle-même (profondeur 0) : on la conserve.
      if (this._depth > 0) this._replaceState(id);
      this._rewindToHome();
    } else if (goingBack || replace) {
      this._replaceState(id);
    }
    // L'accueil est toujours posé AU-DESSUS de l'entrée absorbante : un back
    // matériel sur l'accueil y arrive avant le traitement PWA/onglet.
    if (id === 'home' && this._depth === 0) this._pushState(id);

    this._current = id;
    state.set({ currentScreen: id });

    // Une seule surface reste interactive, même quand deux écrans sont
    // dessinés pendant un morph. Une navigation rapide annule l'ancien timer.
    const navigationId = ++this._navigationId;
    clearTimeout(this._transitionTimer);
    document.querySelectorAll('.screen').forEach((el) => {
      el.classList.remove(
        'active', 'screen-enter-forward', 'screen-enter-back', 'screen-fade',
        'screen-exit-forward', 'screen-exit-back', 'screen-morph-enter', 'screen-morph-exit'
      );
      const visible = el === target || (isMorphing && el === prevEl);
      this._setScreenState(el, visible, el === target);
    });
    this._setScreenState(target, true, true);
    target.classList.add('active');
    if (document.body?.dataset) document.body.dataset.screen = id;

    if (prevEl && prevEl !== target && isMorphing) {
      this._setScreenState(prevEl, true, false);
      prevEl.classList.add('active');
      if (transition === 'morph') target.classList.add('screen-morph-enter');
      else prevEl.classList.add('screen-morph-exit');
      this._transitionTimer = setTimeout(() => {
        if (this._navigationId !== navigationId || prevEl === this._el(this._current)) return;
        prevEl.classList.remove('active', 'screen-morph-exit');
        this._setScreenState(prevEl, false, false);
      }, transition === 'morph' ? 420 : 400);
    } else if (prevEl && prevEl !== target) {
      prevEl.classList.remove('active');
      this._setScreenState(prevEl, false, false);
      const enterCls = transition === 'back' ? 'screen-enter-back'
        : transition === 'fade' ? 'screen-fade' : 'screen-enter-forward';
      void target.offsetWidth;
      target.classList.add(enterCls);
    }

    // P3d : le focus suit la navigation (sinon il reste sur un bouton d'un
    // écran caché) et le changement d'écran est annoncé. On ne vole pas le
    // focus si un modal est ouvert par-dessus (onboarding, sheet, confirm).
    if (!hasActiveModal()) {
      this._focusScreen(target);
    }
    this._announce(id);

    document.dispatchEvent(new CustomEvent('ori-route-changed', { detail: { screen: id } }));
  }

  _setScreenState(el, visible, interactive) {
    if (!el) return;
    el.hidden = !visible;
    el.inert = !interactive;
    el.setAttribute('aria-hidden', String(!interactive));
  }

  /** Déplace le focus vers l'écran cible (conteneur focusable, pas de scroll). */
  _focusScreen(el) {
    if (!el) return;
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    try { el.focus({ preventScroll: true }); } catch { /* ignore */ }
  }

  /** Annonce l'écran actif via la région live (double publication pour un
   *  même écran revisité — le libellé seul serait ignoré s'il est identique). */
  _announce(id) {
    if (!this._live) return;
    this._live.textContent = '';
    requestAnimationFrame(() => {
      this._live.textContent = SCREEN_LABELS[id] || `Écran ${id}`;
    });
  }

  async _confirmAbandon() {
    if (this._confirmingAbandon) return;
    this._confirmingAbandon = true;
    // P1-05 : le back matériel (popstate) a déjà dépilé l'historique navigateur avant le confirm async — on re-pousse l'état courant pour ne pas désync si l'utilisateur annule ; sur annulation on reste, sinon on navigue vers home. Push seulement si history déjà désync (popstate), sinon (bouton UI) on ne touche pas.
    try {
      if (typeof history !== 'undefined' && history.state?.screen !== this._current) {
        this._pushState(this._current);
      }
    } catch { /* ignore */ }
    // MOD-13 : la session est gelée pendant la confirmation (timer, watchdog,
    // enregistrement, compte à rebours) — chaque mode écoute `ori-session-hold`.
    // Sans ce gel, le run continuait sous la boîte de dialogue et pouvait se
    // terminer (ou le compte à rebours lancer le run) avant la réponse.
    const hold = (held) => {
      try { document.dispatchEvent(new CustomEvent('ori-session-hold', { detail: { held } })); } catch { /* ignore */ }
    };
    hold(true);
    let leave = false;
    try {
      leave = await confirmDialog({
        title: 'Abandonner la session ?',
        text: 'Ta session en cours et son replay ne seront pas conservés.',
        confirmLabel: 'Abandonner'
      });
    } finally {
      this._confirmingAbandon = false;
    }
    // « Abandonner » est honoré tant que la session est active, même si l'écran
    // a changé entre-temps (ex. countdown → run) : les hooks onBack de l'écran
    // courant remettent l'état à neuf (et lèvent le gel).
    if (leave && ACTIVE_SESSION.has(this._current)) {
      this._cleanup(this._current);
      this.show('home', { transition: 'back' });
      return;
    }
    // Annulé (ou session déjà terminée entre-temps) : la session reprend.
    hold(false);
    // P1-05 fallback : si le push pré-confirm n'a pas pu resync (ou history toujours désync), tente forward
    try {
      if (typeof history !== 'undefined' && history.state?.screen !== this._current) {
        try { history.forward(); } catch { this._pushState(this._current); }
      }
    } catch { /* ignore */ }
  }

  back() {
    if (cancelPendingConfirmation()) return;
    // P3b : un overlay ouvert (onboarding, sheet packs, confirm déjà géré
    // ci-dessus) doit se fermer au Back matériel — pas naviguer derrière.
    if (closeActiveModal()) return;
    const isMorphScreen = this._current === 'settings' || this._current === 'stats' || this._current === 'history';

    if (TERMINAL.has(this._current)) {
      void this._confirmAbandon();
      return;
    }

    let prev;
    while ((prev = this._history.pop()) && TRANSIENT.has(prev)) {}

    const leavingScreen = this._current;
    this._cleanup(leavingScreen);

    const backTrans = isMorphScreen ? 'morph-back' : 'back';
    const origin = this._morphOrigins.get(leavingScreen) || null;

    if (prev) {
      this.show(prev, { transition: backTrans, origin });
    } else if (this._current !== 'home') {
      this.show('home', { transition: backTrans, origin });
    }
  }

  get current() {
    return this._current;
  }
}

export const router = new Router();
