import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
registerHooks({resolve(specifier,context,next) {
  if (specifier==='three') return {shortCircuit:true,url:new URL('../vendor/three/three.module.js',import.meta.url).href};
  return next(specifier,context);
}});
const T=await import('three');
const {Pinch,HandPractice}=await import('../src/gestures.js');
const {PlayerInput}=await import('../src/player.js');
const {blockContact}=await import('../src/blocks.js');
const {closestFinger}=await import('../src/physics.js');

const dt=1/90, pinch=new Pinch();
assert.equal(pinch.update(.004,dt),null,'a hand acquired closed must open first');
assert.equal(pinch.update(.05,dt),null);
assert.equal(pinch.update(.013,dt),'selectstart');
for(const gap of [.017,.025,.014,.026]) assert.equal(pinch.update(gap,dt),null);
pinch.native=true;
assert.equal(pinch.update(.015,dt),null,'joint and native edges must not double fire');
pinch.native=false;
assert.equal(pinch.update(.04,dt),'selectend');
assert.equal(pinch.update(.04,dt),null);
pinch.native=true;
assert.equal(pinch.update(.01,dt),'selectstart');
assert.equal(pinch.update(NaN,dt),'selectcancel');
assert.equal(pinch.update(.005,dt),null);
assert.equal(pinch.update(.042,dt),null);
assert.equal(pinch.down,false);

const scene=new T.Scene(), rig=new T.Group(), camera=new T.PerspectiveCamera();
scene.add(rig);
rig.add(camera);
rig.position.set(.4,0,1.8);
rig.rotation.y=.23;
camera.position.y=1.6;
const group=()=>new T.Group();
const input=new PlayerInput({xr:{getHand:group,getController:group,getControllerGrip:group}},scene,camera,rig);
const [h]=input.hands;
const emit=[];
for (const name of ['selectstart','selectend','selectcancel']) input.on(name,()=>emit.push(name));
h.controller.dispatchEvent({type:'connected',data:{hand:{},handedness:'left',targetRayMode:'tracked-pointer'}});
const joints=h.handObj.joints={};
function joint(name,x,z) {
  const j=joints[name]=new T.Group();
  j.position.set(x,1.23,z);
  h.handObj.add(j);
  return j;
}
joint('wrist',0,-.35);
for (const [i,name] of ['index','middle','ring','pinky'].entries()) {
  const x=.036-.024*i;
  for (const [j,key] of ['phalanx-proximal','phalanx-intermediate','phalanx-distal','tip'].entries()) {
    joint(name+'-finger-'+key,x,-.45-j*.03);
  }
}
const thumb=joint('thumb-tip',.081,-.54);
const sample=()=>input.update(dt,{},false);
sample();
assert.ok(h.active && h.handRig.tracked && h.fingersActive);
assert.ok(h.palm.distanceTo(rig.localToWorld(new T.Vector3(.012*.68,1.23,-.418)))<1e-6);
assert.ok(h.handRig.indexTip.distanceTo(joints['index-finger-tip'].getWorldPosition(new T.Vector3()))<1e-6);
const check=new HandPractice(input);
thumb.position.x=.043;
sample();
check.update(input,dt);
assert.equal(check.done,1);
joints['ring-finger-tip'].visible=false;
joints['pinky-finger-phalanx-proximal'].visible=false;
sample();
assert.ok(h.active && h.glove.visible && h.sleeve.visible,'partial finger loss must preserve the palm');
assert.deepEqual(emit,['selectstart']);
joints['index-finger-tip'].visible=false;
sample();
assert.ok(h.active && !h.fingersActive && !h.handRig.hasIndex);
assert.deepEqual(emit,['selectstart','selectcancel']);
joints['index-finger-tip'].visible=true;
sample();
thumb.position.x=.081;
sample();
assert.deepEqual(emit,['selectstart','selectcancel'],'reacquisition must not release a toss');
joints.wrist.visible=false;
sample();
assert.ok(!h.active && !h.glove.visible && !h.sleeve.visible);
joints.wrist.visible=true;
h.handObj.position.x+=.45;
sample();
assert.ok(h.active && h.vel.length()===0 && h.palm.equals(h.palmPrev));
assert.ok(h.handRig.bones.every(b=>b.matrix.elements.every(Number.isFinite)));
h.handObj.position.x-=.4;
sample();
assert.ok(h.vel.length()===0 && h.fingerPrev.equals(h.handRig.fingerPad));
console.log('Joint-only pinches, occlusion, recovery and velocity reset passed');

const makeHand=x=>({
  isHand:true,active:true,fingersActive:true,vel:new T.Vector3(),
  palm:new T.Vector3(x,1.8,.4),palmPrev:new T.Vector3(x,1.8,.4),
  fingerPrev:new T.Vector3(x,1.9,.4),handRig:{fingerPad:new T.Vector3(x,1.94,.4)},
});
const left=makeHand(-.15), right=makeHand(.15);
const block={head:new T.Vector3(0,1.6,.83),hands:[left,right]};
const ball={pos:new T.Vector3(-.15,2.025,.36),vel:new T.Vector3(0,0,7)};
const point=new T.Vector3();
assert.ok(closestFinger(ball.pos,left.palm,left,.5,point));
assert.ok(Math.abs(point.y-1.92)<1e-7);
assert.equal(blockContact(block,ball,1.8,0),null);
assert.equal(blockContact(block,ball,1.8,1).first,left);
left.fingersActive=false;
assert.equal(blockContact(block,ball,1.8,1),null);
left.fingersActive=true;
left.selecting=true;
assert.equal(blockContact(block,ball,1.8,1),null);
console.log('Swept fingertip contacts and open-hand blocks passed');

const {Game}=await import('../src/game.js');
const screen=new T.Mesh(new T.PlaneGeometry(1,1));
screen.position.set(0,1.35,-1);
screen.updateMatrixWorld();
const ui={menu:{visible:true,mesh:screen,width:1,height:1,itemAt:uv=>uv.x<.5 ? 0 : 1}};
h.controller.visible=false;
h.shoulder.set(0,1.35,0);
h.handRig.aim.set(-.1,1.35,-.3);
h.handRig.indexTip.copy(h.handRig.aim);
const ray=Game.prototype.menuHit.call(ui,h);
assert.equal(ray.index,0,'aim with the knuckles when the target ray is unavailable');
h.handRig.indexTip.set(.15,1.35,-.995);
const press=Game.prototype.menuHit.call(ui,h);
assert.equal(press.index,1,'near fingertip takes priority over distant aim');
assert.equal(press.press,true);
h.active=false;
assert.equal(Game.prototype.menuHit.call(ui,h),null,'no ghost clicks');
console.log('Ray fallback, direct touch priority and missing input passed');

left.selecting=false;
left.elbow=left.elbowPrev=new T.Vector3(-.15,1.53,.48);
let hits=0;
const rally={
  phase:'rally', mode:'match', ball, diff:{reach:0},
  input:{hands:[left],platform:{active:false},setPose:false},
  resolveContact(hand,contact,normal,dist,r,velocity,kind) {
    assert.equal(hand,left);
    assert.ok(contact.distanceTo(left.handRig.fingerPad)<1e-6);
    assert.equal(kind,'hand');
    assert.equal(velocity,left.vel);
    hits++;
  },
};
Game.prototype.collidePlayer.call(rally,1);
assert.equal(hits,1,'fingertips can reach past the palm in a rally');
left.fingersActive=false;
Game.prototype.collidePlayer.call(rally,1);
assert.equal(hits,1,'a missing finger does not add reach');
console.log('Open finger tip and palm-only rally contacts passed');

// A boundary far from the user or a previous rig transform can't change
// the target. Preserve height and head tilt at every horizontal heading.
for (const yaw of [0,.5,-1.7,Math.PI,2.25]) {
  for (const pitch of [0,.38,-Math.PI/2]) {
    camera.position.set(1.43,1.71,-2.14);
    camera.rotation.set(pitch,yaw,0,'YXZ');
    const before = camera.quaternion.clone();
    const spot = new T.Vector3(0,0,4);
    for (let i=0;i<2;i++) {
      input.recenter(spot);
      sample();
      assert.ok(input.head.distanceTo(new T.Vector3(0,1.71,4))<1e-6);
      assert.ok(input.fwd.distanceTo(new T.Vector3(0,0,-1))<1e-6);
      assert.ok(camera.quaternion.equals(before));
      assert.ok(h.vel.length()===0 && h.palmPrev.equals(h.palm));
    }
    camera.position.x+=.23;
    sample();
    assert.ok(Math.abs(input.head.distanceTo(new T.Vector3(0,1.71,4))-.23)<1e-6);
  }
}
input.floorOffset=1.6;
camera.position.set(-2,.04,3);
input.recenter(new T.Vector3(0,0,.83));
input.updateHead();
assert.ok(input.head.distanceTo(new T.Vector3(0,1.64,.83))<1e-6);
console.log('Recenter preserves tilt, height, physical steps and repeated resets across 15 poses');

// Simultaneous input sources can arrive in either order. The extra two
// XR slots must work without creating duplicate hit boxes or avatars.
const [a,b,c,d]=input.slots;
const connect=(slot,handedness,isHand)=>slot.controller.dispatchEvent({
  type:'connected',data:{handedness,hand:isHand ? {} : null,targetRayMode:'tracked-pointer'},
});
const disconnect=slot=>slot.controller.dispatchEvent({type:'disconnected'});
disconnect(a);
connect(a,'right',false);
connect(b,'left',false);
assert.ok(input.hands.every(h=>!h.connected));
connect(c,'right',true);
connect(d,'left',true);
assert.equal(input.hands[0].handObj,d.handObj);
assert.equal(input.hands[1].handObj,c.handObj);
input.handsOnly=false;
input.bindSources();
assert.ok(input.hands.every(h=>h.connected && h.isHand));
const edges=emit.length;
a.controller.dispatchEvent({type:'selectstart'});
assert.equal(emit.length,edges,'an inactive controller cannot select');
disconnect(c);
assert.equal(input.hands[1].controller,a.controller);
assert.ok(!input.hands[1].isHand && input.hands[0].isHand);
connect(c,'right',true);
assert.ok(input.hands.every(h=>h.isHand));
input.handsOnly=true;
disconnect(c);
assert.ok(!input.hands[1].connected && input.hands[0].isHand);
console.log('XRHands win over simultaneous controllers and disconnect safely');
