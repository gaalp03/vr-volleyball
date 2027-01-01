import * as THREE from 'three';
import { BALL_R, DIFFICULTIES } from './config.js';
import { solveOverNet, simulate } from './physics.js';

// Rotation in rad/s. Positive X rotation makes a ball moving toward +Z dip.
// Strike speed, sidespin and arc come from the same solver in matches and drills.
export const SERVES = {
  float: { name:'Float', spin:1, side:0, pace:1.04, margin:.29 },
  slice: { name:'Slice', spin:6, side:30, pace:.92, margin:.22 },
  topspin: { name:'Topspin', spin:34, side:3, pace:.79, margin:.13 },
};

const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
const MIX = ['float','slice','topspin','float','topspin','slice','float','slice','topspin','float'];
const LANES = [0,-.8,.7,.42,-.57,.82,-.46,.12,-.75,.58];
const DEPTHS = [0,.16,.35,-.65,.42,-.2,.7,-.74,.35,-.55];

// Quick Match can aim the free flight through a forearm-height point
// in front of the receiver. Preserve the chosen side and a little depth
// variation. The ball continues under gravity after this point.
export function inReachTarget(player, height, desired, court) {
  const x = .32*Math.tanh((desired.x-player.x)*1.6);
  const ahead = .41-.06*Math.tanh(desired.z-player.z);
  return new THREE.Vector3(
    clamp(player.x+x,-court.w/2+.24,court.w/2-.24),
    height,
    clamp(player.z-ahead,.44,court.d-.48)
  );
}

export function serveFlight(from, target, type, direction, duration, net) {
  const profile = SERVES[type];
  const spin = new THREE.Vector3(profile.spin,direction*profile.side,0);
  const shot = solveOverNet(from,target,duration*profile.pace,net.top,profile.margin,spin);
  return {hit:shot.v, spin, type};
}

// Keep the release, velocity and spin of a playable delivery. Every retry
// clones them so contacts, drag and net collisions cannot alter the next one.
export function captureServe(game, type) {
  const {pos, vel, spin} = game.ball;
  const {w,d,netH} = game.court;
  return {type, from:pos.clone(), hit:vel.clone(), spin:spin.clone(),
    w,d,netH, origin:game.ai.pos.clone(), rival:game.opponent, difficulty:game.difficulty};
}

export function sameCourt(serve, court) {
  return !!serve && ['w','d','netH'].every(k => Math.abs(serve[k]-court[k])<.001);
}

// Measure the free flight after the actual contact, with no rescue assist.
// A controlled pass rises above the head and comes down in front of the player.
export function gradePass(ball, head, court, net) {
  const h = Math.max(1,head.y);
  let peak = ball.pos.y;
  let catchable = false;
  const crossing = simulate(ball.pos,ball.vel,{net,spin:ball.spin,maxT:4,cb:(t,p,v)=>{
    peak = Math.max(p.y,peak);
    if (p.z<=0) return true;
    if (v.y<0 && p.y<=h) {
      catchable = p.z<=court.d && Math.abs(p.x)<=court.w/2 &&
        p.z<=head.z+.25 && Math.hypot(p.x-head.x,p.z-head.z)<.95;
      return true;
    }
  }});
  if (ball.vel.y<1 || peak<h+.15) return {points:10,tip:'Lift the ball above your head'};
  if (catchable) return {points:50,tip:'Ready for a second touch'};
  return {points:30,tip:crossing.pos.z<=0 ? 'Soften the pass to keep it on your side' : 'Angle your platform toward the center'};
}

export class ReceiveLab {
  constructor(type='mix', replay=null) {
    this.type = replay?.type ?? type;
    this.replay = replay;
    this.count = replay ? 5 : 10;
    this.difficulty = replay?.difficulty ?? 'normal';
    this.history = [];
    this.score = this.streak = this.bestStreak = 0;
  }
  get done() { return this.history.length >= this.count; }
  get current() { return this.type==='mix' ? MIX[this.history.length] : this.type; }
  get clean() { return this.history.filter(n=>n===50).length; }
  get contacts() { return this.history.filter(n=>n>0).length; }

  // Normalize by the number of attempts. A mixed set contains four
  // floats and three of each spin serve, so raw totals would favor floats.
  get focus() {
    if (this.type!=='mix' || !this.done || this.clean===this.count) return null;
    const scores = Object.keys(SERVES).map(type=>{
      const attempts = this.history.filter((_,i)=>MIX[i]===type);
      const mean = attempts.reduce((a,b)=>a+b,0)/attempts.length;
      return {type,mean};
    });
    scores.sort((a,b)=>a.mean-b.mean);
    if (scores[0].mean===scores.at(-1).mean) return null;
    return scores[0].type;
  }

  delivery(court) {
    if (this.replay) return {type:this.type, replay:this.replay};
    const i = this.history.length;
    const {w,d} = court;
    const scale = d>=6 ? 1.65 : 1;
    // Fixed lanes measured from centre. No drift if the user moved on the
    // preceding ball. Keep lateral travel modest in room scale.
    const x = LANES[i]*Math.min(.86*scale,w*.32);
    const z = clamp(d*.5+DEPTHS[i]*Math.min(.78*scale,d*.28),.57,d-.28);
    return {type:this.current, direction:i%2 ? -1 : 1,
      origin:new THREE.Vector2(LANES[(i+3)%this.count]*w*.35,-d-.35),
      target:new THREE.Vector3(x,BALL_R,z), duration:1.46};
  }

  add(points) {
    if (this.done) return;
    this.history.push(points);
    this.score += points;
    this.streak = points===50 ? this.streak+1 : 0;
    this.bestStreak = Math.max(this.bestStreak,this.streak);
  }

  scoreboard(phase) {
    const next = this.history.length+(phase==='point' ? 0 : 1);
    const type = this.type==='mix' ? MIX[Math.max(0,next-1)] : this.type;
    const name = SERVES[type].name;
    return {kind:'other',title:`${name.toUpperCase()}   •   ${next} / ${this.count}`,
      big:`${this.score} pts`, small:`Controlled ${this.clean}   •   Best run ${this.bestStreak}`,
      hint:phase==='serve' ? 'Face the server • Stay inside your boundary' :
        'Touch +10   •   Lift +30   •   Control +50'};
  }
}

// A rival can only learn from balls that actually cleared the net.
// Easy opponents keep their neutral base position.
export class Tactics {
  constructor(style, difficulty) {
    this.style = style;
    this.difficulty = difficulty;
    this.history = [];
    this.serves = [];
  }

  readShot(x,width) {
    if (this.history.length===6) this.history.shift();
    this.history.push(clamp(x/(width*.5),-1,1));
  }

  cover(width) {
    if (this.difficulty==='easy' || this.history.length<3) return 0;
    const avg = this.history.reduce((sum,v)=>sum+v,0)/this.history.length;
    const bias = Math.sign(avg)*Math.max(0,Math.abs(avg)-.22);
    return bias*Math.min(width*.28,this.difficulty==='hard' ? 1.35 : .8);
  }

  nextServe(player, court, random=Math.random) {
    const style = this.style;
    const roll = random();
    let type;
    if (style==='lob' || style==='short') type = roll<.78 ? 'float' : 'slice';
    else if (style==='power') type = roll<.76 ? 'topspin' : 'slice';
    else if (style==='wide') type = roll<.64 ? 'slice' : roll<.85 ? 'float' : 'topspin';
    else type = roll<.34 ? 'float' : roll<.68 ? 'slice' : 'topspin';
    const recent = this.serves;
    if (recent.length>=2 && recent[0].type===type && recent[1].type===type) {
      type = type==='slice' ? 'float' : 'slice';
    }
    const last = recent.at(-1);
    let direction = random()<.5 ? -1 : 1;
    if (Math.abs(player.x)>court.w*.13 && this.difficulty!=='easy') direction = -Math.sign(player.x);
    else if (last && last.direction===direction && random()<.77) direction *= -1;
    const diff = DIFFICULTIES[this.difficulty];
    const radius = diff.spread[1] * (court.d>=6 ? 1.4 : 1);
    const width = style==='wide' ? .86 : .28+.46*random();
    const depth = style==='short' ? -.74 : style==='lob' ? .46 : (random()-.45)*1.13;
    const x = clamp(player.x+direction*radius*width,-court.w/2+.24,court.w/2-.24);
    const z = clamp(player.z+depth*radius,.5,court.d-.25);
    const target = new THREE.Vector3(x,BALL_R,z);
    const duration = diff.lobTime[0]+(diff.lobTime[1]-diff.lobTime[0])*random();
    if (recent.length===2) recent.shift();
    recent.push({type,direction});
    return {type,direction,target,duration};
  }
}
