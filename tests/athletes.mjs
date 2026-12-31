import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
registerHooks({resolve(specifier,context,next) {
  if (specifier==='three') return {shortCircuit:true,url:new URL('../vendor/three/three.module.js',import.meta.url).href};
  return next(specifier,context);
}});
const {Vector2,Vector3} = await import('three');
const {Athlete} = await import('../src/athlete.js');
const {TOUR} = await import('../src/tour.js');

// Only the shirt texture needs a canvas. Real drawing and shader
// compilation are covered separately in the browser tests.
const ink = {
  fillRect(){}, beginPath(){}, moveTo(){}, lineTo(){}, stroke(){}, fillText(){},
  createLinearGradient(){return {addColorStop(){}};},
};
globalThis.document = {createElement:()=>({getContext:()=>ink})};

const player = new Athlete(TOUR[0]);
const geo = player.rig.body.geometry;
const original = geo.attributes.position.array.slice();
const pose = {
  move:new Vector2(), jump:0, crouch:.42, lean:.3, armsBusy:false,
  hands:[new Vector3(-.2,.16,.44),new Vector3(.2,.16,.44)], look:new Vector3(0,1.4,1),
};
const shapes = new Set();
let frames = 0;
for (const kit of TOUR) {
  player.wear(kit);
  assert.ok(geo.attributes.color.array.every(Number.isFinite));
  // Check real face geometry independently of hair and material colour.
  let jaw = 0;
  const pos = geo.attributes.position;
  for(let i=0;i<pos.count;i++) {
    if (pos.getY(i)>.728 && pos.getY(i)<.753 && pos.getZ(i)>.09)
      jaw = Math.max(jaw, Math.abs(pos.getX(i)));
  }
  shapes.add(jaw);
  for (const hz of [72,90,120]) {
    for(let i=0;i<hz*4;i++) {
      const t=i/hz;
      pose.move.set(4.5*Math.sin(t*5),Math.cos(t*2));
      pose.jump=Math.max(0,.45-4.9*(t-2)**2);
      pose.look.set(Math.sin(t*4),1.4+pose.jump*3,1);
      player.update(1/hz,pose);
      const [left,right]=player.ankles;
      assert.ok(left.x<right.x, kit.name+' crossed feet');
      assert.ok(Math.min(left.y,right.y)>.05, kit.name+' ankle below sand');
      for(const bone of player.rig.bones) assert.ok(bone.matrix.elements.every(Number.isFinite));
      frames++;
    }
  }
}
assert.equal(shapes.size,TOUR.length);
player.wear(TOUR[0]);
assert.deepEqual(geo.attributes.position.array, original);
console.log(TOUR.length,'distinct face shapes and',frames,'shuffle and jump frames passed');

const rig=player.rig;
for(const quality of ['normal','high']) {
  const near=quality==='normal' ? 3 : 4.5;
  rig.detail(9**2,quality);
  const low=rig.body.geometry;
  assert.ok(low.index.count < geo.index.count/3);
  assert.ok(low.index.array.every(i=>i<geo.attributes.position.count));
  for (const [name,attr] of Object.entries(geo.attributes)) assert.equal(low.attributes[name],attr);
  rig.detail((near+.25)**2,quality);
  assert.equal(rig.body.geometry,low);
  rig.detail((near-.1)**2,quality);
  assert.equal(rig.body.geometry,geo);
  rig.detail((near+.25)**2,quality);
  assert.equal(rig.body.geometry,geo);
  rig.detail((near+.6)**2,quality);
  assert.equal(rig.body.geometry,low);
}
console.log('Shared skinned vertex data and stable distance transitions passed');

const pos=geo.attributes.position;
const idleVersion=pos.version;
rig.react(.1,.9,'cheer');
assert.equal(pos.version,idleVersion,'no distant expression uploads');
rig.detail(1,'normal');
pos.clearUpdateRanges();
rig.react(.1,0,'cheer');
const happy=pos.array.slice();
assert.notDeepEqual(happy,original);
assert.equal(pos.updateRanges.length,1);
assert.ok(pos.updateRanges[0].count < pos.array.length/6);
assert.deepEqual(happy.slice(rig.neutral.length),original.slice(rig.neutral.length));
rig.react(.1,0,'sad');
assert.notDeepEqual(pos.array,happy);
rig.react(.1,1,'ready');
assert.notDeepEqual(pos.array,original);
rig.react(.1,0,'ready');
assert.deepEqual(pos.array,original);
console.log('Blink and reaction poses update the face only and return to neutral');
