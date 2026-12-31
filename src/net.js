import * as THREE from 'three';

const lifetime = 1.25;
const slots = 3;

// The cloth and top tape share the same displacement at their seam. Keep
// the two ends and bottom ties pinned. Collision rules use the regulation
// net plane, so decorative motion never changes the result of a shot.
export class NetMotion {
  constructor(cloth, tape, halfWidth, top) {
    this.top = top;
    this.active = false;
    this.index = 0;
    this.age = new Float32Array(slots).fill(lifetime);
    this.parts = [cloth,tape].map(mesh=>{
      const pos = mesh.geometry.attributes.position;
      pos.setUsage(THREE.DynamicDrawUsage);
      const rest = pos.array.slice();
      const depth = new Float32Array(pos.count);
      const weight = new Float32Array(pos.count);
      for (let i=0; i<pos.count; i++) {
        const d = mesh===tape ? 0 : top - (mesh.position.y + pos.getY(i));
        depth[i] = d;
        const end = THREE.MathUtils.smoothstep(halfWidth-Math.abs(pos.getX(i)),0,.55);
        const fabric = (.34 + .66*Math.sin(Math.PI*d))*(1-THREE.MathUtils.smoothstep(d,.78,.95));
        weight[i] = end*fabric;
      }
      return {pos,rest,depth,weight,delay:new Float32Array(pos.count*slots),
        amplitude:new Float32Array(pos.count*slots)};
    });
  }

  hit(x,y,fromZ,speed) {
    const slot = this.index;
    this.index = (slot+1)%slots;
    this.active = true;
    this.age[slot] = 0;
    const kick = (fromZ>0 ? -1 : 1)*Math.min(.165,.017*speed);
    const depth = THREE.MathUtils.clamp(this.top-y,0,1);
    for (const part of this.parts) {
      const n = part.pos.count;
      for (let i=0; i<n; i++) {
        const r = Math.hypot(part.rest[i*3]-x,part.depth[i]-depth);
        const k = slot*n+i;
        part.delay[k] = r/9;
        part.amplitude[k] = part.weight[i]*kick*Math.exp(-1.6*r);
      }
    }
  }

  reset() {
    if (!this.active) return;
    this.active = false;
    this.age.fill(lifetime);
    for (const {pos,rest} of this.parts) {
      pos.array.set(rest);
      pos.needsUpdate = true;
    }
  }

  update(dt) {
    if (!this.active || dt<=0) return;
    let live = false;
    for (let j=0; j<slots; j++) {
      this.age[j]+=dt;
      if (this.age[j]<lifetime) live=true;
    }
    if (!live) return this.reset();
    for (const {pos,rest,delay,amplitude} of this.parts) {
      for (let i=0; i<pos.count; i++) {
        let dz = 0;
        for (let j=0; j<slots; j++) {
          if (this.age[j]>=lifetime) continue;
          const k = j*pos.count+i;
          const t = this.age[j]-delay[k];
          if (t>0) dz += amplitude[k]*Math.sin(t*23)*Math.exp(-5*t);
        }
        pos.array[3*i+2] = rest[3*i+2]+THREE.MathUtils.clamp(dz,-.14,.14);
      }
      pos.needsUpdate = true;
    }
  }
}
