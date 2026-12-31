import * as THREE from 'three';

const {Vector3, MathUtils:{clamp,smoothstep}} = THREE;
const up = new Vector3(0,1,0);
const along = new Vector3(), pole = new Vector3();
const forearmLength = .267, upperLength = .30;

// Head and wrist are the tracked endpoints. The shoulder can protract
// on a reach. Keep the elbow out to the side and below the hands.
export function solveArm(wrist,shoulder,side,right,forward,elbow,axis) {
  along.subVectors(wrist,shoulder);
  const reach = along.length();
  const stretch = smoothstep(reach,.48,.70);
  shoulder.addScaledVector(forward,stretch*.074)
    .addScaledVector(up,stretch*clamp(along.y*.18,-.035,.085));
  along.subVectors(shoulder,wrist);
  const distance = along.length();
  if (distance<1e-5) along.copy(forward).negate();
  else along.divideScalar(distance);
  pole.copy(right).multiplyScalar(side*.86).addScaledVector(forward,-.24);
  pole.y=-.83;
  pole.addScaledVector(along,-pole.dot(along));
  if (pole.lengthSq()<.001) {
    pole.copy(forward).negate();
    pole.addScaledVector(along,-pole.dot(along));
  }
  pole.normalize();
  axis.crossVectors(along,pole).normalize();
  const d = clamp(distance,.065,forearmLength+upperLength-.0001);
  const x = (d*d+forearmLength**2-upperLength**2)/(2*d);
  const bend = Math.sqrt(Math.max(0,forearmLength**2-x*x));
  elbow.copy(wrist).addScaledVector(along,x+(distance-d)*.47).addScaledVector(pole,bend);
}

// A single, closed compression sleeve. Rings run from wrist (0) through
// elbow (1) to shoulder (2). The elbow follows a quadratic curve instead
// of intersecting two separate rigid cylinders when the player bends it.
const rings = [
  [-.048,.001],[-.045,.033],[-.026,.035],[.07,.035],[.10,.034],
  [.14,.036],[.22,.037],[.39,.041],[.58,.048],[.72,.052],[.8,.051],
  [.88,.050],[.94,.049],[1,.048],[1.06,.049],[1.12,.05],[1.20,.052],
  [1.32,.057],[1.44,.061],[1.55,.062],[1.58,.062],[1.60,.062],
  [1.64,.063],[1.67,.064],[1.70,.065],[1.81,.069],[1.92,.074],[2,.07],
  [2.08,.054],[2.13,.028],[2.15,0],
];
const segments = 20;
const cos = Array.from({length:segments},(_,i)=>Math.cos(i*2*Math.PI/segments));
const sin = Array.from({length:segments},(_,i)=>Math.sin(i*2*Math.PI/segments));

function buildSleeve() {
  const geo = new THREE.BufferGeometry();
  const index = [], colors=[];
  const base = new THREE.Color(0x1d2c49), trim = new THREE.Color(0x8dd3f2);
  for (const [i,[t]] of rings.entries()) {
    const stripe = t>=1.58 && t<=1.60 || t>=1.64 && t<=1.67;
    const c = stripe ? trim : base;
    for (let j=0;j<segments;j++) {
      const shade = (.94+.06*Math.cos(j*Math.PI))*(t<.14 || t>1.68 ? .64 : 1);
      colors.push(c.r*shade,c.g*shade,c.b*shade);
      const a=i*segments+j, b=i*segments+(j+1)%segments;
      if (i<rings.length-1) index.push(a,b,a+segments,b,b+segments,a+segments);
    }
  }
  geo.setIndex(index);
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  for (const key of ['position','normal']) {
    geo.setAttribute(key,new THREE.BufferAttribute(new Float32Array(colors.length),3)
      .setUsage(THREE.DynamicDrawUsage));
  }
  return geo;
}

const fore = new Vector3(), upper = new Vector3(), center = new Vector3();
const tangent = new Vector3(), radial = new Vector3();

export class ArmSleeve extends THREE.Mesh {
  constructor(band) {
    super(buildSleeve(),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.83}));
    this.frustumCulled=false;
    this.castShadow=this.receiveShadow=true;
    this.cuff=new THREE.Mesh(new THREE.CylinderGeometry(.036,.036,.042,24,1,true),band);
    this.add(this.cuff);
    this.visible=false;
  }

  fit(wrist,elbow,shoulder,axis) {
    fore.subVectors(elbow,wrist);
    upper.subVectors(shoulder,elbow);
    this.cuff.position.copy(wrist).addScaledVector(fore,.046);
    this.cuff.quaternion.setFromUnitVectors(up,tangent.copy(fore).normalize());
    const {position,normal}=this.geometry.attributes;
    for (let i=0;i<rings.length;i++) {
      const [t,r]=rings[i];
      if (t<.8) {
        center.copy(wrist).addScaledVector(fore,t);
        tangent.copy(fore);
      } else if (t>1.2) {
        center.copy(elbow).addScaledVector(upper,t-1);
        tangent.copy(upper);
      } else {
        const u=(t-.8)/.4;
        center.copy(elbow).addScaledVector(fore,-.20*(1-u)**2).addScaledVector(upper,.20*u*u);
        tangent.lerpVectors(fore,upper,u);
      }
      tangent.normalize();
      radial.crossVectors(tangent,axis).normalize();
      for (let j=0;j<segments;j++) {
        const k=i*segments+j;
        const x=axis.x*cos[j]+radial.x*sin[j];
        const y=axis.y*cos[j]+radial.y*sin[j];
        const z=axis.z*cos[j]+radial.z*sin[j];
        normal.setXYZ(k,x,y,z);
        position.setXYZ(k,center.x+r*x,center.y+r*y,center.z+r*z);
      }
    }
    position.needsUpdate=normal.needsUpdate=true;
    this.visible=true;
  }
}
