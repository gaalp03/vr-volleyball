import { TOUR } from './tour.js';

// Standalone practice scenarios. Reuse the tour athletes and tactics,
// keeping campaign unlocks and the player's match preferences separate.
export const ENDGAMES = [
  { title: 'Close it out', opponent: TOUR[0], player: 10, ai: 9, server: 'player' },
  { title: 'Break the tie', opponent: TOUR[2], player: 10, ai: 10, server: 'ai' },
  { title: 'Save the match', opponent: TOUR[3], player: 8, ai: 10, server: 'ai' },
];

export function matchSituation(player, ai, target, sets, need) {
  const high = Math.max(player,ai);
  if (high < target-1) return '';
  if (player===ai) return 'DEUCE';
  const up = player>ai ? 'player' : 'ai';
  return sets[up]+1 === need ? 'MATCH POINT' : 'SET POINT';
}

// Normalize against the active court. Preserve out-of-bounds contacts and
// leave rule violations without a landing (e.g. four touches) off the chart.
export class ShotChart {
  constructor() {
    this.dots = [];
    this.filter = 'all';
  }
  land(ball, court, hitter, inside) {
    if (hitter!=='player' && hitter!=='ai') return;
    if (this.dots.length===60) this.dots.shift();
    this.dots.push({ x:ball.x*2/court.w, z:ball.z/court.d, hitter, inside });
  }
  get visible() {
    return this.filter==='all' ? this.dots : this.dots.filter(d=>d.hitter===this.filter);
  }
}
