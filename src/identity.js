import * as THREE from 'three';
import { clamp, mat, mergeGeos, rng } from './util.js';
import { eyewear } from './kit.js';

// Dimensions are relative to the bind pose. Keep the IK reach and contact
// targets common to the whole field, including the practice partner.
const profiles = {
  Rio:   { width: .96, depth: .95, muscle: .94, stance: .16, tempo: 1.07, jaw: .91, cheek: .97, chin: 3, nose: 2, beard: .32, hair: 0x261713, iris: 0x613b21, style: 'curls' },
  Skye:  { width: .88, depth: .87, muscle: .84, stance: .14, tempo: 1.15, jaw: .78, cheek: .94, chin: -4, nose: -5, beard: 0, hair: 0xa26432, iris: 0x30627a, style: 'knot' },
  Kai:   { width: 1.02, depth: .99, muscle: 1.04, stance: .18, tempo: .94, jaw: 1.04, cheek: 1.05, chin: 4, nose: -2, beard: .06, hair: 0x211d20, iris: 0x382417, style: 'sweep' },
  Blaze: { width: 1.10, depth: 1.13, muscle: 1.18, stance: .205, tempo: .90, jaw: 1.11, cheek: 1.08, chin: 2, nose: -4, beard: .68, hair: 0x191319, iris: 0x422218, style: 'fade' },
  Nova:  { width: .92, depth: .91, muscle: .9, stance: .175, tempo: 1.02, jaw: .86, cheek: 1.02, chin: -2, nose: -3, beard: 0, hair: 0x39211f, iris: 0x664422, style: 'braid' },
  home:  { width: 1, depth: 1, muscle: 1, stance: .16, tempo: 1, jaw: 1, cheek: 1, chin: 0, nose: 0, beard: .35, hair: 0x281918, style: 'cap' },
};
export const profileFor = name => profiles[name] ?? profiles.home;

// Model the hairline, locks and facial details in millimetres from the
// head joint. Keep the pupils and lids independent of the skull.
export function portrait(p, accent) {
  const group = new THREE.Group();
  const parts = [], random = rng(p.hair);
  const ball = new THREE.SphereGeometry(1, 12, 8);
  const oval = (color,x,y,z,w,h,d,rx=0,ry=0,rz=0,geo=ball) =>
    parts.push({geo, color, matrix:mat(x,y,z,rx,ry,rz,w,h,d)});
  const line = (color,r,...points) => {
    const path = new THREE.CatmullRomCurve3(points.map(v=>new THREE.Vector3(...v)));
    parts.push({geo:new THREE.TubeGeometry(path,points.length*2,r,5),color});
  };
  const hair = light => new THREE.Color(p.hair).multiplyScalar(light);
  if (p.style === 'cap' || p.style === 'sweep') {
    group.add(eyewear(p.style === 'cap'));
  } else {
    const pupils = [], lids = [];
    for (const s of [-1,1]) {
      const x = s*30.5*p.cheek, dark = hair(.55);
      oval(0xc7bdb0,x,36.5,83,15.2*p.cheek,14.4,16);
      lids.push(parts.pop());
      oval(p.iris,x-s,36.5,98,5.9,5.85,1.5,0,s*.12);
      oval(0x151219,x-s,36.5,99.3,3.45,3.5,.65);
      oval(0xfff0d7,x-2,38.3,99.7,.86,.86,.6);
      pupils.push(...parts.splice(-3));
      line(dark,1.45,[x-s*12,36,99],[x,40.5,99.5],[x+s*8,40,96.8],[x+s*15,38,92]);
      lids.push(parts.pop());
      const lift = p.style==='knot' ? 3 : p.style==='fade' ? -2 : 0;
      line(dark,2.6,[x-s*17,49,109],[x-s*7,51+lift,108],[x+s*5,53+lift,106],[x+s*15,52+lift,100]);
      line(dark,1.6,[x+s*11,53+lift,103],[x+s*17,51+lift,98],[x+s*23,47+lift,91]);
    }
    const eye = pieces => {
      const geometry = mergeGeos(pieces);
      geometry.translate(0,-36.5,0);
      geometry.scale(.00104,.00104,.00104);
      const m = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.48}));
      group.add(m);
      return m;
    };
    const gaze = eye(pupils), lid = eye(lids);
    gaze.position.y = lid.position.y = 36.5*.00104;
    // The eyes acquire the ball before the slower head rotation catches up.
    // Blink during recovery, keeping eyes open through the strike.
    let next = 2.4+random()*2;
    group.focus = (dt,yaw,pitch,busy) => {
      next -= dt;
      if (next<0 && busy && next+dt>=0) next=.32;
      const open = next>=0 ? 1 : 1-.97*Math.sin(Math.PI*clamp(-next/.15,0,1));
      if (next<-.15) next=2.6+random()*3;
      lid.scale.y = gaze.scale.y = open;
      gaze.position.set(clamp(yaw,-.45,.45)*.007, lid.position.y-clamp(pitch,-.3,.3)*.005*open,0);
      return 1-open;
    };
  }

  // Wrap a continuous cap around the temples and nape. Each row describes
  // height, width, forward depth, and the drop towards the back.
  const positions=[], indices=[];
  const rings=[[85,75,107,120],[100,80,107,96],[120,73,95,71],
    [139,60,78,43],[150,40,53,24],[156,21,30,10],[158,.1,.1,0]];
  for (const [j,[y,w,d,drop]] of rings.entries()) {
    for (let i=0;i<40;i++) {
      const a=i*Math.PI/20, c=Math.cos(a), t=(1-c)*.5;
      const back = Math.pow(t,.77);
      positions.push(Math.sin(a)*w*1.044, y-drop*back, 3+c*d);
      if (j) {
        const k=j*40+i, next=j*40+(i+1)%40;
        indices.push(k-40,next-40,k,k,next-40,next);
      }
    }
  }
  const cap=new THREE.BufferGeometry();
  cap.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  cap.setIndex(indices);
  cap.computeVertexNormals();
  parts.push({geo:cap,color:p.hair});

  if (p.style === 'curls' || p.style === 'fade') {
    const curl=new THREE.SphereGeometry(1,7,5);
    const fade = p.style==='fade';
    for (let row=0; row<6; row++) {
      const angle=row*.30, n=Math.ceil(26*Math.cos(angle));
      for(let i=0;i<n;i++) {
        const a=(i+row*.43)*Math.PI*2/n, c=Math.cos(a);
        const size=(fade?12:17)*(1+random()*.46);
        const x=75*Math.cos(angle)*Math.sin(a)+random()*6-3, z=104*Math.cos(angle)*c;
        const y=(fade?92:72)+Math.sin(angle)*(fade?57:74)-(1-c)*(fade?9:25)*Math.cos(angle);
        oval(hair(.6+random()),x,y,z*(fade ? .94 : 1),size,size*(fade ? .88 : 1.08),size,a,angle,a,curl);
      }
    }
  }
  if (p.style === 'knot' || p.style === 'sweep' || p.style === 'braid') {
    const sweep=p.style==='sweep';
    for (let i=-12;i<=12;i++) {
      const a=i*.125, x=Math.sin(a), z=Math.cos(a);
      const sweepHeight = sweep ? 14*Math.cos(a+.7) : 0;
      const start = [x*76, 46+z*43+sweepHeight+random()*7, z*103+4];
      const mid = [x*74, 107+z*18+sweepHeight, z*86];
      const crown = [x*48+(sweep?24:0), 146+z*10+sweepHeight, 12];
      const end = sweep ? [51,140,-33] : [x*24,136,-68];
      line(hair(.7+random()*.85),sweep?10:6,start,mid,crown,end);
      line(hair(1.12+random()*.72),.58,[start[0],start[1]+1,start[2]+5],[mid[0]+2,mid[1]+5,mid[2]+6],[crown[0],crown[1]+6,crown[2]],end);
    }
    if (!sweep) {
      oval(p.hair,0,95,-65,67,67,53);
      if (p.style==='knot') {
        oval(p.hair,0,163,-81,48,44,52);
        for(let i=0;i<11;i++) oval(hair(.8+random()*.6),0,166,-80,47,45,22,.35,i*.29,i*.35);
      } else {
        for(let i=0;i<10;i++) {
          const a=i*1.35;
          oval(hair(1+random()),Math.sin(a)*9,138-i*18,-101-31*Math.sin(i*.27),27-i,25-i,23-i,.1,.5,a);
        }
      }
    }
  }
  if (p.style==='braid' || p.style==='fade') {
    const band = new THREE.CylinderGeometry(1,1,1,40,1,true);
    oval(new THREE.Color(accent),0,60,3,87,18,115,-.17,0,.03,band);
    oval(0x192138,0,63,4,87.6,3,115,-.17,0,.03,band);
  }
  const mesh = new THREE.Mesh(mergeGeos(parts),new THREE.MeshStandardMaterial({
    vertexColors:true, roughness:.84, side:THREE.DoubleSide,
  }));
  mesh.scale.setScalar(.00104);
  group.add(mesh);
  group.traverse(o=>{
    if (o.isMesh) {
      o.receiveShadow=true;
      o.castShadow=o===mesh || !group.focus;
    }
  });
  return group;
}
