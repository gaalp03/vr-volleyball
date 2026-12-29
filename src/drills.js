const DAILY_KEY = 'beach-cup-daily-v1';
export const utcDay = () => Math.floor(Date.now() / 86400000);

// Shuffle five zones per block. The independent stream keeps frame timing,
// particle effects and the previous player's hits from changing the course.
export function targetSequence(seed, count) {
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const course = [];
  while (course.length < count) {
    const zones = [[0.15, 0.15], [0.85, 0.15], [0.5, 0.5], [0.15, 0.85], [0.85, 0.85]];
    while (zones.length && course.length < count) {
      const [x, z] = zones.splice(Math.floor(random() * zones.length), 1)[0];
      course.push([x + random() * 0.24 - 0.12, z + random() * 0.24 - 0.12]);
    }
  }
  return course;
}

function readDaily() {
  try { return JSON.parse(localStorage.getItem(DAILY_KEY)); }
  catch { return null; }
}

export function dailyRecord(day = utcDay(), last = readDaily()) {
  const today = last?.day === day;
  const consecutive = today || last?.day === day - 1;
  return {
    day,
    best: today && Number.isInteger(last.best) && last.best >= 0 && last.best <= 500 ? last.best : 0,
    streak: consecutive && Number.isSafeInteger(last.streak) && last.streak > 0 ? last.streak : 0,
    completed: today,
  };
}

export function finishDaily(day, score) {
  const last = readDaily();
  const prior = dailyRecord(day, last);
  const record = { day, best: Math.max(score, prior.best), streak: prior.streak + (prior.completed ? 0 : 1) };
  try {
    if (Number.isSafeInteger(last?.day) && last.day > day) return { ...record, saved: false };
    localStorage.setItem(DAILY_KEY, JSON.stringify(record));
    return { ...record, saved: true };
  } catch { return { ...record, saved: false }; }
}

export function drillState(count, course = null) {
  return { left: count, count, course, score: 0, streak: 0, bestStreak: 0, hits: 0, bullseyes: 0, inside: 0 };
}

export class ServeParty {
  constructor(players) {
    this.players = players;
    this.results = [];
    this.course = targetSequence(Math.floor(Math.random() * 4294967296), 5);
  }
  get player() { return this.results.length + 1; }
  get done() { return this.results.length === this.players; }
  get standings() {
    return this.results.slice().sort((a, b) => b.score - a.score || b.bullseyes - a.bullseyes);
  }
  get title() {
    if (!this.done) return `Player ${this.player} up next`;
    const [a, b] = this.standings;
    if (a.score === b.score && a.bullseyes === b.bullseyes) return 'Shared victory';
    return `Player ${a.player} wins!`;
  }
  finish({ score, bullseyes }) {
    this.results.push({ player: this.player, score, bullseyes });
  }
}
