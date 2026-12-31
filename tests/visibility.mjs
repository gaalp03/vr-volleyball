import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
registerHooks({resolve(specifier,context,next) {
  if (specifier==='three') return {shortCircuit:true,url:new URL('../vendor/three/three.module.js',import.meta.url).href};
  return next(specifier,context);
}});
const T = await import('three');
const { ViewBatches } = await import('../src/visibility.js');
const scene = new T.Scene();
const batches = new ViewBatches(scene);
const camera = x => {
  const view = new T.PerspectiveCamera(60,1,.05,30);
  view.position.x = x;
  view.updateMatrixWorld();
  return view;
};
const left=camera(-5), right=camera(5);
const stereo=new T.ArrayCamera([left,right]);

// The center of the last triangle is outside the left eye, but one
// vertex extends into it. Grouping by center alone would drop the edge.
const vertices = [
   4.5,0,-4, 5,0,-4, 5,1,-4,
  -5.5,0,-4,-5,0,-4,-5,1,-4,
  -5.5,0, 4,-5,0, 4,-5,1, 4,
  -3,0,-4,  1,0,-4,  1,1,-4,
];
const surfaces=[];
for(const indexed of [true,false]) {
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  if (indexed) geo.setIndex(Array.from({length:12},(_,i)=>i));
  const mesh=batches.surface(new T.Mesh(geo),2);
  scene.add(mesh);
  surfaces.push(mesh);
}
const group = new T.InstancedMesh(new T.BoxGeometry(.4,.4,.4),new T.MeshBasicMaterial(),3);
const gestures = new T.InstancedBufferAttribute(new Float32Array([10,20,30]),1);
const offsets=[[5,-4],[-5,4],[-5,-4]];
offsets.forEach(([x,z],i)=>{
  group.setMatrixAt(i,new T.Matrix4().makeTranslation(x,0,z));
  group.setColorAt(i,new T.Color().setRGB(i+1,0,0));
});
scene.add(batches.instances(group,1,.2,[gestures]));
function check(view,expectedIndices,expectedSeats) {
  scene.onBeforeRender(null,scene,view);
  for(const mesh of surfaces) {
    const {index,drawRange} = mesh.geometry;
    assert.deepEqual([...index.array.slice(0,drawRange.count)],expectedIndices);
    mesh.onBeforeShadow();
    assert.equal(drawRange.count,12);
    assert.deepEqual([...index.array].sort((a,b)=>a-b),Array.from({length:12},(_,i)=>i));
    mesh.onAfterShadow();
    assert.equal(drawRange.count,expectedIndices.length);
  }
  assert.equal(group.count,expectedSeats.length);
  group.onBeforeShadow();
  assert.equal(group.count,3);
  assert.deepEqual([...gestures.array].sort(),[10,20,30]);
  for(let i=0;i<group.count;i++) {
    const seat=group.instanceColor.getX(i)-1;
    if(i<expectedSeats.length) assert.equal(seat,expectedSeats[i]);
    assert.equal(gestures.getX(i),10*(seat+1));
    const m=new T.Matrix4();
    group.getMatrixAt(i,m);
    assert.deepEqual([m.elements[12],m.elements[14]],offsets[seat]);
  }
  group.onAfterShadow();
  assert.equal(group.count,expectedSeats.length);
}
check(left,[3,4,5,9,10,11],[2]);
const versions=()=>[group.instanceMatrix,group.instanceColor,gestures,...surfaces.map(m=>m.geometry.index)].map(a=>a.version);
const initial=versions();
check(left,[3,4,5,9,10,11],[2]);
assert.deepEqual(versions(),initial,'unchanged view should not upload any batch');
check(right,[0,1,2],[0]);
check(stereo,[0,1,2,3,4,5,9,10,11],[0,2]);
left.rotation.y=Math.PI;
left.updateMatrixWorld();
check(left,[6,7,8],[1]);
check(camera(15),[],[]);
check(right,[0,1,2],[0]);
console.log('Stereo visibility, silhouettes, stable uploads and complete shadows passed');

const {mergeGeos}=await import('../src/util.js');
const plane=new T.PlaneGeometry(1,1);
const matrix=new T.Matrix4().makeRotationY(.5).scale(new T.Vector3(2,1,.4));
const parts=[
  {geo:plane,matrix,color:0x996633},
  {geo:plane,matrix:new T.Matrix4().makeTranslation(4,1,-1),color:0x334422},
  plane.toNonIndexed(),
];
const merged=mergeGeos(parts);
assert.equal(merged.attributes.position.count,4+4+6,'reuse vertices within each plane');
assert.equal(merged.index.count,18);
const expanded=merged.toNonIndexed();
parts.forEach((part,i)=>{
  const src=part.geo ? part.geo.toNonIndexed().applyMatrix4(part.matrix) : part;
  for(const name of ['position','normal','uv']) {
    const expected=src.attributes[name].array;
    assert.deepEqual(expanded.attributes[name].array.slice(i*expected.length,(i+1)*expected.length),expected);
  }
  const c=new T.Color(part.color ?? 0xffffff);
  assert.deepEqual(expanded.attributes.color.array.slice(i*18,i*18+3),new Float32Array(c.toArray()));
});
console.log('Indexed batches preserve source positions, normals, UVs and colors');
