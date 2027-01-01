// Játék beállítások, konstansok és mentés (localStorage)

export const BALL_R = 0.105;        // röplabda sugara (m) – kerület ~66 cm
export const LINE_WIDTH = 0.06;
export const GRAVITY = 9.81;
// Légellenállás: 0.5 * rho * Cd * A / m  (rho=1.2, Cd≈0.47, A=π·r², m=0.27 kg)
// Kicsit kisebbre vesszük, hogy VR-ban jobban irányítható legyen.
export const DRAG_K = 0.028;

export const COURT_MODES = {
  small: { label: 'Room scale' },
  full: { label: 'Full court 16×8 m' },
};
export const FULL_COURT = { w: 8, d: 8 };

export const COURT_PRESETS = {
  auto:   { label: 'Auto (play area)', w: 3.5, d: 3.0 },
  small:  { label: 'Small 2.5×2.5 m', w: 2.5, d: 2.5 },
  medium: { label: 'Medium 3.5×3 m', w: 3.5, d: 3.0 },
  large:  { label: 'Large 4.5×4 m', w: 4.5, d: 4.0 },
};

export const NET_HEIGHTS = {
  low:      { label: 'Low 1.80 m', h: 1.8 },
  medium:   { label: 'Medium 2.00 m', h: 2.0 },
  women:    { label: 'Women’s 2.24 m', h: 2.24 },
  official: { label: 'Men’s 2.43 m', h: 2.43 },
};

export const DIFFICULTIES = {
  easy: {
    label: 'Easy',
    timeScale: 0.62,     // lassított idő – több időd van mozogni
    assist: 0.7,         // ütés-rásegítés (0..1)
    rescue: 0.95,        // esély, hogy a hálóba/rossz irányba menő ütést átsegíti a hálón
    reach: 0.035,        // kéz ütközési sugár növelés
    aiSpeed: 2.0,        // AI futási sebesség (m/s, játékidőben)
    aiReaction: 0.35,
    aiError: 0.2,        // AI hibázási esély
    aiAttack: 0.15,      // esély, hogy 3 érintéssel támad (nyit-feladás-leütés)
    aiSpike: 0.0,        // leütés esélye a támadáson belül
    spread: [0.25, 0.9], // mennyire messze üt tőled az AI (m)
    lobTime: [1.5, 1.9],
  },
  normal: {
    label: 'Normal',
    timeScale: 0.78,
    assist: 0.5,
    rescue: 0.75,
    reach: 0.02,
    aiSpeed: 2.8,
    aiReaction: 0.25,
    aiError: 0.12,
    aiAttack: 0.5,
    aiSpike: 0.45,
    spread: [0.5, 1.5],
    lobTime: [1.25, 1.6],
  },
  hard: {
    label: 'Hard',
    timeScale: 0.93,
    assist: 0.25,
    rescue: 0.35,
    reach: 0.01,
    aiSpeed: 3.8,
    aiReaction: 0.17,
    aiError: 0.06,
    aiAttack: 0.8,
    aiSpike: 0.75,
    spread: [0.8, 2.3],
    lobTime: [1.05, 1.4],
  },
};

export const QUALITY = {
  auto: { label: 'Auto' },
  high: { label: 'High' },
  normal: { label: 'Performance' },
};

export const TIMES = {
  sunset: { label: 'Sunset' },
  day: { label: 'Pacific Day' },
  night: { label: 'Night' },
};

/** Ha 'auto', a böngészőből tippeljük meg: Quest 3 / Pro / PC = magas, régebbi headsetek = alap. */
export function resolveQuality(q) {
  if (q === 'normal' || q === 'high') return q;
  const ua = navigator.userAgent || '';
  if (/Quest 3|Quest Pro/i.test(ua)) return 'high';
  if (/Quest|Pico|Android|Mobile/i.test(ua)) return 'normal';
  return 'high';
}

export const POINT_TARGETS = [11, 15, 21, 25];
export const SET_COUNTS = [1, 3];

const DEFAULTS = {
  difficulty: 'normal',
  courtMode: 'small', // 'small' | 'full'
  court: 'auto',
  net: 'medium',
  points: 15,
  sets: 1,
  marker: true,       // becsapódás jelző
  locomotion: false,  // joystick mozgás (alapból KI – mozogj a valóságban!)
  sound: true,
  haptics: 1,
  stickSpeed: 1,
  serveSide: 'Center',
  returns: 'auto',
  reduced: false,
  arcade: false,
  quality: 'auto',
  time: 'sunset',
};

const KEY = 'vr-roplabda-settings-v1';
const BEST_KEY = 'vr-roplabda-best-v1';

export function loadSettings() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const saved = JSON.parse(raw);
    const s = { ...DEFAULTS };
    for (const key of Object.keys(DEFAULTS)) {
      if (Object.hasOwn(saved, key)) s[key] = saved[key];
    }
    if (!Object.hasOwn(DIFFICULTIES, s.difficulty)) s.difficulty = DEFAULTS.difficulty;
    if (s.court === 'full') { s.courtMode = 'full'; s.court = DEFAULTS.court; } // régi mentés
    if (!Object.hasOwn(COURT_MODES, s.courtMode)) s.courtMode = DEFAULTS.courtMode;
    if (!Object.hasOwn(COURT_PRESETS, s.court)) s.court = DEFAULTS.court;
    if (!Object.hasOwn(NET_HEIGHTS, s.net)) s.net = DEFAULTS.net;
    if (!POINT_TARGETS.includes(s.points)) s.points = DEFAULTS.points;
    if (!SET_COUNTS.includes(s.sets)) s.sets = DEFAULTS.sets;
    if (!Object.hasOwn(QUALITY, s.quality)) s.quality = DEFAULTS.quality;
    if (!Object.hasOwn(TIMES, s.time)) s.time = DEFAULTS.time;
    if (![0.5, 0.75, 1].includes(s.stickSpeed)) s.stickSpeed = DEFAULTS.stickSpeed;
    if (![0, 0.4, 1].includes(s.haptics)) s.haptics = DEFAULTS.haptics;
    if (!['auto','reach','court'].includes(s.returns)) s.returns = DEFAULTS.returns;
    if (!['Left', 'Center', 'Right'].includes(s.serveSide)) s.serveSide = DEFAULTS.serveSide;
    for (const key of ['sound', 'locomotion', 'marker', 'reduced', 'arcade']) {
      if (typeof s[key] !== 'boolean') s[key] = DEFAULTS[key];
    }
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* privát mód */ }
}

export function loadBest() {
  const best = { challenge: 0, training: 0, keepup: 0, wins: 0, pressure: 0, receive: 0, spike: 0, block: 0, blockGuided: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(BEST_KEY));
    for (const key of Object.keys(best)) {
      if (Number.isSafeInteger(saved?.[key]) && saved[key] >= 0) best[key] = saved[key];
    }
  } catch { /* Corrupted or unavailable storage. */ }
  return best;
}

export function saveBest(b) {
  try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch { /* ignore */ }
}

/** Joystick mozgás: teljes pályán mindig bekapcsol (szobában nem lehet 8 métert gyalogolni). */
export function locomotionOn(s) {
  return !!s.locomotion || s.courtMode === 'full';
}

export function cycle(list, current, dir = 1) {
  const i = list.indexOf(current);
  return list[(i + dir + list.length) % list.length];
}
