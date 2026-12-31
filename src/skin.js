import * as THREE from 'three';

// Both offline bakes use two influences per vertex. Expand to the four
// channels consumed by Three.js once, before the first frame.
export function skinGeometry(model, unit, tint, {deferFit=false}={}) {
  const count = model.vertices.length / 6;
  const pos = new Float32Array(count * 3);
  const rgb = new Float32Array(count * 3);
  const index = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  const v = model.vertices;
  for (let i = 0; i < count; i++) {
    const k = i * 6;
    pos[i*3]=v[k]*unit;
    pos[i*3+1]=v[k+1]*unit;
    pos[i*3+2]=v[k+2]*unit;
    const mix = v[k+5] / 255;
    index[i*4]=v[k+3];
    index[i*4+1]=v[k+4];
    weights[i*4]=1-mix;
    weights[i*4+1]=mix;
    if (!deferFit) rgb.set(tint(v[k], v[k+1], v[k+2]), i*3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  geo.setIndex(model.indices);
  // Athlete colors and normals are calculated together during the first fit.
  if (!deferFit) geo.computeVertexNormals();
  else geo.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(count*3),3));
  return geo;
}
