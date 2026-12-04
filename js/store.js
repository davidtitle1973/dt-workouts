// Local persistence (this device only). Everything lives in one localStorage key.
import { iso } from './program.js';

const KEY = 'dtw.v1';

export function defaults() {
  const today = iso(new Date());
  return {
    v: 1,
    onboarded: false,
    startDate: today,
    phase: 1,
    phaseStart: today,
    phaseHistory: [{ phase: 1, date: today }],
    settings: { voice: true, beeps: true, audioMode: 'ambient', rate: 1.0, voiceName: '' },
    sessions: [],
    mornings: {},
    checkins: [],
    loads: {},
    easyUntil: null,
    manualEasy: false,
  };
}

let state = null;

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = defaults();
      const s = JSON.parse(raw);
      state = { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
      return state;
    }
  } catch (e) { console.warn('load failed', e); }
  state = defaults();
  return state;
}

export function get() { return state || load(); }

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); }
  // Ask the browser not to evict our data (best effort).
  try { navigator.storage?.persist?.(); } catch {}
}

export function update(fn) { fn(state); save(); }

export function exportJSON() { return JSON.stringify(state, null, 2); }

export function importJSON(text) {
  const s = JSON.parse(text);
  if (!s || s.v !== 1 || !Array.isArray(s.sessions)) throw new Error('Not a DT Workouts backup file.');
  state = { ...defaults(), ...s };
  save();
}

export function reset() { state = defaults(); save(); }
