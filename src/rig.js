import * as THREE from 'three';
import { skinGeometry } from './skin.js';
import model from './athlete-data.js';
import { smoothstep } from './util.js';

const pivots = model.pivots.map(p => new THREE.Vector3(...p).multiplyScalar(.001));
const bend = new THREE.Quaternion(), wristTurn = new THREE.Quaternion();
const finger = new THREE.Vector3();
const from = new THREE.Vector3(), to = new THREE.Vector3();
const rotation = new THREE.Quaternion(), matrix = new THREE.Matrix4();

// Derive every fit from the source bake, so switching opponents never
// accumulates scale errors. Vary limb radius perpendicular to each bone.
function fitBody(geo, profile, skin) {
  const hair = new THREE.Color(profile.hair);
  const pigment = new THREE.Color();
  const { position, color } = geo.attributes;
  const src = model.vertices;
  for (let i=0; i<position.count; i++) {
    const k=i*6, x=src[k], y=src[k+1], z=src[k+2], b=src[k+3];
    const a=Math.abs(x);
    from.set(x,y,z).multiplyScalar(.001);
    let r=1, g=1, blue=1;
    if (b<=1 && y>670) {
      const jaw = smoothstep(793,729,y)*smoothstep(673,714,y);
      const cheek = smoothstep(863,798,y)*smoothstep(728,790,y);
      const nose = smoothstep(21,8,a)*smoothstep(22,5,Math.abs(y-785))*smoothstep(143,161,z);
      from.x *= 1+(profile.jaw-1)*jaw+(profile.cheek-1)*cheek;
      from.z += (profile.chin*jaw*smoothstep(749,719,y)*smoothstep(86,144,z)+profile.nose*nose)*.001;
      const front = smoothstep(73,132,z);
      const stubble = smoothstep(789,734,y+Math.max(0,51-a)*.52)*smoothstep(690,716,y)*smoothstep(32,92,z);
      const lips = smoothstep(31,16,a)*smoothstep(10,4,Math.abs(y-748))*front;
      const socket = smoothstep(23,6,Math.abs(a-32))*smoothstep(18,6,Math.abs(y-808))*front;
      const sun = smoothstep(31,7,Math.abs(a-45))*smoothstep(30,8,Math.abs(y-786))*front;
      r = (1-.27*jaw-.42*socket)*(1-profile.beard*stubble);
      g = r*(1-.48*lips-.16*sun);
      blue = r*(1-.20*lips-.1*sun);
      // The short underlayer follows the actual cranium through the swept
      // locks. Keep the ear and sideburn boundary clear in profile.
      const hairline = 874 - 126*smoothstep(128,-28,z);
      const ear = smoothstep(71,78,a)*smoothstep(849,834,y)*smoothstep(4,27,z);
      const cover = smoothstep(hairline-3,hairline+6,y)*(1-ear);
      if (cover>0) {
        pigment.setRGB(r*skin.r,g*skin.g,blue*skin.b).lerp(hair,cover);
        r=pigment.r/skin.r;
        g=pigment.g/skin.g;
        blue=pigment.b/skin.b;
      }
    } else if (b>=2 && (b-2)%3!==2) {
      to.subVectors(pivots[b+1],pivots[b]).normalize();
      finger.subVectors(from,pivots[b]);
      finger.addScaledVector(to,-finger.dot(to));
      from.addScaledVector(finger,profile.muscle-1);
    }
    position.setXYZ(i,from.x,from.y,from.z);
    color.setXYZ(i,r,g,blue);
  }
  position.needsUpdate=color.needsUpdate=true;
  geo.computeVertexNormals();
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
    this.skin = new THREE.MeshStandardMaterial({ color: 0xbb7d5c, roughness: .79, vertexColors: true });
    const body = new THREE.SkinnedMesh(skinGeometry(model,.001,()=>[1,1,1]), this.skin);
    body.frustumCulled = false;
    root.add(body);
    body.bind(new THREE.Skeleton(this.bones));
    this.body = body;
  }

  fit(profile) {
    fitBody(this.body.geometry, profile, this.skin.color);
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
    // Roll onto the toes as the heel comes up, settle flat at plant.
    bend.setFromAxisAngle(to.set(1,0,0), .32*smoothstep(.07,.20,ankle.y));
    this.align(first+5, ankle, rotation.multiply(bend));
  }
}
