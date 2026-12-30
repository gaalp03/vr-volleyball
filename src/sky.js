// Égbolt: procedurális HDR ég (naplemente felhőkkel / csillagos éjszaka holddal),
// egyszer kirajzolva egy kocka textúrába (háttér) + PMREM környezeti fény a PBR anyagokhoz.
import * as THREE from 'three';
import { day, sunset } from './coast.js';
import { GLSL_NOISE } from './util.js';

// A látható nap (a vízen tükröződik) alacsonyan, a fény iránya kicsit magasabban, hogy a pálya jól látsszon.
export const SUN_DIR = new THREE.Vector3(0.49, 0.041, -1).normalize();
export const DAY_DIR = new THREE.Vector3(-0.64, 1.103, -0.77).normalize();
export const MOON_DIR = new THREE.Vector3(-0.42, 0.34, -1).normalize();

const vertexShader = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = /* glsl */`
precision highp float;
uniform vec3 uSun;
uniform float uNight;
uniform float uDay;
varying vec3 vDir;
${GLSL_NOISE}
uniform sampler2D uPanorama;
float fbm(vec2 p){ float s = 0.0, a = 0.5; mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 7; i++) { s += a * vnoise(p); p = r * p * 2.03 + 17.1; a *= 0.5; } return s; }
float fbm3(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise3(p); p = p * 2.07 + 11.3; a *= 0.5; } return s; }

// Log-compressed RGBE upper hemispheres. Match each capture's solar
// azimuth to the world light, including the highlight in the water.
vec3 daylight(vec3 d) {
  float angle = atan(d.x, -d.z) - atan(uSun.x, -uSun.z);
  float u = mix(0.60449, 0.59497, uDay) + angle / 6.2831853;
  float v = asin(clamp(d.y, 0., 1.)) * 0.63661977;
  vec3 radiance = (exp2(texture2D(uPanorama, vec2(u, v)).rgb * 7.96875) - 1.) * 0.125;
  float glare = max(0., dot(d, normalize(uSun)));
  vec3 warmth = mix(vec3(0.52, 0.21, 0.119), vec3(0.24, 0.30, 0.48), smoothstep(0., 0.64, d.y));
  vec3 light = mix(warmth, vec3(0.41, 0.5, 0.64), uDay);
  return radiance * light + mix(vec3(40., 18., 6.), vec3(55., 51., 46.), uDay)
      * smoothstep(0.99994, 0.999984, glare);
}

// ---- éjszaka
vec3 nightBase(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 zen = vec3(0.004, 0.007, 0.022);
  vec3 hor = vec3(0.035, 0.05, 0.10);
  vec3 col = mix(hor, zen, pow(smoothstep(0.0, 0.65, h), 0.6));
  col += vec3(0.13, 0.065, 0.05) * exp(-h * 9.0) * (0.35 + 0.65 * max(d.z, 0.0)); // város fénye a hátad mögött
  return col;
}

vec3 night(vec3 d) {
  vec3 moon = normalize(uSun);
  vec3 col = nightBase(d);
  float h = max(d.y, 0.0);
  // tejút
  vec3 bn = normalize(vec3(0.35, 0.45, 0.82));
  float band = exp(-pow(abs(dot(d, bn)) / 0.2, 2.0));
  float mw = fbm3(d * 5.0);
  col += vec3(0.05, 0.06, 0.09) * band * smoothstep(0.35, 0.8, mw) * 1.6 * smoothstep(0.0, 0.2, h);
  // csillagok
  vec3 stc = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float sc = k == 0 ? 150.0 : 290.0;
    vec3 p = d * sc;
    vec3 id = floor(p);
    float hs = hash13(id + float(k) * 17.0);
    float thr = (k == 0 ? 0.992 : 0.982) - band * 0.02;
    if (hs > thr) {
      vec3 c = id + 0.5 + (vec3(hash13(id + 1.3), hash13(id + 2.7), hash13(id + 4.1)) - 0.5) * 0.5;
      float dd = length(p - c);
      float b = (hs - thr) / (1.0 - thr);
      float s = (1.0 - smoothstep(0.0, 0.22, dd)) * (0.3 + 2.0 * b * b);
      vec3 tint = mix(vec3(0.75, 0.85, 1.2), vec3(1.2, 1.0, 0.75), hash13(id + 9.1));
      stc += tint * s;
    }
  }
  col += stc * smoothstep(0.0, 0.18, h) * 0.11;
  // néhány sötét felhő holdfényes széllel
  if (d.y > 0.0) {
    vec2 uv = d.xz / (d.y + 0.08) * 1.1 + vec2(-2.0, 7.0);
    float n = fbm(uv * 0.45 + vec2(fbm(uv * 0.3), fbm(uv * 0.3 + 4.0)) * 1.3);
    float cov = smoothstep(0.58, 0.8, n) * smoothstep(0.0, 0.07, d.y);
    float mm = pow(max(dot(d, moon), 0.0), 6.0);
    vec3 cc = mix(vec3(0.012, 0.014, 0.025), vec3(0.18, 0.2, 0.26), mm);
    col = mix(col, cc, cov * 0.9);
  }
  // hold
  float mu = dot(d, moon);
  float m = max(mu, 0.0);
  col += vec3(0.55, 0.65, 0.9) * (pow(m, 220.0) * 0.5 + pow(m, 24.0) * 0.06);
  float disc = smoothstep(0.99975, 0.99980, mu);
  if (disc > 0.0) {
    vec3 t1 = normalize(cross(moon, vec3(0.0, 1.0, 0.0)));
    vec3 t2 = cross(t1, moon);
    vec2 mp = vec2(dot(d, t1), dot(d, t2)) * 140.0;
    float maria = smoothstep(0.45, 0.7, fbm(mp * 1.3 + 3.0));
    col = mix(col, vec3(5.5, 5.6, 5.2) * (1.0 - 0.35 * maria), disc);
  }
  return col;
}

void main() {
  vec3 d = normalize(vDir);
  vec3 col;
  if (d.y >= 0.0) {
    col = uNight > 0.5 ? night(d) : daylight(d);
  } else {
    // a horizont alatt: a távoli tenger párája, lejjebb homok (környezeti fény alulról)
    vec3 dh = normalize(vec3(d.x, 0.0005, d.z));
    vec3 hz = uNight > 0.5 ? nightBase(dh) : daylight(dh);
    vec3 ground = uNight > 0.5 ? vec3(0.018, 0.016, 0.015) : vec3(0.38, 0.24, 0.15);
    col = mix(hz, ground, smoothstep(0.0, 0.12, -d.y));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export class Sky {
  constructor(renderer, size = 1024) {
    this.renderer = renderer;
    this.size = size;
    this.material = new THREE.ShaderMaterial({
      uniforms: { uPanorama: { value: sunset }, uSun: { value: SUN_DIR.clone() }, uNight: { value: 0 }, uDay: { value: 0 } },
      vertexShader,
      fragmentShader,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    this.material.toneMapped = false;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), this.material));
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.cubeRT = null;
    this.envRT = null;
  }

  /** Kirajzolja az eget a kocka textúrába és kiszámolja a környezeti fényt. */
  bake(mode) {
    const r = this.renderer;
    const night = mode === 'night';
    this.material.uniforms.uPanorama.value = mode === 'day' ? day : sunset;
    this.material.uniforms.uSun.value.copy(night ? MOON_DIR : mode === 'day' ? DAY_DIR : SUN_DIR);
    this.material.uniforms.uNight.value = night ? 1 : 0;
    this.material.uniforms.uDay.value = mode === 'day' ? 1 : 0;
    if (!this.cubeRT || this.cubeRT.width !== this.size) {
      if (this.cubeRT) this.cubeRT.dispose();
      this.cubeRT = new THREE.WebGLCubeRenderTarget(this.size, {
        type: THREE.HalfFloatType,
        generateMipmaps: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      });
      this.cubeCam = new THREE.CubeCamera(0.1, 100, this.cubeRT);
    }
    const xrWas = r.xr.enabled;
    r.xr.enabled = false; // XR közben is biztonságosan lehessen újrasütni
    const tm = r.toneMapping;
    this.cubeCam.update(r, this.scene);
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromCubemap(this.cubeRT.texture);
    r.toneMapping = tm;
    r.xr.enabled = xrWas;
    return { background: this.cubeRT.texture, environment: this.envRT.texture };
  }
}
