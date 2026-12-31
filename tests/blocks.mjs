import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
registerHooks({resolve(specifier,context,next) {
  if (specifier==='three') return {shortCircuit:true,url:new URL('../vendor/three/three.module.js',import.meta.url).href};
  return next(specifier,context);
}});
const {Vector3} = await import('three');
const {blockReady,blockContact,deflectBlock,BlockLab,BLOCK_COUNT} = await import('../src/blocks.js');
const {simulate,stepBall,collideNet} = await import('../src/physics.js');

const hand=(x,y,z)=>({palm:new Vector3(x,y,z),palmPrev:new Vector3(x,y,z),vel:new Vector3(),active:true});
function posture(x,y,z,width=.18) {
  return {head:new Vector3(0,y-.22,.83),hands:[hand(x-width/2,y,z),hand(x+width/2,y,z)]};
}

const test={pos:new Vector3(0,1.93,.31),vel:new Vector3(0,-2,6),spin:new Vector3()};
const input=posture(0,1.91,.4);
assert.ok(blockReady(input,1.65));
assert.ok(blockContact(input,test,1.65,1).other);
assert.equal(blockContact(posture(0,1.91,.4,.48),test,1.65,1),null);
assert.equal(blockContact(input,test,2.1,1),null);
input.hands[1].active=false;
assert.equal(blockContact(input,test,1.65,1),null);
input.hands[1].active=true;
input.hands[1].palmPrev.x+=.6;
assert.equal(blockContact(input,test,1.65,0),null);
const before=test.vel.length();
assert.ok(deflectBlock(test,blockContact(input,test,1.65,1),.78)>5);
assert.ok(test.vel.z<0 && test.vel.length()<before);
assert.equal(blockContact(input,test,1.65,1),null);

let trials=0,stops=0,touches=0;
for(const top of [1.05,1.2,1.45,1.65,1.82,1.92,2.1]){
  const net={top,bottom:top-1,hw:2.25};
  for(const z of [.35,.4,.45]){
    const lab = new BlockLab(top);
    for(let i=0;i<BLOCK_COUNT;++i){
      const ai = {pos:{x:0,y:-1.46},target:{set(x,y){ai.pos.x=x;ai.pos.y=y;}}};
      const ball = {pos:new Vector3(),vel:new Vector3(),spin:new Vector3(),showMarker(){},resetTrail(){},compress(){}};
      const game = {ai,ball,touches:{},audio:{play(){}}};
      lab.prepare(game);
      while(game.phase==='serve') lab.updateSet(game,1/90);
      const land=simulate(ball.pos,ball.vel,{net,spin:ball.spin,dt:1/480});
      assert.ok(land.cross && land.cross.pos.y>top+.105 && land.pos.z>0,'Drive clears the net');
      const pose = posture(lab.lane,top+.22,z);
      for(let n=0;n<550;++n){
        stepBall(ball.pos,ball.vel,1/480,ball.spin);
        collideNet(ball.pos,ball.vel,net);
        const hit = blockContact(pose,ball,top,1);
        if (!hit) continue;
        lab.touched = deflectBlock(ball,hit,.78)>0;
        const outcome=simulate(ball.pos,ball.vel,{net,spin:ball.spin,dt:1/480});
        lab.crossed = !!outcome.cross;
        lab.land(Math.abs(outcome.pos.x)<=1.75 && Math.abs(outcome.pos.z)<=3,outcome.pos.z);
        break;
      }
      assert.equal(lab.history.length,i+1,'Attack must be reachable');
      trials++;
    }
    assert.ok(lab.done);
    touches+=lab.touches;
    stops+=lab.stops;
  }
}
console.log({trials,touches,stops});
assert.equal(touches,trials);
assert.ok(stops>.8*trials);

// Both sides of the mesh must kick away from the contact and the top
// tape must not detach or stay warped after the vibration has settled.
const {NetMotion}=await import('../src/net.js');
const {Mesh,PlaneGeometry,BoxGeometry}=await import('three');
const cloth=new Mesh(new PlaneGeometry(4,1,40,10));
const band=new Mesh(new BoxGeometry(4,.075,.014,40));
cloth.position.y=1.5;
band.position.y=1.9625;
const net=new NetMotion(cloth,band,2,2);
const [web,strip]=net.parts;
const center=5*41+20;
for(const sign of [-1,1]){
  net.hit(0,1.5,sign,9);
  net.update(1/18);
  const mid=web.pos.getZ(center);
  assert.ok(mid*sign<-.08 && Math.abs(mid)<.15);
  assert.ok(Math.abs(web.pos.getZ(center+15))<.005);
  assert.equal(web.pos.getZ(0),0);
  assert.equal(web.pos.getZ(20+41*10),0);
  net.update(0);
  assert.equal(web.pos.getZ(center),mid);
  net.update(2);
  assert.ok(!net.active && web.pos.array.every((n,i)=>n===web.rest[i]));
}
net.hit(0,2,1,7);
net.update(.05);
const kick=web.pos.getZ(20);
assert.ok(kick<-.01);
for(let i=0;i<strip.pos.count;i++){
  if(Math.abs(strip.pos.getX(i))<.001) assert.ok(Math.abs(strip.pos.getZ(i)-strip.rest[i*3+2]-kick)<1e-6);
}
for (let i=0;i<5;i++) net.hit(0,1.5,-1,50);
net.update(.05);
assert.ok(Math.abs(web.pos.getZ(center))<=.141);
net.reset();
assert.ok(strip.pos.array.every((n,i)=>n===strip.rest[i]));
console.log('Directional net response, shared seam, pinned edges, pause and recovery passed');

const {ArmSleeve,solveArm}=await import('../src/arms.js');
const {MeshBasicMaterial}=await import('three');
const sleeve = new ArmSleeve(new MeshBasicMaterial());
const right = new Vector3(1,0,0), forward = new Vector3(0,0,-1);
const elbow = new Vector3(), axis = new Vector3();
for(const side of [-1,1]) {
  for(const [x,y,z] of [[.18,1.39,.06],[.35,1.42,-.22],[.1,1.91,-.4],[.18,2.4,-.25],[0,.98,-.25],[0,1.65,-.18]]){
    const wrist = new Vector3(x*side,y,z);
    const shoulder = new Vector3(.18*side,1.39,.06);
    const original = wrist.clone();
    solveArm(wrist,shoulder,side,right,forward,elbow,axis);
    sleeve.fit(wrist,elbow,shoulder,axis);
    assert.ok(original.equals(wrist),'Wrist must stay at the tracked point');
    assert.ok(Math.abs(axis.length()-1)<1e-5);
    for(const key of ['position','normal']) assert.ok(sleeve.geometry.attributes[key].array.every(Number.isFinite));
    assert.ok(sleeve.cuff.position.distanceTo(wrist)<.03,'Wristband drift');
    if (x===.35) {
      assert.ok(Math.abs(wrist.distanceTo(elbow)-.267)<.001);
      assert.ok(Math.abs(shoulder.distanceTo(elbow)-.30)<.001);
      assert.ok(elbow.x*side>.18);
    }
  }
}
console.log('Arm geometry, tracked wrists and bilateral reach passed');

const lesson = new BlockLab(1.65,false);
assert.equal(new Set(lesson.order).size,8);
lesson.closest=Infinity;
lesson.observe(posture(-.2,1.9,.4),new Vector3(.21,1.93,.39));
assert.equal(lesson.missTip,'Shift both hands to the right');
lesson.observe(posture(.2,1.9,.4),new Vector3(-.2,1.7,.75));
assert.equal(lesson.missTip,'Shift both hands to the right');
lesson.observe(posture(0,1.87,.4,.45),new Vector3(0,1.9,.4));
assert.equal(lesson.missTip,'Close the gap in front of the ball');
console.log('Attack permutations and nearest-hand feedback passed');
