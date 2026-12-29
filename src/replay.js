import * as THREE from 'three';

const BLUE = '#64edff', RED = '#ff7793', GOLD = '#ffd143';
const DURATION = 24;
const RATE = 30;
const CAPACITY = DURATION * RATE + 1;

// A fixed-size ring stores just the ball path and player locations, no video,
// microphone, controller poses or storage. Pauses don't advance its clock.
export class RallyTape {
  constructor() {
    this.buffer = Array.from({ length: CAPACITY }, () => ({}));
    this.reset();
  }

  reset() {
    this.last = this.longest = null;
    this.start();
  }

  start() {
    this.time = this.count = this.next = 0;
  }

  sample(game, dt, force = false) {
    this.time += dt;
    if (!force && this.time < this.next) return;
    this.next = this.time + 1 / RATE;
    const frame = this.buffer[this.count++ % CAPACITY];
    const pos = game.ball.pos;
    frame.t = this.time;
    frame.x = pos.x;
    frame.y = pos.y;
    frame.z = pos.z;
    frame.px = game.input.head.x;
    frame.pz = game.input.head.z;
    frame.ax = game.ai.pos.x;
    frame.az = game.ai.pos.y;
    frame.side = game.lastToucher;
    frame.hits = game.rallyHits;
    frame.speed = Math.round(game.ball.vel.length() * 3.6);
  }

  finish(game, title) {
    this.sample(game, 0, true);
    if (this.count < 2) return;
    const frames = [];
    for (let i = Math.max(0, this.count - CAPACITY); i < this.count; i++) {
      const frame = this.buffer[i % CAPACITY];
      if (frame.t >= this.time - DURATION) frames.push({ ...frame });
    }
    const duration = this.time - frames[0].t;
    if (duration < 0.05) return;
    const info = {
      frames, duration, title, touches: game.rallyHits, court: game.court,
      opponent: game.opponentName, score: `${game.score.player} : ${game.score.ai}`,
    };
    this.last = info;
    if (!this.longest || info.touches >= this.longest.touches) this.longest = info;
  }
}

// Only this small child texture changes during playback, leaving the full
// menu, button hit areas and headset camera stationary.
export class RallyReview {
  constructor(menu) {
    const canvas = document.createElement('canvas');
    canvas.width = 896;
    canvas.height = 396;
    this.ctx = canvas.getContext('2d');
    this.map = new THREE.CanvasTexture(canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.generateMipmaps = false;
    this.map.minFilter = THREE.LinearFilter;
    const unit = menu.width / menu.canvas.width;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(896 * unit, 396 * unit),
      new THREE.MeshBasicMaterial({ map: this.map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.mesh.position.set(0, (640 - 246 - 198) * unit, 0.001);
    this.mesh.renderOrder = menu.mesh.renderOrder + 1;
    this.mesh.visible = false;
    menu.mesh.add(this.mesh);
  }

  begin(clip, reduced) {
    this.clip = clip;
    const { frames, court: { w, d, netH } } = clip;
    // Keep the entire flight in frame, including landings beyond the lines.
    this.sx = 136 / Math.max(w / 2 + 0.2, ...frames.map(p => Math.abs(p.x)));
    this.sz = 126 / Math.max(d + 0.2, ...frames.map(p => Math.abs(p.z)));
    this.sy = 230 / Math.max(netH + 0.3, ...frames.map(p => p.y));
    this.speed = 0.5;
    this.elapsed = 0;
    this.playing = !reduced;
    this.draw();
  }

  update(dt) {
    if (!this.mesh.visible || !this.playing) return;
    this.elapsed += dt * this.speed;
    if (this.elapsed > this.clip.duration + 0.8 * this.speed) this.elapsed = 0;
    if (this.elapsed < this.lastDraw || this.elapsed - this.lastDraw >= this.speed / 24) this.draw();
  }

  draw() {
    const { frames, court, duration, opponent } = this.clip;
    const t = frames[0].t + Math.min(duration, this.elapsed);
    const g = this.ctx;
    this.lastDraw = this.elapsed;
    let end = 0;
    while (end + 1 < frames.length && frames[end + 1].t <= t) end++;
    const f = frames[end];
    g.fillStyle = '#09122c';
    g.fillRect(0, 0, 896, 396);
    const text = (label, x, y, color = '#d1def6') => {
      g.fillStyle = color;
      g.font = 'bold 26px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(label, x, y);
    };
    const dot = (x, y, radius, color) => {
      g.beginPath();
      g.arc(x, y, radius, 0, 2 * Math.PI);
      g.fillStyle = color;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = '#071129';
      g.stroke();
    };
    const { w, d, netH } = court;
    const { sx, sy, sz } = this;
    const topX = p => 166 + p.x * sx;
    const topY = p => 172 + p.z * sz;
    const sideX = p => 608 - p.z * sz * 2;
    const sideY = p => 295 - p.y * sy;
    g.fillStyle = '#233657';
    g.fillRect(166 - sx * w / 2, 172 - sz * d, w * sx, 2 * sz * d);
    g.strokeStyle = '#a8bed9';
    g.lineWidth = 2;
    g.strokeRect(166 - sx * w / 2, 172 - sz * d, w * sx, 2 * sz * d);
    g.fillStyle = '#c9e6ff';
    g.fillRect(166 - sx * w / 2, 170, w * sx, 4);
    g.fillRect(608 - sz * d * 2, 295, sz * d * 4, 3);
    g.fillRect(605, 295 - netH * sy, 6, netH * sy);
    g.fillRect(596, 295 - netH * sy, 24, 5);
    text(opponent.toUpperCase(), 166, 32, RED);
    text('YOU', 166, 335, BLUE);
    text('SIDE VIEW', 608, 32);
    const player = (x, z, color) => dot(
      166 + THREE.MathUtils.clamp(x * sx, -136, 136),
      172 + THREE.MathUtils.clamp(z * sz, -126, 126), 10, color);
    player(f.px, f.pz, BLUE);
    player(f.ax, f.az, RED);
    const path = (x, y) => {
      g.lineWidth = 4;
      for (let i = 1; i < frames.length; i++) {
        const a = frames[i-1], b = frames[i];
        g.strokeStyle = i > end ? '#536181' : a.side === 'ai' ? RED : BLUE;
        g.beginPath();
        g.moveTo(x(a), y(a));
        g.lineTo(x(b), y(b));
        g.stroke();
      }
      dot(x(f), y(f), 10, GOLD);
    };
    path(topX, topY);
    path(sideX, sideY);
    text(`${f.speed} km/h   •   ${f.hits} ${f.hits === 1 ? 'touch' : 'touches'}   •   ${(t - frames[0].t).toFixed(1)} s`, 608, 335, GOLD);
    g.fillStyle = '#2c3c63';
    g.fillRect(28, 365, 840, 7);
    g.fillStyle = GOLD;
    g.fillRect(28, 365, Math.min(1, this.elapsed / duration) * 840, 7);
    this.map.needsUpdate = true;
  }
}
