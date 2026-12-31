import * as THREE from 'three';
import { mat, mergeGeos, rng, makeNoise2, pixelTex, smoothstep } from './util.js';

const white = 0xfff8df, marine = 0x123451, red = 0xd33824, teak = 0xaa673d;
const box = new THREE.BoxGeometry(), round = new THREE.CylinderGeometry(1,1,1,10);
const sphere = new THREE.SphereGeometry(1,8,6);

// Reuse the court's existing batches. The ladder moves with the sideline
// when the player switches between a room-scale and regulation court.
export function refereeChair(parts, post, height) {
  const x = post + .91, y = height - .21;
  const add = (geo,color,transform) => parts.push({geo,color,matrix:transform});
  const blue = 0x095598;
  add(box,marine,mat(x,y-.48,0,0,0,0,.95,.085,.72));
  add(box,blue,mat(x+.1,y,0,0,0,0,.51,.1,.59));
  add(box,blue,mat(x+.36,y+.26,0,0,0,-.12,.08,.52,.59));
  for (const sign of [-1,1]) {
    const z=sign*.33;
    add(round,white,mat(x+.34,y/2+.19,z,0,0,0,.031,y+.38,.031));
    add(round,white,mat(x-.36,y/2+.09,z,0,0,-.14,.033,y+.23,.033));
    add(round,white,mat(x+.04,y+.2,z,0,0,Math.PI/2,.028,.68,.028));
    add(box,blue,mat(x,y-.83,z,0,0,0,.66,.54,.035));
    for(let i=0;i<3;i++) add(box,white,mat(x-.12+i*.115,y-.83,z*1.07,0,0,-.33,.065,.21,.019));
    for (const dx of [-.49,.34]) add(round,marine,mat(x+dx,.038,z,0,0,0,.09,.076,.09));
  }
  for (let h=.25;h<y-.44;h+=.28) {
    add(box,white,mat(x-.36+(h-y*.5)*.14,h,0,0,0,0,.17,.047,.68));
  }
  add(box,blue,mat(x-.37,y-.82,0,0,0,-.14,.095,.64,.72));
}

// Two team areas outside the widest playing surface.
export function sideline(parts) {
  const R=rng(593);
  const add=(geo,color,matrix)=>parts.push({geo,color,matrix});
  for (const side of [-1,1]) {
    const x=6.72*side, z=side*3.1, color=side>0 ? 0x00658f : 0xb3263d;
    for(let i=0;i<5;i++) {
      add(box,teak,mat(x+(i-2)*.098,.44,z,0,0,0,.088,.055,2.85));
      add(box,teak,mat(x+side*(.21+i*.02),.53+i*.092,z,0,0,-.2*side,.052,.082,2.85));
    }
    for (const dz of [-1.17,0,1.17]) {
      add(box,marine,mat(x,.39,z+dz,0,0,0,.55,.067,.077));
      add(box,marine,mat(x+side*.31,.66,z+dz,0,0,-.2*side,.05,.6,.072));
      for(const sign of [-1,1]) add(box,marine,mat(x+sign*.17,.21,z+dz,0,0,0,.06,.42,.071));
    }
    const end=z-side*1.82;
    add(box,color,mat(x,.206,end,0,0,0,.44,.407,.62));
    add(box,white,mat(x,.442,end,0,0,0,.457,.08,.64));
    add(box,marine,mat(x-side*.23,.293,end,0,0,0,.025,.05,.23));
    for(let i=0;i<3;i++) {
      add(box,i===1 ? color : white,mat(x,.49+i*.043,z+.91,0,.09*i,0,.402,.043,.6-i*.024));
      const bx=x+R()*.16-.08, bz=z-.97+i*.17;
      add(round,white,mat(bx,.578,bz,0,0,0,.05,.22,.05));
      add(round,color,mat(bx,.585,bz,0,0,0,.052,.105,.052));
      add(round,marine,mat(bx,.704,bz,0,0,0,.036,.034,.036));
    }
    // Raised planters with fans of long, folded leaves.
    for(const [px,pz] of [[6.92,-6.84],[6.92,6.98],[8.6,-10.62],[5.75,-10.97]]) {
      const pxs=px*side;
      add(new THREE.CylinderGeometry(.445,.323,.48,16),marine,mat(pxs,.24,pz));
      add(round,teak,mat(pxs,.47,pz,0,0,0,.46,.069,.46));
      add(round,0x3f281d,mat(pxs,.51,pz,0,0,0,.424,.017,.424));
      for(let i=0;i<26;i++) {
        const a=i*2.4, len=.56+R()*.63, bend=.18+R()*.94;
        const leaf=new THREE.PlaneGeometry(1,1,2,5);
        const pos=leaf.attributes.position;
        for(let j=0;j<pos.count;j++) {
          const t=pos.getY(j)+.5, v=pos.getX(j);
          pos.setXYZ(j,.24*v*Math.sin(t*Math.PI),len*(t-.73*bend*t*t),bend*(.22+t*.65)-Math.abs(v)*.09);
        }
        leaf.computeVertexNormals();
        add(leaf,[0x417337,0x7d9d3e,0x276545,0x527f2f][i%4],mat(pxs,.463,pz,0,a,0));
      }
    }
  }
}

function pier(add) {
  // A timber causeway leads to the lighthouse. A low jetty leaves the
  // center of the horizon clear for tosses and high returns.
  const x=12, z=-41;
  add(box,teak,mat(x,.39,-26.5,0,0,0,3,.29,29));
  add(box,marine,mat(x,.34,z,0,0,0,9,.48,7));
  for (let i=0;i<=10;i++) for(const s of [-1,1]) {
    const px=x+s*1.36, pz=-13-i*2.65;
    add(round,0x784c35,mat(px,-.67,pz,0,0,0,.13,4.35,.13));
    add(round,white,mat(px,1.53,pz,0,0,0,.14,.12,.14));
    if(i<10) add(box,white,mat(px,1.33,pz-1.325,0,0,0,.078,.09,2.67));
  }
  for(const s of [-1,1]) for(const k of [-1,0,1])
    add(round,teak,mat(x+s*4,-1.2,z+k*3,0,0,0,.29,3.8,.29));
  for(let i=0;i<5;i++) {
    add(new THREE.CylinderGeometry(1.84-.18*i,2.02-.18*i,1.94,18),i%2 ? red : white,mat(x,1.54+i*1.94,z));
    add(box,marine,mat(x,1.5+i*1.94,z+1.93-.18*i,0,0,0,.39,.69,.22));
  }
  add(round,marine,mat(x,10.36,z,0,0,0,1.74,.25,1.74));
  add(round,0xffd787,mat(x,11.37,z,0,0,0,.97,1.89,.97));
  for(let i=0;i<10;i++) {
    const a=i*Math.PI/5;
    add(round,marine,mat(x+Math.cos(a),11.37,z+Math.sin(a),0,0,0,.066,1.93,.066));
  }
  add(new THREE.ConeGeometry(1.6,1.13,18),red,mat(x,12.79,z));
  add(round,white,mat(x,13.65,z,0,0,0,.06,1.35,.06));
  for(const [bx,bz,h] of [[-16,-37,7],[-27,-53,8.5],[5,-32,4.2]]) {
    add(sphere,white,mat(bx,-.34,bz,0,0,0,h*.36,.48,1.04));
    add(round,marine,mat(bx,h*.5,bz,0,0,0,.042,h,.042));
    for (const side of [-1,1]) {
      const sail=new THREE.BufferGeometry();
      sail.setAttribute('position',new THREE.Float32BufferAttribute([
        side*.14,.55,0, side*.33*h,.55,-.56, side*.14,h*(side===1 ? .96 : .77),0,
      ],3));
      add(sail,side===1 ? white : 0xe87539,mat(bx,0,bz));
    }
  }
}

// Wrap rings around a vertical stack or the spine of a sea arch. The
// radii share the same erosion field along a column, with smaller ledges
// across it. UVs meet at a whole texture repeat around the circumference.
function cove(add) {
  const R=rng(1647), erosion=makeNoise2(82,64);
  const granite = new THREE.Color(0x877b69), moss = new THREE.Color(0x4d7136);
  const shade = granite.clone();
  function formation(x,z,h,w,arch=false) {
    const pos=[],uv=[],rgb=[],idx=[];
    // Preserve the sea arch silhouette. Low rocks on the horizon cover
    // far fewer pixels than the tall, nearer cliffs.
    const sides=arch ? 18 : w<4.2 ? 12 : 19;
    const rows=arch ? 34 : h<6 ? 9 : 14;
    const seed=R()*48, lean=R()-.5;
    for(let j=0;j<=rows;j++) {
      const t=j/rows, a=Math.PI*t;
      const lip=.84+.18*Math.sin(t*7+seed)+.08*Math.sin(t*32+seed);
      for(let i=0;i<=sides;i++) {
        const u=i/sides, angle=2*Math.PI*u;
        const c=Math.cos(angle), s=Math.sin(angle);
        const groove=erosion(seed+4*c,3*s+t*2);
        const rough=erosion(9*s+seed,9*c+t*12);
        const radius=w*lip*(.69+.38*groove+.24*rough);
        const top=1-smoothstep(.72,1,t);
        const bump=erosion(c+seed,s*1.6);
        let y;
        if (arch) {
          const arc=4.8+radius*c;
          y=arc*1.32*Math.sin(a)-.9;
          pos.push(x+arc*Math.cos(a),y,z+radius*s-t*3);
        } else {
          const r=radius*(.21+.79*Math.sqrt(top))*(1-smoothstep(.92,1,t));
          y=-1.9+(h+1.9)*t + h*.14*(bump-.5)*top;
          pos.push(x+r*s+lean*t*w,y,z+r*c);
        }
        uv.push(u*Math.max(1,Math.round(w*.82)),t*h*.23);
        const vegetation = arch ? smoothstep(4,7,y)*smoothstep(-.4,.4,c)
          : smoothstep(.56,.91,t+.19*(groove-.5)+.1*(rough-.6));
        const waterline=.48+.52*smoothstep(-.5,1.8,y);
        shade.copy(granite).lerp(moss,vegetation).multiplyScalar(waterline*(.35+.63*groove+.46*rough));
        rgb.push(shade.r,shade.g,shade.b);
        if (j && i) {
          const k=pos.length/3-1;
          idx.push(k-sides-2,k-sides-1,k,k-sides-2,k,k-1);
        }
      }
    }
    const geo=new THREE.BufferGeometry();
    geo.setIndex(idx);
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.computeVertexNormals();
    add(geo);
  }
  for(const side of [-1,1]) {
    for(const [x,z,h,w] of [[32,-29,14,9],[26,-26,9,5.6],[23,-32,7.2,5],[14,-41,5,4.2],[11,-43,3.8,2.4]]) {
      formation(x*side,z,h,w);
      formation((x+w*.49)*side,z+w*.77,h*.48,w*.59);
    }
    for (let i=0;i<8;i++) {
      const size=.6+R()*1.7;
      add(sphere,0x4e5243,mat(side*(10+i*2.7),-.7,-39+i*1.5,R(),R(),R(),size,size*.65,size*.87));
    }
  }
  formation(12.1,-32,3.8,2.4);
  formation(22,-29,7.5,3.8);
  formation(17,-29,13,1.69,true);
}

function rockTexture() {
  const R=rng(824);
  const noise=makeNoise2(42,64);
  return pixelTex(256,256,(u,v)=>{
    const veins=noise(u*64,v*64);
    const chips=noise(u*128,v*128);
    const value=124+veins*63+chips*55+R()*50;
    return [value,value,value];
  },{repeat:[1,1],anisotropy:2});
}

export function buildVenue(name) {
  const parts=[];
  const add=(geo,color,matrix)=>parts.push({geo,color,matrix});
  if (name==='Coral Pier') pier(add);
  else if (name==='Basalt Cove') cove(add);
  else return null;
  const mesh=new THREE.Mesh(mergeGeos(parts),new THREE.MeshStandardMaterial({
    vertexColors:true, roughness:.88, side:THREE.DoubleSide,
    map:name==='Basalt Cove' ? rockTexture() : null,
  }));
  mesh.name=name;
  return mesh;
}
