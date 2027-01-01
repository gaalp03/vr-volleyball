import * as THREE from 'three';
import model from './hand-data.js';
import { skinGeometry } from './skin.js';

const pivots = model.pivots.map(p => new THREE.Vector3(...p).multiplyScalar(.0001));
const names = ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'];
for (const digit of ['index', 'middle', 'ring', 'pinky']) {
  for (const part of ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip']) {
    names.push(digit + '-finger-' + part);
  }
}

const across = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3();
const axis = new THREE.Vector3(), target = new THREE.Vector3();
const turn = new THREE.Quaternion();
const inverse = new THREE.Matrix4(), translate = new THREE.Matrix4();
const offset = new THREE.Matrix4().makeTranslation(0, 0, .073);
let geometry;

// Keep one continuous mesh for both input modes. Its origin is the wrist.
// Turning the whole frame over for a right hand keeps joint rotations local.
export class HandRig {
  constructor(scene, material) {
    geometry ??= skinGeometry(model, .0001, (x, y, z) => {
      const warmth = THREE.MathUtils.smoothstep(-z, 1050, 1900);
      const palm = THREE.MathUtils.smoothstep(-y, 10, 200);
      return [1+.13*palm, 1-.17*warmth+.18*palm, 1-.13*warmth+.14*palm];
    });
    this.root = new THREE.Group();
    this.root.matrixAutoUpdate = false;
    this.root.visible = false;
    this.points = names.map(() => new THREE.Vector3());
    this.visible = new Uint8Array(names.length);
    this.indexTip = new THREE.Vector3();
    this.fingerPad = new THREE.Vector3();
    this.aim = new THREE.Vector3();
    this.bones = Array.from({length:16}, () => {
      const bone = new THREE.Bone();
      bone.matrixAutoUpdate = false;
      this.root.add(bone);
      return bone;
    });
    const mesh = new THREE.SkinnedMesh(geometry, material);
    // A conservative wrist-local bound covers the full range of tracked
    // finger curls and grip poses without evaluating the skin on the CPU.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,0,-.065),.32);
    mesh.castShadow = mesh.receiveShadow = true;
    this.root.add(mesh);
    mesh.bind(new THREE.Skeleton(this.bones));
    scene.add(this.root);
  }

  grip(grip, wrist, right) {
    const m = this.root.matrix.multiplyMatrices(grip.matrixWorld, offset);
    if (right) m.scale(axis.set(-1,1,1));
    wrist.setFromMatrixPosition(m);
    this.root.matrixWorldNeedsUpdate = true;
    if (this.tracked) {
      for (const bone of this.bones) {
        bone.matrix.identity();
        bone.matrixWorldNeedsUpdate = true;
      }
      this.tracked = false;
    }
  }

  track(hand, wrist, palm, right) {
    const {joints} = hand;
    if (!hand.visible || !joints?.wrist?.visible) return false;
    // The XR joints are siblings in reference space. Update their shared
    // transform once even if the player has just recentered.
    hand.updateWorldMatrix(true,false);
    const matrix = hand.matrixWorld;
    wrist.copy(joints.wrist.position).applyMatrix4(matrix);
    if (!Number.isFinite(wrist.lengthSq())) return false;
    const p = this.points, valid = this.visible;
    for (let i=0; i<names.length; i++) {
      const joint = joints[names[i]];
      valid[i] = joint?.visible && Number.isFinite(joint.position.lengthSq()) ? 1 : 0;
      if (valid[i]) p[i].copy(joint.position).applyMatrix4(matrix);
    }

    // Use the widest reliable pair of knuckles. A hidden little finger
    // should not remove the whole hand during a two-handed pass.
    const first = valid[4] ? 4 : 8;
    const last = valid[16] ? 16 : 12;
    if (!valid[first] || !valid[last] || last-first<8) return false;
    across.subVectors(p[first],p[last]).multiplyScalar(12/(last-first));
    this.aim.lerpVectors(p[first],p[last],(10-first)/(last-first));
    back.subVectors(wrist,this.aim);
    palm.copy(valid[8] ? p[8] : this.aim).lerp(wrist,.32);
    this.hasIndex = !!valid[7];
    if (this.hasIndex) this.indexTip.copy(p[7]);
    this.gap = valid[3] && valid[7] ? p[3].distanceTo(p[7]) : NaN;
    this.extended = false;
    if (valid[7] && valid[11]) {
      this.fingerPad.lerpVectors(p[7],p[11],.5);
      const reach=this.fingerPad.distanceToSquared(palm);
      this.extended = reach>.075**2 && reach<.18**2;
    }
    if (back.lengthSq() < 1e-5 || across.lengthSq() < 1e-5) return false;
    const length = THREE.MathUtils.clamp(back.length()/.106, .78, 1.22);
    const width = THREE.MathUtils.clamp(across.length()/.072, .78, 1.22);
    up.crossVectors(back.normalize(),across);
    if (up.lengthSq() < 1e-6) return false;
    up.normalize();
    across.crossVectors(up,back);
    if (right) up.negate();
    const m = this.root.matrix.makeBasis(across,up,back);
    m.scale(axis.set(width,width,length)).setPosition(wrist);
    this.root.matrixWorldNeedsUpdate = true;
    inverse.copy(m).invert();
    for (let i=0;i<p.length;i++) if (valid[i]) p[i].applyMatrix4(inverse);
    for (let i=0; i<15; i++) {
      const k = i + Math.floor(i/3);
      // Preserve the last local bend of an occluded finger segment.
      if (!valid[k] || !valid[k+1]) continue;
      const base = pivots[k];
      axis.subVectors(pivots[k+1],base);
      target.subVectors(p[k+1],p[k]);
      if (target.lengthSq()<1e-8) continue;
      const scale = THREE.MathUtils.clamp(target.length()/axis.length(), .72, 1.33);
      turn.setFromUnitVectors(axis.normalize(),target.normalize());
      const bone = this.bones[i+1];
      bone.matrix.makeRotationFromQuaternion(turn).scale(target.setScalar(scale));
      bone.matrix.setPosition(p[k]).multiply(translate.makeTranslation(-base.x,-base.y,-base.z));
      bone.matrixWorldNeedsUpdate = true;
    }
    this.tracked = true;
    return true;
  }
}
