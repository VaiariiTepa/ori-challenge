/* Point unique des vibrations : la préférence est relue à chaque effet. */
import { getSettings } from './storage.js';

export function triggerHaptic(pattern = 15) {
  try {
    if (getSettings().haptics === false) return false;
    if (typeof navigator?.vibrate !== 'function') return false;
    return navigator.vibrate(pattern);
  } catch { return false; }
}
