import * as THREE from 'three';

// Both offline bakes use two influences per vertex. Expand to the four
// channels consumed by Three.js once, before the first frame.
export function skinGeometry(model, unit, tint) {
  const count = model.vertices.length / 6;
  const pos = new Float32Array(count * 3);
  const rgb = new Float32Array(count * 3);
  const index = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  const v = model.vertices;
  for (let i = 0; i < count; i++) {
    const k = i * 6;
    pos.set([v[k]*unit, v[k+1]*unit, v[k+2]*unit], i*3);
    const mix = v[k+5] / 255;
    index.set([v[k+3], v[k+4]], i*4);
    weights.set([1-mix, mix], i*4);
    rgb.set(tint(v[k], v[k+1], v[k+2]), i*3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  geo.setIndex(model.indices);
  geo.computeVertexNormals();
  return geo;
}
