import * as THREE from 'three';
import { BALL_R } from './config.js';
import { solveShot, stepBall, closestFinger, FINGER_R } from './physics.js';

const clamp = THREE.MathUtils.clamp;
const palmRadius = .062;
const radius = BALL_R + palmRadius;
const a = new THREE.Vector3(), b = new THREE.Vector3();

// A front-row block needs two raised hands on the player's side. Keep a
// normal overhead set available further back and below the top of the net.
function raised(left, right, headY, top) {
  const width = Math.abs(left.x-right.x);
  return width >= .065 && width <= .59 &&
    Math.abs(left.z-right.z) < .24 && Math.abs(left.y-right.y) < .32 &&
    Math.min(left.y,right.y) >= Math.max(headY+.025,top-.045) &&
    Math.min(left.z,right.z) >= 0 && Math.max(left.z,right.z) <= .86;
}

export function blockReady(input, top) {
  const [l,r] = input.hands;
  return l.active && r.active && raised(l.palm,r.palm,input.head.y,top);
}

// The contact patch extends from the palm to the base of the fingers.
// Evaluate both patches separately so a real gap stays open.
const finger = new THREE.Vector3();
function distanceSq(p, palm, hand, alpha) {
  // Controllers assume upright fingers. Tracked hands can point across
  // the net or curl, so test the smaller moving finger pad separately.
  const dy=p.y-clamp(p.y,palm.y-.035,palm.y+(hand.isHand ? .027 : .087));
  const dist=(p.x-palm.x)**2 + (p.z-palm.z)**2 + dy*dy;
  if (!closestFinger(p,palm,hand,alpha,finger) || p.z>finger.z+.015) return dist;
  // Express both distances on the same scale for paired contacts.
  return Math.min(dist,p.distanceToSquared(finger)*(radius/(BALL_R+FINGER_R))**2);
}

export function blockContact(input, ball, top, alpha) {
  const p = ball.pos;
  if (p.z < 0 || p.z > .95 || p.y < top || ball.vel.z <= 0) return null;
  const [l,r] = input.hands;
  if (!l.active || !r.active) return null;
  a.lerpVectors(l.palmPrev,l.palm,alpha);
  b.lerpVectors(r.palmPrev,r.palm,alpha);
  if (!raised(a,b,input.head.y,top)) return null;
  const d0 = distanceSq(p,a,l,alpha), d1 = distanceSq(p,b,r,alpha);
  if (Math.min(d0,d1) > radius*radius) return null;
  const first = d0<=d1 ? l : r;
  const other = Math.max(d0,d1) <= radius*radius ? (first===l ? r : l) : null;
  const hand = first===l ? a : b;
  if (p.z > hand.z+.015) return null;
  const face = clamp((b.z-a.z)/(b.x-a.x),-.65,.65);
  const edge = other ? 0 : (p.x-hand.x)/radius;
  const lift = clamp(.15 + 1.65*(p.y-hand.y),-.08,.38);
  const normal = new THREE.Vector3(face+.55*edge,lift,-1).normalize();
  const velocity = first.vel.clone();
  if (other) velocity.lerp(other.vel,.5);
  return {first,other,normal,velocity};
}

const lanes = [0,-.23,.23,.09,-.18,.25,-.25,0];
const origins = [0,-.42,.45,-.28,.27,.12,-.1,.38];
export const BLOCK_COUNT = lanes.length;

export function blockDrive(from, top, index) {
  const spin = new THREE.Vector3(22,0,0);
  const target = new THREE.Vector3(lanes[index],top+.27,.25);
  return {spin, velocity:solveShot(from,target,.242,spin)};
}

export class BlockLab {
  constructor(eye, guided=true) {
    this.guided = guided;
    this.top = clamp(eye,1.05,2.1);
    // Keep coached sets repeatable. Match pace uses the same eight
    // attacks in a new order so a memorized lane sequence cannot help.
    this.order = lanes.map((_,i)=>i);
    if (!guided) {
      for (let i=BLOCK_COUNT-1;i>0;i--) {
        const j=Math.floor(Math.random()*(i+1));
        [this.order[i],this.order[j]]=[this.order[j],this.order[i]];
      }
    }
    this.history = [];
    this.score = this.run = this.bestRun = 0;
  }
  get done() { return this.history.length === BLOCK_COUNT; }
  get stops() { return this.history.filter(n=>n===50).length; }
  get touches() { return this.history.filter(n=>n>0).length; }
  get attack() { return this.order[this.history.length]; }
  get lane() { return lanes[this.attack]; }

  prepare(game) {
    const {ai,ball} = game;
    const i = this.attack;
    this.timer = 0;
    this.stage = 'ready';
    this.touched = false;
    this.crossed = false;
    this.closest = Infinity;
    this.missTip = 'Raise both hands as the attacker jumps';
    game.phase = 'serve';
    game.serveStage = 'block';
    game.lastToucher = null;
    game.rallyTime = 0;
    game.touchCooldown = game.contactIgnore = 0;
    game.touches.player = game.touches.ai = 0;
    game.server = 'ai';
    ai.plan = null;
    ai.pose = 'hold';
    ai.poseTimer = 2;
    ai.target.set(origins[i]+.14,-1.46);
    ball.vel.set(0,0,0);
    ball.spin.set(0,0,0);
    ball.pos.set(ai.pos.x,1.25,ai.pos.y+.32);
    ball.showMarker(null);
    ball.resetTrail();
  }

  // The self-set and attack share the regular athlete rig and jump clock.
  // Stop the set exactly at impact, even on a long XR frame.
  updateSet(game,dt) {
    const {ai,ball} = game;
    const i = this.attack;
    this.timer += dt;
    if (this.stage==='ready') {
      const t = THREE.MathUtils.smoothstep(this.timer,.85,1.25);
      ai.pose = t>.6 ? 'set' : 'hold';
      ball.pos.set(ai.pos.x,1.25+.75*t,ai.pos.y+.32-.13*t);
      if (this.timer < 1.25) return;
      this.stage = 'set';
      this.timer = 0;
      const contact = new THREE.Vector3(origins[i],2.49,-1.16);
      ai.plan = {kind:'spike', t:1.04, elapsed:0, contact};
      ai.poseTimer = .15;
      ball.vel.copy(solveShot(ball.pos,contact,ai.plan.t));
      game.audio.play('bump',ball.pos,.35);
      return;
    }
    const remaining = ai.plan.t - (this.timer-dt);
    stepBall(ball.pos,ball.vel,Math.min(dt,Math.max(0,remaining)));
    if (this.timer < ai.plan.t) return;
    this.stage = 'drive';
    ai.plan = null;
    ai.pose = 'spike';
    ai.poseTimer = .32;
    const shot = blockDrive(ball.pos,this.top,i);
    ball.vel.copy(shot.velocity);
    ball.spin.copy(shot.spin);
    ball.compress(ball.vel,ball.vel.length());
    game.audio.play('spike',ball.pos,.82);
    game.phase = 'rally';
    game.lastToucher = 'ai';
    game.touches.ai = 1;
  }

  // Keep the closest sample to the hands. Waiting until the ball lands
  // would grade the player's recovery pose instead of the attempted block.
  observe(input,p) {
    if (this.touched || p.z<0 || p.z>.85) return;
    const [left,right]=input.hands;
    if (!left.active || !right.active) return;
    const l=left.palm,r=right.palm;
    const distance=Math.abs(p.z-(l.z+r.z)*.5);
    if (distance>=this.closest) return;
    this.closest=distance;
    if (Math.min(l.y,r.y)<this.top+.025) this.missTip='Raise both hands as the attacker jumps';
    else if (p.y>Math.max(l.y,r.y)+.20) this.missTip='Cover a little higher above the tape';
    else if (p.y<Math.min(l.y,r.y)-.19) this.missTip='Lower both hands toward the tape';
    else if (p.x>Math.max(l.x,r.x)) this.missTip='Shift both hands to the right';
    else if (p.x<Math.min(l.x,r.x)) this.missTip='Shift both hands to the left';
    else if (Math.abs(l.x-r.x)<.065) this.missTip='Leave a little space between your hands';
    else if (Math.abs(l.z-r.z)>.23) this.missTip='Square both hands toward the net';
    else this.missTip='Close the gap in front of the ball';
  }

  land(inside, z) {
    if (this.done) return;
    const points = !this.touched ? 0 : !this.crossed ? 10 : inside && z<0 ? 50 : 30;
    this.score += points;
    this.history.push(points);
    this.run = points===50 ? this.run+1 : 0;
    this.bestRun = Math.max(this.run,this.bestRun);
    if (points===50) return ['STUFF BLOCK  +50','Straight back into the court'];
    if (points===30) return ['OVER  +30','Square both hands toward the court'];
    if (points===10) return ['TOUCH  +10','Hold your hands higher above the tape'];
    return ['MISSED',this.missTip];
  }

  scoreboard(phase) {
    const n = Math.min(BLOCK_COUNT, this.history.length+(phase==='point' ? 0 : 1));
    return {kind:'other',title:`BLOCK LAB   •   ${n} / ${BLOCK_COUNT}`,
      big:`${this.score} pts`,small:`Stuff blocks  ${this.stops}   •   Best run  ${this.bestRun}`,
      hint:this.guided ? 'Cover the cyan marks with both hands' : 'Read the set • Watch the hitting shoulder'};
  }
}

// Resolve the impulse in the moving hands' frame. Limit the effect of
// tracking spikes and project the rebound back into the live simulation.
export function deflectBlock(ball, contact, timeScale) {
  const {velocity,normal} = contact;
  velocity.divideScalar(timeScale).clampLength(0,4.2);
  const relative = ball.vel.clone().sub(velocity);
  const approach = relative.dot(normal);
  if (approach>=-.4) return 0;
  const before = ball.vel.clone();
  const tangent = relative.addScaledVector(normal,-approach);
  ball.spin.crossVectors(normal,tangent).multiplyScalar(.32/BALL_R).clampLength(0,40);
  ball.vel.copy(velocity).addScaledVector(tangent,.69).addScaledVector(normal,-.56*approach);
  return before.distanceTo(ball.vel);
}

// Two cyan palm guides at the intended hand position. The gap stays transparent so the
// attacker and set are visible. Disappear before the ball reaches the hands.
export function makeBlockGuide() {
  const c = document.createElement('canvas');
  c.width=512;
  c.height=256;
  const g = c.getContext('2d');
  for (const sign of [-1,1]) {
    g.save();
    g.translate(256+sign*116,128);
    g.scale(-sign,1);
    const hand = new Path2D('M -31 99 Q -32 80 -46 53 Q -56 32 -55 0 L -61 -48 Q -60 -62 -48 -59 L -37 -13 L -40 -81 Q -38 -98 -24 -88 L -15 -19 L -12 -101 Q -9 -115 3 -108 L 7 -20 L 18 -86 Q 24 -100 34 -88 L 29 -6 Q 28 17 45 -6 Q 67 -34 75 -12 L 43 44 Q 24 72 24 99 Z');
    g.lineJoin='round';
    g.lineWidth=11;
    g.strokeStyle='#01263fbb';
    g.stroke(hand);
    g.fillStyle='#22edff28';
    g.fill(hand);
    g.strokeStyle='#8cffff';
    g.lineWidth=5;
    g.stroke(hand);
    g.restore();
  }
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(.396,.198),
    new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false}));
  mesh.visible=false;
  return mesh;
}
