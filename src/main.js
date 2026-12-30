// Belépési pont: renderer, jelenet, WebXR munkamenet, utófeldolgozás (asztali bloom), fő ciklus
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { World } from './world.js';
import { Ball } from './ball.js';
import { PlayerInput, DesktopControls } from './player.js';
import { Opponent } from './opponent.js';
import { MenuPanel, Scoreboard, Toast } from './ui.js';
import { GameAudio } from './audio.js';
import { FX } from './fx.js';
import { updateHud } from './hud.js';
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
rig.add(camera);
scene.add(rig);

const world = new World(scene, renderer, {
  quality,
  time: ['day', 'sunset', 'night'].includes(params.get('time')) ? params.get('time') : settings0.time,
  skySize: [128, 256, 512, 1024].includes(Number(params.get('sky'))) ? Number(params.get('sky')) : (quality === 'high' ? 512 : 256),
});
const ball = new Ball(scene, quality);
const input = new PlayerInput(renderer, scene, camera, rig);
const desktop = new DesktopControls(renderer.domElement, rig, camera);
const ai = new Opponent(scene);
const audio = new GameAudio(camera);
const fx = new FX(scene, quality);
const game = new Game({
  scene, world, ball, input, desktop, ai, audio, fx, renderer, camera, rig,
  menu: new MenuPanel(), scoreboard: new Scoreboard(), toast: new Toast(),
});
game.recenter(false);
window.__game = game; // hibakereséshez

// ------------------------------------------------------------------ asztali bloom (VR-ban közvetlen renderelés)
let composer = null;
function buildComposer() {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.45, 0.55, 1.8);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);
}
function useBloom() { return quality === 'high' && params.get('bloom') !== '0'; }


game.onGraphics = (s) => {
  const q = resolveQuality(s.quality);
  if (q !== quality) {
    quality = q;
    world.setQuality(q);
    fx.setQuality(q);
    ball.setQuality(q);
    renderer.xr.setFoveation(q === 'high' ? 0.6 : 1);
    if (!game.xr && useBloom() && !composer) buildComposer();
  }
  if (s.time !== world.timeMode) world.setTimeOfDay(s.time);
  fx.setNight(world.timeMode === 'night');
};
fx.setNight(world.timeMode === 'night');

// ------------------------------------------------------------------ felület
const overlay = document.getElementById('overlay');
const vrBtn = document.getElementById('vr-btn');
const deskBtn = document.getElementById('desk-btn');
const status = document.getElementById('vr-status');
const corner = document.getElementById('corner');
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
    `Beach Tour   •   ${game.tour.cleared}/5 rivals   •   ${game.tour.stars}/15 stars`;
  for (const key of ['wins', 'challenge', 'training', 'keepup']) {
    document.getElementById(key).textContent = game.best[key];
  }
}

async function checkVR() {
  let supported = false;
  try { supported = await navigator.xr?.isSessionSupported('immersive-vr'); }
  catch { /* The browser may block XR access. */ }
  vrBtn.disabled = !supported;
  status.classList.toggle('ok', !!supported);
  status.textContent = supported
    ? 'VR ready. Clear your play area and check your boundary.'
    : window.isSecureContext ? 'For VR, open this page in your headset browser.'
      : 'Open this page over HTTPS to play in VR.';
}
deskBtn.disabled = false;
refreshRecords();
checkVR();

vrBtn.addEventListener('click', async () => {
  if (session) return;
  vrBtn.disabled = deskBtn.disabled = true;
  try {
    const s = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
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
    status.textContent = `Could not start VR: ${err.message || err}`;
  } finally {
    vrBtn.disabled = deskBtn.disabled = false;
  }
});

deskBtn.addEventListener('click', () => {
  if (useBloom() && !composer) buildComposer();
  audio.init(scene);
  overlay.classList.add('hidden');
  corner.classList.remove('hidden');
  desktop.enabled = true;
  desktop.pitch = 0;
  desktop.yaw = 0;
  game.recenter(false);
  desktop.update(0);
  input.update(0.016, false, game.settings);
  game.showMain();
});

corner.addEventListener('click', () => {
  desktop.enabled = false;
  updateHud(game);
  desktop.unlock();
  game.showMain();
  refreshRecords();
  audio.setForeground(false);
  overlay.classList.remove('hidden');
  corner.classList.add('hidden');
});

async function onSessionStarted(s) {
  let type = 'local-floor';
  try { await s.requestReferenceSpace('local-floor'); } catch { type = 'local'; }
  renderer.xr.setReferenceSpaceType(type);
  input.floorOffset = type === 'local' ? 1.6 : 0;
  s.addEventListener('end', onSessionEnded);
  await renderer.xr.setSession(s);
  session = s;
  desktop.enabled = false;
  updateHud(game);
  desktop.unlock();
  overlay.classList.add('hidden');
  corner.classList.add('hidden');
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
  audio.setForeground(!document.hidden && (game.xr || desktop.enabled));
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  if (!game.xr && game.menu.visible) {
    if (game.menu.page.id==='main') game.menu.show(game.menu.page);
    game.placeMenu();
  }
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (composer) composer.setSize(window.innerWidth, window.innerHeight);
});

// ------------------------------------------------------------------ fő ciklus
let last = null;
renderer.setAnimationLoop((t) => {
  if ((!renderer.xr.isPresenting && !desktop.enabled) || (renderer.xr.isPresenting && !game.xr)) {
    last = null;
    return;
  }
  game.timing.tick(t, game.isPlaying() && !document.hidden);
  if (last === null) last = t;
  const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
  last = t;
  const xr = renderer.xr.isPresenting;
  if (xr) {
    renderer.xr.updateCamera(camera);
    game.xrFrame(dt);
  } else {
    desktop.update(dt);
  }
  input.update(dt, xr, game.settings, game.isPlaying());
  if (xr) game.checkTracking(dt);
  game.update(dt);
  if (!xr) updateHud(game);
  fx.update(dt);
  if (!xr && composer && useBloom()) composer.render(dt);
  else renderer.render(scene, camera);
});
