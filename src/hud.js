import * as THREE from 'three';

const pointer = new THREE.Vector3();
const ready = document.getElementById('crosshair');
const hud = document.getElementById('hud');
const arrow = document.getElementById('direction');
const score = document.getElementById('score');
const caption = document.getElementById('caption');
const playState = document.getElementById('play-state');
const hint = document.getElementById('hint');
const radar = document.getElementById('radar');
const g = radar.getContext('2d');
const text = (element, value) => {
  if (element.textContent !== value) element.textContent = value;
};

// Orthographic court view. The camera always starts on the bottom half.
function map(game) {
  const { w, d } = game.court;
  const scale = Math.min(164 / w, 147 / d);
  const x = w * scale / 2, z = d * scale;
  g.clearRect(0, 0, 200, 340);
  g.save();
  g.translate(100, 170);
  g.fillStyle = '#50cfff22';
  g.fillRect(-x, 0, 2 * x, z);
  g.lineWidth = 3;
  g.strokeStyle = '#c9deffb0';
  g.strokeRect(-x, -z, 2 * x, 2 * z);
  g.fillStyle = '#e5eeff';
  g.fillRect(-x - 6, -2, x * 2 + 12, 4);
  const dot = (px, pz, radius, color) => {
    g.beginPath();
    g.arc(Math.max(-90, Math.min(90, px * scale)), Math.max(-156, Math.min(156, pz * scale)), radius, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    g.strokeStyle = '#09132b';
    g.stroke();
  };
  if (game.target.visible) {
    const target = game.target.position;
    dot(target.x, target.z, game.targetR * scale, '#ff4464');
    dot(target.x, target.z, Math.max(3, game.targetR * scale * 0.35), '#ffe382');
  }
  if (game.ai.root.visible) dot(game.ai.pos.x, game.ai.pos.y, 10, '#ff7077');
  const { head, fwd } = game.input;
  dot(head.x, head.z, 11, '#54faff');
  dot(head.x + 14 * fwd.x / scale, head.z + 14 * fwd.z / scale, 5, '#54faff');
  if (game.ball.mesh.visible) dot(game.ball.pos.x, game.ball.pos.z, 7, '#ffcf32');
  g.restore();
}

let nextMap = 0;
export function updateHud(game) {
  const active = !game.xr && game.desktop.enabled && game.isPlaying();
  if (hud.hidden === active) hud.hidden = !active;
  ready.classList.toggle('hidden', !active || !game.desktop.aiming);
  if (!active) return;

  const state = game.scoreboard.state;
  if (!state) return;
  const match = state.kind === 'match';
  text(caption, match ? (state.situation || game.endgame?.title || game.rival?.event || 'Quick Match') + '  /  ' + state.target + ' pts' : state.title);
  text(score, match ? `You  ${state.p} : ${state.a}  ${game.opponentName}` : state.big);
  const serving = state.server==='player' ? 'Your serve' : game.opponentName + ' to serve';
  const rally = `${game.rallyHits} touches` + (game.lastSpeed ? `   /   ${game.lastSpeed} km/h` : '');
  text(playState, match ? (game.phase==='rally' ? rally : game.phase==='serve' ? serving :
    `Sets  ${state.ps} – ${state.as}`) : state.small || '');
  const toss = game.phase === 'serve' && game.serveStage === 'toss';
  const airborne = game.phase === 'rally' || toss;
  const canHit = airborne && game.desktopReach(1.45);
  ready.classList.toggle('ready', canHit);
  const help = !game.desktop.aiming ? 'Click the court to capture your mouse' :
    game.mode === 'coach' ? state.hint :
    toss ? 'Aim • Click to serve' :
    game.phase === 'rally' ? (game.mode === 'keepup' ? 'Space to pass • F to set' :
      'Space  Pass     F  Set     Click  Strike') :
    game.phase === 'point' ? (state.small || state.hint || 'Next point') : state.hint;
  const copy = help || '';
  if (hint.dataset.copy !== copy) {
    hint.dataset.copy = copy;
    hint.replaceChildren();
    for (const word of copy.split(/(Left click|Right click|Click|Space|WASD|Esc|Mouse|\b[EF]\b)/g)) {
      if (/^(Left click|Right click|Click|Space|WASD|Esc|Mouse|[EF])$/.test(word)) {
        const key = document.createElement('kbd');
        key.textContent = word;
        hint.append(key);
      } else if (word) hint.append(word);
    }
  }
  radar.hidden = !game.settings.radar;
  if (!radar.hidden && game.time >= nextMap) {
    nextMap = game.time + 1 / 30;
    map(game);
  }

  // Never attach a screen-space indicator to the headset camera.
  arrow.hidden = true;
  if (!airborne) return;
  pointer.copy(game.ball.pos).applyMatrix4(game.camera.matrixWorldInverse);
  const behind = pointer.z >= 0;
  if (!behind) pointer.applyMatrix4(game.camera.projectionMatrix);
  if (!behind && Math.abs(pointer.x) < 1 && Math.abs(pointer.y) < 1) return;
  if (behind && Math.abs(pointer.x) < 0.001) pointer.x = 0.01;
  const angle = Math.atan2(-pointer.y, pointer.x);
  arrow.style.transform = `translate(-50%, -50%) rotate(${angle}rad) translateX(min(30vh, 30vw))`;
  arrow.hidden = false;
}
