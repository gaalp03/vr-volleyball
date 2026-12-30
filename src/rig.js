import * as THREE from 'three';
import model from './athlete-data.js';
import { smoothstep } from './util.js';

const pivots = model.pivots.map(p => new THREE.Vector3(...p).multiplyScalar(.001));
const bend = new THREE.Quaternion(), wristTurn = new THREE.Quaternion();
const finger = new THREE.Vector3();
const from = new THREE.Vector3(), to = new THREE.Vector3();
const rotation = new THREE.Quaternion(), matrix = new THREE.Matrix4();

function meshGeometry() {
  const count = model.vertices.length / 6;
  const pos = new Float32Array(count * 3);
  const rgb = new Float32Array(count * 3);
  const index = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const k = i * 6;
    const v = model.vertices;
    const x = Math.abs(v[k]), y = v[k+1], z = v[k+2];
    pos.set([v[k]*.001, y*.001, z*.001], i*3);
    const mix = v[k+5] / 255;
    index.set([v[k+3], v[k+4]], i*4);
    weights.set([1-mix, mix], i*4);
    const hairline = 864 - 108 * smoothstep(82, 6, z);
    const hair = smoothstep(hairline-7, hairline+4, y) * smoothstep(119, 68, z) * (x < 74 ? 1 : .15);
    const lips = smoothstep(31, 16, x) * smoothstep(11, 3, Math.abs(y-747)) * smoothstep(133,150,z);
    const stubble = smoothstep(782,735,y)*smoothstep(702,722,y)*smoothstep(65,118,z);
    const jaw = 1 - .23 * smoothstep(737,710,y) * smoothstep(620,690,y);
    const light = (1-.92*hair) * jaw * (1-.4*stubble);
    rgb.set([light, light*(1-.5*lips), light*(1-.18*lips)], i*3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  geo.setIndex(model.indices);
  geo.computeVertexNormals();
  return geo;
}

// The existing two-bone solver supplies joint locations. Bind each bone
// directly in local athlete space, preserving the shared edge at the elbow,
// knee and wrist. Only the bone matrices change per frame.
export class AthleteRig {
  constructor(root) {
    this.bones = pivots.map(() => {
      const bone = new THREE.Bone();
      bone.matrixAutoUpdate = false;
      root.add(bone);
      return bone;
    });
    this.skin = new THREE.MeshStandardMaterial({ color: 0xbb7d5c, roughness: .59, vertexColors: true });
    const body = new THREE.SkinnedMesh(meshGeometry(), this.skin);
    body.frustumCulled = false;
    root.add(body);
    body.bind(new THREE.Skeleton(this.bones));
    this.body = body;
  }

  align(i, base, q, scale = 1) {
    const m = this.bones[i].matrix;
    m.makeRotationFromQuaternion(q);
    m.scale(to.setScalar(scale));
    m.setPosition(base);
    const p = pivots[i];
    m.multiply(matrix.makeTranslation(-p.x, -p.y, -p.z));
    this.bones[i].matrixWorldNeedsUpdate = true;
  }

  segment(i, start, end) {
    from.subVectors(pivots[i+1], pivots[i]);
    to.subVectors(end, start);
    const scale = to.length()/from.length();
    rotation.setFromUnitVectors(from.normalize(),to.normalize());
    this.align(i, start, rotation, scale);
  }

  pose(side, shoulder, elbow, wrist, hip, knee, ankle) {
    const first = 2 + side * 6;
    this.segment(first+1, elbow, wrist);
    // Keep the forearm's twist through the elbow. Opposing rolls on two
    // adjacent bones would collapse the mesh at a bent elbow.
    from.subVectors(pivots[first+1], pivots[first]).applyQuaternion(rotation);
    to.subVectors(elbow, shoulder);
    const scale = to.length()/from.length();
    bend.setFromUnitVectors(from.normalize(),to.normalize()).multiply(rotation);
    this.align(first, shoulder, bend, scale);
    // Extend the fingers from the wrist toward the ball rather than
    // crossing both hands during an overhead set.
    const s = side ? 1 : -1;
    const raised = smoothstep(-.05, .24, wrist.y - shoulder.y);
    from.set(s*.60,-1.28,1.48).applyQuaternion(rotation).normalize();
    finger.subVectors(wrist, elbow).normalize();
    finger.x = THREE.MathUtils.lerp(finger.x, s*.24, raised);
    finger.y = THREE.MathUtils.lerp(finger.y, .90, raised);
    finger.z = THREE.MathUtils.lerp(finger.z, .35, raised);
    wristTurn.setFromUnitVectors(from,finger.normalize()).multiply(rotation);
    this.align(first+2, wrist, wristTurn, .96);
    this.segment(first+3, hip, knee);
    this.segment(first+4, knee, ankle);
    rotation.setFromAxisAngle(to.set(0,1,0), (side ? 1 : -1) * .14);
    this.align(first+5, ankle, rotation);
  }
}
