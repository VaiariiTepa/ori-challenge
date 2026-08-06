/* ============================================================
   ORI-CHALLENGE — STATE MANAGER
   Source : ROADMAP (module state.js), PLAN-REFONTE §6.1
   État global de l'application, émettant des événements simples.
   ============================================================ */

const MODES = {
  challenge: {
    id: 'challenge',
    name: 'Ori Challenge',
    emoji: '🏆',
    tagline: 'Défie-toi, bats tes records',
    durations: [15, 30, 60],
    speedProfiles: ['standard', 'rapide', 'turbo'],
    magicDefault: false,
    countsFaarapu: true
  },
  fun: {
    id: 'fun',
    name: 'Fun',
    emoji: '😂',
    tagline: 'Défis, effets, points Fun',
    durations: [15, 30, 60],
    magicForced: true, // non désactivable
    countsFaarapu: false
  },
  rythme: {
    id: 'rythme',
    name: 'Rythmé',
    emoji: '🎵',
    tagline: 'La musique suit ton rythme',
    durations: [15, 30, 60],
    magicDefault: true,
    countsFaarapu: true
  }
};

const SPEED_PROFILES = {
  normal: { id: 'normal', label: 'Standard', threshold: 110, minAmp: 0.52 },
  rapide: { id: 'rapide', label: 'Rapide', threshold: 90, minAmp: 0.38 },
  turbo:  { id: 'turbo', label: 'Turbo', threshold: 80, minAmp: 0.28 }
};

class StateManager {
  constructor() {
    this._listeners = new Map();
    this.data = {
      currentScreen: 'splash',
      selectedMode: 'challenge',
      calibration: null,   // { calAmp, timestamp }
      isCalibrated: false
    };
  }

  on(event, fn) {
    if (!this._listeners.has(event)) this._listeners.set(event, new Set());
    this._listeners.get(event).add(fn);
  }

  emit(event, payload) {
    if (this._listeners.has(event)) {
      for (const fn of this._listeners.get(event)) fn(payload);
    }
    // Tous les événements sont aussi broadcastés
    if (this._listeners.has('*')) {
      for (const fn of this._listeners.get('*')) fn({ event, payload });
    }
  }

  set(partial) {
    const old = { ...this.data };
    Object.assign(this.data, partial);
    this.emit('change', { data: this.data, old });
    return this.data;
  }

  get() {
    return this.data;
  }

  selectMode(id) {
    if (!MODES[id]) return;
    this.set({ selectedMode: id });
  }
}

export const state = new StateManager();
export { MODES, SPEED_PROFILES };