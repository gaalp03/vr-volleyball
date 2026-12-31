import * as THREE from 'three';

const capacity = 40;
const lifetime = 22;

// One impression with a deeper heel, narrow arch and five toe pads.
// The texture faces +Z, matching the opponent at rest.
function impression() {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 192;
  const g = c.getContext('2d');
  const pad = (x,y,w,h,angle) => {
    g.save();
    g.translate(x,y);
    g.rotate(angle);
    g.scale(w,h);
    const d = g.createRadialGradient(0,-.17,.09,0,0,1);
    d.addColorStop(0,'rgba(39,24,11,.48)');
    d.addColorStop(.58,'rgba(70,49,26,.36)');
    d.addColorStop(.81,'rgba(107,73,43,.13)');
    d.addColorStop(.9,'rgba(255,244,206,.24)');
    d.addColorStop(1,'rgba(255,244,206,0)');
    g.fillStyle = d;
    g.fillRect(-1,-1,2,2);
    g.restore();
  };
  pad(58,91,16,50,.12);
  pad(46,45,24,32,-.09);
  pad(46,122,36,32,-.17);
  for (let i=0; i<5; i++) pad(22+i*12,162-1.1*i*i,11-i,15-1.3*i,.1);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Footprints {
  constructor(scene, onPlant) {
    this.onPlant = onPlant;
    this.now = {value:0};
    this.latest = 0;
    this.index = 0;
    this.last = new THREE.Vector3();
    this.side = -1;
    this.airborne = [false,false];
    this.stamp = new THREE.Object3D();
    const geo = new THREE.PlaneGeometry(.18,.36).rotateX(-Math.PI/2);
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(capacity*2),2);
    geo.setAttribute('stepData',this.data);
    const mat = new THREE.ShaderMaterial({
      transparent:true, depthWrite:false,
      uniforms:{track:{value:impression()},now:this.now},
      vertexShader:`
        attribute vec2 stepData;
        varying vec2 vUv;
        varying float opacity;
        uniform float now;
        void main() {
          vUv = vec2(stepData.y < 0. ? 1.-uv.x : uv.x, uv.y);
          opacity = 1. - smoothstep(13., ${lifetime}.0, now-stepData.x);
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec2 vUv;
        varying float opacity;
        uniform sampler2D track;
        void main() {
          vec4 color = texture2D(track,vUv);
          gl_FragColor = vec4(color.rgb, color.a*opacity);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.InstancedMesh(geo,mat,capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  place(x,z,yaw,side) {
    // Stay on the flat sand around the court.
    if (Math.abs(x)>8 || Math.abs(z)>11) return;
    const o = this.stamp;
    o.position.set(x+.063*Math.sin(yaw), .003, z+.063*Math.cos(yaw));
    o.rotation.y = yaw;
    o.updateMatrix();
    this.data.setXY(this.index,this.now.value,side);
    this.mesh.setMatrixAt(this.index,o.matrix);
    this.mesh.instanceMatrix.needsUpdate = this.data.needsUpdate = true;
    this.index = (this.index+1)%capacity;
    if (this.mesh.count < capacity) this.mesh.count++;
    this.latest = this.now.value;
  }

  update(dt,playing,input,ai) {
    if (!playing) {
      this.walking = false;
      this.airborne.fill(false);
      return;
    }
    this.now.value += dt;
    if (this.now.value - this.latest > lifetime) this.index = this.mesh.count = 0;

    // There are no foot trackers. Estimate alternating player steps from
    // horizontal travel, ignoring head bob and jumps in the tracking origin.
    const {head,right,fwd} = input;
    const distance = Math.hypot(head.x-this.last.x,head.z-this.last.z);
    if (!this.walking || distance > 1) {
      this.last.copy(head);
      this.walking = true;
    } else if (distance > .43) {
      const offset = this.side*.135;
      this.place(head.x+right.x*offset,head.z+right.z*offset,
        Math.atan2(fwd.x,fwd.z)-this.side*.12,-this.side);
      this.last.copy(head);
      this.side *= -1;
    }
    if (!ai.root.visible) return;
    const c = Math.cos(ai.facing), s = Math.sin(ai.facing);
    for (let i=0; i<2; i++) {
      const a = ai.athlete.ankles[i], height = ai.root.position.y+a.y;
      if (height > .115) this.airborne[i] = true;
      if (!this.airborne[i] || height > .085) continue;
      const side = i ? 1 : -1;
      const x = ai.pos.x+c*a.x+s*a.z, z = ai.pos.y-s*a.x+c*a.z;
      this.place(x,z,ai.facing+side*.14,side);
      this.onPlant?.(x,z,ai.vel);
      this.airborne[i] = false;
    }
  }

  clear() {
    this.walking = false;
    this.airborne.fill(false);
    this.index = this.mesh.count = 0;
  }
}
