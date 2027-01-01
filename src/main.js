// Belépési pont: renderer, jelenet, WebXR munkamenet, fő ciklus
import * as THREE from 'three';
import { World } from './world.js';
import { Ball } from './ball.js';
import { PlayerInput } from './player.js';
import { Opponent } from './opponent.js';
import { MenuPanel, Scoreboard, Toast } from './ui.js';
import { GameAudio } from './audio.js';
import { FX } from './fx.js';
import { Game } from './game.js';
import { loadSettings, saveSettings, resolveQuality } from './config.js';

const params = new URLSearchParams(location.search);
const settings0 = loadSettings();
let quality = resolveQuality(params.get('q') || settings0.quality);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(quality === 'high' ? 0.6 : 1);
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 900);
const rig = new THREE.Group();
camera.position.set(0, 1.65, 0);
rig.add(camera);
scene.add(rig);

const world = new World(scene, renderer, {
  quality,
  time: ['day', 'sunset', 'night'].includes(params.get('time')) ? params.get('time') : settings0.time,
  skySize: [128, 256, 512, 1024].includes(Number(params.get('sky'))) ? Number(params.get('sky')) : (quality === 'high' ? 512 : 256),
});
const ball = new Ball(scene, quality);
const input = new PlayerInput(renderer, scene, camera, rig);
const ai = new Opponent(scene);
const audio = new GameAudio(camera);
const fx = new FX(scene, quality);
const game = new Game({
  scene, world, ball, input, ai, audio, fx, renderer, camera, rig,
  menu: new MenuPanel(scene.background), scoreboard: new Scoreboard(), toast: new Toast(),
});
game.recenter(false);
if (navigator.webdriver) window.__game = game;

game.onGraphics = (s) => {
  const q = resolveQuality(s.quality);
  if (q !== quality) {
    quality = q;
    world.setQuality(q);
    fx.setQuality(q);
    ball.setQuality(q);
    renderer.xr.setFoveation(q === 'high' ? 0.6 : 1);
  }
  if (s.time !== world.timeMode) world.setTimeOfDay(s.time);
  fx.setNight(world.timeMode === 'night');
};
fx.setNight(world.timeMode === 'night');

// ------------------------------------------------------------------ felület
const overlay = document.getElementById('overlay');
const vrBtn = document.getElementById('vr-btn');
const status = document.getElementById('vr-status');
let session = null;

const courts = document.querySelectorAll('[data-court]');
game.onCourtMode = () => {
  for (const button of courts) {
    button.setAttribute('aria-pressed', String(game.settings.courtMode === button.dataset.court));
  }
};
game.onCourtMode();
for (const button of courts) {
  button.addEventListener('click', () => game.setCourtMode(button.dataset.court));
}

const lighting = document.querySelectorAll('[data-time]');
function showLighting() {
  for (const button of lighting) button.setAttribute('aria-pressed', String(button.dataset.time === world.timeMode));
}
for (const button of lighting) {
  button.addEventListener('click', () => {
    game.settings.time = button.dataset.time;
    saveSettings(game.settings);
    if (game.settings.time !== world.timeMode) world.setTimeOfDay(game.settings.time);
    fx.setNight(world.timeMode === 'night');
    showLighting();
  });
}

function refreshRecords() {
  showLighting();
  document.getElementById("tour-progress").textContent =
    `${game.tour.cleared}/5 rivals   ·   ${game.tour.stars}/15 stars`;
  for (const key of ['wins', 'challenge', 'training', 'keepup']) {
    document.getElementById(key).textContent = game.best[key];
  }
}

refreshRecords();
vrBtn.disabled = false;
const controls = document.querySelectorAll('[data-input]');
function selectControls(mode) {
  input.handsOnly = mode === 'hands';
  for (const button of controls) button.setAttribute('aria-pressed',String(button.dataset.input === mode));
  status.classList.add('ok');
  status.textContent = input.handsOnly
    ? 'Set controllers down and show your hands. Stay inside your boundary.'
    : 'Auto accepts hands or controllers. Check your boundary before playing.';
}
for (const button of controls) {
  button.addEventListener('click', () => selectControls(button.dataset.input));
}
selectControls('hands');

vrBtn.addEventListener('click', async () => {
  if (session) return;
  vrBtn.disabled = true;
  for (const button of controls) button.disabled = true;
  try {
    const s = await navigator.xr.requestSession('immersive-vr', {
      requiredFeatures: input.handsOnly ? ['hand-tracking'] : [],
      optionalFeatures: ['local-floor','bounded-floor',...(input.handsOnly ? [] : ['hand-tracking'])],
    });
    try {
      audio.init(scene);
      await onSessionStarted(s);
    } catch (error) {
      await s.end().catch(() => {});
      throw error;
    }
  } catch (err) {
    status.classList.remove('ok');
    status.textContent = input.handsOnly && ['NotSupportedError','NotAllowedError'].includes(err.name)
      ? 'Hand tracking unavailable. Enable it in headset settings and allow access in your browser, then try again.'
      : `Could not start VR: ${err.message || err}`;
  } finally {
    for (const button of controls) button.disabled = false;
    vrBtn.disabled = false;
  }
});

async function onSessionStarted(s) {
  let type = 'local-floor';
  try { await s.requestReferenceSpace('local-floor'); } catch { type = 'local'; }
  renderer.xr.setReferenceSpaceType(type);
  input.floorOffset = type === 'local' ? 1.6 : 0;
  s.addEventListener('end', onSessionEnded);
  await renderer.xr.setSession(s);
  session = s;
  overlay.classList.add('hidden');
  game.onXRStart(s);
}

function onSessionEnded() {
  session = null;
  refreshRecords();
  audio.setForeground(false);
  overlay.classList.remove('hidden');
  game.onXREnd();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.isPlaying()) game.pause();
  if (document.hidden) game.timing.tick(0, false);
  audio.setForeground(!document.hidden && game.xr);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ------------------------------------------------------------------ fő ciklus
let last = null;
renderer.setAnimationLoop((t) => {
  if (!renderer.xr.isPresenting || !game.xr) {
    last = null;
    return;
  }
  game.timing.tick(t, game.isPlaying() && !document.hidden);
  if (last === null) last = t;
  const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
  last = t;
  renderer.xr.updateCamera(camera);
  game.xrFrame();
  input.update(dt, game.settings, game.isPlaying(), game.mode === 'block' || game.mode === 'spike');
  game.checkTracking(dt);
  game.update(dt);
  fx.update(dt);
  renderer.render(scene, camera);
});
