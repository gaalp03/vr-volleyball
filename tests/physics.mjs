// Run with Node 24+. Resolve the same local build as the browser import map.
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'three') return { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href };
  return next(specifier, context);
} });
const { Vector3 } = await import('three');
const { BALL_R } = await import('../src/config.js');
const { predictLanding, solveOverNet, stepBall, positionAt, collideNet } = await import('../src/physics.js');

const start = new Vector3(0, 2.2, 3);
const v = new Vector3(0, 2, -10);
const straight = positionAt(start, v, 0.6);
assert.ok(positionAt(start, v, 0.6, 1/240, new Vector3(-20, 0, 0)).y < straight.y - 0.08);
assert.ok(positionAt(start, v, 0.6, 1/240, new Vector3(20, 0, 0)).y > straight.y + 0.08);
assert.ok(positionAt(start, v, 0.6, 1/240, new Vector3(0, 20, 0)).x < -0.08);
let maxError = 0;
for (const d of [1.8, 3, 8]) {
  for (const height of [1.8, 2.43]) {
    const net = { top: height, bottom: height - 1, hw: d/2 + 0.5 };
    for (const side of [-1, 1]) {
      for (const rpm of [-30, 0, 30]) {
        const from = new Vector3(0, 1.65, -side * d * 0.6);
        const target = new Vector3(d * 0.25, BALL_R, side * d * 0.7);
        const spin = new Vector3(rpm, 7, 0);
        const shot = solveOverNet(from, target, 1.1, height, 0.12, spin);
        const marker = predictLanding(from, shot.v, net, spin);
        assert.ok(marker.landed && marker.cross.pos.y >= height + BALL_R);
        assert.ok(marker.pos.distanceTo(target) < 0.025);
        const live = from.clone(), vel = shot.v.clone();
        for (let i=0; i<2000 && live.y > BALL_R; ++i) {
          stepBall(live, vel, 1/480, spin);
          collideNet(live, vel, net);
        }
        maxError = Math.max(maxError, Math.hypot(live.x-marker.pos.x, live.z-marker.pos.z));
        assert.equal(spin.x, rpm);
      }
    }
  }
}
assert.ok(maxError < 0.025);
console.log('Midpoint, spin and 36 net shots passed. Max marker error (m)', maxError);

const { RallyTape } = await import('../src/replay.js');
const tape = new RallyTape();
const sample = {
  ball: { pos: start.clone(), vel: v.clone() }, input: { head: start },
  ai: { pos: start }, lastToucher: 'player', rallyHits: 8, score: { player: 1, ai: 0 },
};
for (let i = 0; i < 5400; i++) {
  sample.ball.pos.x = i;
  tape.sample(sample, 1 / 90);
}
tape.finish(sample, 'YOUR POINT!');
assert.ok(tape.last.duration <= 24 && tape.last.duration >= 23.9);
assert.equal(tape.last.frames.at(-1).x, 5399);
const firstClip = tape.last;
const firstPosition = firstClip.frames[0].x;
tape.start();
sample.rallyHits = 1;
sample.ball.pos.x = 0;
for (let i = 0; i < 1000; i++) tape.sample(sample, 1 / 30);
tape.finish(sample, 'OUT!');
assert.notEqual(tape.last, firstClip);
assert.equal(tape.longest, firstClip);
assert.equal(firstClip.frames[0].x, firstPosition);
tape.reset();
assert.equal(tape.last, null);
assert.equal(tape.longest, null);
console.log('Replay duration, buffer reuse and highlights passed');

const { restrictStep } = await import('../src/player.js');
assert.equal(restrictStep(0.35, -0.02, 0.35, 9), 0);
assert.equal(restrictStep(0.1, 0.02, 0.35, 9), 0.02);
assert.equal(restrictStep(10, -0.02, 0.35, 9), -0.02);
assert.equal(restrictStep(10, 0.02, 0.35, 9), 0);
assert.ok(Math.abs(restrictStep(0.36, -0.2, 0.35, 9) + 0.01) < 1e-8);
console.log('Locomotion bounds passed');

const { FrameTiming } = await import('../src/timing.js');
const timing = new FrameTiming();
for (let i = 0; i <= 1800; i++) timing.tick(i * 1000 / 90, true);
assert.ok(Math.abs(timing.report().fps - 90) < 0.001);
timing.tick(20001, false);
timing.tick(99000, true);
timing.tick(99060, true);
assert.equal(timing.report().longest, 60);
assert.equal(timing.report().count, 1800);
assert.ok(Math.abs(timing.report().p95 - 1000 / 90) < 0.001);
timing.reset();
assert.equal(timing.report(), null);
console.log('Frame timing samples, pause and reset passed');
