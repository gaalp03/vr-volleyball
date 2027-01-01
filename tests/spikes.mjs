import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
registerHooks({resolve(specifier,context,next) {
  if (specifier==='three') return {shortCircuit:true,url:new URL('../vendor/three/three.module.js',import.meta.url).href};
  return next(specifier,context);
}});
const {Vector3,Vector2}=await import('three');
const {SpikeLab,SPIKE_COUNT,SPIKE_START,ZONE_RADIUS,ZONE_Z,laneX,spikeGrade,timing}=await import('../src/spikes.js');
const {positionAt,simulate,solveOverNet,courtCall}=await import('../src/physics.js');
const {inReachTarget,serveFlight}=await import('../src/serves.js');

const p=new Vector3(laneX(1),.105,ZONE_Z);
const shot={kind:'hand',swung:true,ms:0};
const grade=(hit,pos=p,inside=true,cross=true)=>spikeGrade(hit,pos,inside,cross,1).points;
assert.equal(grade(null),0);
assert.equal(grade({...shot,kind:'set'}),0);
assert.equal(grade({...shot,swung:false}),0);
assert.equal(grade(shot,p,true,false),10,'An outside-antenna shot must not get a target score');
assert.equal(grade(shot,p,false),10);
assert.equal(grade(shot),50);
p.z+=ZONE_RADIUS-.001;
assert.equal(grade(shot),50);
p.z+=.002;
assert.equal(grade(shot),30);
assert.equal(timing(-66),'66 ms early');
assert.equal(timing(65),'On time');
assert.equal(timing(66),'66 ms late');
const eyes=[1.05,1.2,1.35,1.5,1.6,1.8,2.1];
let peak=0,sets=0;
for (const eye of eyes) for (const side of ['Left','Right']) {
  const lab=new SpikeLab(eye,side);
  const ball={pos:new Vector3(),vel:new Vector3(),spin:new Vector3(),showMarker(){},resetTrail(){}};
  const game={ai:{pos:new Vector2(),target:new Vector2()},ball,touches:{},audio:{play(){}},
    spikeGuide:{prepare(){},window:{}},toast:{show(){}}};
  const counts=[0,0,0];
  for(let i=0;i<SPIKE_COUNT;i++) {
    lab.prepare(game);
    counts[lab.lane+1]++;
    while(game.phase==='serve') lab.updateSet(game,1/90);
    const end=positionAt(ball.pos,ball.vel,lab.duration);
    assert.ok(end.distanceTo(lab.contact)<.01);
    assert.ok(Math.abs(end.y-eye-.17)<.01);
    assert.equal(Math.sign(end.x),side==='Left' ? -1 : 1);
    assert.ok(positionAt(ball.pos,ball.vel,lab.duration-.02).y>end.y);
    for(let n=0;n<40;n++) {
      const q=positionAt(ball.pos,ball.vel,lab.duration*n/40);
      peak=Math.max(peak,Math.atan2(q.y-eye,SPIKE_START-q.z)*180/Math.PI);
      assert.ok(q.z>.3,'A set cannot cross the net');
    }
    lab.land(game,true);
    sets++;
  }
  assert.deepEqual(counts,[3,3,3]);
  assert.ok(lab.done && lab.score===0);
}
console.log(sets,'sets across seven eye heights and both hands, peak pitch',peak.toFixed(1));
assert.ok(peak<42);

// The solver aims at a receiving height, not a landing coordinate. Check
// actual spin, net clearance and the unassisted descent after that point.
let deliveries=0;
for(const d of [1.8,2.5,3,4,8,9]) for(const top of [1.8,2.43]) for(const eye of eyes) {
  const court={w:d,d},net={hw:d/2+.5,top,bottom:top-1};
  const player=new Vector3(0,0,d*.5);
  for(const sign of [-1,1]) {
    const target=inReachTarget(player,Math.min(1.31,Math.max(.74,eye*.66)),new Vector3(sign*d,.105,.1),court);
    assert.ok(Math.hypot(target.x,target.z-player.z)<.58);
    for(const type of ['float','slice','topspin','free','spike']) {
      const attack=type==='spike' || type==='free';
      const from=new Vector3(-sign*d*.32,type==='free'?1.1:type==='spike'?2.78:2.44,
        type==='spike'?-.55:type==='free'?-d*.55:-d-.35);
      const spin=new Vector3(type==='spike'?23:5,sign*4,0);
      const launch = attack ? {hit:solveOverNet(from,target,type==='spike'?.68:1.04,top,.09,spin).v,spin}
        : serveFlight(from,target,type,sign,.96,net);
      let nearest=Infinity;
      const flight=simulate(from,launch.hit,{net,spin:launch.spin,dt:1/480,
        cb:(t,p,v)=>{if(v.y<0) nearest=Math.min(nearest,p.distanceTo(target));}});
      const info=JSON.stringify({d,top,eye,sign,type,nearest,land:flight.pos.toArray()});
      assert.ok(nearest<.032 && flight.cross && flight.cross.pos.y>=top+.105,info);
      assert.ok(flight.landed && flight.pos.z>0 && courtCall(flight.pos,court).inside,info);
      deliveries++;
    }
  }
}
console.log(deliveries,'reachable Quick Match serves and returns passed');

const {missTip}=await import('../src/spikes.js');
const trainer=new SpikeLab(1.6);
trainer.duration=.51;
trainer.contact.set(.23,1.77,.82);
const hand={active:true,palmPrev:new Vector3(),palm:new Vector3(),vel:new Vector3(0,0,-3)};
function swing(dx,dy,ms) {
  trainer.attempt=null;
  hand.palmPrev.set(.23+dx,1.77+dy,1.04);
  hand.palm.copy(hand.palmPrev).setZ(.96);
  trainer.observe({input:{hands:[hand]},diff:{timeScale:.62},rallyTime:.52+ms*.00062},.02);
  return missTip(trainer.attempt);
}
assert.match(swing(0,0,-95),/Early/);
assert.match(swing(0,0,95),/Late/);
assert.match(swing(0,.28,15),/lower/);
assert.match(swing(0,-.28,15),/Lift/);
assert.match(swing(-.23,0,15),/right/);
assert.match(swing(.23,0,15),/left/);
hand.active=false;
assert.equal(swing(.21,0,0),missTip(null));
hand.active=true;
hand.selecting=true;
assert.equal(swing(.21,0,0),missTip(null));
console.log('Missed swing timing, height, side and tracking loss feedback passed');

const {isOverheadSet}=await import('../src/player.js');
const left={palm:new Vector3(-.06,1.64,1.12),vel:new Vector3()};
const right={palm:new Vector3(.23,1.77,1.04),vel:new Vector3()};
assert.equal(isOverheadSet(left,right,1.6),true);
for (const [lead,guide] of [[left,right],[right,left]]) {
  lead.vel.set(.3,0,-2.8);
  guide.vel.set(0,0,-.15);
  assert.equal(isOverheadSet(left,right,1.6),false,'A raised guide hand must not turn a spike into a set');
  guide.vel.set(.2,.8,-2.1);
  assert.equal(isOverheadSet(left,right,1.6),true,'Two hands pushing together still form a set');
}
right.palm.y=1.2;
assert.equal(isOverheadSet(left,right,1.6),false);
console.log('Overhead sets and both left and right spikes with a raised guide hand passed');
