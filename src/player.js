// Játékos bemenet: VR kontrollerek / kézkövetés, ütközők (tenyér + alkar), sebesség, haptika, középre állítás
import * as THREE from 'three';
import { locomotionOn } from './config.js';
import { HandRig, sleeveMesh } from './hand.js';

const FOREARM_LEN = 0.27;

const COL_NORMAL = new THREE.Color(0.25, 0.85, 1.6);
const COL_PLATFORM = new THREE.Color(0.3, 1.6, 0.55);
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
    this.elbow = new THREE.Vector3();
    this.elbowPrev = new THREE.Vector3();
    this.wrist = new THREE.Vector3();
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

export class PlayerInput {
  constructor(renderer, scene, camera, rig) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.rig = rig;
    this.hands = [new HandState(0), new HandState(1)];
    this.listeners = {};
    this.head = new THREE.Vector3(0, 1.65, 1.5);
    this.headPrev = new THREE.Vector3();
    this.fwd = new THREE.Vector3(0, 0, -1);
    this.right = new THREE.Vector3(1, 0, 0);
    this.platform = { active: false, normal: new THREE.Vector3(0, 1, 0) };
    this.setPose = false;
    this.time = 0;

    for (let i = 0; i < 2; i++) this.setupXRHand(i);
  }

  on(name, fn) { (this.listeners[name] ||= []).push(fn); }
  emit(name, ...args) { (this.listeners[name] || []).forEach((f) => f(...args)); }

  setupXRHand(i) {
    const r = this.renderer;
    const h = this.hands[i];
    const controller = r.xr.getController(i);
    const grip = r.xr.getControllerGrip(i);
    const hand = r.xr.getHand(i);
    this.rig.add(controller, grip, hand);
    h.controller = controller;
    h.grip = grip;
    h.handObj = hand;

    h.gloveMat = new THREE.MeshStandardMaterial({ color: 0xb77b5d, vertexColors: true, roughness: .63 });
    h.sleeveMat = new THREE.MeshStandardMaterial({ color: COL_NORMAL, roughness: .67 });
    h.flash = 0;
    h.handRig = new HandRig(this.scene, h.gloveMat);
    h.glove = h.handRig.root;
    h.sleeve = sleeveMesh(h.sleeveMat);
    h.sleeve.visible = false;
    this.scene.add(h.sleeve);

    // lézer (menühöz)
    const laserGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
    const laser = new THREE.Line(laserGeo, new THREE.LineBasicMaterial({ color: new THREE.Color(0.4, 1.2, 2.0), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    laser.scale.z = 3;
    laser.visible = false;
    controller.add(laser);
    h.laser = laser;

    controller.addEventListener('connected', (e) => {
      h.source = e.data;
      h.handedness = e.data.handedness || 'none';
      h.connected = true;
      h.isHand = !!e.data.hand;
      h.selecting = h.squeezing = h.poking = false;
      h.buttonsPrev = [];
      h.laser.visible = !!this.laserEnabled && h.source.targetRayMode === 'tracked-pointer';
      h.fresh = true;
    });
    controller.addEventListener('disconnected', () => {
      h.connected = false;
      h.squeezing = h.selecting = false;
      h.source = null;
      h.active = false;
      h.glove.visible = h.sleeve.visible = false;
      laser.visible = false;
    });
    controller.addEventListener('selectstart', () => { h.selecting = true; this.emit('selectstart', h); });
    controller.addEventListener('selectend', () => { h.selecting = false; this.emit('selectend', h); });
    controller.addEventListener('squeezestart', () => { h.squeezing = true; this.emit('squeezestart', h); });
    controller.addEventListener('squeezeend', () => { h.squeezing = false; this.emit('squeezeend', h); });
  }

  /** Fej pozíció/irány frissítése (világtér). */
  updateHead() {
    this.camera.updateMatrixWorld(true);
    this.camera.getWorldPosition(this.head);
    this.camera.getWorldDirection(this.fwd);
    this.fwd.y = 0;
    if (this.fwd.lengthSq() < 1e-6) this.fwd.set(0, 0, -1);
    this.fwd.normalize();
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
      if (!hand.grip.visible || !axes || axes.length < 4) continue;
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
  update(dt, xrActive, settings, playing = false) {
    this.time += dt;
    this.updateHead();
    if (xrActive && playing && this.court && locomotionOn(settings)) this.moveStick(dt, settings);
    for (const h of this.hands) {
      h.palmPrev.copy(h.palm);
      h.elbowPrev.copy(h.elbow);
      h.active = false;
      if (!xrActive || !h.connected) { h.glove.visible = false; h.sleeve.visible = false; continue; }

      let ok = false;
      if (h.isHand && h.handObj.joints && h.handObj.joints['wrist'] && h.handObj.joints['wrist'].visible) {
        const J = h.handObj.joints;
        J['wrist'].getWorldPosition(h.wrist);
        const mid = J['middle-finger-metacarpal'] || J['wrist'];
        mid.getWorldPosition(h.palm);
        ok = h.handRig.track(J, h.wrist, h.handedness === 'right');
      } else if (!h.isHand && h.grip.visible !== false) {
        h.grip.getWorldPosition(h.palm);
        h.handRig.grip(h.grip, h.wrist, h.handedness === 'right');
        ok = true;
      }
      h.glove.visible = ok;
      if (!ok) { h.fresh = true; h.glove.visible = false; h.sleeve.visible = false; continue; }
      h.active = true;

      // alkar / könyök becslés a váll felől
      let side = h.handedness === 'left' ? -1 : h.handedness === 'right' ? 1 : Math.sign(_v.subVectors(h.palm, this.head).dot(this.right)) || 1;
      const sh = this.shoulder(side, _v2);
      const start = h.isHand ? h.wrist : h.palm;
      _v.subVectors(sh, start);
      const dist = _v.length();
      _v.normalize();
      h.elbow.copy(start).addScaledVector(_v, FOREARM_LEN);
      if (dist < 0.52) {
        h.elbow.y -= (0.52 - dist) * 0.9;
        _v.subVectors(h.elbow, start).setLength(FOREARM_LEN);
        h.elbow.copy(start).add(_v);
      }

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

      // alkar megjelenítés
      _v.subVectors(h.elbow, h.wrist);
      const len = _v.length();
      h.sleeve.position.copy(h.wrist).addScaledVector(_v, 0.5);
      h.sleeve.quaternion.setFromUnitVectors(UP, _v.normalize());
      h.sleeve.scale.set(1, len, 1);
      h.sleeve.visible = true;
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
        const n = this.platform.normal.crossVectors(this.right, _v).normalize();
        if (n.y < 0) n.negate();
        this.platform.active = true;
      } else if (sep < 0.45 && a.palm.y > this.head.y - 0.08 && b.palm.y > this.head.y - 0.08) {
        this.setPose = true;
      }
    }

    // Color feedback lives on the wristband so the skin stays naturally lit.
    const want = this.platform.active ? COL_PLATFORM : this.setPose ? COL_SET : COL_NORMAL;
    const kc = 1 - Math.exp(-dt * 10);
    for (const h of this.hands) {
      h.flash = Math.max(0, h.flash - dt * 4);
      h.sleeveMat.color.lerp(want, kc);
      h.sleeveMat.emissive.copy(h.sleeveMat.color).multiplyScalar(.12 + 2*h.flash*h.flash);
      h.gloveMat.emissive.copy(h.sleeveMat.color).multiplyScalar(.24*h.flash*h.flash);
    }

    // A two-handed gesture leaves single pinches free for menu selection.
    const pinch = xrActive && this.hands.every(h => h.isHand && h.active && h.selecting);
    this.pinchTime = pinch ? (this.pinchTime || 0) + dt : 0;
    if (!pinch) this.pauseLatched = false;
    if (playing && !this.pauseLatched && this.pinchTime >= 0.6) {
      this.pauseLatched = true;
      this.emit('menu');
    }
    // Menu and recenter buttons
    for (const h of this.hands) {
      const gp = h.source && h.source.gamepad;
      if (!gp || !xrActive) continue;
      const pressed = gp.buttons.map((bt) => bt.pressed);
      const was = h.buttonsPrev;
      const edge = (i) => pressed[i] && !was[i];
      if (edge(4) || edge(5)) this.emit('menu', h);
      if (edge(3)) this.emit('recenter', h);
      h.buttonsPrev = pressed;
    }
  }

  /** A játékos fejét a megadott pontra helyezi, a háló (−Z) felé fordítva. */
  recenter(target, anchorLocal = null) {
    this.camera.updateMatrixWorld(true);
    // fej pozíció (vagy a játéktér közepe) a rig koordinátarendszerében
    const local = anchorLocal ? anchorLocal.clone() : this.camera.position.clone();
    const fwdLocal = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const yawLocal = Math.atan2(-fwdLocal.x, -fwdLocal.z);
    const rot = -yawLocal;
    this.rig.rotation.set(0, rot, 0);
    const rotated = new THREE.Vector3(local.x, 0, local.z).applyAxisAngle(UP, rot);
    this.rig.position.set(target.x - rotated.x, this.floorOffset || 0, target.z - rotated.z);
    this.rig.updateMatrixWorld(true);
    for (const h of this.hands) h.fresh = true;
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

/** Asztali (nem VR) vezérlés: egér nézelődés, WASD mozgás, kattintás = ütés. */
export class DesktopControls {
  constructor(dom, rig, camera) {
    this.dom = dom;
    this.rig = rig;
    this.camera = camera;
    this.yaw = 0;
    this.pitch = -0.35;
    this.keys = {};
    this.enabled = false;
    this.listeners = {};
    this.locked = false;
    this.sensitivity = 1;
    this.captureWanted = false;
    this.freeAim = false;
    camera.position.set(0, 1.65, 0);
    camera.rotation.order = 'YXZ';

    window.addEventListener('blur', () => { this.keys = {}; });
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (!this.captureWanted && (e.code.startsWith('Arrow') || e.code==='Enter')) {
        e.preventDefault();
        if (!e.repeat) this.emit('navigate', e.code);
        return;
      }
      this.keys[e.code] = true;
      if (e.repeat) return;
      if (e.code === 'Space') { this.emit('bump'); e.preventDefault(); }
      if (e.code === 'KeyE') this.emit('serve');
      if (e.code === 'KeyF') this.emit('set');
      if (e.code === 'Escape' || e.code === 'KeyM') this.emit('menu');
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    dom.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.aiming) { this.emit('click', e); return; }
      if (e.button === 0) this.emit('hit');
      if (e.button === 2) this.emit('bump');
    });
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === dom;
      this.freeAim = false;
      if (this.locked && !this.captureWanted) document.exitPointerLock();
    });
    document.addEventListener('pointerlockerror', () => this.fallbackAim());
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked) {
        this.yaw -= e.movementX * 0.0022 * this.sensitivity;
        this.pitch -= e.movementY * 0.0022 * this.sensitivity;
        this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch));
      }
      this.mouseX = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouseY = -(e.clientY / window.innerHeight) * 2 + 1;
      if (this.freeAim) {
        this.yaw = -this.mouseX * 1.65;
        this.pitch = this.mouseY * 1.3;
      }
    });
  }

  on(name, fn) { (this.listeners[name] ||= []).push(fn); }
  emit(name, ...a) { (this.listeners[name] || []).forEach((f) => f(...a)); }

  get aiming() { return this.locked || this.freeAim; }

  fallbackAim() {
    // Embedded previews and some browsers deny pointer capture.
    if (!this.captureWanted || this.locked) return;
    this.freeAim = true;
    this.dom.style.cursor = 'none';
  }

  async lock() {
    this.captureWanted = true;
    if (this.aiming) return;
    if (!this.dom.requestPointerLock) return this.fallbackAim();
    try { await this.dom.requestPointerLock(); }
    catch { this.fallbackAim(); }
  }

  unlock() {
    this.captureWanted = this.freeAim = false;
    this.dom.style.cursor = '';
    if (this.locked) document.exitPointerLock();
  }

  update(dt) {
    if (!this.enabled) return;
    this.camera.rotation.set(this.pitch, this.yaw, 0);
    if (!this.aiming || !this.captureWanted) return;
    const k = this.keys;
    const forward = Number(!!(k.KeyW || k.ArrowUp)) - Number(!!(k.KeyS || k.ArrowDown));
    const right = Number(!!(k.KeyD || k.ArrowRight)) - Number(!!(k.KeyA || k.ArrowLeft));
    const step = (k.ShiftLeft ? 4.5 : 3.0) * dt / Math.max(1, Math.hypot(forward, right));
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const pos = this.rig.position;
    pos.x += (right * cos - forward * sin) * step;
    pos.z -= (right * sin + forward * cos) * step;
    if (this.court) {
      const edge = this.court.w / 2 + 1;
      pos.x = Math.min(edge, Math.max(-edge, pos.x));
      pos.z = Math.min(this.court.d + 1, Math.max(0.35, pos.z));
    }
  }
}
