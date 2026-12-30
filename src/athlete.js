import * as THREE from 'three';
import { clamp } from './util.js';
import { outfit, eyewear } from './kit.js';
import { AthleteRig } from './rig.js';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const DEFAULT_POLE = new THREE.Vector3(0.4, -0.35, -0.3); // könyök irány: kifelé, fel, előre

/** Két-csontos IK: vállból (S) a célba (T), a könyök a pole felé hajlik. */
function ik(S, T, l1, l2, pole, outMid, outEnd) {
  _a.subVectors(T, S);
  let L = _a.length();
  const maxL = l1 + l2 - 1e-3;
  if (L < 1e-4) _a.set(0, -1, 0);
  else _a.divideScalar(L);
  L = clamp(L, Math.abs(l1 - l2) + 0.02, maxL);
  outEnd.copy(S).addScaledVector(_a, L);
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _b.subVectors(pole, S);
  _b.addScaledVector(_a, -_b.dot(_a));
  if (_b.lengthSq() < 1e-8) {
    // When the pole lies on the limb, choose a nonparallel bend axis.
    if (Math.abs(_a.z) < .9) _b.set(0, 0, 1).addScaledVector(_a, -_a.z);
    else _b.set(0, 1, 0).addScaledVector(_a, -_a.y);
  }
  _b.normalize();
  outMid.copy(S).addScaledVector(_a, x).addScaledVector(_b, h);
}

export class Athlete {
  wear(kit) {
    if (this.number === kit.number) return;
    this.number = kit.number;
    this.kit.set(kit);
    this.rig.skin.color.setHex(kit.skin ?? 0xb57451);
  }

  constructor(o) {
    this.root = new THREE.Group();
    this.rig = new AthleteRig(this.root);
    this.kit = outfit(this.root);
    this.head = eyewear();
    this.root.add(this.head);
    this.wear(o);
    this.root.traverse(m => {
      if (m.isMesh) m.castShadow = m.receiveShadow = true;
    });
    // állapot
    this.crouch = 0.3;
    this.lean = 0.2;
    this.twist = 0;
    this.hand = [new THREE.Vector3(-0.22, 0.2, 0.3), new THREE.Vector3(0.22, 0.2, 0.3)];
    this.phase = 0;
    this.gait = 0;
    this.headYaw = 0;
    this.headPitch = 0;
    this.P = new THREE.Vector3();
    this.shoulderC = new THREE.Vector3();
    this.handWorld = [new THREE.Vector3(), new THREE.Vector3()];
    // munka vektorok
    this.v = Array.from({ length: 16 }, () => new THREE.Vector3());
    this.ankles = [this.v[13], this.v[14]];
    this.hip = [new THREE.Vector3(), new THREE.Vector3()];
    this.pole = new THREE.Vector3();
    this._tw = new THREE.Quaternion();
    this.armPole = DEFAULT_POLE.clone();
  }

  /**
   * s: { move: Vector2 (helyi sebesség x,z), jump, crouch, lean, hands: [V3,V3] (medence-relatív), look: V3|null (helyi),
   *      armsBusy, handRate, armPole: V3 (könyök irány: x kifelé, y fel, z előre) }
   */
  update(dt, s) {
    const k = 1 - Math.exp(-dt * 12);
    const kh = 1 - Math.exp(-dt * (s.handRate || 16));
    this.crouch += (s.crouch - this.crouch) * k;
    this.lean += (s.lean - this.lean) * k;
    for (let i = 0; i < 2; i++) this.hand[i].lerp(s.hands[i], kh);
    this.armPole.lerp(s.armPole || DEFAULT_POLE, k);
    const speed = s.move.length();
    const run = clamp(speed / 2.2, 0, 1);
    this.gait += (run - this.gait) * k;
    this.phase += dt * (3.0 + speed * 2.6);
    const air = Math.min(1, s.jump / .18);
    const [P, U, F, Rt, C, S0, S1, E0, E1, H0, H1, K0, K1, A0, A1, N] = this.v;

    // medence + gerinc
    const bob = Math.abs(Math.sin(this.phase)) * 0.035 * this.gait;
    P.set(0, 0.98 - this.crouch * 0.36 + bob, 0);
    const lean = this.lean + this.gait * 0.12;
    U.set(0, Math.cos(lean), Math.sin(lean));
    F.set(0, -Math.sin(lean), Math.cos(lean));
    this.twist = Math.sin(this.phase) * 0.18 * this.gait;
    Rt.set(Math.cos(this.twist), 0, -Math.sin(this.twist));
    Rt.addScaledVector(U, -Rt.dot(U)).normalize();
    this.P.copy(P);
    C.copy(P).addScaledVector(U, 0.47);
    this.shoulderC.copy(C);
    S0.copy(C).addScaledVector(Rt, -0.205);
    S1.copy(C).addScaledVector(Rt, 0.205);
    N.copy(P).addScaledVector(U, 0.53);

    // karok: célok a medencéhez képest + futás közbeni lendítés
    const swing = Math.sin(this.phase) * this.gait;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const T = i === 0 ? H0 : H1;
      T.copy(this.hand[i]).add(P);
      if (!s.armsBusy) {
        T.z += swing * side * -0.22;
        T.y += Math.abs(swing) * 0.06;
      }
      const S = i === 0 ? S0 : S1;
      const ap = this.armPole;
      const pole = _c.copy(S).addScaledVector(Rt, side * ap.x).addScaledVector(U, ap.y).addScaledVector(F, ap.z);
      ik(S, T, 0.3, 0.29, pole, i === 0 ? E0 : E1, T);
    }

    // lábak
    const stance = 0.16 + this.crouch * 0.1;
    const mdir = speed > 0.05 ? _d.set(s.move.x, 0, s.move.y).normalize() : _d.set(0, 0, 0);
    const amp = Math.min(0.42, speed * 0.17);
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const ph = this.phase + (i === 0 ? 0 : Math.PI);
      const A = i === 0 ? A0 : A1;
      A.set(side * stance, 0.069, (i === 0 ? 0.05 : -0.05) * (1 - this.gait));
      A.addScaledVector(mdir, Math.sin(ph) * amp);
      A.y += Math.max(0, Math.cos(ph)) * 0.16 * this.gait;
      A.y += .12 * air; A.z -= .08 * air;
      const hip = this.hip[i].copy(P).addScaledVector(Rt, side * 0.095).addScaledVector(U, -0.05);
      const pole = this.pole.copy(hip).addScaledVector(F, 0.6).addScaledVector(Rt, side * 0.08);
      ik(hip, A, 0.46, 0.45, pole, i === 0 ? K0 : K1, A);
    }

    this.rig.pose(0, S0, E0, H0, this.hip[0], K0, A0);
    this.rig.pose(1, S1, E1, H1, this.hip[1], K1, A1);
    this.kit.fit(0, this.hip[0], K0, S0, E0);
    this.kit.fit(1, this.hip[1], K1, S1, E1);
    this.handWorld[0].copy(H0).addScaledVector(_a.subVectors(H0,E0).normalize(), .07);
    this.handWorld[1].copy(H1).addScaledVector(_a.subVectors(H1,E1).normalize(), .07);
    _q.setFromUnitVectors(UP, U);
    this._tw.setFromAxisAngle(U, this.twist);
    this.kit.torso.position.copy(P);
    this.kit.torso.quaternion.copy(this._tw).multiply(_q);
    this.kit.waist.position.copy(P);
    this.kit.waist.rotation.set(lean * .2, this.twist * .5, 0);
    this.rig.align(1, _c.copy(P).addScaledVector(U, .608), _q);

    // fej: a célpont felé fordul
    const hc = _a.copy(N).addScaledVector(U, 0.15);
    let yaw = 0, pitch = 0;
    if (s.look) {
      _b.subVectors(s.look, hc);
      yaw = clamp(Math.atan2(_b.x, _b.z), -1.2, 1.2);
      pitch = clamp(-Math.atan2(_b.y, Math.hypot(_b.x, _b.z)), -0.7, 0.6);
    }
    this.headYaw += (yaw - this.headYaw) * k;
    this.headPitch += (pitch - this.headPitch) * k;
    this.head.position.copy(hc);
    this.head.rotation.set(this.headPitch + lean * 0.18, this.headYaw, 0, 'YXZ');
    this.rig.align(0, hc, this.head.quaternion, 1.04);
  }
}
