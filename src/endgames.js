import { courtCall } from './physics.js';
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

export function describeCall({inside, margin, edge}) {
  const cm = Math.abs(margin)*100;
  if (cm < 1e-6) return `ON THE LINE  •  ${edge}`;
  const distance = cm < 1 ? '<1 cm' : cm < 100 ? Math.round(cm)+' cm' : (cm/100).toFixed(2)+' m';
  return `${inside ? 'IN' : 'OUT'} by ${distance}  •  ${edge}`;
}

// Normalize against the active court. Preserve out-of-bounds contacts and
// leave rule violations without a landing (e.g. four touches) off the chart.
export class ShotChart {
  constructor() {
    this.dots = [];
    this.filter = 'all';
  }
  land(ball, court, hitter, call = courtCall(ball,court)) {
    if (hitter!=='player' && hitter!=='ai') return;
    if (this.dots.length===60) this.dots.shift();
    this.dots.push({ x:ball.x*2/court.w, z:ball.z/court.d, hitter, ...call,
      detail: {x:ball.x,z:ball.z,w:court.w,d:court.d} });
  }
  detail(dot) {
    const {w,d,x,z} = dot.detail;
    let edgeX = Math.max(-w/2,Math.min(w/2,x));
    let edgeZ = Math.max(-d,Math.min(d,z));
    if (dot.inside) {
      if (w/2-Math.abs(x) < d-Math.abs(z)) edgeX = x<0 ? -w/2 : w/2;
      else edgeZ = z<0 ? -d : d;
    }
    return {w,d,x,z,edgeX,edgeZ,inside:dot.inside,call:describeCall(dot)};
  }
  get visible() {
    return this.filter==='all' ? this.dots : this.dots.filter(d=>d.hitter===this.filter);
  }
}
