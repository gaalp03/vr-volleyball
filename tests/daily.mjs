import assert from 'node:assert/strict';
import { dailyRecord, finishDaily, targetSequence } from '../src/drills.js';

let data = '{damaged';
Object.defineProperty(globalThis, 'localStorage', {
  value: { getItem: () => data, setItem: (key, value) => { data = value; } },
});
assert.equal(dailyRecord(1).completed, false);
assert.deepEqual(finishDaily(1, 120), { day: 1, best: 120, streak: 1, saved: true });
assert.equal(finishDaily(1, 80).best, 120);
assert.equal(finishDaily(1, 180).streak, 1);
assert.deepEqual(finishDaily(2, 60), { day: 2, best: 60, streak: 2, saved: true });
assert.equal(finishDaily(1, 500).saved, false);
assert.equal(dailyRecord(2).best, 60);
assert.equal(finishDaily(4, 20).streak, 1);
assert.deepEqual(targetSequence(1, 10), targetSequence(1, 10));
assert.notDeepEqual(targetSequence(1, 10), targetSequence(2, 10));
localStorage.setItem = () => { throw Error('Read-only test'); };
assert.equal(finishDaily(4, 30).saved, false);
console.log('Daily courses, streaks, rollover and storage recovery passed');
