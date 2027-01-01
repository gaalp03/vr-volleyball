// Játékos bemenet: VR kontrollerek / kézkövetés, ütközők (tenyér + alkar), sebesség, haptika, középre állítás
import * as THREE from 'three';
import { locomotionOn } from './config.js';
import { ArmSleeve, solveArm } from './arms.js';
import { HandRig } from './hand.js';
import { Pinch } from './gestures.js';

const COL_NORMAL = new THREE.Color(0.25, 0.85, 1.6);
const COL_PLATFORM = new THREE.Color(0.3, 1.6, 0.55);
const COL_BLOCK = new THREE.Color(.10, 1.65, 1.85);
const COL_SET = new THREE.Color(1.6, 1.25, 0.3);
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();

class HandState {
  constructor(index) {
    this.index = index;
    this.handedness = 'none';
    this.source = null;
    this.connected = false;
    this.isHand = false;
    this.active = false;          // van érvényes póz ebben a frame-ben
    this.palm = new THREE.Vector3();
    this.palmPrev = new THREE.Vector3();
    this.fingerPrev = new THREE.Vector3();
    this.fingersActive = false;
    this.pinch = new Pinch();
    this.elbow = new THREE.Vector3();
    this.elbowPrev = new THREE.Vector3();
    this.wrist = new THREE.Vector3();
    this.shoulder = new THREE.Vector3();
    this.armAxis = new THREE.Vector3();
    this.vel = new THREE.Vector3();     // tenyér sebesség (valós m/s, világ)
    this.elbowVel = new THREE.Vector3();
    this.samples = Array.from({ length: 2 }, () => ({
      palm: new THREE.Vector3(), elbow: new THREE.Vector3(), time: 0,
    }));
    this.sampleIndex = 0;
    this.squeezing = false;
    this.selecting = false;
    this.buttonsPrev = [];
    this.fresh = true;
  }
}

// Beyond an edge, allow movement back in, with no snap to the line.
export function restrictStep(position, delta, min, max) {
  if (delta > 0) return Math.min(delta, Math.max(0, max - position));
  return Math.max(delta, Math.min(0, min - position));
}

// A hitter can keep the guide hand raised while the other accelerates
// toward the net. Only combine the palms when neither swing dominates.
export function isOverheadSet(a,b,eyeHeight) {
  if (Math.min(a.palm.y,b.palm.y)<=eyeHeight-.08 || a.palm.distanceToSquared(b.palm)>=.45**2) return false;
  const forward=-Math.min(a.vel.z,b.vel.z);
  const difference=Math.abs(a.vel.z-b.vel.z);
  return forward<1 || difference<=Math.max(.8,forward*.55);
}

export class PlayerInput {
  constructor(renderer, scene, camera, rig) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.rig = rig;
    this.handsOnly = true;
    this.hands = [new HandState(0), new HandState(1)];
    this.listeners = {};
    this.head = new THREE.Vector3(0, 1.65, 1.5);
    this.localHead = new THREE.Vector3();
    this.localForward = new THREE.Vector3();
    this.fwd = new THREE.Vector3(0, 0, -1);
    this.right = new THREE.Vector3(1, 0, 0);
    this.platform = { active: false, normal: new THREE.Vector3(0, 1, 0) };
    this.setPose = false;
    this.time = 0;

    // Quest can expose two controllers and two XRHands at the same time.
    // Allocate just two skins, independent of the order of the XR sources.
    this.slots = Array.from({length:4}, (_,i) => this.setupSlot(i));
    for (const h of this.hands) this.setupVisuals(h);
  }

  on(name, fn) { (this.listeners[name] ||= []).push(fn); }
  emit(name, ...args) { (this.listeners[name] || []).forEach((f) => f(...args)); }

  setupSlot(i) {
    const xr = this.renderer.xr;
    const controller = xr.getController(i);
    const grip = xr.getControllerGrip(i);
    const handObj = xr.getHand(i);
    const slot = {controller,grip,handObj,source:null};
    this.rig.add(controller,grip,handObj);
    controller.addEventListener('connected', e => {
      slot.source = e.data;
      this.bindSources();
    });
    controller.addEventListener('disconnected', () => {
      slot.source = null;
      this.bindSources();
    });
    for (const down of [true,false]) {
      const select = down ? 'selectstart' : 'selectend';
      controller.addEventListener(select, () => {
        const h = this.hands.find(h=>h.connected && h.controller===controller);
        if (!h) return;
        if (h.isHand) { h.pinch.native = down; return; }
        h.selecting = down;
        this.emit(select,h);
      });
      const squeeze = down ? 'squeezestart' : 'squeezeend';
      controller.addEventListener(squeeze, () => {
        const h = this.hands.find(h=>h.connected && h.controller===controller);
        if (!h || h.isHand) return;
        h.squeezing = down;
        this.emit(squeeze,h);
      });
    }
    return slot;
  }

  bindSources() {
    const available = this.slots.filter(({source}) => source &&
      (source.hand || (!this.handsOnly && source.targetRayMode==='tracked-pointer')));
    available.sort((a,b) => Number(!!b.source.hand)-Number(!!a.source.hand));
    const selected = ['left','right'].map(side=>available.find(s=>s.source.handedness===side));
    for (const h of this.hands) {
      const slot = selected[h.index] ||= available.find(s=>!selected.includes(s) &&
        (!s.source.handedness || s.source.handedness==='none'));
      const source = slot?.source ?? null;
      if (source===h.source && (!slot || slot.controller===h.controller)) continue;
      this.pinchTime = 0;
      if (h.isHand && h.selecting) this.emit('selectcancel',h);
      h.pinch.reset();
      h.buttonsPrev = [];
      h.active = h.selecting = h.squeezing = h.poking = h.fingersActive = false;
      h.glove.visible = h.sleeve.visible = h.laser.visible = false;
      h.fresh = true;
      h.source = source;
      h.connected = !!source;
      h.isHand = !!source?.hand;
      h.handedness = source?.handedness || 'none';
      if (slot) {
        h.controller = slot.controller;
        h.grip = slot.grip;
        h.handObj = slot.handObj;
        h.controller.add(h.laser);
        h.laser.visible = !!this.laserEnabled && source.targetRayMode==='tracked-pointer';
      }
    }
  }

  setupVisuals(h) {
    const {controller,grip,handObj} = this.slots[h.index];
    h.controller = controller;
    h.grip = grip;
    h.handObj = handObj;
    h.gloveMat = new THREE.MeshStandardMaterial({ color: 0xb77b5d, vertexColors: true, roughness: .63 });
    h.sleeveMat = new THREE.MeshStandardMaterial({ color: COL_NORMAL, roughness: .67 });
    h.flash = 0;
    h.handRig = new HandRig(this.scene, h.gloveMat);
    h.glove = h.handRig.root;
    h.sleeve = new ArmSleeve(h.sleeveMat);
    h.sleeve.visible = false;
    this.scene.add(h.sleeve);

    // lézer (menühöz)
    const laserGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
    const laser = new THREE.Line(laserGeo, new THREE.LineBasicMaterial({ color: new THREE.Color(0.4, 1.2, 2.0), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    laser.scale.z = 3;
    laser.visible = false;
    controller.add(laser);
    h.laser = laser;
  }

  // Three's user camera inherits the first view. Use the midpoint of the
  // two tracked eyes in reference space, independent of the rig's old pose.
  readLocalHead() {
    const xr = this.renderer.xr;
    const eyes = xr.isPresenting && xr.getCamera().cameras;
    const first = eyes?.[0] || this.camera;
    this.localHead.copy(first.position);
    _q.copy(first.quaternion);
    if (eyes?.[1]) {
      this.localHead.lerp(eyes[1].position,.5);
      _q.slerp(eyes[1].quaternion,.5);
    }
    const f = this.localForward.set(0,0,-1).applyQuaternion(_q);
    f.y = 0;
    // Keep yaw well-defined even when looking at the floor.
    if (f.lengthSq()<1e-4) {
      _v.set(1,0,0).applyQuaternion(_q);
      f.set(_v.z,0,-_v.x);
    }
    f.normalize();
  }

  updateHead() {
    this.readLocalHead();
    this.head.copy(this.localHead).applyQuaternion(this.rig.quaternion).add(this.rig.position);
    this.fwd.copy(this.localForward).applyQuaternion(this.rig.quaternion);
    this.right.set(-this.fwd.z, 0, this.fwd.x);
  }

  shoulder(side, out) {
    return out.copy(this.head).addScaledVector(UP, -0.26).addScaledVector(this.right, side * 0.18).addScaledVector(this.fwd, -0.06);
  }

  // Apply virtual travel before reading world-space hand positions. Never clamp
  // a tracked head pose or move the camera to compensate for a physical step.
  moveStick(dt, settings) {
    for (const hand of this.hands) {
      const axes = hand.source?.gamepad?.axes;
      if (hand.isHand || !hand.grip.visible || !axes || axes.length < 4) continue;
      const x = axes[2], y = axes[3];
      const length = Math.hypot(x, y);
      if (length <= 0.2) continue;
      const max = settings.courtMode === 'full' ? 3.2 : 2.2;
      const travel = Math.min(1, (length - 0.2) / 0.8) * dt * max * settings.stickSpeed;
      const delta = _v.copy(this.right).multiplyScalar(x).addScaledVector(this.fwd, -y)
        .multiplyScalar(travel / length);
      const edge = this.court.w / 2 + 1;
      delta.x = restrictStep(this.head.x, delta.x, -edge, edge);
      delta.z = restrictStep(this.head.z, delta.z, 0.35, this.court.d + 1);
      this.rig.position.add(delta);
      this.head.add(delta);
      // Translate velocity history as well, so moving on the stick doesn't
      // count as swinging. Preserve the previous pose for swept collisions.
      for (const h of this.hands) {
        for (const sample of h.samples) {
          sample.palm.add(delta);
          sample.elbow.add(delta);
        }
      }
      break;
    }
  }

  /** Minden frame elején: kézpozíciók, sebességek, testtartás. */
  update(dt, settings, playing = false, stationary = false) {
    this.time += dt;
    this.updateHead();
    if (playing && !stationary && this.court && locomotionOn(settings)) this.moveStick(dt, settings);
    for (const h of this.hands) {
      h.palmPrev.copy(h.palm);
      h.elbowPrev.copy(h.elbow);
      h.active = false;
      if (!h.connected) { h.glove.visible = false; h.sleeve.visible = false; continue; }

      let ok = false;
      if (h.isHand) {
        const rig = h.handRig;
        const extended = h.fingersActive;
        h.fingerPrev.copy(rig.fingerPad);
        ok = rig.track(h.handObj,h.wrist,h.palm,h.handedness==='right');
        // Tracking can return at a different location. Never turn a pose
        // discontinuity into a high-speed swing across the court.
        if (ok && h.palm.distanceToSquared(h.palmPrev) > .32**2) h.fresh = true;
        h.fingersActive = ok && rig.extended;
        if (!extended || h.fresh) h.fingerPrev.copy(rig.fingerPad);
      } else if (h.grip.visible !== false) {
        h.grip.getWorldPosition(h.palm);
        h.handRig.grip(h.grip, h.wrist, h.handedness === 'right');
        ok = true;
      }
      h.glove.visible = ok;
      if (!ok) { h.fresh = true; h.glove.visible = false; h.sleeve.visible = false; continue; }
      h.active = true;

      // alkar / könyök becslés a váll felől
      const side = h.handedness === 'left' ? -1 : h.handedness === 'right' ? 1 :
        Math.sign(_v.subVectors(h.palm,this.head).dot(this.right)) || 1;
      this.shoulder(side,h.shoulder);
      solveArm(h.wrist,h.shoulder,side,this.right,this.fwd,h.elbow,h.armAxis);
      h.sleeve.fit(h.wrist,h.elbow,h.shoulder,h.armAxis);

      // Compare to two frames ago without allocating vectors every frame.
      if (h.fresh) {
        h.palmPrev.copy(h.palm);
        h.elbowPrev.copy(h.elbow);
        for (const sample of h.samples) {
          sample.palm.copy(h.palm);
          sample.elbow.copy(h.elbow);
          sample.time = this.time;
        }
        h.fresh = false;
      }
      const previous = h.samples[h.sampleIndex];
      const elapsed = Math.max(0.001, this.time - previous.time);
      h.vel.subVectors(h.palm, previous.palm).divideScalar(elapsed);
      h.elbowVel.subVectors(h.elbow, previous.elbow).divideScalar(elapsed);
      previous.palm.copy(h.palm);
      previous.elbow.copy(h.elbow);
      previous.time = this.time;
      h.sampleIndex = 1 - h.sampleIndex;
      // pózból jövő sebesség, ha a rendszer adja (pontosabb)
      if (!h.isHand && h.grip.hasLinearVelocity && h.grip.linearVelocity) {
        this.rig.getWorldQuaternion(_q);
        _v.copy(h.grip.linearVelocity).applyQuaternion(_q);
        h.vel.lerp(_v, 0.6);
      }

    }

    // testtartás felismerés: alkar-alátét (alás) és kosárérintés (feladás)
    const [a, b] = this.hands;
    this.platform.active = false;
    this.setPose = false;
    if (a.active && b.active) {
      const sep = a.palm.distanceTo(b.palm);
      const lowY = this.head.y - 0.25;
      if (sep < 0.24 && a.palm.y < lowY && b.palm.y < lowY) {
        // alkar irány átlaga (kéz → könyök)
        _v.subVectors(a.elbow, a.palm).add(_v2.subVectors(b.elbow, b.palm)).normalize();
        const n = this.platform.normal.crossVectors(this.right, _v);
        // Coincident joints or crossed arms can leave no reliable plane.
        if (n.lengthSq() < .001) n.set(0,1,0);
        else n.normalize();
        if (n.y < 0) n.negate();
        this.platform.active = true;
      } else this.setPose = isOverheadSet(a,b,this.head.y);
    }

    // Color feedback lives on the wristband so the skin stays naturally lit.
    const want = this.blocking ? COL_BLOCK : this.platform.active ? COL_PLATFORM : this.setPose ? COL_SET : COL_NORMAL;
    const kc = 1 - Math.exp(-dt * 10);
    for (const h of this.hands) {
      h.flash = Math.max(0, h.flash - dt * 4);
      h.sleeveMat.color.lerp(want, kc);
      h.sleeveMat.emissive.copy(h.sleeveMat.color).multiplyScalar(.12 + 2*h.flash*h.flash);
      h.gloveMat.emissive.copy(h.sleeveMat.color).multiplyScalar(.24*h.flash*h.flash);
    }

    // Resolve both pinches before either can start a toss. A lost
    // fingertip cancels the gesture without synthesizing a release.
    for (const h of this.hands) {
      if (!h.isHand) continue;
      h.gesture = h.pinch.update(h.active ? h.handRig.gap : NaN,dt);
      h.selecting = h.pinch.down;
    }
    for (const h of this.hands) {
      if (h.isHand && h.gesture) this.emit(h.gesture,h);
    }

    // A two-handed gesture leaves single pinches free for menu selection.
    const pinch = this.hands.every(h => h.isHand && h.active && h.selecting);
    // A longer hold also recovers a menu that has gone behind the user.
    // Fire once at each threshold and keep the game paused after moving.
    const held = this.pinchTime || 0;
    this.pinchTime = pinch ? held + dt : 0;
    if (playing && held < .6 && this.pinchTime >= .6) this.emit('menu');
    if (held < 1.6 && this.pinchTime >= 1.6) this.emit('recenter');
    // Menu and recenter buttons
    for (const h of this.hands) {
      const gp = h.source && h.source.gamepad;
      // Hand gamepads use the same slots for swipes and palm gestures.
      if (!gp || h.isHand) continue;
      const pressed = gp.buttons.map((bt) => bt.pressed);
      const was = h.buttonsPrev;
      const edge = (i) => pressed[i] && !was[i];
      if (edge(4) || edge(5)) this.emit('menu', h);
      if (edge(3)) this.emit('recenter', h);
      h.buttonsPrev = pressed;
    }
  }

  /** A játékos fejét a megadott pontra helyezi, a háló (−Z) felé fordítva. */
  recenter(target) {
    this.readLocalHead();
    const f = this.localForward;
    this.rig.rotation.set(0,Math.atan2(f.x,-f.z),0);
    const offset = _v.copy(this.localHead).applyQuaternion(this.rig.quaternion);
    this.rig.position.set(target.x-offset.x, this.floorOffset || 0, target.z-offset.z);
    this.rig.updateMatrixWorld(true);
    // A coordinate change is never a volleyball swing.
    for (const h of this.hands) {
      h.fresh = true;
      h.vel.set(0,0,0);
      h.elbowVel.set(0,0,0);
      h.palmPrev.copy(h.palm);
      h.elbowPrev.copy(h.elbow);
      h.fingerPrev.copy(h.handRig.fingerPad);
    }
  }

  /** Ütés villanás a kézen és a csuklópánton. */
  flash(h, strength = 1) {
    if (h) h.flash = Math.max(h.flash, strength);
  }

  setLaser(visible) {
    this.laserEnabled = visible;
    for (const h of this.hands) h.laser.visible = visible && h.connected && !!h.source && h.source.targetRayMode === 'tracked-pointer';
  }

  async pulse(h, intensity = 0.6, ms = 60) {
    const gp = h && h.source && h.source.gamepad;
    if (!gp || !this.haptics) return;
    intensity *= this.haptics;
    try {
      if (gp.hapticActuators && gp.hapticActuators[0] && gp.hapticActuators[0].pulse) await gp.hapticActuators[0].pulse(intensity, ms);
      else if (gp.vibrationActuator && gp.vibrationActuator.playEffect) {
        await gp.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: intensity, weakMagnitude: intensity });
      }
    } catch { /* nem támogatott */ }
  }

  /** Aktív kezek listája. */
  activeHands() { return this.hands.filter((h) => h.active); }
}
