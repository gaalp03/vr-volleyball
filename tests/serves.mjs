import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
registerHooks({resolve(specifier,context,next) {
  if (specifier==='three') return {shortCircuit:true,url:new URL('../vendor/three/three.module.js',import.meta.url).href};
  return next(specifier,context);
}});
const {Vector3} = await import('three');
const {ReceiveLab,SERVES,Tactics,gradePass,serveFlight,sameCourt} = await import('../src/serves.js');
const {simulate,courtCall} = await import('../src/physics.js');
const {MatchReport} = await import('../src/report.js');
let count = 0, worst = 0;
for (const [w,d] of [[1.8,1.8],[2.5,2.5],[3.5,3],[4.5,4],[8,8],[9,9]]) {
  for (const netH of [1.8,2,2.24,2.43]) {
    const court = {w,d,netH};
    const net = {top:netH,bottom:netH-1,hw:w/2+.5};
    for (const kind of ['mix',...Object.keys(SERVES)]) {
      const session = new ReceiveLab(kind);
      while (!session.done) {
        const {origin,type,direction,target,duration} = session.delivery(court);
        const from = new Vector3(origin.x-.13,2.296,origin.y+.31);
        const {hit,spin} = serveFlight(from,target,type,direction,duration,net);
        const land = simulate(from,hit,{net,spin,dt:1/480});
        assert.ok(land.landed && land.cross && land.cross.pos.y>netH+.105 && Math.abs(land.cross.pos.x)<w/2);
        worst = Math.max(worst,target.distanceTo(land.pos));
        assert.ok(target.distanceTo(land.pos)<.025,`${w}×${d} ${netH} ${type} error ${worst}`);
        session.add(50);
        count++;
      }
      session.add(50);
      assert.equal(session.score,500);
      assert.equal(session.bestStreak,10);
      assert.equal(session.clean,10);
      assert.equal(session.contacts,10);
    }
    assert.ok(sameCourt({...court},court));
    assert.ok(!sameCourt({...court,netH:1.75},court));
  }
}
console.log(count,'legal drill serves. Max landing error',worst.toFixed(4),'m');
const focus = new ReceiveLab();
while (!focus.done) focus.add(focus.current==='slice' ? 10 : 50);
assert.equal(focus.focus,'slice');
focus.history.fill(10);
assert.equal(focus.focus,null);
const head = new Vector3(0,1.64,1.5);
const court = {w:3.5,d:3};
const grade = (y,x=0,z=0) => gradePass({pos:new Vector3(0,1.1,1.2),vel:new Vector3(x,y,z),spin:new Vector3()},
  head,court,{top:2,bottom:1,hw:2}).points;
assert.equal(grade(5),50);
assert.equal(grade(-1),10);
assert.equal(grade(4,5),30);
assert.equal(grade(8,0,-6),30);
const t = new Tactics('power','hard');
const easy = new Tactics('short','easy');
for (const a of [t,easy]) {
  a.readShot(1.5,3.5); a.readShot(1.5,3.5);
  assert.equal(a.cover(3.5),0);
  a.readShot(1.5,3.5);
}
assert.equal(easy.cover(3.5),0);
assert.ok(t.cover(3.5)>.5 && t.cover(3.5)<.95);
for(let i=0;i<6;i++)t.readShot(-1.5,3.5);
assert.ok(t.cover(3.5)<0);
assert.deepEqual([0,1,2].map(()=>t.nextServe(head,court,()=>.1).type),['topspin','topspin','slice']);
const report = new MatchReport();
report.contact('arm',17);
report.contact('set',20);
report.contact('hand',38);
assert.equal(report.average,25);
assert.equal(report.peak,38);
assert.equal(report.hits,3);
for (let i=0;i<24;i++) report.finish(i%2 ? 'ai' : 'player', 'player', i+1);
assert.deepEqual(report.player,{won:12,played:24});
assert.equal(report.longest,24);
assert.equal(report.points.length,16);
console.log('Pass grading, defensive coverage, serve variety and match report passed');

const {describeCall} = await import('../src/endgames.js');
const full = {w:8,d:8};
for (const sign of [-1,1]) {
  const x = sign*4, z = sign*8;
  assert.equal(courtCall({x,z},full).inside,true);
  assert.equal(courtCall({x:x*1.00001,z},full).inside,false);
  assert.equal(courtCall({x,z:z*1.00001},full).inside,false);
  assert.equal(describeCall(courtCall({x:0,z},full)),'ON THE LINE  •  End line');
  assert.equal(describeCall(courtCall({x:x+sign*.03,z:z+sign*.04},full)),'OUT by 5 cm  •  Corner');
}
assert.equal(describeCall(courtCall({x:-3.94,z:5},full)),'IN by 6 cm  •  Left sideline');
assert.equal(describeCall(courtCall({x:4.001,z:-5},full)),'OUT by <1 cm  •  Right sideline');
console.log('Line, sideline, sub-centimeter and corner calls passed');
