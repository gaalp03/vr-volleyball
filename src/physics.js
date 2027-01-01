// Labda fizika: gravitáció, légellenállás, háló ütközés, előrejelzés, ütés-megoldó
import * as THREE from 'three';
import { BALL_R, GRAVITY, DRAG_K } from './config.js';

const _tmp = new THREE.Vector3();
const _q = new THREE.Vector3();

// The outside edge of each painted strip is the court boundary.
// Use the sand contact directly below the ball, including the line itself.
export function courtCall(p, court) {
  const side = court.w/2 - Math.abs(p.x);
  const end = court.d - Math.abs(p.z);
  const corner = side < 0 && end < 0;
  const margin = corner ? -Math.hypot(side,end) : Math.min(side,end);
  const edge = corner ? 'Corner' : side < end ?
    (p.x < 0 ? 'Left sideline' : 'Right sideline') : 'End line';
  return {inside:margin >= 0, margin, edge};
}

// A modest Magnus force makes topspin dip and sidespin bend. Angular
// velocity stays constant during free flight. Contacts change the spin.
const MAGNUS = 0.004;
const still = new THREE.Vector3();
const mid = new THREE.Vector3();
const acc = new THREE.Vector3();

function acceleration(v, spin) {
  acc.crossVectors(spin, v).multiplyScalar(MAGNUS);
  acc.addScaledVector(v, -DRAG_K * v.length());
  acc.y -= GRAVITY;
  return acc;
}

// Midpoint integration keeps the shot solver, aim marker and the live ball
// in agreement even though they run at different refresh rates.
export function stepBall(pos, vel, dt, spin = still) {
  mid.copy(vel).addScaledVector(acceleration(vel, spin), dt * 0.5);
  pos.addScaledVector(mid, dt);
  vel.addScaledVector(acceleration(mid, spin), dt);
}

/**
 * Háló ütközés. A háló a z=0 síkban van, x∈[-hw,hw], y∈[bottom,top].
 * Visszaadja az ütközési sebességet (0 ha nincs ütközés).
 */
export function collideNet(pos, vel, net) {
  const qx = Math.max(-net.hw, Math.min(net.hw, pos.x));
  const qy = Math.max(net.bottom, Math.min(net.top, pos.y));
  const dx = pos.x - qx, dy = pos.y - qy, dz = pos.z;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= BALL_R * BALL_R) return 0;
  let d = Math.sqrt(d2);
  let nx, ny, nz;
  if (d < 1e-5) {
    nx = 0; ny = 0; nz = vel.z > 0 ? -1 : 1; d = 0;
  } else {
    nx = dx / d; ny = dy / d; nz = dz / d;
  }
  pos.x = qx + nx * BALL_R;
  pos.y = qy + ny * BALL_R;
  pos.z = nz * BALL_R;
  const vn = vel.x * nx + vel.y * ny + vel.z * nz;
  if (vn >= 0) return 0;
  const onTape = qy >= net.top - 1e-4 && ny > 0.2;
  const e = onTape ? 0.35 : 0.1;       // felső szalag pattanósabb, a háló puha
  const tangentKeep = onTape ? 0.85 : 0.55;
  // érintő irányú komponens csillapítása
  const tx = vel.x - vn * nx, ty = vel.y - vn * ny, tz = vel.z - vn * nz;
  vel.x = tx * tangentKeep - e * vn * nx;
  vel.y = ty * tangentKeep - e * vn * ny;
  vel.z = tz * tangentKeep - e * vn * nz;
  return -vn;
}

/**
 * Röppálya szimuláció. cb(t, pos, vel) minden lépésben; ha true-t ad vissza, megáll.
 * Visszaadja a földet érés adatait.
 */
export function simulate(p0, v0, { net = null, maxT = 5, dt = 1 / 120, cb = null, spin = still } = {}) {
  const pos = p0.clone();
  const vel = v0.clone();
  let t = 0;
  const prior = pos.clone();
  const out = { landed: false, t: maxT, pos: null, cross: null };
  while (t < maxT) {
    prior.copy(pos);
    // Even a fast spike must not skip the net between two samples.
    const h = Math.min(dt, maxT - t, BALL_R * 0.8 / Math.max(1, Math.abs(vel.z)));
    stepBall(pos, vel, h, spin);
    if (net && collideNet(pos, vel, net) > 0) spin = spin.clone().multiplyScalar(0.5);
    const down = pos.y <= BALL_R && prior.y > BALL_R;
    const fraction = down ? (prior.y - BALL_R) / (prior.y - pos.y) : 1;
    if (!out.cross && prior.z !== 0 && prior.z * pos.z <= 0) {
      const k = prior.z / (prior.z - pos.z);
      if (k <= fraction) out.cross = { t: t + k * h, pos: prior.clone().lerp(pos, k) };
    }
    if (down) {
      pos.lerpVectors(prior, pos, fraction);
      pos.y = BALL_R;
    }
    t += h * fraction;
    if (cb && cb(t, pos, vel)) { out.t = t; out.pos = pos.clone(); out.vel = vel.clone(); return out; }
    if (pos.y <= BALL_R) {
      out.landed = true; out.t = t; out.pos = pos.clone(); out.pos.y = BALL_R; out.vel = vel.clone();
      return out;
    }
  }
  out.pos = pos.clone();
  out.vel = vel.clone();
  return out;
}

/** Hol éri el a labda a talajt. */
export function predictLanding(pos, vel, net, spin) {
  return simulate(pos, vel, { net, maxT: 6, spin });
}

/** Pozíció t idő múlva (háló nélkül). */
export function positionAt(p0, v0, T, dt = 1 / 240, spin = still) {
  const pos = p0.clone();
  const vel = v0.clone();
  let t = 0;
  while (t + dt <= T) { stepBall(pos, vel, dt, spin); t += dt; }
  if (T - t > 1e-6) stepBall(pos, vel, T - t, spin);
  return pos;
}

/**
 * Kiszámolja azt a kezdősebességet, amivel a labda `from`-ból indulva T idő múlva `target`-ben lesz
 * (légellenállással). Iteratív lövéses módszer.
 */
export function solveShot(from, target, T, spin) {
  const v = new THREE.Vector3(
    (target.x - from.x) / T,
    (target.y - from.y + 0.5 * GRAVITY * T * T) / T,
    (target.z - from.z) / T,
  );
  for (let i = 0; i < 10; i++) {
    const p = positionAt(from, v, T, 1 / 120, spin);
    _tmp.subVectors(target, p);
    if (_tmp.lengthSq() < 1e-4) break;
    v.addScaledVector(_tmp, 1.05 / T);
  }
  return v;
}

/** Repülési idő adott csúcsmagassághoz (közelítés, légellenállás nélkül). */
export function flightTimeForApex(y0, y1, apex) {
  const H = Math.max(apex, y0 + 0.05, y1 + 0.05);
  return Math.sqrt((2 * (H - y0)) / GRAVITY) + Math.sqrt((2 * (H - y1)) / GRAVITY);
}

/**
 * Lövés a háló fölött: T-t addig növeli, amíg a labda átjut a háló fölött (margin-nal).
 */
export function solveOverNet(from, target, T, netTop, margin = 0.12, spin, maxT = 3.2) {
  let t = T;
  let v = solveShot(from, target, t, spin);
  for (let i = 0; i < 14; i++) {
    const h = heightAtNet(from, v, spin, netTop);
    if (h !== null && h > netTop + BALL_R + margin) return { v, T: t };
    if (t + 0.08 > maxT) break;
    t += 0.08;
    v = solveShot(from, target, t, spin);
  }
  return { v, T: t };
}

/** Milyen magasan van a labda, amikor átlépi a z=0 síkot (null ha nem lépi át). */
export function heightAtNet(from, v, spin, tape = null) {
  if (Math.abs(v.z) < 1e-4) return null;
  const pos = from.clone();
  const vel = v.clone();
  const dt = 1 / 240;
  const s0 = Math.sign(pos.z);
  let crossing = null;
  const radius = BALL_R+.004;
  for (let t = 0; t < 4; t += dt) {
    const y = pos.y, z = pos.z;
    stepBall(pos, vel, dt, spin);
    if (crossing===null && Math.sign(pos.z)!==s0) {
      crossing = y + (pos.y-y)*z/(z-pos.z);
      if (tape===null) return crossing;
    }
    // A steep descent can clip the top tape after the centre has crossed.
    // Test the swept sphere through the entire width of the ball. A single
    // sample at z=0 misses this on short courts with a regulation-height net.
    if (tape!==null && (Math.abs(z)<radius || Math.abs(pos.z)<radius || z*pos.z<0)) {
      const dz = pos.z-z, dy = pos.y-y;
      const k = Math.max(0,Math.min(1,-(z*dz+(y-tape)*dy)/(dz*dz+dy*dy || 1)));
      if ((z+k*dz)**2 + (y-tape+k*dy)**2 < radius*radius) return -Infinity;
    }
    if (crossing!==null && Math.abs(pos.z)>radius) return crossing;
    if (pos.y<0) return null;
  }
  return null;
}

/** Legközelebbi pont egy szakaszon. */
export function closestOnSegment(p, a, b, out) {
  _q.subVectors(b, a);
  const len2 = _q.lengthSq();
  let t = len2 > 1e-9 ? _tmp.subVectors(p, a).dot(_q) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return out.copy(a).addScaledVector(_q, t);
}

// The contact pad follows the index and middle fingers. Use the same
// interpolated segment for normal hits and front-row blocks.
const fingerEnd = new THREE.Vector3();
export const FINGER_R = .021;
export function closestFinger(ball, palm, hand, alpha, out) {
  if (!hand.isHand || !hand.fingersActive || hand.selecting) return false;
  fingerEnd.lerpVectors(hand.fingerPrev,hand.handRig.fingerPad,alpha);
  closestOnSegment(ball,palm,fingerEnd,out);
  return true;
}
