// Measure animation callback cadence, independent of simulation speed and
// the physics timestep clamp. No GPU readback, storage or network telemetry.
export class FrameTiming {
  constructor() {
    this.samples = new Float32Array(1800);
    this.reset();
  }

  reset() {
    this.last = null;
    this.count = 0;
  }

  tick(time, playing) {
    if (!playing) {
      this.last = null;
      return;
    }
    if (this.last !== null && time > this.last) {
      this.samples[this.count++ % this.samples.length] = time - this.last;
    }
    this.last = time;
  }

  // Sort a copy only when the player opens the report.
  report() {
    const times = this.samples.slice(0, Math.min(this.samples.length, this.count));
    if (!times.length) return null;
    times.sort();
    const ms = times.reduce((sum, dt) => sum + dt, 0);
    return {
      count: times.length,
      seconds: ms / 1000,
      fps: times.length * 1000 / ms,
      p95: times[Math.ceil(times.length * 0.95) - 1],
      longest: times[times.length - 1],
    };
  }
}
