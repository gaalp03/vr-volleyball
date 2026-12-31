// Run after tools/athlete.py. Only the resulting triangle list ships.
// npm install --prefix /tmp/cup-opt meshoptimizer@0.25.0
// node tools/athlete-lod.mjs /tmp/cup-opt/node_modules/meshoptimizer
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import model from '../src/athlete-data.js';

const { MeshoptSimplifier } = createRequire(import.meta.url)(resolve(process.argv[2]));
await MeshoptSimplifier.ready;
const count = model.vertices.length / 6, joints = model.pivots.length;
const positions = new Float32Array(count*3);
const weights = new Float32Array(count*joints);
for (let i=0; i<count; i++) {
  const k=i*6, v=model.vertices;
  for (let j=0; j<3; j++) positions[i*3+j]=v[k+j]*.001;
  const mix=v[k+5]/255;
  weights[i*joints+v[k+3]]+=1-mix;
  weights[i*joints+v[k+4]]+=mix;
}
// Penalize collapses across skinning transitions so the elbows, knees
// and wrists still follow the same skeleton during the swing.
const [indices,error] = MeshoptSimplifier.simplifyWithAttributes(
  new Uint32Array(model.indices),positions,3,weights,joints,
  Array(joints).fill(.15),null,6400*3,.017,['LockBorder']
);
console.log(indices.length/3, 'triangles, relative error', error);
writeFileSync(new URL('../src/athlete-lod.js',import.meta.url),
  '// Derived from the CC0 athlete by tools/athlete-lod.mjs.\nexport default ['+indices.join(',')+'];\n');
