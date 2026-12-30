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
    this.bones = Array.from({length:16}, () => {
      const bone = new THREE.Bone();
      bone.matrixAutoUpdate = false;
      this.root.add(bone);
      return bone;
    });
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.frustumCulled = false;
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

  track(joints, wrist, right) {
    const p = this.points;
    for (let i=0; i<names.length; i++) {
      const joint = joints[names[i]];
      if (!joint?.visible) return false;
      joint.getWorldPosition(p[i]);
    }
    // Derive the palm from the outer knuckles. This avoids dependence on
    // device-specific wrist orientation and the handedness of the axes.
    back.lerpVectors(p[4],p[16],.5).sub(wrist).negate();
    across.subVectors(p[4],p[16]);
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
    for (const point of p) point.applyMatrix4(inverse);
    for (let i=0; i<15; i++) {
      const k = i + Math.floor(i/3);
      const base = pivots[k];
      axis.subVectors(pivots[k+1],base);
      target.subVectors(p[k+1],p[k]);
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

// Radii in meters. The sleeve's long axis is scaled to the current forearm.
export function sleeveMesh(band) {
  const profile = [[0,-.52],[.033,-.52],[.035,-.508],[.035,-.4],[.034,-.385],
    [.035,-.34],[.037,-.31],[.036,-.29],[.041,-.06],[.047,.09],
    [.051,.22],[.052,.32],[.05,.44],[.051,.48],[.05,.5],[0,.5]];
  const geometry = new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 24);
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count*3);
  const base = new THREE.Color(0x1c2943);
  for (let i=0; i<pos.count; i++) {
    const y = pos.getY(i);
    const shade = .91 + .09*Math.sin(12*Math.atan2(pos.getX(i),pos.getZ(i)));
    const value = y < -.38 || y > .44 ? .38 : shade;
    colors.set([base.r*value,base.g*value,base.b*value],3*i);
  }
  geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  const sleeve = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.83}));
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(.0356,.0356,.044,24,1,true),band);
  cuff.position.y = -.452;
  sleeve.castShadow = sleeve.receiveShadow = true;
  sleeve.add(cuff);
  return sleeve;
}
