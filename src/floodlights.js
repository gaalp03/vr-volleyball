import * as THREE from 'three';
import { canvasTex, mat, mergeGeos } from './util.js';

const steel = 0xa2abb0, dark = 0x38414a;
const sites = [[-14, -13], [14, -13], [-14, 14.5], [14, 14.5]];

function optic() {
  return canvasTex(512, 288, (g, w, h) => {
    g.fillStyle = '#303943';
    g.fillRect(0,0,w,h);
    for (let i=0; i<10; i++) for (let j=0; j<6; j++) {
      const x = (i+.5) * w/10, y = (j+.5) * h/6;
      const lens = g.createRadialGradient(x, y-2, 1, x, y, 23);
      lens.addColorStop(0, '#ffefac');
      lens.addColorStop(.24, '#fdfbf4');
      lens.addColorStop(.43, '#a3a8b2');
      lens.addColorStop(.73, '#dee2e5');
      lens.addColorStop(.88, '#687784');
      lens.addColorStop(1, '#1d262e');
      g.fillStyle = lens;
      g.beginPath();
      g.arc(x, y, 23, 0, Math.PI*2);
      g.fill();
    }
  });
}

// Model one mast in local coordinates. Instance it at all four corners,
// keeping the steelwork, recessed LED lenses and wiring in two draw calls.
export function floodlights(scene, glows, cones, view) {
  const hardware = [], optics = [];
  const box = (w,h,d,x,y,z,color,base) => {
    const m = mat(x,y,z);
    if (base) m.premultiply(base);
    hardware.push({geo: new THREE.BoxGeometry(w,h,d), matrix:m, color});
  };
  const beam = (a,b,r,color) => {
    const v = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0), end.clone().sub(v).normalize());
    hardware.push({geo: new THREE.CylinderGeometry(r,r,v.distanceTo(end),6,1,true),
      matrix:new THREE.Matrix4().compose(v.lerp(end,.5),q,new THREE.Vector3(1,1,1)), color});
  };
  box(1.05,.26,1.05,0,.1,0,0x928e84);
  for(const s of [-1,1]) {
    for(const z of [-1,1]) {
      box(.16,.06,.16,s*.32,.25,z*.32,dark);
      beam([s*.32,.26,z*.32],[s*.23,11.12,z*.23],.042,steel);
    }
    for(let i=0;i<12;i++) {
      const r=.32-i*.0075, next=r-.0075, y=.28+i*.90, sign=i%2 ? -1 : 1;
      beam([s*r,y,sign*r],[s*next,y+.9,-sign*next],.022,steel);
      beam([sign*r,y,s*r],[-sign*next,y+.9,s*next],.022,steel);
      if (i%3===0) box(r*2+.06,.055,.06,0,y,s*r,dark);
    }
    box(.036,10.96,.044,s*.17,5.8,-.4,steel);
    box(.09,2.1,.10,s*.65,11.97,-.21,steel);
    box(.045,.97,.045,s*1.29,11.58,-.52,steel);
  }
  for(let i=0;i<35;i++) box(.34,.025,.032,0,.56+i*.30,-.4,steel);
  box(.19,10.8,.12,0,5.62,.12,dark);
  box(.38,.57,.17,0,1.47,.38,0x687881);
  box(.21,.09,.015,0,1.54,.47,0xd39830);
  box(2.72,.13,1.06,0,11.06,-.25,dark);
  for (const y of [11.51,12.02]) box(2.64,.04,.04,0,y,-.52,steel);
  for(let row=0;row<2;row++) {
    const y = 11.74 + row * .74;
    box(2.82,.095,.10,0,y,-.12,steel);
    for(let i=-1;i<=1;i++) {
      const base = mat(i*.92,y,.30,.62-row*.13,-i*.115,0);
      box(.1,.18,.41,i*.92,y,.06,dark);
      box(.87,.615,.21,0,0,0,0x29323a,base);
      box(.83,.56,.05,0,0,.10,steel,base);
      box(.9,.034,.29,0,.315,.095,0x404f5a,base);
      for(let fin=-4;fin<=4;fin++) box(.036,.5,.12,fin*.086,0,-.139,0x425159,base);
      optics.push({ geo:new THREE.PlaneGeometry(.795,.51), matrix:base.clone().multiply(mat(0,0,.127)) });
    }
  }
  const lens = new THREE.MeshBasicMaterial({map:optic()});
  const fixtures = new THREE.InstancedMesh(mergeGeos(optics),lens,sites.length);
  const structure = new THREE.InstancedMesh(mergeGeos(hardware),new THREE.MeshStandardMaterial({
    vertexColors:true, roughness:.54, metalness:.53,
  }),sites.length);
  structure.castShadow = true;
  scene.add(structure,fixtures);
  const lights = [];
  sites.forEach(([x,z],i) => {
    const transform = mat(x,0,z,0,Math.atan2(-x,-z),0);
    structure.setMatrixAt(i,transform);
    fixtures.setMatrixAt(i,transform);
    for(const bank of optics) {
      const p = new THREE.Vector3().setFromMatrixPosition(bank.matrix).applyMatrix4(transform);
      glows.add(p.x,p.y,p.z,1.6,1.65,1.75,1.75,0,0,0);
    }
    const head = new THREE.Vector3(0,12.11,.42).applyMatrix4(transform);
    const aim = new THREE.Vector3(x*.14,0,z*.19);
    const dir = aim.clone().sub(head);
    const L = dir.length();
    const cone = new THREE.CylinderGeometry(1.05,7.2,L,20,1,true);
    cone.translate(0,-L/2,0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,-1,0),dir.normalize());
    cones.push({geo:cone,matrix:new THREE.Matrix4().compose(head,q,new THREE.Vector3(1,1,1))});
    // Two crossing beams complement the broad fill light at night.
    if (i === 0 || i === 3) {
      const light = new THREE.SpotLight(i ? 0xffe6c6 : 0xe6f4ff, 0, 40, .49, .85, 2);
      light.position.copy(head);
      light.target.position.copy(aim);
      lights.push(light);
      scene.add(light,light.target);
    }
  });
  view.instances(structure);
  view.instances(fixtures);
  return (mode, quality) => {
    const night = mode === 'night';
    const strength = night ? 9 : mode === 'day' ? .48 : .95;
    lens.color.setRGB(strength, strength, strength * (night ? 1.03 : .97));
    for (const light of lights) {
      light.visible = night && quality === 'high';
      light.intensity = light.visible ? 920 : 0;
    }
  };
}
