import * as THREE from 'three';
import { canvasTex, mergeGeos, mat } from './util.js';

// Horizontal cloth sections [height, half width, depth, forward offset].
// Nonuniform radii and small creases break up the outline at the waist.
function fabric(sections, folds = 0.003) {
  const pos = [], uv = [], indices = [];
  const n = 40;
  sections.forEach(([y, w, d, z = 0], j) => {
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = (t - 0.5) * 2 * Math.PI;
      const crease = folds * (Math.cos(a * 11 + y * 7) + Math.sin(a * 17 - y * 6) * 0.51);
      pos.push((w + crease) * Math.sin(a), y, z + (d + crease) * Math.cos(a));
      uv.push(t, j / (sections.length - 1));
      if (i * j) {
        const k = pos.length / 3 - 1;
        indices.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1);
      }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function jerseyMap({ jersey, accent, number, name }) {
  return canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = jersey;
    g.fillRect(0, 0, w, h);
    const shade = g.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, '#ffffff12');
    shade.addColorStop(0.37, '#11111304');
    shade.addColorStop(1, '#07182c73');
    g.fillStyle = shade;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffffff19';
    g.lineWidth = 2;
    for (let i = -w; i < w; i += 23) {
      g.beginPath();
      g.moveTo(i, h);
      g.lineTo(i + 230, h - 156);
      g.lineTo(i + 236, h - 155);
      g.lineTo(i + 730, 0);
      g.stroke();
    }
    g.fillStyle = accent;
    for (const x of [256, 768]) {
      g.fillRect(x - 25, 0, 50, h);
      g.fillRect(x - 36, 0, 5, h);
      g.fillRect(x + 31, 0, 5, h);
    }
    g.fillRect(0, 0, w, 41);
    g.fillStyle = '#0c1826';
    g.fillRect(0, 0, w, 26);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.font = 'bold 25px Arial';
    g.fillText('B E A C H   C U P', 512, 157);
    g.font = 'bold 146px Arial';
    g.fillText(number, 512, 302);
    for (const x of [0, w]) {
      g.font = 'bold 40px Arial';
      g.fillText((name || 'CUP').toUpperCase(), x, 146);
      g.font = 'bold 179px Arial';
      g.fillText(number, x, 320);
    }
    g.fillStyle = '#14121820';
    for (let i = 0; i < h; i += 3) g.fillRect(0, i, w, 1);
    g.fillStyle = '#fffa';
    for (let i = 0; i < w; i += 8) g.fillRect(i, 480, 4, 1);
  });
}

export function outfit(root) {
  const jersey = new THREE.MeshStandardMaterial({ roughness: .8 });
  const nylon = new THREE.MeshStandardMaterial({ roughness: .74, side: THREE.DoubleSide });
  const trim = new THREE.MeshStandardMaterial({ roughness: .68 });
  const torso = new THREE.Mesh(fabric([
    [-.04,.159,.116],[-.023,.166,.12],[.024,.173,.123],[.051,.166,.118],
    [.075,.174,.123],[.105,.161,.117],[.144,.158,.11],[.217,.169,.112],
    [.286,.2,.125],[.36,.218,.14],[.404,.232,.137],[.45,.247,.131],
    [.49,.241,.12],[.515,.225,.115],[.545,.177,.104],[.567,.104,.087],[.575,.061,.071],
  ]), jersey);
  const waist = new THREE.Mesh(fabric([
    [-.137,.188,.132],[-.115,.2,.146],[-.065,.194,.151],[-.02,.185,.135],
    [.031,.169,.118],[.047,.17,.12],[.05,.14,.10],
  ]), nylon);
  // A separate cuff on each articulated thigh follows lunges and split steps.
  const leg = fabric([
    [-.003,.043,.05],[-.005,.097,.097],[0,.108,.115],[.008,.11,.119],[.02,.111,.12],
    [.084,.107,.114],[.142,.11,.128],[.189,.109,.131],[.216,.094,.106],
  ], .004);
  const arm = fabric([[.003,.033,.035],[-.002,.054,.056],[.001,.061,.063],[.009,.061,.063],
    [.014,.059,.06],[.025,.061,.063],[.047,.063,.065],[.087,.068,.071],
    [.14,.071,.074],[.165,.068,.07],[.192,.057,.058],[.21,.038,.038],[.22,.001,.001]], .0014);
  const legs = [], sleeves = [];
  for (let i = 0; i < 2; i++) {
    const shorts = new THREE.Mesh(leg, nylon);
    const sleeve = new THREE.Mesh(arm, trim);
    legs.push(shorts);
    sleeves.push(sleeve);
    root.add(shorts, sleeve);
  }
  root.add(torso, waist);
  const axis = new THREE.Vector3(0, 1, 0), direction = new THREE.Vector3();
  function cuff(mesh, start, end, len) {
    direction.subVectors(end, start).normalize();
    mesh.position.copy(start).addScaledVector(direction, len);
    mesh.quaternion.setFromUnitVectors(axis, direction.negate());
  }
  return {
    torso, waist,
    set(kit, {width,depth,muscle}) {
      torso.scale.set(width,1,depth);
      waist.scale.set(width,1,depth);
      for (const leg of legs) leg.scale.set(width,1,depth);
      for (const sleeve of sleeves) sleeve.scale.set(muscle,1,muscle);
      trim.map?.dispose();
      trim.map = canvasTex(128,256,(g,w,h)=>{
        g.fillStyle=kit.jersey;
        g.fillRect(0,0,w,h);
        g.fillStyle=kit.accent;
        g.fillRect(0,h-40,w,22);
        g.fillRect(0,h-51,w,4);
        g.fillStyle='#06133189';
        g.fillRect(0,h-14,w,14);
      });
      jersey.map?.dispose();
      jersey.map = jerseyMap(kit);
      nylon.color.setHex(kit.shorts);
    },
    fit(i, hip, knee, shoulder, elbow) {
      cuff(legs[i], hip, knee, .237);
      cuff(sleeves[i], shoulder, elbow, .147);
    },
  };
}

// A curved polycarbonate shield with a recessed bridge and rubber temples.
export function eyewear(withCap) {
  const frame = [];
  const add = (geo, matrix, color) => frame.push({ geo, matrix, color });
  const rim = 0x141920;
  const lens = new THREE.PlaneGeometry(.154, .043, 28, 4);
  const p = lens.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), u = Math.abs(x) / .077;
    const cut = Math.max(0, 1 - u * 4.6) * (.5 - y / .043);
    p.setXYZ(i, x, .038 + y * (1 - .41 * u ** 4) + cut * .028, .136 - .072 * u ** 2 + y * .10);
  }
  lens.computeVertexNormals();
  const rimPoints = [];
  for (let i = 0; i < 29; i++) rimPoints.push(new THREE.Vector3().fromBufferAttribute(p, i));
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPoints), 32, .0037, 6), mat(0,0,0), rim);
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(.007,.009,.103), mat(s*.078,.049,.015,0,0,0), rim);
    add(new THREE.BoxGeometry(.008,.003,.035), mat(s*.078,.049,.031), 0xffc234);
  }
  const group = new THREE.Group();
  group.add(new THREE.Mesh(mergeGeos(frame), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .35,
  })));
  const glass = new THREE.MeshStandardMaterial({ color: 0x285173, metalness: .86,
    envMapIntensity: 1.2, roughness: .13, side: THREE.DoubleSide });
  group.add(new THREE.Mesh(lens, glass));
  if (!withCap) return group;
  // Close-fitting panel cap with stitched gores and a curved sun visor.
  const cap = new THREE.SphereGeometry(1, 32, 12, 0, Math.PI * 2, 0, 1.61);
  cap.scale(.091,.091,.115);
  cap.translate(0,.068,.004);
  const brim = new THREE.PlaneGeometry(.17,.089,28,8);
  const bp = brim.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), u = x/.085, y = bp.getY(i);
    bp.setXYZ(i,x,.077-.018*u*u-.12*y,.135+y-.045*u*u);
  }
  brim.computeVertexNormals();
  const cloth = [{geo: cap, color: 0x263244}, {geo: brim, color: 0x192331}];
  for(let i=0;i<6;i++) {
    const a = i * Math.PI/3 + Math.PI/6;
    const path = [];
    for (let j=0;j<=8;j++) {
      const t = j*Math.PI/16;
      path.push(new THREE.Vector3(.091*Math.cos(a)*Math.sin(t),.068+.091*Math.cos(t),.004+.115*Math.sin(a)*Math.sin(t)));
    }
    cloth.push({geo:new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path),10,.0011,4),color:0x465269});
  }
  cloth.push({geo:new THREE.SphereGeometry(.006,8,6),matrix:mat(0,.159,.004),color:0x1b2735});
  for (let i=-1;i<=1;i++) cloth.push({geo:new THREE.BoxGeometry(.005,.017,.002),matrix:mat(.009*i,.103,.1125, -.43,0,-.35),color:0xffe6a3});
  group.add(new THREE.Mesh(mergeGeos(cloth), new THREE.MeshStandardMaterial({
    vertexColors:true, roughness:.87, side: THREE.DoubleSide,
  })));
  return group;
}
