// Környezet: trópusi strand naplementében vagy éjszakai fényekben.
// HDR égbolt + környezeti fény, tükröződő tenger hullámtöréssel, homokdűnék, pálmák,
// lelátók animált közönséggel, reflektorok, fényfüzérek, fáklyák, sirályok, hajók – és a pálya.
import * as THREE from 'three';
import { buildVenue, refereeChair, sideline } from './venue.js';
import { ViewBatches } from './visibility.js';
import { NetMotion } from './net.js';
import { LINE_WIDTH } from './config.js';
import { sand, relief } from './coast.js';
import { floodlights } from './floodlights.js';
import { Sky, SUN_DIR, DAY_DIR } from './sky.js';
import { Billboards } from './glow.js';
import {
  rng, makeFbm, makeNoise2, pixelTex, canvasTex, normalMapFromHeight, mergeGeos, mat,
  clamp, smoothstep,
} from './util.js';

export const WATER_Y = -0.45;
const shoreZ = (x) => -16 + 2.5 * Math.sin(x * 0.045) + 1.2 * Math.sin(x * 0.11 + 1.0);

/** A terep magassága (a pálya környéke sík, y = 0). */
export function terrainH(x, z) {
  let h = clamp((z - shoreZ(x)) * 0.075, -2.6, 0);
  const r = Math.hypot(x, Math.max(z, 0));
  const m = smoothstep(30, 62, r) * smoothstep(-14, 8, z);
  if (m > 0) {
    const dune = 1.4 + 1.1 * Math.sin(x * 0.055 + 0.6 * Math.sin(z * 0.04)) * Math.cos(z * 0.05 + 0.3)
      + 0.7 * Math.sin(x * 0.12 + z * 0.08) + 0.35 * Math.sin(x * 0.27 - z * 0.19);
    h += m * Math.max(0, dune) * 1.3 + smoothstep(110, 260, r) * 14 * (0.7 + 0.3 * Math.sin(x * 0.02 + z * 0.015));
  }
  // öböl: a két oldalon dombok futnak le a tengerig
  h += smoothstep(150, 330, Math.abs(x)) * 16 * (0.75 + 0.25 * Math.sin(z * 0.03 + x * 0.01));
  return h;
}

function axis(ranges) {
  const out = [];
  for (const [a, b, step] of ranges) {
    const n = Math.max(1, Math.round((b - a) / step));
    for (let i = 0; i < n; i++) out.push(a + ((b - a) * i) / n);
  }
  out.push(ranges[ranges.length - 1][1]);
  return out;
}

// napszak beállítások (lineáris színek)
const TOD = {
  day: {
    exposure: 0.88, env: 0.9,
    sun: [1, 0.93, 0.81], sunI: 3.3, elev: 0.94,
    hemiSky: [0.46, 0.74, 1.0], hemiGround: [0.9, 0.69, 0.46], hemiI: 0.45,
    fog: [0.47, 0.64, 0.82], fogD: 0.0025,
    lamps: 0, cones: 0, pools: 0, flames: 0,
    deep: [0.002, 0.064, 0.22], shallow: [0.014, 0.65, 0.61], glint: [18, 19, 20], foam: [1.4, 1.65, 1.7],
    island: [0.08, 0.23, 0.27], birds: true, screen: 1.0,
  },
  sunset: {
    exposure: 1.05, env: 1.25,
    sun: [1.0, 0.6, 0.34], sunI: 2.45, elev: 0.22,
    hemiSky: [0.56, 0.68, 0.87], hemiGround: [0.64, 0.41, 0.32], hemiI: 0.56,
    fog: [0.74, 0.57, 0.46], fogD: 0.003,
    lamps: 0.13, cones: 0.0, pools: 0.1, flames: 0.55,
    deep: [0.010, 0.032, 0.065], shallow: [0.032, 0.115, 0.13], glint: [26, 13, 5], foam: [0.95, 0.7, 0.58],
    island: [0.26, 0.12, 0.2], birds: true, screen: 1.0,
  },
  night: {
    exposure: 1.05, env: 0.55,
    sun: [0.8, 0.88, 1.0], sunI: 2.5, elev: 1.05,
    hemiSky: [0.12, 0.16, 0.3], hemiGround: [0.2, 0.13, 0.08], hemiI: 0.55,
    fog: [0.014, 0.019, 0.036], fogD: 0.0055,
    lamps: 1.0, cones: 0.32, pools: 1.0, flames: 1.15,
    deep: [0.002, 0.006, 0.014], shallow: [0.006, 0.02, 0.028], glint: [4, 4.4, 5.2], foam: [0.08, 0.09, 0.11],
    island: [0.006, 0.008, 0.016], birds: false, screen: 1.25,
  },
};

// -------------------------------------------------------------------- textúrák
function waterNormal() {
  const f = makeFbm(41, 8, 5);
  return normalMapFromHeight(256, 256, (u, v) => f(u, v), 5, { repeat: [1, 1] });
}

function noiseTex() {
  const f = makeFbm(51, 8, 4);
  return pixelTex(256, 256, (u, v) => { const n = f(u, v) * 255; return [n, n, n]; }, { srgb: false, repeat: [1, 1] });
}

function barkTextures() {
  const f = makeFbm(61, 8, 3);
  const ringH = (u, v) => {
    const ph = v * 26;
    const fr = ph - Math.floor(ph);
    return Math.pow(fr, 3) * 0.8 + f(u, v) * 0.35;
  };
  const map = pixelTex(128, 512, (u, v) => {
    const h = ringH(u, v);
    const k = 0.55 + h * 0.5;
    return [120 * k, 98 * k, 74 * k];
  }, { repeat: [1, 1] });
  const normal = normalMapFromHeight(128, 512, ringH, 3, { repeat: [1, 1] });
  return { map, normal };
}

function frondTexture() {
  const R = rng(71);
  return canvasTex(384, 768, (g, w, h) => {
    const mid=w*.5;
    // Curved overlapping leaflets with a sunlit fold along each blade.
    for(let i=0;i<64;i++) {
      const t=.045+i/68;
      const span=Math.sin(Math.PI*t)**.54;
      for(const sign of [-1,1]) {
        const y=h*(1-t)+R()*6;
        const x=sign*mid*span*(.71+.28*R());
        const rise=(34+R()*49)*span;
        const curl=29*span;
        const half=5+R()*7;
        const shade=.71+.36*R();
        g.fillStyle=`rgb(${(65+29*t)*shade},${(117+24*t)*shade},${41*shade})`;
        g.beginPath();
        g.moveTo(mid,y+4);
        g.quadraticCurveTo(mid+x*.58,y-rise*.78-curl+half,mid+x,y-rise);
        g.quadraticCurveTo(mid+x*.57,y-rise*.78-curl-half,mid,y-6);
        g.fill();
        g.strokeStyle='#d5ee7845';
        g.lineWidth=2;
        g.beginPath();
        g.moveTo(mid,y);
        g.quadraticCurveTo(mid+x*.58,y-rise*.78-curl,mid+x,y-rise);
        g.stroke();
      }
    }
    g.fillStyle='#968738';
    g.beginPath();
    g.moveTo(mid-7,h);g.lineTo(mid,0);g.lineTo(mid+7,h);
    g.fill();
  }, { anisotropy: 4 });
}

function grassTexture() {
  const R = rng(81);
  return canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.lineCap = 'round';
    for (let i = 0; i < 34; i++) {
      const x = 10 + R() * (w - 20);
      const bend = (R() - 0.5) * 50;
      const hh = h * (0.45 + R() * 0.5);
      const c = 0.7 + R() * 0.4;
      g.strokeStyle = `rgb(${150 * c},${150 * c},${70 * c})`;
      g.lineWidth = 2 + R() * 2;
      g.beginPath();
      g.moveTo(x, h);
      g.quadraticCurveTo(x + bend * 0.3, h - hh * 0.6, x + bend, h - hh);
      g.stroke();
    }
  }, { anisotropy: 4 });
}

function bannerTexture() {
  return canvasTex(2048, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, '#0b2a6b'); gr.addColorStop(0.5, '#1050c8'); gr.addColorStop(1, '#0b2a6b');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffb02e';
    g.fillRect(0, 0, w, 8);
    g.fillRect(0, h - 8, w, 8);
    g.font = '900 72px system-ui, Arial, sans-serif';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    const items = ['BEACH CUP', '★', 'VR VOLLEYBALL', '☀', 'BEACH SERIES', '★'];
    for (let i = 0; i < 6; i++) {
      g.fillStyle = i % 2 ? '#ffd25a' : '#ffffff';
      g.fillText(items[i], (i + 0.5) * (w / 6), h / 2 + 4);
    }
  }, { anisotropy: 8 });
}

function netTexture() {
  const t = canvasTex(512,512,(g,w,h)=>{
    const step = 64;
    // Weave narrow highlights into both cords and wrap the crossings.
    for (let axis=0;axis<2;axis++) {
      g.save();
      if (axis) g.transform(0,1,1,0,0,0);
      for (let x=0;x<=w;x+=step) {
        g.fillStyle='#141b29';
        g.fillRect(x-1.3,0,2.6,h);
        g.fillStyle='#728294';
        g.fillRect(x-.92,0,.65,h);
        g.fillStyle='#12152088';
        for (let y=0;y<h;y+=4) g.fillRect(x-1.2,y,2.4,.85);
      }
      g.restore();
    }
    for (let x=0;x<=w;x+=step) for (let y=0;y<=h;y+=step) {
      g.save();
      g.translate(x,y);
      g.rotate((x+y)%(step*2) ? .56 : -.56);
      g.fillStyle='#131b25';
      g.fillRect(-3,-3.6,6,7.2);
      g.fillStyle='#86949e';
      g.fillRect(-2,-2.8,1.3,5.6);
      g.fillRect(.3,-2.8,.85,5.6);
      g.restore();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function netBandTexture() {
  const t = canvasTex(1024, 64, (g, w, h) => {
    g.fillStyle = '#f4f6f8';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y++) {
      g.fillStyle = y % 2 ? '#0e172411' : '#ffffff66';
      g.fillRect(0, y, w, 1);
    }
    for (let x = 0; x < w; x += 8) {
      g.fillStyle = '#20273466';
      g.fillRect(x, 6, 5, 1);
      g.fillRect(x, h - 7, 5, 1);
    }
    g.fillStyle = '#283750';
    g.font = '900 29px system-ui, Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('BEACH CUP', w * 0.25, h / 2 + 2);
    g.fillStyle = '#405b70';
    g.fillText('PRO SERIES', w * 0.75, h / 2 + 2);
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

function stripeTexture(a, b, n = 10) {
  return canvasTex(16, 256, (g, w, h) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = i % 2 ? a : b;
      g.fillRect(0, (i * h) / n, w, h / n);
    }
  });
}

function signTexture(text, color) {
  return canvasTex(512, 160, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = '900 96px system-ui, Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = color;
    g.shadowBlur = 26;
    g.lineWidth = 10;
    g.strokeStyle = color;
    g.strokeText(text, w / 2, h / 2 + 6);
    g.shadowBlur = 8;
    g.fillStyle = '#ffffff';
    g.fillText(text, w / 2, h / 2 + 6);
  });
}

// -------------------------------------------------------------------- shaderek
const seaVert = /* glsl */`
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const seaFrag = /* glsl */`
uniform samplerCube uSky;
uniform sampler2D uNormal;
uniform sampler2D uNoise;
uniform float uTime;
uniform float uWater;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uFoam;
varying vec3 vW;
float shoreZ(float x) { return -16.0 + 2.5 * sin(x * 0.045) + 1.2 * sin(x * 0.11 + 1.0); }
float groundH(vec2 p) { return clamp((p.y - shoreZ(p.x)) * 0.075, -2.6, 0.0); }
void main() {
  vec3 toCam = cameraPosition - vW;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec2 p = vW.xz;
  float t = uTime;
  vec2 n1 = texture2D(uNormal, p * 0.045 + vec2(t * 0.010, t * 0.006)).xy * 2.0 - 1.0;
  vec2 n2 = texture2D(uNormal, p * 0.12 + vec2(-t * 0.018, t * 0.012)).xy * 2.0 - 1.0;
  vec2 n3 = texture2D(uNormal, p * 0.016 + vec2(t * 0.004, -t * 0.005)).xy * 2.0 - 1.0;
  vec2 nn = n1 + n2 * 0.55 + n3 * 0.9;
  float far = clamp(dist / 240.0, 0.0, 1.0);
  nn *= mix(0.5, 0.1, far);
  vec3 N = normalize(vec3(nn.x, 1.0, nn.y));
  vec3 R = reflect(-V, N);
  R.y = max(R.y, 0.003);
  vec3 refl = textureCube(uSky, R).rgb;
  float cosT = clamp(dot(N, V), 0.0, 1.0);
  float F = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
  float depth = uWater - groundH(p);
  vec3 body = mix(uShallow, uDeep, smoothstep(0.0, 2.3, depth));
  vec3 col = mix(body, refl, F * (uShallow.g > 0.5 ? 0.26 : 0.76));
  float sd = max(dot(R, uSunDir), 0.0);
  col += uSunCol * (pow(sd, 1400.0) * 1.2 + pow(sd, 160.0) * 0.05);
  // part menti hab és befutó hullámvonalak
  float fn = texture2D(uNoise, p * 0.22 + vec2(t * 0.02, -t * 0.013)).r;
  float fn2 = texture2D(uNoise, p * 0.6 - vec2(t * 0.03, 0.0)).r;
  float edge = smoothstep(0.16, 0.0, depth - 0.05 * fn);
  float lines = smoothstep(0.82, 1.0, sin(depth * 7.5 - t * 1.5 + fn * 2.6)) * smoothstep(1.7, 0.25, depth) * smoothstep(0.02, 0.15, depth);
  float foam = clamp(edge * (0.45 + 0.75 * fn2) + lines * 0.6 * fn2, 0.0, 1.0);
  col = mix(col, uFoam, foam);
  vec3 hz = textureCube(uSky, normalize(vec3(-V.x, 0.006, -V.z))).rgb;
  col = mix(col, hz, smoothstep(140.0, 640.0, dist) * 0.92);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const coneVert = /* glsl */`
varying vec3 vN;
varying vec3 vV;
varying float vT;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = cameraPosition - w.xyz;
  vT = uv.y;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const coneFrag = /* glsl */`
uniform float uIntensity;
uniform vec3 uColor;
varying vec3 vN;
varying vec3 vV;
varying float vT;
void main() {
  float f = abs(dot(normalize(vN), normalize(vV)));
  float a = pow(f, 2.0) * pow(vT, 1.6) * uIntensity;
  gl_FragColor = vec4(uColor * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const poolVert = /* glsl */`
attribute float aPhase;
uniform float uTime;
varying vec2 vUv;
varying float vFl;
void main() {
  vUv = uv * 2.0 - 1.0;
  vFl = 1.0 + 0.18 * sin(uTime * 9.0 + aPhase) + 0.1 * sin(uTime * 23.0 + aPhase * 2.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const poolFrag = /* glsl */`
uniform float uIntensity;
varying vec2 vUv;
varying float vFl;
void main() {
  float r2 = dot(vUv, vUv);
  float a = exp(-r2 * 3.2) * uIntensity * vFl;
  gl_FragColor = vec4(vec3(1.0, 0.55, 0.22) * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// -------------------------------------------------------------------- világ
export class World {
  constructor(scene, renderer, opts = {}) {
    this.scene = scene;
    this.view = new ViewBatches(scene);
    this.renderer = renderer;
    this.quality = opts.quality || 'high';
    this.timeMode = opts.time || 'sunset';
    this.time = 0;
    this.excite = 0;
    this.courtGroup = new THREE.Group();
    scene.add(this.courtGroup);
    this.crowdU = { uTime: { value: 0 }, uExcite: { value: 0 } };
    this.swayU = { uTime: { value: 0 } };
    this.sky = new Sky(renderer, opts.skySize || 1024);
    this.casters = [];
    this.buildLights();
    this.buildTerrain();
    this.buildSea();
    this.buildFarAway();
    this.buildPalms();
    this.buildGrass();
    this.buildStands();
    this.buildProps();
    this.buildLightRig();
    this.buildBirds();
    this.setQuality(this.quality);
    this.setTimeOfDay(this.timeMode);
  }

  // ---------------------------------------------------------------- fények
  buildLights() {
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    const s = this.sun.shadow;
    s.mapSize.set(2048, 2048);
    s.camera.left = -18; s.camera.right = 18; s.camera.top = 18; s.camera.bottom = -18;
    s.camera.near = 1; s.camera.far = 160;
    s.camera.updateProjectionMatrix();
    s.bias = -0.00012;
    s.normalBias = 0.012;
    s.radius = 1.45;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.3);
    this.scene.add(this.hemi);
    this.scene.fog = new THREE.FogExp2(0xffffff, 0.004);
  }

  // ---------------------------------------------------------------- terep
  buildTerrain() {
    const xs = axis([[-420, -150, 18], [-150, -60, 6], [-60, -20, 2], [-20, 20, 4], [20, 60, 2], [60, 150, 6], [150, 420, 18]]);
    const zs = axis([[-110, -42, 7], [-42, -8, 1.5], [-8, 20, 4], [20, 40, 2], [40, 110, 5], [110, 360, 17]]);
    const nx = xs.length, nz = zs.length;
    const pos = new Float32Array(nx * nz * 3);
    const uv = new Float32Array(nx * nz * 2);
    const col = new Float32Array(nx * nz * 3);
    const noise = makeNoise2(31, 512);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = xs[i], z = zs[j];
        const h = terrainH(x, z);
        const k = j * nx + i;
        pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
        uv[k * 2] = x / 4; uv[k * 2 + 1] = -z / 4;
        const n = noise(x * 0.06 + 100, z * 0.06 + 100) * 0.6 + noise(x * 0.23 + 300, z * 0.23) * 0.4;
        const v = 0.88 + n * 0.2;
        let r = 1.08 * v, g = 1.02 * v, b = 0.98 * v;
        const wet = smoothstep(-0.02, -0.4, h);
        r += (0.5 - r) * wet; g += (0.38 - g) * wet; b += (0.27 - b) * wet;
        const under = smoothstep(WATER_Y, WATER_Y - 0.5, h);
        r += (0.3 - r) * under; g += (0.25 - g) * under; b += (0.19 - b) * under;
        const veg = smoothstep(3, 9, h) * (0.6 + 0.4 * n);
        r += (0.3 - r) * veg; g += (0.33 - g) * veg; b += (0.18 - b) * veg;
        col[k * 3] = r; col[k * 3 + 1] = g; col[k * 3 + 2] = b;
      }
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    this.sandMat = new THREE.MeshStandardMaterial({
      map: sand, normalMap: relief, normalScale: new THREE.Vector2(.34, .34),
      vertexColors: true, roughness: 0.96, metalness: 0,
    });
    this.terrain = new THREE.Mesh(geo, this.sandMat);
    this.terrain.receiveShadow = true;
    this.terrain.renderOrder = -2;
    this.scene.add(this.view.surface(this.terrain,20));
  }

  // ---------------------------------------------------------------- tenger
  buildSea() {
    const geo = new THREE.PlaneGeometry(1600, 760, 1, 1);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -14 - 380);
    this.seaU = {
      uSky: { value: null },
      uNormal: { value: waterNormal() },
      uNoise: { value: noiseTex() },
      uTime: { value: 0 },
      uWater: { value: WATER_Y },
      uSunDir: { value: SUN_DIR.clone() },
      uSunCol: { value: new THREE.Color() },
      uDeep: { value: new THREE.Color() },
      uShallow: { value: new THREE.Color() },
      uFoam: { value: new THREE.Color() },
    };
    this.sea = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: this.seaU, vertexShader: seaVert, fragmentShader: seaFrag }));
    this.sea.position.y = WATER_Y;
    this.sea.renderOrder = -1;
    this.scene.add(this.sea);
  }

  buildFarAway() {
    const parts = [];
    // Continuous height fields keep the coastline watertight even at the
    // UV seam. Use vertex tint to separate cliff faces and vegetation.
    const ridge = makeNoise2(432,64);
    for (const [x,z,r,h] of [[-170,-265,116,32],[114,-301,83,27],[268,-235,95,21],[-308,-222,100,26]]) {
      const geo = new THREE.PlaneGeometry(2*r, r, 72, 12);
      geo.rotateX(-Math.PI/2);
      const p = geo.attributes.position;
      const tint = [];
      for (let i=0; i<p.count; i++) {
        const a = p.getX(i)/r, b = 2*p.getZ(i)/r;
        const slope = Math.max(0, 1 - Math.hypot(a,b));
        const mass = ridge(x+a*4.8,z+b*3.1);
        const detail = ridge(x+a*24,z+b*9);
        const y = h * Math.pow(slope,.7) * (.51+.64*mass+.25*detail) - 1.8;
        p.setY(i,y);
        const value = .58 + (mass*.5 + detail*.5) * .63;
        tint.push(value, value * (y>7 ? 1.08 : .84), value * (y>7 ? .91 : .76));
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(tint,3));
      geo.computeVertexNormals();
      parts.push({geo,matrix:mat(x,WATER_Y,z)});
    }
    this.islandMat = new THREE.MeshStandardMaterial({ color:0x442233, vertexColors:true, roughness:1 });
    this.scene.add(this.view.surface(new THREE.Mesh(mergeGeos(parts), this.islandMat),80));
    // világítótorony a jobb oldali szigeten
    const lh = new THREE.Mesh(
      mergeGeos([
        { geo: new THREE.CylinderGeometry(1.2, 2.3, 27, 10), matrix: mat(118, 28.5, -300), color: 0xdddddd },
        { geo: new THREE.CylinderGeometry(1.5, 1.5, 2.2, 10), matrix: mat(118, 43, -300), color: 0x332222 },
      ]),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }),
    );
    this.scene.add(lh);
    this.lighthouse = new THREE.Vector3(118, 43, -300);
    // hajók: vitorlás és jacht
    const boat = [];
    const hull = new THREE.CylinderGeometry(0.9, 0.5, 7, 8, 1);
    hull.rotateX(Math.PI / 2);
    hull.scale(1, 0.5, 1);
    boat.push({ geo: hull, matrix: mat(0, 0.25, 0), color: 0x2a2f3a });
    boat.push({ geo: new THREE.CylinderGeometry(0.06, 0.08, 9, 6), matrix: mat(0, 4.8, 0.3), color: 0xbbbbbb });
    const sail = new THREE.BufferGeometry();
    sail.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 0.4, 0, 9, 0.35, 0, 1.2, -2.8, 0, 1, 0.4, 0, 1.2, -2.8, 0, 9, 0.35], 3));
    sail.computeVertexNormals();
    boat.push({ geo: sail, color: 0xf2ece0 });
    const jib = new THREE.BufferGeometry();
    jib.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 0.6, 0, 8, 0.4, 0, 1, 3.2, 0, 1, 0.6, 0, 1, 3.2, 0, 8, 0.4], 3));
    jib.computeVertexNormals();
    boat.push({ geo: jib, color: 0xe8dcc8 });
    const boatMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
    this.boat = new THREE.Mesh(mergeGeos(boat), boatMat);
    this.boat.position.set(-62, WATER_Y, -120);
    this.boat.rotation.y = 0.9;
    this.scene.add(this.boat);
    const yacht = [];
    yacht.push({ geo: new THREE.BoxGeometry(3, 1.4, 14), matrix: mat(0, 0.6, 0), color: 0xf4f4f4 });
    yacht.push({ geo: new THREE.BoxGeometry(2.4, 1.2, 6), matrix: mat(0, 1.9, -1), color: 0xe8e8e8 });
    yacht.push({ geo: new THREE.BoxGeometry(2.45, 0.4, 5.6), matrix: mat(0, 2.0, -1), color: 0x16202c });
    this.yacht = new THREE.Mesh(mergeGeos(yacht), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }));
    this.yacht.position.set(84, WATER_Y, -175);
    this.yacht.rotation.y = -0.5;
    this.yacht.updateMatrixWorld();
    this.scene.add(this.yacht);
  }

  // ---------------------------------------------------------------- pálmák
  buildPalms() {
    const R = rng(5);
    const spots = [
      [-15, -9], [-17.5, 3], [-14.5, 13.5], [-23, -3], [-20.5, 18],
      [16, -18], [17.5, 4], [14.5, 14.5], [23.5, -2], [21, 19.5],
      [-9.1,-13.6],[-10.4,-12.1],[-13.4,-16.3],[11.3,-13.8],[8.6,-14.5],
      [-6, 23], [5.5, 25], [-12.5, 28], [13.5, 30], [-11, -20], [-27, -13], [28, -12], [0.5, 35],
    ];
    const tg = new THREE.CylinderGeometry(0.02, 0.034, 1, 9, 16, true);
    tg.translate(0, 0.5, 0);
    const p = tg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const bulge = 1 + 0.07 * Math.max(0, Math.sin(y * 150));
      p.setXYZ(i, p.getX(i) * bulge + 0.16 * y * y, y, p.getZ(i) * bulge);
    }
    tg.computeVertexNormals();
    const bark = barkTextures();
    const trunkMat = new THREE.MeshStandardMaterial({ map: bark.map, normalMap: bark.normal, roughness: 0.92 });
    const FR = 23;
    this.palmTrunks = new THREE.InstancedMesh(tg, trunkMat, spots.length);
    this.frondDetail = {high: frondGeometry(10), normal: frondGeometry(6)};
    this.palmFronds = new THREE.InstancedMesh(this.frondDetail[this.quality], new THREE.MeshStandardMaterial({
      map: frondTexture(), alphaTest: 0.38, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.75,
    }), spots.length * FR);
    this.palmCocos = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 7, 5), new THREE.MeshStandardMaterial({ color: 0x4a3418, roughness: 0.6 }), spots.length * 3);
    this.palms = [];
    const o = new THREE.Object3D();
    spots.forEach(([x, z], i) => {
      const h = 5.2 + R() * 4.2;
      const yaw = R() * Math.PI * 2;
      const lean = 0.6 + R() * 0.8;
      const y0 = terrainH(x, z);
      o.position.set(x, y0 - 0.1, z);
      o.rotation.set(0, yaw, 0);
      o.scale.set(5.1 * lean, h, 5.1);
      o.updateMatrix();
      this.palmTrunks.setMatrixAt(i, o.matrix);
      const top = new THREE.Vector3(0.16, 1, 0).applyMatrix4(o.matrix);
      const fronds = [];
      for (let k = 0; k < FR; k++) {
        const tier = k<9 ? 0 : k<17 ? 1 : 2;
        const a = k * Math.PI * 2 / [9,8,6][tier] + tier*.46 + R()*.23;
        fronds.push({a, d: -.32+tier*.57+R()*.33, s: 1.08+R()*.39-tier*.095, tw: (R()-.5)*.62});
      }
      this.palms.push({ top, yaw, fronds, phase: R() * 10, index: i });
    });
    this.palmTrunks.instanceMatrix.needsUpdate = true;

    for (const m of [this.palmTrunks, this.palmFronds, this.palmCocos]) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      this.scene.add(m);
    }
    this.placePalms();
    this.view.instances(this.palmTrunks);
    this.view.instances(this.palmCocos,3);
    this.view.instances(this.palmFronds,FR,.56);
  }

  placePalms() {
    const o = new THREE.Object3D();
    o.rotation.order = 'YZX';
    const c = new THREE.Object3D();
    let li = 0;
    for (const p of this.palms) {
      for (const f of p.fronds) {
        o.position.copy(p.top);
        o.rotation.set(f.tw, p.yaw + f.a + Math.sin(f.a)*.03, f.d);
        o.scale.setScalar(f.s);
        o.updateMatrix();
        this.palmFronds.setMatrixAt(li++, o.matrix);
      }
      // Coconuts are fixed to the trunk. Only the fronds move in the wind.
      for (let k = 0; k < 3; k++) {
        const a = p.yaw + k * 2.1;
        c.position.set(p.top.x + Math.cos(a) * 0.17, p.top.y - 0.2 - (k === 2 ? 0.08 : 0), p.top.z + Math.sin(a) * 0.17);
        c.updateMatrix();
        this.palmCocos.setMatrixAt(p.index * 3 + k, c.matrix);
      }
    }
    this.palmFronds.instanceMatrix.needsUpdate = true;
    this.palmCocos.instanceMatrix.needsUpdate = true;

    // Bend the tips in local space, with the same wind in both eyes and
    // the depth pass. No per-leaf matrix construction or streaming.
    const material=this.palmFronds.material;
    const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,
      map:material.map,alphaTest:material.alphaTest,side:THREE.DoubleSide});
    this.palmFronds.customDepthMaterial=depth;
    material.onBeforeCompile=depth.onBeforeCompile=shader=>{
      shader.uniforms.uWindTime=this.swayU.uTime;
      shader.vertexShader='uniform float uWindTime;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>', `#include <begin_vertex>
          float phase = dot(instanceMatrix[3].xz, vec2(.37,.52)) + instanceMatrix[0].x;
          float wind = sin(uWindTime*.9+phase) + .36*sin(uWindTime*2.3+phase*1.7);
          transformed.y += .083 * wind * uv.y * uv.y;
          transformed.z += .06 * sin(uWindTime*.73+phase) * uv.y;
        `);
    };
  }

  buildGrass() {
    const R = rng(13);
    const g = [];
    for (let k = 0; k < 3; k++) {
      const q = new THREE.PlaneGeometry(0.9, 0.6);
      q.translate(0, 0.3, 0);
      q.rotateY((k / 3) * Math.PI);
      g.push(q);
    }
    const geo = mergeGeos(g);
    const m = new THREE.MeshStandardMaterial({ map: grassTexture(), alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.9 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.swayU.uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.3;
          #else
          float ph = 0.0;
          #endif
          transformed.x += sin(uTime * 1.9 + ph) * 0.07 * position.y;
          transformed.z += cos(uTime * 1.4 + ph) * 0.05 * position.y;`);
    };
    const N = 320;
    const inst = new THREE.InstancedMesh(geo, m, N);
    const o = new THREE.Object3D();
    let n = 0;
    for (let tries = 0; tries < 6000 && n < N; tries++) {
      const x = (R() - 0.5) * 160, z = -12 + R() * 90;
      const h = terrainH(x, z);
      const nearPalm = this.palms.some((p) => Math.hypot(p.top.x - x, p.top.z - z) < 2.2);
      if (h < 0.25 && !nearPalm) continue;
      if (Math.abs(x) < 13 && z < 22) continue;
      o.position.set(x, h - 0.03, z);
      o.rotation.set(0, R() * 6.28, 0);
      o.scale.setScalar(0.7 + R() * 0.9);
      o.updateMatrix();
      inst.setMatrixAt(n++, o.matrix);
    }
    inst.count = n;
    inst.receiveShadow = true;
    this.scene.add(this.view.instances(inst));
  }

  // ---------------------------------------------------------------- lelátók és közönség
  makeSpectator(detailed, front=false) {
    // Each profile follows the center line of a seated body part. Keep
    // the rings indexed and share the same vertices as the arms wave.
    const positions = [], parts = [], arms = [], indices = [];
    const n = front ? (detailed ? 12 : 9) : detailed ? 7 : 5;
    // Spend the extra front-row resolution on heads and torsos. Fingers,
    // shoes and sleeves have a much smaller cross-section on screen.
    const limb = front ? (detailed ? 8 : 6) : (detailed ? 6 : 5);
    const loft = (part, rings, mirror = 1, arm = 0, sides = limb) => {
      for (let j = 0; j < rings.length; j++) {
        const [y, rx, rz, z, x = 0] = rings[j];
        const start = parts.length;
        for (let i=0; i<sides; i++) {
          const a = i * Math.PI * 2 / sides;
          positions.push(mirror*x + rx*Math.sin(a), y, z + rz*Math.cos(a));
          parts.push(part);
          arms.push(arm);
          if (j) {
            const k = start + i, l = start + (i+1)%sides;
            indices.push(k-sides,l-sides,l, k-sides,l,k);
          }
        }
      }
    };
    loft(1, [[.425,.157,.114,-.01],[.55,.18,.125,.012],[.671,.154,.103,.015],
      [.838,.19,.132,.029],[.954,.195,.118,.043],[1.008,.161,.093,.049],[1.037,.066,.059,.055]],1,0,n);
    loft(0, [[1.008,.065,.063,.054],[1.12,.052,.054,.072]]);
    if (front) {
      // Rounded jaw, cheekbones, brow, hair and a ribbed collar.
      loft(0, [[1.067,.014,.026,.13],[1.08,.044,.061,.113],[1.111,.065,.088,.091],
        [1.153,.076,.1,.082],[1.187,.08,.096,.082],[1.222,.081,.099,.083],
        [1.253,.076,.091,.08],[1.286,.054,.072,.077]],1,0,n);
      loft(1, [[1.021,.096,.084,.054],[1.038,.081,.072,.055],[1.042,.059,.058,.056]]);
      loft(0, [[1.14,.011,.008,.179],[1.155,.017,.017,.182],[1.195,.006,.008,.173]],1,0,6);
      loft(5, [[1.112,.014,.004,.178],[1.118,.025,.005,.18],[1.122,.017,.004,.179]],1,0,6);
      loft(2, [[1.149,.066,.059,.039],[1.204,.086,.093,.069],[1.238,.09,.11,.08],
        [1.271,.084,.099,.075],[1.303,.063,.071,.07],[1.32,.031,.048,.077],[1.324,.001,.001,.077]],1,0,n);
      // Optional visor and tied hair use the same material and instance seed.
      loft(6, [[1.219,.082,.082,.163],[1.231,.087,.09,.153],[1.236,.051,.056,.129]]);
      loft(7, [[1.261,.016,.018,.02],[1.31,.051,.051,.009],[1.359,.041,.046,.008],[1.375,.002,.003,.008]],1,0,7);
    } else {
      loft(0, [[1.072,.022,.031,.127],[1.105,.058,.078,.093],[1.173,.082,.097,.083],
        [1.249,.083,.086,.084],[1.293,.045,.053,.08]],1,0,n);
      loft(2, [[1.208,.089,.1,.079],[1.27,.09,.097,.075],[1.31,.062,.07,.07],[1.327,.002,.003,.07]],1,0,n);
      if (detailed) loft(0, [[1.151,.018,.02,.169],[1.201,.007,.01,.169]],1,0,4);
    }
    for (const s of [-1,1]) {
      if (front) {
        loft(0,[[1.137,.005,.006,.074,.077],[1.165,.015,.018,.074,.078],[1.19,.004,.006,.072,.075]],s,0,6);
        loft(9,[[1.164,.018,.007,.173,.035],[1.175,.031,.012,.172,.037],[1.201,.038,.015,.167,.04],[1.205,.031,.011,.167,.04]],s,0,7);
        loft(9,[[1.187,.043,.005,.122,.061],[1.198,.043,.008,.12,.06]],s,0,6);
        loft(4,[[1.169,.007,.003,.179,.033],[1.18,.013,.004,.178,.033]],s,0,6);
        loft(4,[[1.192,.019,.005,.176,.032],[1.199,.019,.004,.176,.032]],s,0,6);
      } else {
        loft(4, [[1.17,.029,.009,.176,.038],[1.203,.048,.018,.17,.039]],s,0,5);
      }
      loft(3, [[.383,.086,.19,.132,.102],[.483,.098,.208,.139,.102],[.55,.082,.18,.13,.102]],s);
      if (front) {
        loft(0,[[.436,.052,.059,.339,.115],[.507,.071,.075,.342,.115],[.547,.05,.058,.334,.115],
          [.555,.002,.002,.326,.115]],s);
        loft(8,[[.006,.052,.131,.391,.14],[.025,.057,.138,.391,.14]],s);
      }
      loft(0, [[.05,.037,.039,.334,.14],[.3,.062,.069,.334,.127],[.45,.062,.062,.34,.115],[.505,.06,.06,.342,.115]],s);
      loft(3, [[.016,.052,.124,.395,.142],[.062,.051,.113,.392,.142],[.1,.04,.05,.334,.14]],s);
      loft(1, [[.815,.041,.045,.095,.206],[.814,.069,.079,.095,.206],[.955,.076,.077,.054,.191],
        [1.002,.058,.065,.05,.176],[1.012,.025,.042,.044,.155]],s,s);
      loft(0, [[.433,.002,.003,.41,.109],[.461,.034,.04,.37,.11],[.506,.04,.051,.322,.127],
        [.554,.033,.039,.278,.154],[.655,.049,.058,.16,.209],
        [.698,.046,.048,.132,.218],[.846,.056,.055,.086,.201]],s,s);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geo.setAttribute('aArm',new THREE.Float32BufferAttribute(arms,1));
    geo.setAttribute('aPart',new THREE.Float32BufferAttribute(parts,1));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  buildStands() {
    const R = rng(17);
    const rows = 4, cols = 16;
    const steps = [];
    const rails = [];
    const seatCols = [0xff7a1a, 0x16a0c8];
    const standM = (side) => new THREE.Matrix4().makeTranslation(side * 8.5, 0, 0.5).multiply(new THREE.Matrix4().makeRotationY(side < 0 ? Math.PI : 0));
    for (const side of [-1, 1]) {
      const G = standM(side);
      for (let r = 0; r < rows; r++) {
        const hh = 0.4 + r * 0.45;
        steps.push({ geo: new THREE.BoxGeometry(0.9, hh, 13.4), matrix: G.clone().multiply(mat(r * 0.9 + 0.45, hh / 2, 0)), color: r % 2 ? 0x3b5470 : 0x34495e });
        // Seat height corresponds to the hip-to-sole length of the fans.
        const x = r*.9+.55;
        steps.push({geo:new THREE.BoxGeometry(.32,.33,13.2),matrix:G.clone().multiply(mat(x,hh+.165,0)),color:0x233349});
        for (let i=0;i<cols;i++) {
          const z = -6.1+i/(cols-1)*12.2;
          const color = seatCols[r%2];
          steps.push({geo:new THREE.BoxGeometry(.48,.07,.64),matrix:G.clone().multiply(mat(x-.06,hh+.365,z)),color});
          steps.push({geo:new THREE.BoxGeometry(.065,.4,.63),matrix:G.clone().multiply(mat(x+.18,hh+.555,z,0,0,-.12)),color});
        }
      }
      const topY = 0.4 + (rows - 1) * 0.45;
      rails.push({ geo: new THREE.CylinderGeometry(0.035, 0.035, 13.4, 6), matrix: G.clone().multiply(mat(rows * 0.9 - 0.05, topY + 1.0, 0, Math.PI / 2, 0, 0)) });
      for (let i = 0; i <= 6; i++) {
        rails.push({ geo: new THREE.CylinderGeometry(0.03, 0.03, 1.0, 6), matrix: G.clone().multiply(mat(rows * 0.9 - 0.05, topY + 0.5, -6.6 + i * 2.2)) });
      }
      for (let i = 0; i <= 4; i++) {
        rails.push({ geo: new THREE.BoxGeometry(0.08, topY, 0.08), matrix: G.clone().multiply(mat(rows * 0.9 - 0.04, topY / 2, -6.6 + i * 3.3)) });
      }
    }
    const stepsMesh = new THREE.Mesh(mergeGeos(steps), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 }));
    stepsMesh.castShadow = true;
    stepsMesh.receiveShadow = true;
    const railMesh = new THREE.Mesh(mergeGeos(rails.map((r) => ({ ...r, color: 0xc8cdd2 }))), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.85 }));
    this.scene.add(this.view.surface(stepsMesh,5), railMesh);
    // reklámtábla a lelátók előtt
    const bt = bannerTexture();
    const banners = [];
    for (const side of [-1, 1]) {
      banners.push({ geo: new THREE.PlaneGeometry(13.2, 0.7), matrix: mat(side * 8.42, 0.42, 0.5, 0, -side * Math.PI / 2, 0) });
    }
    this.bannerMat = new THREE.MeshStandardMaterial({ map: bt, roughness: 0.5, emissive: 0xffffff, emissiveMap: bt, emissiveIntensity: 0.15 });
    this.scene.add(new THREE.Mesh(mergeGeos(banners), this.bannerMat));

    // One front row and one grandstand batch per side. Both quality
    // levels share the seat transforms, skin tones and gesture seeds.
    this.spectators = { high: this.makeSpectator(true), normal: this.makeSpectator(false) };
    const frontRow = {high:this.makeSpectator(true,true),normal:this.makeSpectator(false,true)};
    this.sections = [];

    const shirtCols = [0x833e32, 0xdbac4b, 0x345f89, 0xd5d4cb, 0x586952, 0xa6643c, 0x474353, 0x204f52, 0xbe7776, 0x262930, 0x60303d, 0x407784];
    const skins = [[0.62, 0.36, 0.24], [0.48, 0.27, 0.16], [0.26, 0.14, 0.08], [0.75, 0.5, 0.36], [0.16, 0.09, 0.05]];
    const c = new THREE.Color();
    const cm = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    const section = (sources) => {
      const capacity = (sources===frontRow ? 1 : rows-1)*cols;
      const shirt = new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3);
      const skin = new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3);
      const par = new THREE.InstancedBufferAttribute(new Float32Array(capacity*4),4);
      const variants = {};
      for (const [level, source] of Object.entries(sources)) {
        const geo = new THREE.BufferGeometry();
        geo.setIndex(source.index);
        for (const [key, attr] of Object.entries(source.attributes)) geo.setAttribute(key, attr);
        geo.setAttribute('iShirt', shirt);
        geo.setAttribute('iSkin', skin);
        geo.setAttribute('iPar', par);
        variants[level] = geo;
      }
      const mesh = new THREE.InstancedMesh(variants[this.quality], cm, capacity);
      mesh.receiveShadow = true;
      mesh.count = 0;
      this.scene.add(mesh);
      this.sections.push({mesh,variants,front:sources===frontRow,capacity});
      return { mesh, shirt, skin, par };
    };
    const o3 = new THREE.Object3D();
    for (const side of [-1, 1]) {
      const G = standM(side);
      const blocks = section(this.spectators);
      const front = section(frontRow);
      for (let r = 0; r < rows; r++) {
        for (let i = 0; i < cols; i++) {
          const empty = R() < 0.15;
          const local = new THREE.Vector3(r * 0.9 + 0.55, 0.4 + r * 0.45 + 0.02, -6.1 + (i / (cols - 1)) * 12.2 + (R() - 0.5) * 0.092);
          o3.position.copy(local.applyMatrix4(G));
          o3.rotation.set(0, (side > 0 ? -Math.PI / 2 : Math.PI / 2) + (R() - 0.5) * 0.5, 0);
          const scale = .91 + R()*.17;
          o3.scale.set(scale, .97+(scale-1)*.52,scale);
          o3.updateMatrix();
          const { mesh, shirt, skin, par } = r === 0 ? front : blocks;
          const k = mesh.count;
          mesh.setMatrixAt(k, o3.matrix);
          c.setHex(shirtCols[Math.floor(R() * shirtCols.length)]);
          shirt.setXYZ(k, c.r, c.g, c.b);
          skin.setXYZ(k, ...skins[Math.floor(R() * skins.length)]);
          par.setXYZW(k, R()*6.28, R(), R()*.6+.4, R()<.85 ? .55+R()*.45 : .15);
          // Keep the random sequence identical but skip rendering empty seats.
          if (!empty) mesh.count++;
        }
      }
    }
    for (const {mesh} of this.sections) {
      const {iShirt,iSkin,iPar} = mesh.geometry.attributes;
      // Leave space for the raised arms and vertical bounce of a cheer.
      this.view.instances(mesh,1,.78,[iShirt,iSkin,iPar]);
    }
    const U = this.crowdU;
    cm.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = U.uTime;
      sh.uniforms.uExcite = U.uExcite;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float aPart; attribute float aArm; attribute vec3 iShirt; attribute vec3 iSkin; attribute vec4 iPar;
          uniform float uTime; uniform float uExcite;
          varying vec3 vCrowd;
          mat2 turn(float a) { return mat2(cos(a),sin(a),-sin(a),cos(a)); }
          // Independent shoulder and elbow rotations. At rest some fans
          // lean on their knees, clap, lift one hand or fold their arms.
          vec3 fanArm(vec3 v, float point) {
            float cheer = clamp(uExcite*iPar.w*1.35,0.,1.);
            float style = floor(iPar.y*5.);
            float beat = .5+.5*sin(uTime*6.4+iPar.x);
            bool raised = (style==1. && aArm<0.) || (style==2. && aArm>0.);
            float clap = style==3. ? 1. : 0.;
            float fold = style==4. ? 1. : 0.;
            vec3 shoulder = point*vec3(.18*aArm,.965,.05);
            vec3 elbow = point*vec3(.213*aArm,.67,.15);
            if (position.y < .68) {
              v -= elbow;
              v.yz = turn((raised ? -1.43 : -.27-.94*clap-.62*fold)*(1.-cheer))*v.yz;
              v.xz = turn(aArm*(clap*(.22+.27*beat)+fold*.78)*(1.-cheer))*v.xz;
              v += elbow;
            }
            v -= shoulder;
            v.yz = turn((raised ? -1.32 : -.07-.18*clap+.23*fold)*(1.-cheer))*v.yz;
            float wave = 2.64+.26*sin(uTime*9.+iPar.x+aArm);
            v.xy = turn(aArm*mix(.045+.055*sin(iPar.x+uTime*1.2),wave,cheer))*v.xy;
            return v+shoulder;
          }`)
        .replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(normal);
          if (abs(aArm) > .5) objectNormal = fanArm(objectNormal,0.);`)
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
          if (aPart == 2. && position.y > 1.22)
            transformed.y += (position.y-1.22) * (iPar.z-.6);
          if ((aPart==6. && iPar.y>=.28) || (aPart==7. && iPar.y<.77))
            transformed=vec3(0.,1.24,.07);
          if (aPart==9. && iPar.z<.67)
            transformed = vec3(0.,1.16,.08);
          if (abs(aArm) > .5) transformed = fanArm(transformed,1.);
          // Slightly different builds, forward leans and head turns.
          if (position.y > 1.06) {
            vec2 neck = vec2(0., .066);
            float a = .35*sin(iPar.x+uTime*.55);
            transformed.xz = neck + mat2(cos(a),-sin(a),sin(a),cos(a))*(transformed.xz-neck);
          }
          transformed.x *= .77 + iPar.z*.36;
          float upper = smoothstep(.49,.99,position.y);
          transformed.x += upper*.079*sin(iPar.x+.2*sin(uTime));
          transformed.y += upper*(.16*iPar.z-.11);
          transformed.z += (.29*iPar.y - .09)*max(0., transformed.y-.54);
          float ex2 = uExcite * iPar.w;
          transformed.y += max(0.0, sin(uTime * 8.5 + iPar.x)) * 0.3 * ex2 + upper*.009 * sin(uTime * 1.7 + iPar.x);
          vCrowd = aPart < 0.5 ? iSkin : aPart < 1.5 ? iShirt : aPart < 2.5 ? vec3(0.03, 0.022, 0.016) * (0.5 + iPar.y * 2.0) : aPart < 3.5 ? iShirt * 0.3 + vec3(0.02) : vec3(.013,.019,.026);
          if (aPart==2. || aPart==7.) {
            vCrowd = mix(vec3(.016,.01,.009),vec3(.42,.215,.082),pow(iPar.z,6.));
            if (iPar.y < .28) vCrowd = iShirt*.76;
          }
          if (aPart==6.) vCrowd=iShirt*.76;
          if (aPart==5.) vCrowd=iSkin*vec3(.65,.25,.3);
          if (aPart==8.) vCrowd=vec3(.73);
          if (aPart==1. && position.y>1.029) vCrowd=mix(iShirt,vec3(1.),.55);
          vCrowd *= .62 + .38 * smoothstep(.47, 1.12, position.y);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCrowd;')
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse * vCrowd, opacity );');
    };
  }

  // ---------------------------------------------------------------- kellékek
  setVenue(name='Pacific Beach') {
    if (this.venue === name) return;
    this.venue = name;
    if (this.backdrop) {
      this.view.batches.delete(this.backdrop);
      this.scene.remove(this.backdrop);
      this.backdrop.geometry.dispose();
      this.backdrop.material.map?.dispose();
      this.backdrop.material.dispose();
    }
    this.backdrop = buildVenue(name);
    if (this.backdrop) this.scene.add(this.view.surface(this.backdrop,9));
  }

  buildProps() {
    const R = rng(23);
    const parts = [];
    const add = (geo, m, color) => parts.push({ geo, matrix: m, color });
    // napernyők + nyugágyak
    const umb = [[-6.5, 18.5, 0xff5a5a], [6.5, 21, 0x4ab0ff], [-13.5, 10, 0xffd24a], [-2.5, 27, 0x50e3a4], [-19, 25, 0xff7ab6]];
    for (const [x, z, col] of umb) {
      const y = terrainH(x, z);
      add(new THREE.CylinderGeometry(0.03, 0.03, 2.4, 6), mat(x, y + 1.2, z), 0xeeeeee);
      add(new THREE.ConeGeometry(1.35, 0.5, 12, 1, true), mat(x, y + 2.4, z), col);
      for (const s of [-1, 1]) {
        const cx = x + s * 0.95, cz = z + 0.4;
        add(new THREE.BoxGeometry(0.62, 0.06, 1.3), mat(cx, y + 0.3, cz, -0.08, 0, 0), 0xffffff);
        add(new THREE.BoxGeometry(0.62, 0.06, 0.7), mat(cx, y + 0.55, cz - 0.85, 0.75, 0, 0), 0xffffff);
        add(new THREE.BoxGeometry(0.56, 0.02, 1.2), mat(cx, y + 0.34, cz, -0.08, 0, 0), col);
        add(new THREE.BoxGeometry(0.66, 0.3, 0.05), mat(cx, y + 0.15, cz + 0.6), 0xdddddd);
      }
    }
    // bár hátul jobbra
    const bx = 9.5, bz = 18.5, by = terrainH(bx, bz);
    add(new THREE.BoxGeometry(4.2, 1.1, 0.9), mat(bx, by + 0.55, bz - 0.9), 0x7a4a26);
    add(new THREE.BoxGeometry(4.4, 0.08, 1.1), mat(bx, by + 1.14, bz - 0.9), 0xd9b07a);
    add(new THREE.BoxGeometry(4.2, 1.5, 0.2), mat(bx, by + 1.0, bz + 1.0), 0x5c3a1e);
    for (const sx of [-2, 2]) for (const sz of [-1.3, 1.2]) add(new THREE.CylinderGeometry(0.08, 0.09, 2.8, 6), mat(bx + sx, by + 1.4, bz + sz), 0x6e4a2a);
    add(new THREE.ConeGeometry(3.6, 1.6, 4, 1, false), mat(bx, by + 3.5, bz, 0, Math.PI / 4, 0, 1.25, 1, 0.95), 0xc9a25a);
    for (let i = 0; i < 9; i++) {
      const c = [0x2ecc71, 0xe74c3c, 0xf1c40f, 0x3498db][i % 4];
      add(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 6), mat(bx - 1.6 + i * 0.4, by + 1.6, bz + 0.85), c);
    }
    for (let i = 0; i < 4; i++) {
      add(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 10), mat(bx - 1.5 + i, by + 0.75, bz - 1.75), 0xd63a3a);
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 6), mat(bx - 1.5 + i, by + 0.37, bz - 1.75), 0xaaaaaa);
    }
    // szörfdeszkák
    [0xff5a5a, 0x00b4d8, 0xffd24a, 0x9b59b6, 0x2ecc71].forEach((col, i) => {
      add(new THREE.SphereGeometry(1, 12, 8), mat(bx - 4.2 + i * 0.55, by + 1.0, bz + 2.4, 0.12, 0.1 * i, 0.08 * (i - 2), 0.24, 1.15, 0.05), col);
    });
    // sziklák a parton
    for (let i = 0; i < 9; i++) {
      const g = new THREE.IcosahedronGeometry(1, 1);
      const p = g.attributes.position;
      for (let j = 0; j < p.count; j++) p.setXYZ(j, p.getX(j) * (0.8 + R() * 0.4), p.getY(j) * (0.6 + R() * 0.3), p.getZ(j) * (0.8 + R() * 0.4));
      g.computeVertexNormals();
      const side = i % 2 ? 1 : -1;
      const x = side * (30 + R() * 30), z = -16 - R() * 8;
      const s = 0.8 + R() * 1.8;
      add(g, mat(x, terrainH(x, z) - 0.2, z, R(), R() * 3, R(), s, s * 0.8, s), 0x6b625a);
    }
    // fáklyák rúdjai
    this.torchSpots = [];
    for (const sx of [-1, 1]) for (const z of [-11.5, -4, 3.5, 11]) this.torchSpots.push([sx * 7.5, z]);
    this.torchSpots.push([6.4, 16.5], [12.6, 16.2], [-2.5, 15.8]);
    for (const [x, z] of this.torchSpots) {
      const y = terrainH(x, z);
      add(new THREE.CylinderGeometry(0.035, 0.045, 1.75, 6), mat(x, y + 0.875, z), 0x8a6a3c);
      add(new THREE.CylinderGeometry(0.11, 0.06, 0.2, 8), mat(x, y + 1.8, z), 0x3a2a1a);
    }
    sideline(parts);
    const propMesh = new THREE.Mesh(mergeGeos(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }));
    propMesh.castShadow = true;
    propMesh.receiveShadow = true;
    this.scene.add(this.view.surface(propMesh,6));
    // neon felirat a báron
    this.neonMat = new THREE.MeshBasicMaterial({ map: signTexture('BEACH BAR', '#ff3bd4'), transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.0), this.neonMat);
    sign.position.set(bx, by + 2.45, bz - 1.33);
    sign.rotation.y = Math.PI;
    this.scene.add(sign);
    this.bar = new THREE.Vector3(bx, by, bz);
  }

  // ---------------------------------------------------------------- fények: reflektorok, füzérek, fáklyák
  buildLightRig() {
    this.glows = new Billboards(700);
    this.flames = new Billboards(24, { flame: true });
    this.scene.add(this.glows.mesh, this.flames.mesh);
    const parts = [];
    const add = (geo, m, color) => parts.push({ geo, matrix: m, color });
    const cones = [];
    this.setFloodlights = floodlights(this.scene, this.glows, cones, this.view);
    // fényfüzér oszlopok és huzalok
    const R = rng(29);
    const wires = [];
    const bulbs = [];
    const lines = [];
    const posts = [];
    for (const sx of [-1, 1]) {
      const zs = [-8.7, -2.0, 4.7, 11.5];
      for (const z of zs) posts.push([sx * 8.15, z, 3.55]);
      for (let i = 0; i < zs.length - 1; i++) lines.push([[sx * 8.15, 3.55, zs[i]], [sx * 8.15, 3.55, zs[i + 1]], 0.55]);
    }
    lines.push([[-8.15, 3.55, 11.5], [8.15, 3.55, 11.5], 0.8]);
    const b = this.bar;
    posts.push([b.x - 3.4, b.z - 2.8, 3.3], [b.x + 3.4, b.z - 2.8, 3.3]);
    lines.push([[b.x - 3.4, 3.3, b.z - 2.8], [b.x + 3.4, 3.3, b.z - 2.8], 0.45]);
    lines.push([[b.x - 3.4, 3.3, b.z - 2.8], [b.x - 2.1, 2.75, b.z - 1.4], 0.12]);
    lines.push([[b.x + 3.4, 3.3, b.z - 2.8], [b.x + 2.1, 2.75, b.z - 1.4], 0.12]);
    lines.push([[8.15, 3.55, 11.5], [b.x - 3.4, 3.3, b.z - 2.8], 0.5]);
    for (const [x, z, h] of posts) add(new THREE.CylinderGeometry(0.06, 0.08, h, 6), mat(x, h / 2, z), 0x6e4a2a);
    const bulbCols = [[2.9, 1.75, .9], [2.8, 1.6, .75], [2.6, 1.66, 1.0]];
    for (const [a, c, sag] of lines) {
      const A = new THREE.Vector3(...a), C = new THREE.Vector3(...c);
      const n = Math.max(2, Math.round(A.distanceTo(C) / 0.55));
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = A.clone().lerp(C, t);
        p.y -= Math.sin(Math.PI * t) * sag;
        if (prev) wires.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        prev = p;
        if (i > 0 && i < n) {
          const col = bulbCols[Math.floor(R() * bulbCols.length)];
          add(new THREE.CylinderGeometry(.023,.026,.067,6), mat(p.x,p.y-.026,p.z),0x212324);
          bulbs.push([p.x, p.y - 0.085, p.z, col]);
          this.glows.add(p.x, p.y - 0.085, p.z, col[0] * 0.5, col[1] * 0.5, col[2] * 0.5, 0.55, R() * 6, 0.15, 0);
        }
      }
    }
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
    this.scene.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x1a1a1a })));
    this.bulbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.046,0), new THREE.MeshBasicMaterial({ color: 0xffffff }), bulbs.length);
    const o = new THREE.Object3D();
    const cc = new THREE.Color();
    bulbs.forEach(([x, y, z, col], i) => {
      o.position.set(x, y, z);
      o.updateMatrix();
      this.bulbs.setMatrixAt(i, o.matrix);
      this.bulbs.setColorAt(i, cc.setRGB(col[0], col[1], col[2]));
    });
    this.scene.add(this.view.instances(this.bulbs,6));
    // fáklya lángok + fénytócsák
    const poolPos = [], poolUv = [], poolPh = [];
    this.torchSpots.forEach(([x, z], i) => {
      const y = terrainH(x, z);
      const ph = i * 1.7;
      this.flames.add(x, y + 1.86, z, 1, 1, 1, 0.42, ph, 0, 0);
      this.glows.add(x, y + 2.0, z, 2.6, 1.15, 0.35, 1.5, ph, 0.6, 0);
      const r = 2.6;
      const q = [[-r, -r, 0, 0], [r, -r, 1, 0], [r, r, 1, 1], [-r, -r, 0, 0], [r, r, 1, 1], [-r, r, 0, 1]];
      for (const [dx, dz, u, v] of q) {
        poolPos.push(x + dx, y + 0.02, z + dz);
        poolUv.push(u, v);
        poolPh.push(ph);
      }
    });
    // világítótorony, jacht fények
    this.lighthouseGlow = this.glows.add(this.lighthouse.x, this.lighthouse.y, this.lighthouse.z, 6, 5, 3.5, 14, 0, 0, 0);
    for (let i = 0; i < 5; i++) {
      const p = new THREE.Vector3(-1.2 + i * 0.6, 2.0, 1.5).applyMatrix4(this.yacht.matrixWorld);
      this.glows.add(p.x, p.y, p.z, 2.5, 2.2, 1.6, 1.3, i, 0.05, 0);
    }
    this.glows.commit();
    this.flames.commit();
    const poolGeo = new THREE.BufferGeometry();
    poolGeo.setAttribute('position', new THREE.Float32BufferAttribute(poolPos, 3));
    poolGeo.setAttribute('uv', new THREE.Float32BufferAttribute(poolUv, 2));
    poolGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(poolPh, 1));
    this.poolU = { uTime: { value: 0 }, uIntensity: { value: 1 } };
    const pools = new THREE.Mesh(poolGeo, new THREE.ShaderMaterial({
      uniforms: this.poolU, vertexShader: poolVert, fragmentShader: poolFrag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    pools.renderOrder = 1;
    this.scene.add(pools);
    const rig = new THREE.Mesh(mergeGeos(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.5 }));
    rig.castShadow = true;
    this.scene.add(this.view.surface(rig,6));
    this.coneU = { uIntensity: { value: 0.2 }, uColor: { value: new THREE.Color(1.0, 0.95, 0.85) } };
    this.cones = new THREE.Mesh(mergeGeos(cones), new THREE.ShaderMaterial({
      uniforms: this.coneU, vertexShader: coneVert, fragmentShader: coneFrag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.cones.renderOrder = 6;
    this.scene.add(this.cones);
  }

  buildBirds() {
    const g = new THREE.BufferGeometry();
    const P = [
      0, 0, 0.35, 0, 0, -0.3, -0.75, 0.05, -0.05,
      0, 0, 0.35, 0.75, 0.05, -0.05, 0, 0, -0.3,
      -0.75, 0.05, -0.05, -1.25, -0.08, -0.2, 0, 0, -0.1,
      0.75, 0.05, -0.05, 0, 0, -0.1, 1.25, -0.08, -0.2,
    ];
    const W = [0, 0, 0.6, 0, 0.6, 0, 0.6, 1, 0, 0.6, 0, 1];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('aWing', new THREE.Float32BufferAttribute(W, 1));
    this.birdU = { uTime: { value: 0 }, uColor: { value: new THREE.Color(0.06, 0.04, 0.06) } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.birdU,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */`
        attribute float aWing; uniform float uTime;
        void main(){
          vec3 p = position;
          float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.11;
          p.y += sin(uTime * 7.0 + ph) * 0.45 * aWing;
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */`uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, 1.0);
        #include <colorspace_fragment>
      }`,
    });
    this.birds = new THREE.InstancedMesh(g, m, 7);
    this.birds.frustumCulled = false;
    const R = rng(37);
    this.birdData = [];
    for (let i = 0; i < 7; i++) this.birdData.push({ cx: (R() - 0.5) * 70, cz: -30 - R() * 50, r: 8 + R() * 14, h: 12 + R() * 16, sp: (0.12 + R() * 0.12) * (R() < 0.5 ? -1 : 1), ph: R() * 6.28 });
    this.scene.add(this.birds);
  }

  updateBirds(t) {
    const o = this._bo || (this._bo = new THREE.Object3D());
    this.birdData.forEach((b, i) => {
      const a = b.ph + t * b.sp;
      o.position.set(b.cx + Math.cos(a) * b.r, b.h + Math.sin(t * 0.5 + b.ph) * 1.5, b.cz + Math.sin(a) * b.r);
      o.rotation.set(0, -a + (b.sp > 0 ? Math.PI : 0), Math.sign(b.sp) * 0.25);
      o.scale.setScalar(0.55);
      o.updateMatrix();
      this.birds.setMatrixAt(i, o.matrix);
    });
    this.birds.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- beállítások
  setQuality(q) {
    this.quality = q;
    const high = q === 'high';
    this.palmFronds.geometry = this.frondDetail[q];
    this.palmCocos.castShadow = false;
    for (const section of this.sections) section.mesh.geometry = section.variants[q];
    this.setFloodlights(this.timeMode, q);
    this.renderer.shadowMap.enabled = high;
    this.sun.castShadow = high && this.timeMode !== 'night';
    this.renderer.shadowMap.needsUpdate = true;
    this.scene.traverse((o) => {
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) m.needsUpdate = true;
      }
    });
  }

  setTimeOfDay(mode) {
    this.timeMode = mode;
    const T = TOD[mode] || TOD.sunset;
    const night = mode === 'night';
    this.sun.castShadow = !night && this.quality === 'high';
    const env = this.sky.bake(mode);
    this.scene.background = env.background;
    this.scene.environment = env.environment;
    this.scene.environmentIntensity = T.env;
    this.renderer.toneMappingExposure = T.exposure;
    // főfény: naplementekor a nap felől (kicsit magasabbról), éjjel a reflektorok felől
    const dir = mode === 'day' ? DAY_DIR : night
      ? new THREE.Vector3(-14, 12, 14.5).normalize()
      : new THREE.Vector3(SUN_DIR.x, 0, SUN_DIR.z).normalize().multiplyScalar(Math.cos(T.elev)).setY(Math.sin(T.elev));
    this.sun.position.copy(dir).multiplyScalar(70);
    this.sun.target.position.set(0, 0, 0);
    this.sun.color.setRGB(...T.sun);
    this.sun.intensity = T.sunI;
    this.hemi.color.setRGB(...T.hemiSky);
    this.hemi.groundColor.setRGB(...T.hemiGround);
    this.hemi.intensity = T.hemiI;
    this.scene.fog.color.setRGB(...T.fog);
    this.scene.fog.density = T.fogD;
    const s = this.seaU;
    s.uSky.value = env.background;
    s.uSunDir.value.copy(this.sky.material.uniforms.uSun.value);
    s.uSunCol.value.setRGB(...T.glint);
    s.uDeep.value.setRGB(...T.deep);
    s.uShallow.value.setRGB(...T.shallow);
    s.uFoam.value.setRGB(...T.foam);
    this.islandMat.color.setRGB(...T.island);
    this.glows.uniforms.uIntensity.value = T.lamps;
    this.flames.uniforms.uIntensity.value = T.flames;
    this.poolU.uIntensity.value = T.pools;
    this.coneU.uIntensity.value = T.cones;
    this.setFloodlights(mode, this.quality);
    this.cones.visible = T.cones > 0;
    this.bulbs.material.color.setScalar(.125 + T.lamps * .85);
    this.neonMat.color.setScalar(night ? 2.2 : 1.2);
    this.bannerMat.emissiveIntensity = night ? 0.55 : 0.12;
    this.birds.visible = T.birds;
    this.screenBoost = T.screen;
    if (this.onTimeChange) this.onTimeChange(mode, T);
  }

  // ---------------------------------------------------------------- pálya
  buildCourt(w, d, netH) {
    const g = this.courtGroup;
    if (this.court?.w === w && this.court.d === d && this.court.netH === netH) return this.netInfo;
    while (g.children.length) {
      const ch = g.children[g.children.length - 1];
      g.remove(ch);
      ch.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    }
    this.court = { w, d, netH };
    if (!this.courtMats) {
      this.courtMats = {
        line: new THREE.MeshStandardMaterial({ color: 0x174886, roughness: 0.82 }),
        metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.85 }),
        pads: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
        net: new THREE.MeshStandardMaterial({ map: netTexture(), color: 0xb3ada3, alphaTest: 0.035, transparent: true, opacity: 0.76,
          depthWrite: false, side: THREE.DoubleSide, roughness: 0.85 }),
        band: new THREE.MeshStandardMaterial({ map: netBandTexture(), roughness: 0.6 }),
        antenna: new THREE.MeshStandardMaterial({ map: stripeTexture('#ffffff', '#e01e1e', 18), roughness: 0.4, emissive: 0x330000 }),
        rope: new THREE.LineBasicMaterial({ color: 0xd8d8d8 }),
      };
    }
    const M = this.courtMats;
    // pályavonalak (kissé kiemelkedő szalagok)
    const lw = LINE_WIDTH;
    const lines = [
      { geo: new THREE.BoxGeometry(lw, 0.012, 2 * d), matrix: mat(-w / 2 + lw / 2, 0.006, 0) },
      { geo: new THREE.BoxGeometry(lw, 0.012, 2 * d), matrix: mat(w / 2 - lw / 2, 0.006, 0) },
      { geo: new THREE.BoxGeometry(w, 0.012, lw), matrix: mat(0, 0.006, -d + lw / 2) },
      { geo: new THREE.BoxGeometry(w, 0.012, lw), matrix: mat(0, 0.006, d - lw / 2) },
    ];
    const lineMesh = new THREE.Mesh(mergeGeos(lines), M.line);
    lineMesh.receiveShadow = true;
    g.add(lineMesh);
    const cones = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cones.push({ geo: new THREE.ConeGeometry(0.06, 0.16, 10), matrix: mat(sx * (w / 2 + 0.12), 0.08, sz * (d + 0.12)), color: 0xff7a1a });
    // háló oszlopok, párnák
    const netDepth = 1.0;
    const hw = w / 2 + 0.5;
    const metal = [];
    const pads = [];
    for (const s of [-1, 1]) {
      metal.push({ geo: new THREE.CylinderGeometry(0.05, 0.05, netH + 0.25, 14), matrix: mat(s * (hw + 0.15), (netH + 0.25) / 2, 0), color: 0xdfe4ea });
      metal.push({ geo: new THREE.SphereGeometry(0.06, 10, 8), matrix: mat(s * (hw + 0.15), netH + 0.25, 0), color: 0xdfe4ea });
      pads.push({ geo: new THREE.CylinderGeometry(0.12, 0.12, 1.6, 16), matrix: mat(s * (hw + 0.15), 0.8, 0), color: 0xd62839 });
      pads.push({ geo: new THREE.CylinderGeometry(0.122, 0.122, 0.12, 16), matrix: mat(s * (hw + 0.15), 1.25, 0), color: 0xffffff });
      pads.push({ geo: new THREE.CylinderGeometry(0.122, 0.122, 0.12, 16), matrix: mat(s * (hw + 0.15), 0.45, 0), color: 0x1565ff });
    }
    const bands = [{ geo: new THREE.BoxGeometry(2 * hw, 0.045, 0.012), matrix: mat(0, netH - netDepth + 0.022, 0), color: 0xf4f6f8 }];
    for (const s of [-1, 1]) bands.push({ geo: new THREE.BoxGeometry(0.05, netDepth, 0.013), matrix: mat(s * (w / 2), netH - netDepth / 2, 0), color: 0xf4f6f8 });
    const metalMesh = new THREE.Mesh(mergeGeos(metal), M.metal);
    refereeChair(pads, hw+.15, netH);
    const padMesh = new THREE.Mesh(mergeGeos([...pads, ...cones, ...bands]), M.pads);
    for (const m of [metalMesh, padMesh]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
    // háló
    M.net.map.repeat.set((2 * hw) / 0.1 / 8, netDepth / 0.1 / 8);
    const segments = Math.ceil(hw*10)*2;
    const netGeo = new THREE.PlaneGeometry(2 * hw, netDepth, segments, 10);
    this.netMesh = new THREE.Mesh(netGeo, M.net);
    this.netMesh.position.set(0, netH - netDepth / 2, 0);
    this.netMesh.castShadow = true;
    // Mask the holes independently of the translucent view of the net.
    this.netMesh.customDepthMaterial = M.netDepth ||= new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking, map: M.net.map, alphaTest: 0.38, side: THREE.DoubleSide,
    });
    this.netMesh.renderOrder = 3;
    M.net.forceSinglePass = true;
    g.add(this.netMesh);
    M.band.map.repeat.set(Math.max(1, Math.round((2 * hw) / 2.1)), 1);
    const topBand = new THREE.Mesh(new THREE.BoxGeometry(2 * hw, 0.075, 0.014, segments), M.band);
    topBand.position.set(0, netH - 0.0375, 0);
    topBand.castShadow = true;
    g.add(topBand);
    this.netMotion = new NetMotion(this.netMesh,topBand,hw,netH);
    for (const s of [-1, 1]) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.8, 6), M.antenna);
      ant.position.set(s * (w / 2), netH - netDepth + 0.9, 0);
      g.add(ant);
    }
    // feszítő kötél + kikötések
    const ropes = [-hw - .15,netH,0,-hw,netH,0,hw,netH,0,hw+.15,netH,0];
    for (const s of [-1, 1]) {
      const top = [s * (hw + 0.15), netH + 0.2, 0];
      ropes.push(...top, s * (hw + 1.4), 0, 0.7, ...top, s * (hw + 1.4), 0, -0.7);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(ropes, 3));
    g.add(new THREE.LineSegments(rg, M.rope));
    this.netInfo = { top: netH, bottom: netH - netDepth, hw };
    return this.netInfo;
  }

  hitNet(x,y,fromZ,strength) {
    this.netMotion.hit(x,y,fromZ,strength);
  }

  update(dt, cheer, netDt=dt) {
    this.time += dt;
    const t = this.time;
    this.seaU.uTime.value = t;
    const swash = 0.035 * Math.sin(t * 0.55) + 0.018 * Math.sin(t * 1.27 + 1.0);
    this.sea.position.y = WATER_Y + swash;
    this.seaU.uWater.value = WATER_Y + swash;
    this.glows.uniforms.uTime.value = t;
    this.flames.uniforms.uTime.value = t;
    this.poolU.uTime.value = t;
    this.swayU.uTime.value = t;
    this.birdU.uTime.value = t;
    this.crowdU.uTime.value = t;
    if (this.birds.visible) this.updateBirds(t);
    // világítótorony villog
    const i = this.lighthouseGlow;
    if (i >= 0) {
      const k = (this.timeMode === 'night' ? 1.0 : 0.25) * (0.15 + Math.pow(Math.max(0, Math.sin(t * 1.4)), 12));
      this.glows.col[i * 4] = 6 * k; this.glows.col[i * 4 + 1] = 5 * k; this.glows.col[i * 4 + 2] = 3.5 * k;
      this.glows.aCol.clearUpdateRanges();
      this.glows.aCol.addUpdateRange(i * 4, 4);
      this.glows.aCol.needsUpdate = true;
    }
    // hajók ringatózása
    this.boat.position.y = WATER_Y + Math.sin(t * 0.8) * 0.15;
    this.boat.rotation.z = Math.sin(t * 0.6) * 0.05;
    this.yacht.position.y = WATER_Y + Math.sin(t * 0.5 + 1) * 0.1;
    // közönség
    this.excite = Math.max(cheer ? 1 : 0, this.excite - dt * 0.35);
    this.crowdU.uExcite.value = this.excite;
    this.netMotion.update(netDt);
  }
}

function frondGeometry(segs) {
  const L = 3.1;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = t * L;
    const y = Math.sin(t * Math.PI * 0.62) * 0.6 - t * t * 1.55;
    const hw = 1.02 * (0.2 + 0.8 * Math.sin(Math.PI * Math.min(1, t * 1.06 + 0.03)));
    const fold = -.28 - t*.43;
    const ey = Math.sin(fold) * hw, ez = Math.cos(fold) * hw;
    pos.push(x, y + ey, -ez, x, y, 0, x, y + ey, ez);
    uv.push(0, t, 0.5, t, 1, t);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 3;
    idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
    idx.push(a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
