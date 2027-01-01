// Játéklogika: menük, meccs szabályok, edzés, dekázás, fizika futtatás, ütközés a kezekkel
import * as THREE from 'three';
import { RallyTape, RallyReview } from './replay.js';
import { ENDGAMES, ShotChart, matchSituation, describeCall } from './endgames.js';
import { FrameTiming } from './timing.js';
import { HandPractice } from './gestures.js';
import { ReceiveLab, SERVES, captureServe, gradePass, sameCourt } from './serves.js';
import { BlockLab, BLOCK_COUNT, makeBlockGuide, blockReady, blockContact, deflectBlock } from './blocks.js';
import { SpikeLab, SpikeGuide, SPIKE_COUNT, SPIKE_COURT, SPIKE_START, laneName } from './spikes.js';
import { MatchReport } from './report.js';
import { Coach } from './coach.js';
import { ServeParty, targetSequence, utcDay, dailyRecord, finishDaily, drillState } from './drills.js';
import { Tour, TOUR, KITS, matchStats, starCount } from './tour.js';
import {
  BALL_R, COURT_MODES, FULL_COURT, COURT_PRESETS, NET_HEIGHTS, DIFFICULTIES, POINT_TARGETS, SET_COUNTS, QUALITY, TIMES,
  loadSettings, saveSettings, loadBest, saveBest, cycle, resolveQuality,
} from './config.js';
import {
  stepBall, collideNet, courtCall, predictLanding, solveShot, solveOverNet, flightTimeForApex, closestOnSegment, closestFinger, FINGER_R, heightAtNet,
} from './physics.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const _palm = new THREE.Vector3();
const _elbow = new THREE.Vector3();
const _start = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _vh = new THREE.Vector3();
const _ray = new THREE.Raycaster();
const _mat = new THREE.Matrix4();
const _col = new THREE.Color();
const _n = new THREE.Vector3();

export class Game {
  constructor(ctx) {
    Object.assign(this, ctx);
    this.settings = loadSettings();
    this.best = loadBest();
    this.tape = new RallyTape();
    this.timing = new FrameTiming();
    this.coach = new Coach(this);
    this.tour = new Tour();
    this.stage = null;
    this.ball.equip(KITS[this.tour.kit]);
    this.mode = 'menu';
    this.phase = 'menu';
    this.time = 0;
    this.xr = false;
    this.xrSession = null;
    this.playArea = null;
    this.touchCooldown = 0;
    this.touches = { player: 0, ai: 0 };
    this.lastToucher = null;
    this.servePending = null;
    this.score = { player: 0, ai: 0 };
    this.sets = { player: 0, ai: 0 };
    this.server = 'player';
    this.cheer = false;
    this.menuStack = [];
    this.pokeCooldown = 0;

    this.scene.add(this.menu.mesh, this.scoreboard.mesh, this.toast.mesh);
    this.buildTrainingProps();
    if (this.fx) this.fx.audio = this.audio;
    this.applyCourt();
    this.audio.enabled = this.settings.sound;
    this.applyComfort();

    // bemenet események
    this.input.on('selectstart', (h) => this.onSelect(h));
    this.input.on('selectend', h => this.finishPinch(h));
    this.input.on('selectcancel', h => { if (this.pinchToss===h) this.cancelPinch(); });
    this.input.on('squeezestart', (h) => this.onSqueeze(h, true));
    this.input.on('squeezeend', (h) => this.onSqueeze(h, false));
    this.input.on('menu', () => this.togglePause());
    this.input.on('recenter', () => this.recenter(true));

    this.showMain();
  }

  get rival() { return TOUR[this.stage]; }
  get opponent() {
    if (this.mode==='spike') return TOUR[1];
    if (this.mode==='block') return TOUR[3];
    return this.mode==='receive' ? this.receive.replay?.rival : this.endgame?.opponent ?? this.rival;
  }
  get difficulty() {
    if (this.mode==='spike') return 'easy';
    if (this.mode==='block') return this.block.guided ? 'easy' : 'hard';
    if (this.mode==='receive') return this.receive.difficulty;
    if (this.mode === 'coach') return 'easy';
    if (this.mode === 'challenge' && this.series === 'daily') return 'normal';
    return this.opponent?.difficulty ?? this.settings.difficulty;
  }
  get closeReturns() {
    return this.settings.returns==='auto' ? this.input.handsOnly : this.settings.returns==='reach';
  }
  get targetPoints() { return this.endgame ? 11 : this.rival?.points ?? this.settings.points; }
  get opponentName() { return this.opponent?.name || 'CPU'; }
  get diff() { return DIFFICULTIES[this.difficulty]; }

  isPlaying() { return ['serve', 'rally', 'point'].includes(this.phase); }

  // ---------------------------------------------------------------- pálya
  courtDims() {
    if (this.mode==='spike') return {...SPIKE_COURT,netH:this.spike.top};
    if (this.mode==='block') return {w:3.5,d:3,netH:this.block.top};
    const s = this.settings;
    if (s.courtMode === 'full') return { ...FULL_COURT, netH: NET_HEIGHTS[s.net].h };
    let { w, d } = COURT_PRESETS[s.court];
    if (s.court === 'auto') {
      if (this.playArea) { w = this.playArea.w; d = this.playArea.d; }
      else { w = COURT_PRESETS.medium.w; d = COURT_PRESETS.medium.d; }
    }
    return { w, d, netH: NET_HEIGHTS[s.net].h };
  }

  applyCourt() {
    this.fx?.footprints.clear();
    const c = this.courtDims();
    // Preserve the player’s offset relative to the center when resizing.
    if (this.court && this.xr && Math.abs(this.court.d - c.d) > 1e-3) this.rig.position.z += (c.d - this.court.d) * 0.5;
    this.court = c;
    this.input.court = c;
    this.world.setVenue(this.rival?.venue);
    this.net = this.world.buildCourt(c.w, c.d, c.netH);
    this.world.netMotion.reset();
    this.ai.diffKey = this.difficulty;
    this.ai.setup(c, this.diff, this.opponent);
    // eredményjelző a túloldalon, a távolsághoz méretezve
    const sc = clamp((c.d * 1.5 + 0.9) / 4.2, 0.85, 3.2);
    // Clear the top tape from the starting position even on a full court.
    const eye = this.mode==='spike' ? this.spike.eye : this.mode==='block' ? this.block.top : 1.58;
    const skyline = eye + (c.netH + 0.04 - eye) * (c.d * 1.5 + 0.9) / (c.d * 0.5);
    const distance = c.d * 1.5 + 0.9;
    this.scoreboard.place(-distance * 0.5, skyline + 0.56 * sc, -c.d - 0.9, sc * 0.79);
    this.scoreboard.mesh.rotation.y = Math.atan(0.5);
    this.toast.mesh.position.set(0, 1.65 + 0.22 * (c.d * 0.5 + 0.45), -0.45);
    this.toast.size = clamp((c.d * 0.5 + 0.45) * 0.44, 0.6, 1.5);
    if (this.mode==='block') {
      this.toast.mesh.position.set(0,eye+.20,-.68);
      this.toast.size = .7;
    }
    if (this.mode==='spike') {
      // Leave the striking hand and the contact ring unobstructed.
      this.scoreboard.place(-this.spike.sign*2.15,eye+.65,-c.d-.9,sc*.73);
      this.scoreboard.mesh.rotation.y=this.spike.sign*Math.atan(.34);
      this.toast.mesh.position.set(0,eye+.07,-.65);
      this.toast.size = .93;
    }
    // labdagép
    this.machine.position.set(0, 0, -c.d + 0.15);
  }

  setCourtMode(mode) {
    if (!Object.hasOwn(COURT_MODES, mode) || this.phase !== 'menu') return;
    this.settings.courtMode = mode;
    saveSettings(this.settings);
    this.applyCourt();
    this.recenter();
    this.onCourtMode?.();
    this.showMain();
  }

  playerSpot() {
    const z = this.mode==='spike' ? SPIKE_START : this.mode==='block' ? .83 : this.court.d*.5;
    return new THREE.Vector3(0,0,z);
  }

  playerPos() {
    const h = this.input.head;
    return new THREE.Vector3(h.x, 0, h.z);
  }

  recenter(announce = false) {
    if (this.xr) {
      this.pendingRecenter = false;
      this.cancelPinch();
      this.input.recenter(this.playerSpot());
      if (this.isPlaying() || this.phase==='paused') this.contactIgnore = Math.max(.07,this.contactIgnore || 0);
    } else {
      const s = this.playerSpot();
      this.rig.position.set(s.x, 0, s.z);
      this.rig.rotation.set(0, 0, 0);
      this.camera.rotation.set(0, 0, 0);
    }
    this.input.updateHead();
    if (this.menu.visible) this.placeMenu();
    if ((this.phase==='serve' || (this.phase==='paused' && this.pausedPhase==='serve')) &&
        this.serveStage==='float') {
      this.floatPoint(this.ball.pos);
      this.ball.resetTrail();
    }
    if (announce) {
      this.toast.show('RECENTERED', 'Facing the net on your side', '#7fe3ff', 1.6);
      this.audio.play('click');
    }
  }

  // ---------------------------------------------------------------- kellékek
  buildTrainingProps() {
    const m = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.7, 0.6), new THREE.MeshStandardMaterial({ color: 0x2d3e50, roughness: 0.5 }));
    body.position.y = 0.55;
    m.add(body);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.6, 16), new THREE.MeshStandardMaterial({ color: 0xf2b134, roughness: 0.4 }));
    barrel.rotation.x = Math.PI / 2 - 0.5;
    barrel.position.set(0, 1.0, 0.18);
    m.add(barrel);
    for (const s of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 16), new THREE.MeshStandardMaterial({ color: 0x111111 }));
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(s * 0.33, 0.17, 0);
      m.add(wheel);
    }
    m.visible = false;
    this.scene.add(m);
    this.machine = m;

    const tgt = new THREE.Group();
    const decal = document.createElement('canvas');
    decal.width = decal.height = 512;
    const ctx = decal.getContext('2d');
    ctx.translate(256, 256);
    // Radii match the scoring thresholds exactly.
    for (const [radius, color] of [[1, '#fff'], [0.95, '#e90644'], [0.81, '#50132bc0'],
      [0.35, '#fff'], [0.295, '#ffc51c'], [0.09, '#3e1530']]) {
      ctx.beginPath();
      ctx.arc(0, 0, radius * 256, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(-6, 148, 12, 103);
      ctx.rotate(Math.PI / 2);
    }
    const map = new THREE.CanvasTexture(decal);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({
      map, transparent: true, depthWrite: false, toneMapped: false,
    }));
    face.rotation.x = -Math.PI / 2;
    face.renderOrder = 1;
    tgt.add(face);
    tgt.visible = false;
    this.scene.add(tgt);
    this.target = tgt;
  }

  /** Konfetti (az effekt rendszeren át). */
  burstConfetti(at, count = 260) {
    if (this.fx) this.fx.confetti(at, count);
  }

  // ---------------------------------------------------------------- menük
  placeMenu() {
    const h = this.input.head;
    const f = this.input.fwd;
    const m = this.menu.mesh;
    const dist = 1.15;
    m.position.set(h.x + f.x * dist, clamp(h.y - 0.1, 1.0, 1.9), h.z + f.z * dist);
    m.lookAt(h.x, m.position.y, h.z);
    m.updateWorldMatrix(true,false);
  }

  openPage(page, push = false) {
    this.pinchToss = null;
    if (push && this.menu.page) this.menuStack.push(this.menu.page.id);
    if (this.review) this.review.mesh.visible = page.id === 'review';
    this.menu.show(page);
    this.scoreboard.mesh.visible = false;
    this.toast.mesh.visible = false;
    this.placeMenu();
    this.input.setLaser(true);
  }

  closeMenu() {
    this.menu.hide();
    this.scoreboard.mesh.visible = true;
    this.input.setLaser(false);
  }

  showMain() {
    this.fx?.footprints.clear();
    const leavingNet = this.mode==='block' || this.mode==='spike';
    if (this.spikeGuide) this.spikeGuide.visible=false;
    if (this.blockGuide) this.blockGuide.visible=false;
    if (this.rival || this.endgame || this.mode==='receive' || leavingNet) {
      this.mode = 'menu';
      this.endgame = null;
      this.stage = null;
      this.applyCourt();
      if (leavingNet) this.recenter();
    }
    this.mode = 'menu';
    this.phase = 'menu';
    this.toast.mesh.visible = false;
    this.menuStack = [];
    this.ai.setVisible(true);
    this.machine.visible = false;
    this.target.visible = false;
    this.ball.setVisible(true);
    this.ball.marker.visible = false;
    this.ai.goHome();
    this.ai.serveState = null;
    this.ai.serveClock = -1;
    this.ai.jump = 0;
    this.warmupX = Math.min(7.5,this.court.d*.66);
    this.ai.pos.x = this.ai.target.x = this.warmupX;
    this.ball.pos.set(this.warmupX,1.65,this.ai.pos.y+.38);
    this.ball.vel.set(0,0,0);
    this.ball.resetTrail();
    const tip = this.input.handsOnly
      ? 'Point and pinch to select. Hold both pinches to pause.\nStay inside your boundary.'
      : this.settings.courtMode === 'full'
        ? 'Full court • Use a controller stick to move.\nStay inside your boundary.'
        : 'Clear your play area and face the net.\nStay inside your boundary.';
    const index = Math.min(this.tour.cleared, TOUR.length-1);
    const next = TOUR[index];
    const saved = this.tour.saves[index];
    this.openPage({
      id: 'main',
      meta: {
        scene: TIMES[this.world.timeMode].label,
        score: `${this.best.wins} match wins   •   ${this.tour.stars} / 15 stars`,
        tour: saved ? `vs ${next.name}    ${saved.player} – ${saved.ai}`
          : this.tour.cleared===TOUR.length ? 'Champion  •  All rivals beaten' : `Stage ${index+1} of 5   •   vs ${next.name}`,
        cta: saved ? 'Continue tour' : this.tour.cleared ? 'View tour' : 'Start tour',
        colors: KITS[this.tour.kit].colors,
      },
      title: 'VR VOLLEYBALL',
      subtitle: tip,
      items: [
        { label: 'Beach Tour', note: `${this.tour.stars} / ${TOUR.length * 3} stars`, primary: true, action: () => this.showTour() },
        { label: 'Quick Match', note: `${this.diff.label}  •  ${this.closeReturns ? 'In reach' : this.settings.points+' pts'}`, action: () => this.startMatch() },
        { label: 'Daily Targets', note: `${dailyRecord().best} / 500`, action: () => this.showDaily() },
        { label: 'Serve Party', note: '2–4 players', action: () => this.showParty() },
        { label: 'Practice', note: 'Drills & endgames', action: () => this.showPractice() },
        { label: 'Court', value: COURT_MODES[this.settings.courtMode].label,
          action: () => this.setCourtMode(this.settings.courtMode === 'full' ? 'small' : 'full') },
        { label: 'Ball Locker', note: KITS[this.tour.kit].label, action: () => this.showLocker() },
        { label: 'Settings', action: () => this.showSettings() },
        { label: 'How to Play', action: () => this.showHelp() },
        { label: 'Recenter', action: () => this.recenter(true) },
      ],
      footer: `Serve ${this.best.challenge} · Training ${this.best.training} · Keep-ups ${this.best.keepup} · Wins ${this.best.wins}`,
    });
  }

  showPractice() {
    this.openPage({
      id: 'practice', title: 'Practice',
      subtitle: 'Train a skill or play out a close match',
      items: [
        { label: 'Guided Warm-up', primary: true, action: () => this.coach.show() },
        { label: 'Hand Tracking', action: () => this.showHandPractice() },
        { label: 'Serve Lab', action: () => this.showReceive() },
        { label: 'Spike Lab', action: () => this.showSpikeLab() },
        { label: 'Block Lab', action: () => this.showBlockLab() },
        { label: 'Pressure Play', action: () => this.showPressure() },
        { label: 'Serve Challenge', action: () => this.startChallenge() },
        { label: 'Target Training', action: () => this.startTraining() },
        { label: 'Keep It Up', action: () => this.startKeepup() },
        { label: 'Back', action: () => this.showMain() },
      ],
      footer: 'Spike Lab • Attack nine sets without jumping',
    });
  }

  showHandPractice(fromHelp=false) {
    this.openPage({
      id:'hands', title:'Hand Tracking',
      subtitle:'Keep your hands in view. Pinch away from buttons.\nHold each volleyball pose for a moment.',
      practice:new HandPractice(this.input),
      items:[
        {label:'Guided Warm-up',primary:true,action:()=>this.coach.show()},
        {label:'Try Again',action:()=>this.showHandPractice(fromHelp)},
        {label:'Back',action:()=>fromHelp ? this.showHelp() : this.showPractice()},
      ],
      footer:'Hold both pinches to pause. Keep holding to recenter.',
    });
  }

  showSpikeLab(side=this.settings.serveSide==='Left' ? 'Left' : 'Right') {
    this.openPage({
      id:'spike', title:'Spike Lab', drillBest:this.best.spike,
      subtitle:'Stay in place. Let your partner set the ball.\nStrike with one hand as the ball enters the ring.',
      items:[
        {label:'Start Session',primary:true,action:()=>this.startSpike(side)},
        {label:'Hitting side',value:side,action:()=>this.showSpikeLab(side==='Right' ? 'Left' : 'Right')},
        {label:'Back',action:()=>this.showPractice()},
      ],
      footer:'Aim for the turquoise circle. Keep both feet on the sand.',
    });
  }

  startSpike(side) {
    this.stage=this.endgame=null;
    this.spike=new SpikeLab(this.input.head.y,side);
    this.beginMode('spike');
    this.ai.setVisible(true);
    this.machine.visible=false;
    if (!this.spikeGuide) {
      this.spikeGuide=new SpikeGuide();
      this.scene.add(this.spikeGuide);
    }
    this.spike.prepare(this);
  }

  finishSpike() {
    this.phase='over';
    this.spikeGuide.visible=false;
    const lab=this.spike;
    lab.record=lab.score>this.best.spike;
    if (lab.record) {
      this.best.spike=lab.score;
      saveBest(this.best);
    }
    this.reviewSpike(SPIKE_COUNT-1);
  }

  reviewSpike(index) {
    const lab=this.spike, result=lab.records[index];
    this.openPage({
      id:'spikeResult',title:lab.record ? 'New personal best' : 'Spike Lab',
      subtitle:`${lab.score} / ${SPIKE_COUNT*50} points   •   ${lab.hits} targets   •   ${lab.inBounds} in bounds`,
      spike:{lab,index},
      items:[
        {label:'Review strike',value:`${index+1} of ${SPIKE_COUNT}   •   ${laneName(result.lane)}`,
          action:(dir=1)=>this.reviewSpike((index+SPIKE_COUNT+dir)%SPIKE_COUNT)},
        {label:'Play Again',primary:true,action:()=>this.restartMode()},
        {label:'Main Menu',action:()=>this.showMain()},
      ],
      footer:result.tip,
    });
  }

  showBlockLab(guided=true) {
    const best = guided ? this.best.blockGuided : this.best.block;
    this.openPage({
      id:'block', title:'Block Lab', drillBest:best,
      subtitle:'Face the net. Stay in place without jumping.\nThe practice net starts at eye height.',
      items:[
        {label:'Start Session',primary:true,action:()=>this.startBlock(guided)},
        {label:'Training',value:guided ? 'Guided' : 'Match pace',action:()=>this.showBlockLab(!guided)},
        {label:'Back',action:()=>this.showPractice()},
      ],
      footer:guided ? 'Raise both hands over the cyan marks. Keep them close.' :
        'Faster play without guides. Read the hitting shoulder.',
    });
  }

  startBlock(guided=true) {
    this.stage = this.endgame = null;
    this.block = new BlockLab(this.input.head.y,guided);
    this.beginMode('block');
    this.ai.setVisible(true);
    this.machine.visible = false;
    if (!this.blockGuide) {
      this.blockGuide = makeBlockGuide();
      this.scene.add(this.blockGuide);
    }
    this.block.prepare(this);
    this.toast.show('BLOCK LAB','Stay in place • No jumping','#baffff',1.25);
  }

  finishBlock() {
    this.phase = 'over';
    const lab = this.block;
    const key = lab.guided ? 'blockGuided' : 'block';
    const record = lab.score>this.best[key];
    if (record) {
      this.best[key] = lab.score;
      saveBest(this.best);
    }
    this.openPage({
      id:'blockResult', title:record ? 'New personal best' : 'Block Lab',
      subtitle:`${lab.guided ? 'Guided' : 'Match pace'}   •   ${lab.score} / ${BLOCK_COUNT*50} points`,
      stats:[[lab.touches,'Touches'],[lab.stops,'Stuff blocks'],[lab.bestRun,'Best run'],[BLOCK_COUNT-lab.touches,'Missed']],
      history:lab.history,
      items:[
        {label:'Play Again',primary:true,action:()=>this.restartMode()},
        {label:lab.guided ? 'Try Match Pace' : 'Try Guided',action:()=>this.startBlock(!lab.guided)},
        {label:'Main Menu',action:()=>this.showMain()},
      ],
      footer:lab.stops>=5 ? 'Strong hands at the net. Keep reading the shoulder.' :
        lab.touches<4 ? 'Start raising your hands when the attacker jumps.' :
        'Close the gap and keep both hands facing the court.',
    });
  }

  get defending() {
    if (this.mode==='block') return this.phase==='serve' || (this.phase==='rally' && !this.block.touched);
    return this.mode==='match' && this.phase==='rally' && this.hadAiTouch &&
      this.lastToucher==='ai' && this.ball.vel.z>0;
  }

  tryBlock(alpha) {
    const input = this.input;
    const hit = blockContact(input,this.ball,this.net.top,alpha);
    if (!hit) return false;
    const impulse = deflectBlock(this.ball,hit,this.diff.timeScale);
    if (!impulse) return false;
    this.touchCooldown = .20;
    this.contactIgnore = .12;
    this.touchFx(impulse,hit.first,hit.normal,'block');
    if (hit.other) {
      input.pulse(hit.other,clamp(impulse/12,.25,1),impulse>8 ? 90 : 50);
      if (!this.settings.reduced) input.flash(hit.other,clamp(impulse/9,.35,1.2));
    }
    this.onPlayerTouch({kind:'block',hand:hit.first});
    return true;
  }

  showReceive(type='mix') {
    const choices = {mix:'Mixed serves', float:'Float', slice:'Slice', topspin:'Topspin'};
    const hints = {mix:'Watch the toss and read each flight.',float:'Low spin. Wait for the ball to drop.',
      slice:'Watch the sideways curve.',topspin:'Stay low for the faster drop.'};
    const repeat = sameCourt(this.lastServe, this.court);
    this.openPage({
      id:'receive', title:'Serve Lab', drillBest:this.best.receive,
      subtitle:`Receive 10 balls. Control your first touch.\n${hints[type]}`,
      items:[
        {label:'Start Session',primary:true,action:()=>this.startReceive(type)},
        {label:'Serve type',value:choices[type],action:dir=>this.showReceive(cycle(Object.keys(choices),type,dir))},
        ...(repeat ? [{label:`Repeat last serve  ·  ${SERVES[this.lastServe.type].name}`,action:()=>this.startReceive(null,this.lastServe)}] : []),
        {label:'Back',action:()=>this.showPractice()},
      ],
      footer:'Join your forearms. Lift toward the space in front of you.',
    });
  }

  startReceive(type='mix', replay=null) {
    if (replay && !sameCourt(replay,this.courtDims())) return this.showReceive();
    this.stage = this.endgame = null;
    this.receive = new ReceiveLab(type,replay);
    this.beginMode('receive');
    this.ai.setVisible(true);
    this.machine.visible = false;
    this.server = 'ai';
    this.toast.show(replay ? 'SERVE REPEAT' : 'SERVE LAB',
      replay ? 'Five attempts at the same delivery' : 'Lift the first touch and keep it close','#d2efff',1.8);
    this.setupServe();
  }

  receiveResult(result) {
    if (this.phase!=='rally') return;
    this.receive.add(result.points);
    this.phase = 'point';
    this.pointTimer = 1.8;
    this.ball.showMarker(null);
    const title = {0:'MISSED',10:'TOUCH  +10',30:'LIFT  +30',50:'CONTROL  +50'};
    this.toast.show(title[result.points],result.tip,result.points===50 ? '#81ffd0' : '#ffe2a5',1.65);
    if (result.points===50) this.audio.play('cheer',null,.32);
  }

  finishReceive() {
    this.phase = 'over';
    const lab = this.receive;
    const record = !lab.replay && lab.score>this.best.receive;
    if (record) {
      this.best.receive = lab.score;
      saveBest(this.best);
    }
    const focus = lab.focus;
    const note = lab.replay ? 'Same serve • Five attempts' : lab.type==='mix' ? 'Mixed serves' : SERVES[lab.type].name;
    this.openPage({
      id:'receiveResult',title:record ? 'New personal best' : 'Session complete',
      subtitle:`${note}   •   ${lab.score} / ${lab.count*50} points`,
      stats:[[lab.contacts,'Touches'],[lab.clean,'Controlled'],[lab.bestStreak,'Best run'],[lab.count-lab.contacts,'Missed']],
      history:lab.history,
      items:[
        {label:'Play Again',primary:true,action:()=>this.restartMode()},
        ...(focus ? [{label:`Train ${SERVES[focus].name}`,action:()=>this.startReceive(focus)}] : []),
        {label:'Serve Lab',action:()=>this.showReceive(lab.type)},
        {label:'Main Menu',action:()=>this.showMain()},
      ],
      footer:focus ? `Your lowest average was against ${SERVES[focus].name.toLowerCase()} serves.` :
        lab.clean>=lab.count*.7 ? 'Strong control. Try a different serve type.' : 'Lift above head height and keep the ball close.',
    });
  }

  showPressure() {
    this.showMain();
    this.openPage({
      id: 'pressure', title: 'Pressure Play',
      subtitle: 'One set to 11. Win by two.\nTour progress stays separate.',
      items: [
        ...ENDGAMES.flatMap((game,i) => [
          { label: game.title, value: `${game.player} – ${game.ai}`,
            complete: !!(this.best.pressure & (1<<i)),
            action: () => this.startMatch(null,null,game) },
          { label: `${game.opponent.name}  •  ${DIFFICULTIES[game.opponent.difficulty].label}  •  ${game.server==='player' ? 'You serve' : 'You receive'}`, disabled:true },
        ]),
        { label: 'Back', action: () => this.showPractice() },
      ],
      footer: 'Win a scenario to earn its star',
    });
  }

  showDaily() {
    const record = dailyRecord();
    const date = new Date(record.day * 86400000).toISOString().slice(0, 10);
    this.openPage({
      id: 'daily', title: 'Daily Targets',
      subtitle: `${date}   •   10 serves   •   Normal\nNew targets every day at 00:00 UTC`,
      items: [
        { label: record.completed ? 'Try Again' : 'Start Daily', primary: true, action: () => this.startChallenge('daily') },
        { label: 'Court +10 • Ring +30 • Center +50', disabled: true },
        { label: 'Main Menu', action: () => this.showMain() },
      ],
      footer: `Best today: ${record.best} / 500   •   Daily streak: ${record.streak}`,
    });
  }

  showParty() {
    this.openPage({
      id: 'party', title: 'Serve Party',
      subtitle: 'One device. Five identical targets each.\nBullseyes break a tie.',
      items: [
        ...[2, 3, 4].map(n => ({ label: `${n} Players`, action: () => {
          this.party = new ServeParty(n);
          this.startChallenge('party');
        } })),
        { label: 'Main Menu', action: () => this.showMain() },
      ],
      footer: 'Take turns • Keep the play area clear',
    });
  }

  showStandings() {
    const party = this.party;
    const items = party.standings.map(({player, score, bullseyes}) => ({
      label: `P${player}    •    ${score} pts    •    ${bullseyes} bullseyes`, disabled: true,
    }));
    items.push({
      label: party.done ? 'Rematch' : `Start Player ${party.player}`, primary: true,
      action: () => {
        if (party.done) this.party = new ServeParty(party.players);
        this.startChallenge('party');
      },
    }, { label: 'Main Menu', action: () => this.showMain() });
    this.openPage({
      id: 'standings', title: party.title,
      subtitle: party.done ? 'Final standings' : 'Pass the headset. Check your boundary.\nFace the net before starting.',
      items,
      footer: 'Score first • Bullseyes break a tie',
    });
  }

  showTour() {
    this.showMain();
    const tour = this.tour;
    this.openPage({
      id: 'tour', title: 'Beach Tour',
      subtitle: `${tour.cleared} / ${TOUR.length} rivals beaten    •    ${tour.stars} / ${TOUR.length * 3} stars`,
      items: [
        ...TOUR.map((rival, index) => {
          const saved = tour.saves[index];
          return {
            label: rival.name, accent: rival.accent, event: rival.event,
            stars: starCount(tour.medals[index]), disabled: index > tour.cleared,
            detail: saved ? `${saved.player} : ${saved.ai}` : `${rival.points} pts`,
            action: () => this.showRival(index),
          };
        }),
        { label: 'Ball Locker', action: () => this.showLocker(true) },
        { label: 'Main Menu', action: () => this.showMain() },
      ],
      footer: tour.persistent ? 'Win to unlock the next rival and a new ball' : 'Storage unavailable • Progress lasts this session',
    });
  }

  showRival(index) {
    if (!TOUR[index] || index > this.tour.cleared) return;
    const r = TOUR[index];
    const saved = this.tour.saves[index];
    const objectives = ['Win the match', 'Score an ace and win', 'Win by at least 3 points'];
    this.openPage({
      id: 'rival', title: `VS ${r.name.toUpperCase()}`,
      subtitle: `${r.event}  •  ${DIFFICULTIES[r.difficulty].label}  •  ${r.points} pts, win by 2\n${r.tactic}`,
      items: [
        { label: saved ? `Continue   ${saved.player} : ${saved.ai}` : 'Start Match', primary: true,
          action: () => this.startMatch(index, saved) },
        ...objectives.map((label, i) => ({ label, disabled: true, earned: !!(this.tour.medals[index] & (1 << i)) })),
        { label: 'Back', action: () => this.showTour() },
      ],
      footer: `${r.venue}   •   Win the ${KITS[index + 1].label} ball`,
    });
  }

  showLocker(fromTour = false) {
    this.openPage({
      id: 'locker', title: 'Ball Locker',
      subtitle: 'Choose a ball for every game mode',
      items: [
        ...KITS.map((kit, i) => ({
          label: kit.label, colors: kit.colors, disabled: i > this.tour.cleared,
          detail: i === this.tour.kit ? 'Equipped' : i > this.tour.cleared ? `Beat ${TOUR[i - 1].name}` : 'Equip',
          action: () => {
            this.tour.equip(i);
            this.ball.equip(kit);
            this.showLocker(fromTour);
          },
        })),
        { label: 'Back', action: () => fromTour ? this.showTour() : this.showMain() },
      ],
      footer: this.tour.persistent ? 'Earn new designs in Beach Tour' : 'Storage unavailable • Session only',
    });
  }

  applyComfort() {
    const s = this.settings;
    this.input.haptics = s.haptics;
    this.ball.reduced = this.toast.reduced = s.reduced;
    this.ball.arcade = s.arcade;
    this.fx?.setReduced(s.reduced);
    if (s.reduced) this.world.netMotion.reset();
    if (!s.marker) this.ball.showMarker(null);
  }

  showSettings(comfort = false) {
    const s = this.settings;
    const paused = this.phase === 'paused';
    const choose = (label, key, values, format = String) => ({
      label, value: format(s[key]),
      action: (direction) => {
        s[key] = cycle(values, s[key], direction);
        saveSettings(s);
        if (key === 'quality' || key === 'time') {
          this.onGraphics?.(s);
          this.timing.reset();
        }
        if (key === 'court' || key === 'net' || key === 'difficulty') {
          this.applyCourt();
          if (key === 'court') this.recenter();
        }
        if (key === 'sound') this.audio.setEnabled(s.sound);
        this.applyComfort();
        this.showSettings(comfort);
      },
    });
    const toggle = (label, key) => choose(label, key, [false, true], on => on ? 'On' : 'Off');
    const preset = (label, key, list) => choose(label, key, Object.keys(list), id => list[id].label);
    const rules = [
      preset('Difficulty', 'difficulty', DIFFICULTIES),
      choose('Quick Match returns','returns',['auto','reach','court'],id=>({
        auto:this.input.handsOnly ? 'Auto · In reach' : 'Auto · Open court',
        reach:'In reach',court:'Open court',
      })[id]),
      ...(s.courtMode === 'full' ? [] : [
        choose('Room size', 'court', Object.keys(COURT_PRESETS), id => {
          if (id !== 'auto') return COURT_PRESETS[id].label;
          const c = this.courtDims();
          return this.playArea ? `Auto ${c.w.toFixed(1)}×${c.d.toFixed(1)} m` : 'Auto (medium)';
        }),
      ]),
      preset('Net height', 'net', NET_HEIGHTS),
      choose('Points per set', 'points', POINT_TARGETS),
      choose('Sets', 'sets', SET_COUNTS, n => n === 1 ? 'Single set' : 'Best of 3'),
    ];
    const controls = [
      toggle('Landing marker', 'marker'),
      choose('Visual style', 'arcade', [false,true], v=>v?'Arcade':'Sport'),
      toggle('Reduced effects', 'reduced'),
      choose('Serve side', 'serveSide', ['Left', 'Center', 'Right']),
      ...(!this.input.handsOnly ? [
        choose('Vibration', 'haptics', [0, 0.4, 1], n => n === 0 ? 'Off' : n === 1 ? 'Full' : 'Light'),
        s.courtMode === 'full' ? { label: 'Stick movement', disabled: true, value: 'Full court' }
          : toggle('Stick movement', 'locomotion'),
        choose('Stick speed', 'stickSpeed', [0.5, 0.75, 1], n => `${100 * n}%`),
      ] : []),
    ];
    const general = [
      ...(!paused ? rules : []),
      toggle('Sound', 'sound'),
      choose('Graphics', 'quality', Object.keys(QUALITY), id => id === 'auto'
        ? `Auto · ${QUALITY[resolveQuality(id)].label}` : QUALITY[id].label),
      preset('Time of day', 'time', TIMES),
      { label: 'Comfort & Controls', action: () => this.showSettings(true) },
    ];
    this.openPage({
      id: comfort ? 'comfort' : 'settings',
      title: comfort ? 'Comfort & Controls' : 'Settings',
      subtitle: paused && !comfort ? 'Change rules and court size between games'
        : 'Select the left or right side to change a setting',
      items: [
        ...(comfort ? controls : general),
        { label: 'Back', primary: true, action: () => {
          if (comfort) this.showSettings();
          else if (paused) this.showPause();
          else this.showMain();
        } },
      ],
      footer: comfort ? 'Reduced effects turns off flashes, trails and fireworks' : '',
    });
  }

  showHelp() {
    this.openPage({
      id: 'help',
      title: 'How to Play',
      subtitle: 'Move under the ball. Keep your hands together\nat waist height to pass or overhead to set.\nSwing one hand forward to spike.',
      items: [
        { label: 'Guided Warm-up', primary: true, action: () => this.coach.show() },
        { label: 'Hand Tracking', action: () => this.showHandPractice(true) },
        { label: this.input.handsOnly ? 'Pinch near the ball, lift and release' : 'Hold grip, then release to toss', disabled: true },
        { label: this.input.handsOnly ? 'Pinch briefly for an automatic toss' : 'Toss with a trigger pull or one pinch', disabled: true, action: () => {} },
        { label: 'Raise both hands at the net to block', disabled: true },
        { label: 'Return the ball in three touches', disabled: true, action: () => {} },
        { label: this.input.handsOnly ? 'Pinch both to pause, hold to recenter' : 'Pause with A/X or hold both pinches', disabled: true, action: () => {} },
        { label: 'Back', action: () => this.showMain() },
      ],
    });
  }

  reviewOption() {
    if (this.mode !== 'match') return [];
    const items = [];
    if (this.tape.last) items.push({ label: 'Rally Review', action: () => {
      const previous = this.menu.page;
      this.review ||= new RallyReview(this.menu);
      this.openReview(previous, 'last');
    } });
    if (this.chart?.dots.length) items.push({
      label: 'Shot Chart', action: () => this.showChart(this.menu.page),
    });
    if (this.report?.points.length) items.push({
      label: 'Match Report', action: () => this.showReport(this.menu.page),
    });
    return items;
  }

  showReport(previous) {
    const notes = this.report;
    const replay = this.matchServe;
    const repeat = previous.id==='result' && sameCourt(replay,this.court);
    this.openPage({
      id:'report', title:'Match Report', report:notes,
      subtitle:`You  ${this.score.player} – ${this.score.ai}  ${this.opponentName}   •   Current session`,
      items:[
        ...(repeat ? [{label:`Practice last serve  ·  ${SERVES[replay.type].name}`,
          primary:true,action:()=>this.startReceive(null,replay)}] : []),
        {label:'Back',action:()=>this.openPage(previous)},
      ],
      footer:notes.advice,
    });
  }

  showChart(previous) {
    const chart = this.chart;
    const latest = chart.visible.at(-1);
    const filters = {all:'Both sides',player:'You',ai:this.opponentName};
    this.openPage({
      id:'chart',title:'Shot Chart',chart,
      subtitle:'Your half is on the left  •  Hollow marks are out',
      items:[
        {label:'Last touch',value:filters[chart.filter],action:dir=>{
          chart.filter = cycle(Object.keys(filters),chart.filter,dir);
          this.showChart(previous);
        }},
        ...(latest ? [{label:'Line Review',action:()=>this.showLineReview(previous)}] : []),
        {label:'Back',action:()=>this.openPage(previous)},
      ],
      footer:latest ? 'Latest   •   '+describeCall(latest) : 'No landings for this filter',
    });
  }

  showLineReview(previous, index) {
    const dots = this.chart.visible;
    if (!dots.length) return this.showChart(previous);
    const i = index ?? dots.length-1;
    const dot = dots[i];
    const by = dot.hitter==='player' ? 'You' : this.opponentName;
    this.openPage({
      id:'lineReview',title:'Line Review',
      subtitle:'The dot marks where the ball touched the sand.',
      detail:{...this.chart.detail(dot),by},
      items:[
        {label:'Landing',value:`${i+1} of ${dots.length}`,disabled:dots.length===1,
          action:dir=>this.showLineReview(previous,(i+dir+dots.length)%dots.length)},
        {label:'Back',action:()=>this.showChart(previous)},
      ],
      footer:'The blue strip is in bounds. The ring shows the ball.',
    });
  }

  openReview(previous, key) {
    const r = this.review;
    const clip = this.tape[key];
    r.begin(clip, this.settings.reduced);
    const refresh = () => this.openPage({
      id: 'review', title: 'Rally Review',
      subtitle: `${key === 'last' ? 'Last point' : 'Most touches'}   •   ${clip.score}   •   ${clip.title}`,
      items: [
        { label: r.playing ? 'Pause Replay' : 'Play Replay', primary: true,
          action: () => { r.playing = !r.playing; refresh(); } },
        { label: 'Speed', value: `${r.speed}×`, action: d => {
          r.speed = cycle([0.25, 0.5, 1], r.speed, d);
          refresh();
        } },
        ...(this.tape.last !== this.tape.longest ? [{
          label: key === 'last' ? 'Most Touches' : 'Last Point',
          action: () => this.openReview(previous, key === 'last' ? 'longest' : 'last'),
        }] : []),
        { label: 'Back', action: () => this.openPage(previous) },
      ],
      footer: 'Blue • Your shot     Red • Opponent     Gold • Ball',
    });
    refresh();
  }

  showTiming() {
    const data = this.timing.report();
    const rate = this.xrSession?.frameRate;
    const profile = QUALITY[this.world.quality].label;
    this.openPage({
      id: 'timing', title: 'Frame Timing',
      subtitle: `WebXR${rate ? ' • ' + rate + ' Hz' : ''}   •   ${profile}   •   ${TIMES[this.world.timeMode].label}`,
      stats: data ? [
        [data.fps.toFixed(1), 'Average FPS'], [data.p95.toFixed(1), 'P95 (ms)'],
        [data.longest.toFixed(1), 'Peak (ms)'], [data.seconds.toFixed(1), 'Seconds'],
      ] : undefined,
      items: [
        { label: data ? `${data.count} frame intervals sampled` : 'Resume play to collect frames', disabled: true },
        { label: 'Reset Samples', action: () => { this.timing.reset(); this.showTiming(); } },
        { label: 'Back', primary: true, action: () => this.showPause() },
      ],
      footer: 'Only active play counts • Results stay on this device',
    });
  }

  showPause() {
    this.openPage({
      id: 'pause',
      title: this.input.handsOnly && this.trackingLost>.6 ? 'Hands out of view' : 'Paused',
      subtitle: this.mode === 'match' ? `You ${this.score.player} : ${this.score.ai} ${this.opponentName}` :
        this.mode==='block' ? 'Block Lab  •  Keep both hands in view' : '',
      items: [
        { label: 'Resume', primary: true, action: () => this.resume() },
        { label: 'Recenter', action: () => { this.recenter(true); this.resume(); } },
        ...this.reviewOption(),
        { label: 'Frame Timing', action: () => this.showTiming() },
        { label: 'Restart', action: () => this.restartMode() },
        { label: 'Settings', action: () => this.showSettings() },
        { label: 'Main Menu', action: () => this.showMain() },
      ],
      footer: this.input.handsOnly ? 'Hold both pinches for 1.6 s to recenter without resuming.' : '',
    });
  }

  togglePause() {
    if (this.menu.visible && !['main','pause'].includes(this.menu.page?.id)) {
      const back = this.menu.items.find(i=>i.label==='Back');
      if (back) return back.action();
      if (this.phase==='menu') return this.showMain();
    }
    if (this.phase === 'paused') this.resume();
    else if (this.isPlaying()) this.pause();
  }

  pause() {
    if (!this.isPlaying()) return;
    this.cancelPinch();
    this.pausedPhase = this.phase;
    this.phase = 'paused';
    this.showPause();
  }

  resume() {
    if (this.phase !== 'paused') return;
    this.phase = this.pausedPhase;
    this.closeMenu();
  }

  restartMode() {
    if (this.mode === 'challenge') this.startChallenge(this.series);
    else if (this.mode === 'spike') this.startSpike(this.spike.side);
    else if (this.mode === 'block') this.startBlock(this.block.guided);
    else if (this.mode === 'receive') this.startReceive(this.receive.type,this.receive.replay);
    else if (this.mode === 'coach') this.coach.start();
    else if (this.mode === 'training') this.startTraining();
    else if (this.mode === 'keepup') this.startKeepup();
    else this.startMatch(this.stage, null, this.endgame);
  }

  // ---------------------------------------------------------------- módok indítása
  beginMode(mode) {
    if (this.spikeGuide) this.spikeGuide.visible=false;
    this.mode = mode;
    this.tape.reset();
    this.timing.reset();
    this.applyCourt();
    if (this.xr) this.recenter();
    this.touchCooldown = this.contactIgnore = this.ignoreTimer = this.stuckTime = 0;
    this.matchOver = null;
    this.setBreak = false;
    this.rallyTime = 0;
    this.target.visible = false;
    this.ball.showMarker(null);
    this.closeMenu();
    this.audio.play('whistle', null, 0.5);
    this.touches = { player: 0, ai: 0 };
    this.lastToucher = null;
    this.servePending = null;
    this.ball.setVisible(true);
    this.ball.spin.set(0, 0, 0);
  }

  startMatch(index = null, saved = null, endgame = null) {
    if (index !== null && (!TOUR[index] || index > this.tour.cleared)) return;
    this.stage = index;
    this.endgame = endgame;
    this.chart = new ShotChart();
    this.report = new MatchReport();
    this.matchServe = null;
    this.beginMode('match');
    if (!this.rival && !this.endgame && this.closeReturns) {
      this.ai.receiveHeight=clamp(this.input.head.y*.66,.74,1.31);
    }
    this.ai.setVisible(true);
    this.machine.visible = false;
    const initial = endgame ?? saved;
    this.score = { player: initial?.player || 0, ai: initial?.ai || 0 };
    this.stats = matchStats(saved?.stats);
    this.sets = { player: 0, ai: 0 };
    this.server = initial?.server || 'player';
    this.unlocked = false;
    if (this.rival && !saved) this.tour.record(index, this.score, this.server, this.stats, null);
    this.toast.show(endgame?.title.toUpperCase() ?? (this.rival ? `VS ${this.opponentName.toUpperCase()}` : 'MATCH ON'),
      `${this.targetPoints} pts · ${this.diff.label}`, '#ffd25a', 2);
    this.setupServe();
  }

  showMatchResult(won) {
    const { peak, bestStreak, longest, aces } = this.stats;
    const final = this.stage === TOUR.length - 1;
    const score = `You ${this.score.player} : ${this.score.ai} ${this.opponentName}`;
    const note = this.endgame ? this.endgame.title : this.rival
      ? (this.unlocked ? `${KITS[this.stage + 1].label} ball unlocked` : `${starCount(this.tour.medals[this.stage])} / 3 stars earned`)
      : `Sets  ${this.sets.player} : ${this.sets.ai}`;
    const items = [];
    if (this.rival && won && !final) {
      items.push({ label: `Next • ${TOUR[this.stage + 1].name}`, action: () => {
        const next = this.stage + 1;
        this.showMain();
        this.showRival(next);
      } });
    }
    if (this.endgame) items.push({label:'Pressure Play',action:()=>this.showPressure()});
    if (this.rival) items.push({ label: 'Beach Tour', action: () => this.showTour() });
    items.push({ label: 'Play Again', action: () => this.restartMode() },
      ...this.reviewOption(),
      { label: 'Main Menu', action: () => this.showMain() });
    items[0].primary = true;
    this.openPage({
      id: 'result',
      title: won ? (final ? 'CUP CHAMPION' : 'YOU WIN!') : `${this.opponentName} wins`,
      subtitle: `${score}   •   ${note}`,
      stats: [[peak + ' km/h', 'Fastest hit'], [aces, 'Aces'], [longest, 'Rally touches'], [bestStreak, 'Point streak']],
      items,
      footer: this.rival && !this.tour.persistent ? 'Storage unavailable • Session only' : '',
    });
  }

  startChallenge(series = 'classic') {
    this.series = series;
    this.beginMode('challenge');
    this.ai.setVisible(false);
    this.machine.visible = false;
    this.server = 'player';
    this.day = utcDay();
    this.dailyBest = dailyRecord(this.day).best;
    const party = series === 'party';
    const course = party ? this.party.course : series === 'daily' ? targetSequence(this.day, 10) : null;
    this.train = drillState(party ? 5 : 10, course);
    this.nextAfterPoint();
    this.toast.show(party ? `PLAYER ${this.party.player}` : series === 'daily' ? 'DAILY TARGETS' : '10 SERVES', 'Court +10   •   Ring +30   •   Center +50', '#ffd25a', 3);
  }

  get isDrill() {
    return this.mode === 'training' || this.mode === 'challenge';
  }

  startTraining() {
    this.beginMode('training');
    this.ai.setVisible(false);
    this.machine.visible = true;
    this.train = drillState(20);
    this.phase = 'point';
    this.pointTimer = 1.5;
    this.ball.setVisible(false);
    this.ball.vel.set(0, 0, 0);
    this.toast.show('TRAINING', 'Return the ball into the red circle', '#ff8fb0', 2.2);
  }

  startKeepup() {
    this.beginMode('keepup');
    this.ai.setVisible(false);
    this.machine.visible = false;
    this.target.visible = false;
    this.keep = { count: 0 };
    this.spawnKeepupBall();

  }

  spawnKeepupBall() {
    const p = this.playerPos();
    this.ball.pos.set(p.x + this.input.fwd.x * 0.35, this.input.head.y + 0.9, p.z + this.input.fwd.z * 0.35);
    this.ball.vel.set(0, 0.5, 0);
    this.ball.resetTrail();
    this.phase = 'rally';
    this.keep.count = 0;
  }

  // ---------------------------------------------------------------- adogatás
  setupServe() {
    this.heldBy = this.pinchToss = null;
    this.tape.start();
    this.rallyHits = 0;
    this.servedThisRally = this.server;
    this.lastSpeed = 0;
    this.phase = 'serve';
    this.touches = { player: 0, ai: 0 };
    this.lastToucher = null;
    this.servePending = null;
    this.rallyTime = 0;
    this.ball.vel.set(0, 0, 0);
    this.ball.spin.set(0, 0, 0);
    this.ball.marker.visible = false;
    this.hadAiTouch = false;
    this.lastBlock = false;
    if (this.server === 'player') {
      this.serveStage = 'float';
      this.ai.goHome();
      this.floatPoint(this.ball.pos);
      this.ball.resetTrail();
    } else {
      this.serveStage = 'ai';
      this.ai.startServe(this.ball.pos,this.mode==='receive' ? this.receive.delivery(this.court) : null);
      this.ball.resetTrail();
    }
  }

  floatPoint(out) {
    const h = this.input.head;
    const f = this.input.fwd;
    const offset = { Left: -0.16, Right: 0.16, Center: 0 }[this.settings.serveSide];
    return out.set(h.x + f.x * 0.45, Math.max(0.9, h.y - 0.3), h.z + f.z * 0.45)
      .addScaledVector(this.input.right, offset);
  }

  onSelect(h) {
    if (h.isHand && !h.active) return;
    if (h.isHand && this.input.hands.some(other=>other!==h && other.isHand && other.selecting)) {
      this.cancelPinch();
      return;
    }
    if (this.menu.visible) {
      if (h.isHand && (h.poking || this.pokeCooldown>0)) return;
      const hit = this.menuHit(h);
      if (hit && hit.index >= 0 && !this.menu.items[hit.index].disabled) {
        this.input.pulse(h, .24, 21);
        this.activateItem(hit.index, hit.uv);
      }
      return;
    }
    if (this.phase !== 'serve' || this.serveStage !== 'float') return;
    if (!h.isHand) return this.autoToss();
    // A quick pinch anywhere is an assisted toss. Holding a pinch near
    // the ball lets the player lift it and supply the release velocity.
    this.pinchToss = h;
  }

  cancelPinch() {
    this.pinchToss = null;
    if (this.phase==='serve' && this.serveStage==='held' && this.heldBy?.isHand) {
      this.heldBy = null;
      this.serveStage = 'float';
      this.floatPoint(this.ball.pos);
      this.ball.vel.set(0,0,0);
      this.ball.resetTrail();
    }
  }

  finishPinch(h) {
    if (this.pinchToss!==h) return;
    if (!h.active || !h.isHand || this.phase!=='serve') return this.cancelPinch();
    this.pinchToss = null;
    if (this.serveStage==='held' && this.heldBy===h) this.onSqueeze(h,false);
    else if (this.serveStage==='float') this.autoToss();
  }

  autoToss() {
    this.floatPoint(this.ball.pos);
    this.ball.vel.set(0, 4.3, 0).addScaledVector(this.input.fwd, 0.15);
    this.ball.spin.set(0, 0, 0);
    this.serveStage = 'toss';
    this.contactIgnore = 0.09;
    this.toast.mesh.visible = false;
    this.audio.play('whoosh', this.ball.pos, 0.5);
  }

  onSqueeze(h, down) {
    if (this.phase !== 'serve' || !h.active) return;
    if (down && this.serveStage === 'float' && h.palm.distanceTo(this.ball.pos) < 0.35) {
      this.serveStage = 'held';
      this.heldBy = h;
      this.input.pulse(h, 0.3, 40);
    } else if (!down && this.serveStage === 'held' && this.heldBy === h) {
      this.ball.pos.copy(h.palm);
      this.ball.pos.y += .12;
      const v = h.vel.clone().divideScalar(this.diff.timeScale);
      if (v.length() > 9) v.setLength(9);
      if (v.y < 1.2) v.y = Math.max(v.y, 2.8); // ha csak elengedi, akkor is kicsit feldobjuk
      this.ball.vel.copy(v);
      this.serveStage = 'toss';
      this.toast.mesh.visible = false;
      this.heldBy = null;
      this.ignoreHand = h;
      this.ignoreTimer = 0.35;
    }
  }

  // Touch takes precedence over aim. A tracked index fingertip can still
  // press a button if the runtime temporarily has no target ray.
  menuHit(h) {
    if (!this.menu.visible || !h.connected || (h.isHand && !h.active)) return null;
    const touch = h.isHand ? h.handRig.hasIndex && h.handRig.indexTip : h.palm;
    if (h.active && touch) {
      const local = this.menu.mesh.worldToLocal(_c.copy(touch));
      if (local.z > .085) h.poking = false;
      if (local.z>-.055 && local.z<.065 && Math.abs(local.x)<this.menu.width*.5 && Math.abs(local.y)<this.menu.height*.5) {
        const uv = {x:local.x/this.menu.width+.5, y:local.y/this.menu.height+.5};
        return {index:this.menu.itemAt(uv),uv,distance:0,press:local.z< (h.isHand ? .015 : .04)};
      }
    }
    const obj = h.controller;
    if (obj.visible) {
      obj.updateWorldMatrix(true,false);
      _mat.identity().extractRotation(obj.matrixWorld);
      _ray.ray.origin.setFromMatrixPosition(obj.matrixWorld);
      _ray.ray.direction.set(0,0,-1).applyMatrix4(_mat);
    } else if (h.isHand) {
      // Knuckles provide a stable direction while the index curls.
      _ray.ray.origin.copy(h.handRig.aim);
      _ray.ray.direction.subVectors(h.handRig.aim,h.shoulder).normalize();
    } else return null;
    const hits = _ray.intersectObject(this.menu.mesh, false);
    if (!hits.length) return null;
    return { index: this.menu.itemAt(hits[0].uv), uv: hits[0].uv, distance: hits[0].distance };
  }

  activateItem(index, uv) {
    const it = this.menu.items[index];
    if (!it || it.disabled) return;
    this.audio.play('click');
    it.action(this.menu.sideAt(uv));
  }

  updateMenu(dt) {
    if (!this.menu.visible) return;
    const practice = this.menu.page.practice;
    if (practice && practice.update(this.input,dt)) this.menu.draw();
    this.pokeCooldown -= dt;
    let hover = -1;
    if (this.xr) {
      for (const h of this.input.hands) {
        const hit = this.menuHit(h);
        this.menu.point(h,hit);
        h.laser.scale.z = h.isHand && !h.active ? 0 : hit ? hit.distance : 3;
        if (hit && hit.index>=0 && !this.menu.items[hit.index].disabled) {
          hover = hit.index;
          if (h.hovered !== hover && this.time > (h.tickAfter || 0)) {
            this.input.pulse(h,.12,12);
            h.tickAfter = this.time+.095;
          }
        }
        h.hovered = hit?.index ?? -1;
        if (hit?.press && !h.poking && !h.selecting && this.pokeCooldown<=0 &&
            hit.index>=0 && !this.menu.items[hit.index].disabled) {
          h.poking = true;
          this.pokeCooldown = .45;
          this.input.pulse(h,.4,30);
          this.activateItem(hit.index,hit.uv);
          return;
        }
      }
    }
    this.menu.setHover(hover, dt, this.settings.reduced);
  }

  // ---------------------------------------------------------------- fizika és ütközés
  physicsStep(gdt, allowRules) {
    const ball = this.ball;
    const n = clamp(Math.ceil(gdt / (1 / 480)), 1, 16);
    const h = gdt / n;
    let replan = false;
    for (let i = 1; i <= n; i++) {
      const rules = allowRules && this.phase === 'rally';
      const { x:prevX, y:prevY, z:prevZ } = ball.pos;
      stepBall(ball.pos, ball.vel, h, ball.spin);
      const impact = collideNet(ball.pos, ball.vel, this.net);
      if (impact > 0) {
        if (impact > 0.6) {
          ball.compress(_n.set(0,0,1), impact*.55);
          this.audio.play('net', ball.pos, clamp(impact / 8, 0.2, 1));
          if (!this.settings.reduced) this.world.hitNet(ball.pos.x,ball.pos.y,prevZ,impact);
        }
        ball.spin.multiplyScalar(0.5);
        if (rules && impact > 0.25) replan = true;
      }
      // Stop at first contact with the sand, as simulate() does. The
      // end of a physics step can be several cm past a fast line shot.
      let fraction = 1;
      if (prevY > BALL_R && ball.pos.y <= BALL_R) {
        fraction = (prevY - BALL_R) / (prevY - ball.pos.y);
        ball.pos.set(prevX+(ball.pos.x-prevX)*fraction, BALL_R, prevZ+(ball.pos.z-prevZ)*fraction);
      }
      if (rules && this.mode !== 'keepup' && prevZ !== 0 && Math.sign(prevZ) !== Math.sign(ball.pos.z)) {
        this.onCross(prevZ);
        replan = false;
      }
      if (this.xr && (this.phase === 'rally' || this.phase === 'serve')) this.collidePlayer((i-1+fraction) / n);
      if (ball.pos.y <= BALL_R) {
        ball.pos.y = BALL_R;
        if (ball.vel.y < -0.8) {
          ball.compress(_n.set(0,1,0), -ball.vel.y*.85);
          this.audio.play('sand', ball.pos, clamp(-ball.vel.y / 8, 0.15, 0.9));
          if (this.fx) this.fx.sand(ball.pos, ball.vel);
        }
        const landedNow = ball.vel.y < 0;
        ball.vel.y = -ball.vel.y * 0.22;
        ball.vel.x *= 0.45;
        ball.vel.z *= 0.45;
        ball.spin.multiplyScalar(0.5);
        if (Math.abs(ball.vel.y) < 0.35) ball.vel.y = 0;
        if (allowRules && this.phase === 'rally' && landedNow) { this.onLand(); replan = false; }
        if (this.phase === 'serve' && this.serveStage === 'toss') {
          this.toast.show('RETRY!', 'Toss the ball again', '#ffffff', 1.2);
          this.serveStage = 'float';
          return;
        }
      }
    }
    if (replan && this.phase === 'rally') this.afterBallChange();
    // kis gördülés-súrlódás a homokon
    if (ball.pos.y <= BALL_R + 1e-3) {
      ball.vel.x *= Math.exp(-gdt * 3);
      ball.vel.z *= Math.exp(-gdt * 3);
    }
  }

  collidePlayer(alpha) {
    if (this.mode==='spike' && this.spike.shot) return;
    if (this.contactIgnore > 0 || this.touchCooldown > 0) return; // az előző érintés után a labda épp elhagyja a kezet
    const ball = this.ball;
    if (this.phase==='rally' && this.lastToucher==='ai' && ball.pos.z<0) return;
    if (this.defending && this.tryBlock(alpha)) return;
    if (this.mode==='block') return;
    // Do not turn the space between raised blocking hands into a set.
    if (this.defending && blockReady(this.input,this.net.top)) return;
    const reach = this.diff.reach;
    const setPose = this.input.setPose;
    const platform = this.input.platform;
    // feladás: a két kéz egy "kosarat" alkot a fej fölött – egyetlen ütközőként kezeljük
    if (setPose && !(this.serveStage === 'held' && this.phase === 'serve')) {
      const [a, b] = this.input.hands;
      _palm.lerpVectors(a.palmPrev, a.palm, alpha).add(_c.lerpVectors(b.palmPrev, b.palm, alpha)).multiplyScalar(0.5);
      _palm.y += 0.04;
      const r = 0.13 + reach;
      _d.subVectors(ball.pos, _palm);
      const dist = _d.length();
      if (dist < BALL_R + r) {
        _vh.addVectors(a.vel, b.vel).multiplyScalar(0.5);
        this.resolveContact(a.vel.lengthSq() > b.vel.lengthSq() ? a : b, _palm, _d, dist, BALL_R + r, _vh, 'set', alpha);
      }
      return;
    }
    for (const hd of this.input.hands) {
      if (this.contactIgnore > 0) break;
      if (!hd.active) continue;
      if (this.serveStage === 'held' && this.phase === 'serve') continue;
      if (hd === this.ignoreHand && this.ignoreTimer > 0) continue;
      _palm.lerpVectors(hd.palmPrev, hd.palm, alpha);
      _elbow.lerpVectors(hd.elbowPrev, hd.elbow, alpha);
      const rPalm = (setPose ? 0.1 : 0.075) + reach;
      const rArm = 0.05 + reach;
      _d.subVectors(ball.pos, _palm);
      let dist = _d.length();
      if (dist < BALL_R + rPalm) {
        this.resolveContact(hd, _palm, _d, dist, BALL_R + rPalm, hd.vel, setPose ? 'set' : platform.active ? 'platform' : 'hand', alpha);
        continue;
      }
      // Open fingers can tip the ball beyond the palm. Sweep the
      // tracked pad through the same substeps and use palm velocity so
      // curling an individual finger cannot launch a spike.
      if (!platform.active && closestFinger(ball.pos,_palm,hd,alpha,_c)) {
        _d.subVectors(ball.pos,_c);
        dist = _d.length();
        const radius = BALL_R + FINGER_R + reach;
        if (dist<radius) {
          this.resolveContact(hd,_c,_d,dist,radius,hd.vel,'hand', alpha);
          continue;
        }
      }
      _start.copy(_palm);
      closestOnSegment(ball.pos, _start, _elbow, _c);
      _d.subVectors(ball.pos, _c);
      dist = _d.length();
      if (dist < BALL_R + rArm) {
        const s = clamp(_c.distanceTo(_start) / Math.max(1e-3, _elbow.distanceTo(_start)), 0, 1);
        _vh.lerpVectors(hd.vel, hd.elbowVel, s);
        this.resolveContact(hd, _c, _d, dist, BALL_R + rArm, _vh, platform.active ? 'platform' : 'arm', alpha);
      }
    }
  }

  resolveContact(hd, point, d, dist, minDist, vHandReal, kind, alpha=1) {
    const ball = this.ball;
    const n = dist > 1e-6 ? d.clone().divideScalar(dist) : new THREE.Vector3(0, 1, 0);
    if (kind === 'platform') {
      const pn = this.input.platform.normal;
      if (n.dot(pn) > -0.3) n.copy(pn);
    }
    ball.pos.copy(point).addScaledVector(n, minDist + 0.001);
    const ts = this.diff.timeScale;
    const vh = vHandReal.clone().divideScalar(ts);
    if (vh.length() > 16) vh.setLength(16);
    vh.multiplyScalar(1.08);
    // a lebegő (adogatásra váró) labda áll
    if (this.phase === 'serve' && this.serveStage === 'float') ball.vel.set(0, 0, 0);
    const vrel = ball.vel.clone().sub(vh);
    const vn = vrel.dot(n);
    if (vn >= 0) return;
    const e = kind === 'set' ? 0.35 : kind === 'hand' ? 0.62 : kind === 'platform' ? 0.72 : 0.55;
    const vt = vrel.clone().addScaledVector(n, -vn);
    const before = ball.vel.clone();
    ball.vel.copy(vh).addScaledVector(vt, 0.75).addScaledVector(n, -e * vn);
    // pörgés az érintő irányú csúszásból
    ball.spin.crossVectors(n, vt).multiplyScalar(0.4 / BALL_R);
    if (ball.spin.length() > 40) ball.spin.setLength(40);
    const dv = before.distanceTo(ball.vel);
    if (this.phase === 'serve' && this.serveStage === 'float' && dv < 2.5) { ball.vel.set(0, 0, 0); return; }
    if (this.touchCooldown <= 0 && dv > 0.6) {
      this.touchCooldown = 0.2;
      this.contactIgnore = 0.12;
      this.touchFx(dv, hd, n, kind);
      this.onPlayerTouch({ kind, hand: hd, alpha });
    }
  }

  touchFx(dv, hd, n = null, kind = 'hand') {
    const name = dv > 10 ? 'spike' : dv > 4.5 ? 'hit' : 'bump';
    this.ball.compress(n || this.ball.vel, dv);
    this.audio.play(name, this.ball.pos, clamp(dv / 10, 0.35, 1), rand(0.95, 1.08));
    if (hd) {
      this.input.pulse(hd, clamp(dv / 12, 0.25, 1), dv > 8 ? 90 : 50);
      if (!this.settings.reduced && this.input.flash) this.input.flash(hd, clamp(dv / 9, 0.35, 1.2));
    }
    if (this.fx && this.settings.arcade) {
      if (n) _n.copy(n); else _n.copy(this.ball.vel).normalize();
      if (kind === 'set') _col.setRGB(1.6, 1.25, 0.3);
      else if (kind === 'platform') _col.setRGB(0.35, 1.6, 0.6);
      else if (dv > 10) _col.setRGB(2.0, 0.7, 0.2);
      else _col.setRGB(0.4, 0.9, 1.6);
      this.fx.impact(this.ball.pos, _n, dv, _col);
    }
  }

  // ---------------------------------------------------------------- szabályok
  recordHit(kind) {
    this.lastSpeed = Math.round(this.ball.vel.length() * 3.6);
    if (this.mode !== 'match') return;
    this.rallyHits++;
    this.stats.peak = Math.max(this.stats.peak, this.lastSpeed);
    this.report.contact(kind,this.lastSpeed);
    this.tape.sample(this, 0, true);
  }

  onPlayerTouch(info) {
    if (this.phase === 'serve' && (this.serveStage === 'float' || this.serveStage === 'toss')) {
      const tossed = this.serveStage === 'toss';
      this.phase = 'rally';
      if (this.mode === 'coach' && !tossed) return this.coach.finish(false, 'Toss before hitting');
      this.toast.mesh.visible = false;
      this.servePending = 'player';
      this.touches.player = 1;
      this.lastToucher = 'player';
      this.applyAssist('attack', true, info.kind);
      this.recordHit(info.kind);
      this.afterBallChange();
      return;
    }
    if (this.phase !== 'rally') return;
    if (this.mode==='spike') return this.spike.strike(this,info);
    if (this.mode==='block') {
      this.block.touched = true;
      this.lastToucher = 'player';
      return;
    }
    if (this.mode === 'receive') {
      this.lastToucher = 'player';
      return this.receiveResult(gradePass(this.ball,this.input.head,this.court,this.net));
    }
    if (this.mode === 'coach') return this.coach.contact(info.kind);
    if (this.mode === 'keepup') {
      this.keep.count++;
      this.lastToucher = 'player';
      this.applyAssist('pass', false, info.kind);
      if (this.keep.count % 10 === 0) { this.audio.play('cheer', null, 0.4); this.cheer = true; }
      return;
    }
    if (this.mode === 'challenge') {
      this.trainResult(0, 'DOUBLE TOUCH');
      return;
    }
    if (this.mode === 'match' && this.servePending === 'player') {
      this.endRally('ai', 'DOUBLE TOUCH', 'Only one touch on a serve');
      return;
    }
    this.touches.player++;
    this.lastToucher = 'player';
    if (this.touches.player > 3) {
      if (this.mode === 'match') this.endRally('ai', 'FOUR TOUCHES', 'Three touches maximum');
      else this.trainResult(0, 'FOUR TOUCHES');
      return;
    }
    this.lastBlock = info.kind==='block';
    // A beach block is the first team touch. Let its true rebound stand.
    if (!this.lastBlock) this.applyAssist(null, false, info.kind);
    this.recordHit(info.kind);
    this.afterBallChange();
  }

  /** Ütés-rásegítés: a szándékot felismerve a labdát a jó irányba tereli. */
  applyAssist(forced, serve = false, kind = 'hand') {
    const ball = this.ball;
    const v = ball.vel;
    const p = ball.pos;
    const { w, d } = this.court;
    const diff = this.diff;
    let a = diff.assist;
    const head = this.input.head;
    const pp = this.playerPos();
    // merre menne magától?
    const natural = predictLanding(p, v, this.net, this.ball.spin);
    const goesOver = natural.landed && natural.pos.z < -0.05 && this.clearsNet(p, v);
    let intent = forced;
    if (!intent) {
      if (this.touches.player >= 3) intent = 'attack';          // harmadik érintés: át kell menni
      else if (goesOver) intent = 'attack';                     // amúgy is átmegy – csak finomítunk
      else if (kind === 'set' || kind === 'platform' || kind === 'arm') intent = 'pass'; // alás/feladás → magadnak
      else if (v.z < -3) intent = 'attack';                     // kézzel előre csapott labda
      else if (v.y > 0.8) intent = 'pass';
      else intent = 'attack';
    }
    let vDes;
    if (intent === 'pass') {
      let tgt;
      if (this.mode==='match' && this.ai.receiveHeight) {
        tgt = new THREE.Vector3(pp.x,head.y+.15,pp.z-.4);
      } else if (this.mode === 'keepup') {
        tgt = new THREE.Vector3(pp.x + this.input.fwd.x * 0.25, head.y + 0.05, pp.z + this.input.fwd.z * 0.25);
        a = Math.max(a, 0.45);
      } else {
        // magadnak passzolsz: az érintés helyéhez közel, kicsit a háló felé
        tgt = new THREE.Vector3(
          clamp(p.x * 0.85 + pp.x * 0.15, -w / 2 + 0.3, w / 2 - 0.3),
          head.y + 0.15,
          clamp(p.z - 0.3, 0.45, d - 0.3),
        );
      }
      const apexAdd = { easy: 1.5, normal: 1.25, hard: 1.0 }[this.difficulty];
      const T = flightTimeForApex(p.y, tgt.y, Math.max(p.y, tgt.y) + apexAdd);
      vDes = solveShot(p, tgt, T, ball.spin);
      a = clamp(a + 0.22, 0, 0.92);
      if (kind === 'set') a = Math.max(a, 0.8);           // feladás VR-ban nehéz – erős segítség
      else if (v.y < 0 && kind === 'hand') a = Math.min(a, 0.5); // lefelé csapott labda – kevés segítség
      // vízszintesen erősebben irányítunk (magadnak passzolsz), függőlegesen a te erőd számít
      const aH = this.mode==='match' && this.ai.receiveHeight ? .96 : Math.max(a, .85);
      v.x += (vDes.x - v.x) * aH;
      v.z += (vDes.z - v.z) * aH;
      v.y += (vDes.y - v.y) * a;
    } else {
      // támadás: a labdát a gép térfelére
      const land = natural.landed ? natural : predictLanding(p, v, null, ball.spin);
      const tgt = land.pos.clone();
      const inside = goesOver && Math.abs(tgt.x) < w / 2 - 0.05 && tgt.z > -d + 0.05;
      if (!goesOver) {
        // a megütött irányt megtartva, de a háló túloldalára
        const dir = new THREE.Vector3(v.x, 0, Math.min(v.z, -0.5)).normalize();
        const dist = clamp(Math.hypot(v.x, v.z) * 0.35, 1, d * 0.8);
        tgt.set(p.x + dir.x * dist, BALL_R, Math.min(p.z + dir.z * (dist + p.z), -0.8));
      }
      tgt.x = clamp(tgt.x, -w / 2 + 0.25, w / 2 - 0.25);
      tgt.z = clamp(tgt.z, -d + 0.25, -0.5);
      tgt.y = BALL_R;
      const speed = Math.max(4, v.length());
      let T = clamp(goesOver ? natural.t : p.distanceTo(tgt) / speed + 0.35, 0.5, 2.2);
      if (!goesOver) T = Math.max(T, 1.0); // mentett labda: inkább íves
      vDes = solveOverNet(p, tgt, T, this.net.top, 0.12, ball.spin).v;
      if (inside) a *= 0.3; // ha amúgy is jó, alig nyúlunk bele
      if (kind === 'platform' || kind === 'arm') a += 0.15; // alás pontatlanabb
      if (serve) a = Math.max(a, 0.35);
      if (v.z > 0.5 && !serve && this.touches.player < 3) a *= 0.4; // hátrafelé ütött labda
      a = clamp(a, 0, 0.95);
      v.lerp(vDes, a);
      // "háló mentő": ha így nem menne át, a nehézségtől függő eséllyel átsegítjük (gyenge, íves labda)
      if (!this.clearsNet(p, v) && Math.random() < diff.rescue + (serve ? 0.15 : 0)) v.copy(vDes);
    }
    if (v.length() > 25) v.setLength(25);
  }

  clearsNet(p, v) {
    const h = heightAtNet(p, v, this.ball.spin);
    if (h === null || h < this.net.top + BALL_R) return false;
    const land = predictLanding(p, v, this.net, this.ball.spin);
    return land.landed && land.pos.z < -0.05;
  }

  afterBallChange() {
    if (this.phase !== 'rally' || this.mode==='spike') return;
    const ball = this.ball;
    const land = predictLanding(ball.pos, ball.vel, this.net, ball.spin);
    // becsapódás jelző a te térfeleden
    if (this.settings.marker && land.landed && land.pos.z > 0 && this.mode !== 'keepup') {
      this.ball.showMarker(land.pos, courtCall(land.pos,this.court).inside);
    } else if (this.settings.marker && this.mode === 'keepup' && land.landed) {
      this.ball.showMarker(land.pos, true);
    } else this.ball.showMarker(null);

    // Keep only deliveries projected to clear the antennae and land in
    // bounds. Save them before the receiver has a chance to change spin.
    if (this.mode==='match' && this.servePending==='ai' && this.ball.pos.z<0 && land.landed &&
        land.cross && land.cross.pos.y>=this.net.top && Math.abs(land.cross.pos.x)<=this.court.w/2 &&
        land.pos.z>0 && courtCall(land.pos,this.court).inside) {
      this.lastServe = this.matchServe = captureServe(this,this.serveType);
    }
    if (this.mode !== 'match') return;
    const headingToAI = land.pos.z < 0 || (land.cross && ball.vel.z < 0);
    if (this.servePending === 'ai' && ball.pos.z < 0) { this.ai.goHome(); return; }
    if (headingToAI && this.touches.ai < 3) {
      this.ai.replan(ball.pos, ball.vel, this.touches.ai + 1, { net: this.net, spin: this.ball.spin, playerPos: this.playerPos() });
    } else {
      this.ai.goHome();
    }
  }

  onCross(prevZ) {
    const ball = this.ball;
    const toAI = prevZ > 0;
    const { w } = this.court;
    const sender = toAI ? 'player' : 'ai';
    if (this.mode==='spike') {
      this.spike.crossed=toAI && !!this.spike.shot && ball.pos.y>=this.net.top && Math.abs(ball.pos.x)<=w/2;
      return;
    }
    if (this.mode==='block') {
      if (toAI && this.block.touched && ball.pos.y>=this.net.top && Math.abs(ball.pos.x)<=w/2)
        this.block.crossed = true;
      return;
    }
    if (this.mode === 'coach' && toAI && (Math.abs(ball.pos.x) > w / 2 + BALL_R * 0.5 || ball.pos.y < this.net.bottom)) {
      return this.coach.finish(false, 'Aim over the middle of the net');
    }
    if (this.mode === 'challenge' && toAI) {
      if (Math.abs(ball.pos.x) > w / 2 + BALL_R * 0.5) return this.trainResult(0, 'WIDE');
      if (ball.pos.y < this.net.bottom) return this.trainResult(0, 'UNDER THE NET');
    }
    if (this.mode === 'match' && this.lastToucher === sender) {
      if (Math.abs(ball.pos.x) > w / 2 + BALL_R * 0.5) {
        this.endRally(sender === 'player' ? 'ai' : 'player', 'WIDE', sender === 'player' ? 'Ball crossed outside the antenna' : `${this.opponentName} hit outside the antenna`);
        return;
      }
      if (ball.pos.y < this.net.bottom) {
        this.endRally(sender === 'player' ? 'ai' : 'player', 'UNDER THE NET', '');
        return;
      }
    }
    if (this.mode==='match' && toAI && this.lastToucher==='player') {
      this.report.cross(ball.pos.x,w);
    }
    this.touches.player = 0;
    this.touches.ai = 0;
    this.servePending = null;
    // Keep an existing receive plan. Crossing the net isn't a new hit.
    if (this.mode === 'match' && !(toAI && this.ai.plan)) this.afterBallChange();
  }

  onLand() {
    const p = this.ball.pos;
    const {w} = this.court;
    const call = courtCall(p,this.court);
    const {inside} = call;
    this.ball.showMarker(null);
    if (this.mode==='spike') {
      if (this.phase==='rally') this.spike.land(this,inside);
      return;
    }
    if (this.mode==='block') {
      if (this.phase!=='rally') return;
      const [title,tip] = this.block.land(inside,p.z);
      this.phase = 'point';
      this.pointTimer = 1.65;
      const success = this.block.history.at(-1)===50;
      this.toast.show(title,tip,success ? '#85f3df' : '#ffe2a5',1.65);
      if (success) {
        this.audio.play('cheer',null,.42);
        this.cheer=true;
      }
      return;
    }
    if (this.mode==='receive') {
      if (!inside || p.z<=0) {
        this.phase = 'point';
        this.pointTimer = 1.2;
        this.toast.show('LET','Server fault • Replay this ball','#d2efff',1.1);
        return;
      }
      return this.receiveResult({points:0,tip:'Track the toss and meet the ball early'});
    }
    if (this.mode === 'coach') {
      const hit = this.lastToucher === 'player';
      return this.coach.finish(hit && inside && p.z < 0, hit ? 'Aim for the far court' : this.coach.hint);
    }
    if (this.mode === 'keepup') {
      this.keepupOver();
      return;
    }
    if (this.isDrill) {
      if (p.z < 0 && this.lastToucher === 'player') {
        const tp = this.target.position;
        const r = this.targetR;
        const dist = Math.hypot(p.x - tp.x, p.z - tp.z);
        if (dist <= r) this.trainResult(dist < r * 0.35 ? 50 : 30, dist < r * 0.35 ? 'BULLSEYE!' : 'ON TARGET!');
        else if (inside) this.trainResult(10, 'IN BOUNDS');
        else this.trainResult(0, 'OUT');
      } else this.trainResult(0, p.z > 0 ? 'MISSED' : 'OUT');
      return;
    }
    if (this.phase !== 'rally') return;
    this.chart.land(p,this.court,this.lastToucher,call);
    const close = Math.abs(call.margin)<=.15 ? describeCall(call) : '';
    if (!inside) {
      const theirMiss = this.lastToucher === 'ai';
      this.endRally(theirMiss ? 'player' : 'ai', 'OUT!', close || (theirMiss ? `${this.opponentName} hit it out` : 'You hit it out'));
    } else if (p.z >= 0) {
      this.endRally('ai', `${this.opponentName.toUpperCase()} SCORES`, close || 'Ball landed on your side');
    } else {
      if (this.lastToucher==='player') this.ai.tactics.readShot(p.x,w);
      const ace = this.lastToucher === 'player' && this.touches.ai === 0 && this.servedThisRally === 'player' && !this.hadAiTouch;
      if (ace) this.stats.aces++;
      const stuff = this.lastBlock && this.lastToucher==='player';
      this.endRally('player', stuff ? 'STUFF BLOCK!' : ace ? 'ACE!' : 'YOUR POINT!',
        close || (stuff ? 'Back down on their side' : ace ? 'Untouched serve' : 'Ball landed on the other side'));
    }
  }

  endRally(winner, title, sub) {
    if (this.phase !== 'rally') return;
    this.phase = 'point';
    this.pointTimer = 2.4;
    this.ai.goHome();
    this.ball.showMarker(null);
    this.score[winner]++;
    this.tape.finish(this, title);
    this.report.finish(winner,this.servedThisRally,this.rallyHits);
    this.server = winner;
    const good = winner === 'player';
    this.toast.show(title, sub, good ? '#7dffa2' : '#ff8a7a', 2.2);
    this.audio.play('whistle', null, 0.45);
    if (good) {
      this.audio.play('cheer', null, 0.7);
      this.cheer = true;
      if (this.settings.arcade) {
        this.burstConfetti(new THREE.Vector3(this.input.head.x, this.input.head.y + 1.2, this.input.head.z - 1.5));
        if (this.fx && this.world.timeMode === 'night') this.fx.fireworks(2, 0.6);
      }
    } else this.audio.play('groan', null, 0.5);
    this.ai.celebrate(!good);
    this.stats.streak = good ? this.stats.streak + 1 : 0;
    this.stats.bestStreak = Math.max(this.stats.bestStreak, this.stats.streak);
    this.stats.longest = Math.max(this.stats.longest, this.rallyHits);
    this.checkSet();
    if (this.rival) {
      this.unlocked = this.tour.record(this.stage, this.score, this.server, this.stats, this.matchOver);
    }
    if (this.matchOver === 'player') {
      if (this.endgame) this.best.pressure |= 1 << ENDGAMES.indexOf(this.endgame);
      else this.best.wins++;
      saveBest(this.best);
    }
  }

  get setsToWin() { return this.opponent || this.settings.sets===1 ? 1 : 2; }

  checkSet() {
    const s = this.score;
    const target = this.targetPoints;
    const lead = Math.abs(s.player - s.ai);
    if ((s.player >= target || s.ai >= target) && lead >= 2) {
      const w = s.player > s.ai ? 'player' : 'ai';
      this.sets[w]++;
      const need = this.setsToWin;
      if (this.sets[w] >= need) {
        this.matchOver = w;
      } else {
        this.setBreak = true;
      }
    }
  }

  // ---------------------------------------------------------------- edzés
  launchMachineBall() {
    const { d } = this.court;
    const mouth = new THREE.Vector3(0, 1.15, -d + 0.4);
    this.ball.setVisible(true);
    this.toast.mesh.visible = false;
    this.ball.pos.copy(mouth);
    this.ball.resetTrail();
    const tgt = this.ai.pickTarget(this.playerPos(), 0.9);
    const T = rand(this.diff.lobTime[0], this.diff.lobTime[1]) * 1.05;
    this.ball.spin.set(rand(-5, 5), 0, rand(-5, 5));
    this.ball.vel.copy(solveOverNet(mouth, tgt, T, this.net.top, 0.3, this.ball.spin).v);
    this.lastToucher = 'machine';
    this.touches.player = 0;
    this.phase = 'rally';
    this.audio.play('hit', mouth, 0.6, 0.7);
    this.rallyTime = 0;
    this.placeTarget();
    this.afterBallChange();
  }

  placeTarget() {
    const { w, d } = this.court;
    this.targetR = { easy: 0.55, normal: 0.42, hard: 0.32 }[this.difficulty];
    const r = this.targetR;
    const [x, z] = this.train.course?.[this.train.count - this.train.left - 1] ?? [Math.random(), Math.random()];
    const near = r + 0.4;
    this.target.position.set((x - 0.5) * (w - 2 * r - 0.2), 0.014, -(near + z * (d - r - 0.15 - near)));
    this.target.scale.set(this.targetR, 1, this.targetR);
    this.target.visible = true;
  }

  trainResult(points, title) {
    if (this.phase !== 'rally') return;
    if (points > 0) this.train.inside++;
    if (points >= 30) this.train.hits++;
    if (points === 50) this.train.bullseyes++;
    this.ball.showMarker(null);
    this.train.score += points;
    this.train.streak = points > 0 ? this.train.streak + 1 : 0;
    this.train.bestStreak = Math.max(this.train.streak, this.train.bestStreak);
    this.phase = 'point';
    this.pointTimer = 1.4;
    this.toast.show(title, points ? `+${points} pts` : '', points ? '#7dffa2' : '#ff8a7a', 1.3);
    if (points >= 30) {
      this.audio.play('cheer', null, 0.6);
      this.cheer = true;
      this.burstConfetti(new THREE.Vector3(this.target.position.x, 0.5, this.target.position.z));
    }
  }

  // ---------------------------------------------------------------- vége
  keepupOver() {
    this.phase = 'over';
    const c = this.keep.count;
    const rec = c > this.best.keepup;
    if (rec) { this.best.keepup = c; saveBest(this.best); }
    this.audio.play(c >= 10 ? 'cheer' : 'groan', null, 0.5);
    if (rec && c >= 5) this.burstConfetti(new THREE.Vector3(this.input.head.x, this.input.head.y + 1.2, this.input.head.z - 1.3), 320);
    this.showResult(rec ? 'NEW BEST!' : 'Ball down!', `${c} touches · Best ${this.best.keepup}`);
  }

  showResult(title, subtitle) {
    this.openPage({
      id: 'result',
      title,
      subtitle,
      items: [
        { label: 'Play Again', primary: true, action: () => this.restartMode() },
        { label: 'Main Menu', action: () => this.showMain() },
      ],
    });
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    this.time += dt;
    const gdt = dt * this.diff.timeScale;
    this.touchCooldown -= dt;
    this.contactIgnore = (this.contactIgnore || 0) - dt;
    this.ignoreTimer = (this.ignoreTimer || 0) - dt;
    this.updateMenu(dt);
    this.input.blocking = this.defending && blockReady(this.input,this.net.top);
    if (this.mode==='block' && this.phase==='rally') this.block.observe(this.input,this.ball.pos);
    if (this.menu.visible) this.review?.update(dt);

    switch (this.phase) {
      case 'menu': this.updateMenuDemo(gdt); break;
      case 'serve': this.updateServe(gdt); break;
      case 'rally': {
        this.rallyTime += gdt;
        if (this.mode==='spike') this.spike.observe(this,gdt);
        if (this.mode === 'match') this.tape.sample(this, gdt);
        this.physicsStep(gdt, true);
        this.updateAIHit(gdt);
        this.retryAI(dt);
        // beragadt labda (pl. nem mozdul) → újrajátszás
        this.stuckTime = this.ball.vel.lengthSq() < 0.01 ? (this.stuckTime || 0) + dt : 0;
        if ((this.stuckTime > 3 || this.rallyTime > 240) && this.phase === 'rally') {
          this.stuckTime = 0;
          if (this.mode === 'match') { this.phase = 'point'; this.pointTimer = 1; this.toast.show('REPLAY', '', '#ffffff', 1.2); }
          else if (this.mode === 'block') this.block.prepare(this);
          else if (this.mode === 'spike') this.spike.land(this,false);
          else if (this.mode === 'receive') this.setupServe();
          else if (this.mode === 'coach') this.coach.finish(false, this.coach.hint);
          else if (this.isDrill) this.trainResult(0, 'RETRY');
          else this.keepupOver();
        }
        break;
      }
      case 'point': {
        this.physicsStep(gdt, false);
        this.pointTimer -= dt;
        if (this.pointTimer <= 0) this.nextAfterPoint();
        break;
      }
      case 'over':
        this.physicsStep(gdt, false);
        break;
      default: break;
    }
    if (this.mode==='spike') this.spikeGuide.update(this);
    if (this.blockGuide) {
      this.blockGuide.visible = this.mode==='block' && this.block.guided && this.phase==='serve';
      if (this.blockGuide.visible) {
        const lab = this.block;
        this.blockGuide.position.set(lab.lane,lab.top+.22,.4);
        this.blockGuide.material.opacity = lab.stage==='set' ? 1-THREE.MathUtils.smoothstep(lab.timer,.62,.97) : 1;
      }
    }
    if (this.ai.root.visible) {
      if (this.phase !== 'paused') this.ai.update(gdt, this.ball.pos);
      const dx = this.ai.root.position.x - this.input.head.x;
      const dz = this.ai.root.position.z - this.input.head.z;
      this.ai.athlete.rig.detail(dx*dx + dz*dz, this.world.quality);
    }
    this.fx?.footprints.update(gdt, this.isPlaying(), this.input, this.ai);
    // biztonsági háló: ha valahogy kiesik a labda
    if (this.ball.pos.y < -2 || this.ball.pos.length() > 80) {
      this.ball.pos.set(0, 1, 0.5);
      this.ball.vel.set(0, 0, 0);
      if (this.phase === 'rally') this.onLand();
    }
    this.ball.updateVisual(this.phase === 'paused' ? 0 : gdt, this.time);
    this.toast.update(dt);
    this.scoreboard.update(dt);
    this.world.update(dt,this.cheer,this.phase==='paused' ? 0 : gdt);
    this.cheer = false;
    if (!this.menu.visible) this.updateScoreboard();
  }

  updateMenuDemo(gdt) {
    // a gép dekázik, amíg a menüben vagy
    const ai = this.ai;
    const b = this.ball;
    if (b.pos.z > -0.3 || b.pos.y < 0.2) {
      b.pos.set(ai.pos.x, 1.6, ai.pos.y + 0.38);
      b.vel.set(0, 0, 0);
    }
    stepBall(b.pos, b.vel, gdt);
    if (b.pos.y < 1.0 && b.vel.y < 0) {
      const tgt = new THREE.Vector3(this.warmupX + rand(-0.3, 0.3), 1.0, ai.home.y + 0.38 + rand(-0.2, 0.2));
      b.vel.copy(solveShot(b.pos, tgt, flightTimeForApex(b.pos.y, 1.0, 2.6 + Math.random() * 0.6)));
      b.spin.set(rand(-4, 4), 0, rand(-4, 4));
      ai.pose = 'bump';
      ai.poseTimer = 0.35;
      b.compress(b.vel,b.vel.length());
      this.audio.play('bump', b.pos, 0.25);
    }
    ai.target.set(b.pos.x, b.pos.z - 0.38);
  }

  updateServe(gdt) {
    if (this.mode==='spike') return this.spike.updateSet(this,gdt);
    if (this.mode==='block') return this.block.updateSet(this,gdt);
    const holder = this.heldBy;
    if (this.serveStage==='held' && (!holder?.active || !(holder.isHand ? holder.selecting : holder.squeezing))) {
      this.setupServe();
    }
    if (this.serveStage === 'ai') {
      const r = this.ai.updateServe(gdt, this.ball, this.net, this.playerPos());
      if (r === 'toss') stepBall(this.ball.pos, this.ball.vel, gdt);
      else if (r && r.hit) {
        this.ball.vel.copy(r.hit);
        this.serveType = r.type;

        this.ball.compress(this.ball.vel,this.ball.vel.length());
        this.audio.play('hit', this.ball.pos, 0.8);
        this.phase = 'rally';
        this.servePending = 'ai';
        this.rallyHits++;
        this.servedThisRally = 'ai';
        this.touches.ai = 1;
        this.lastToucher = 'ai';
        if (this.mode==='match') this.tape.sample(this, 0, true);
        this.rallyTime = 0;
        this.afterBallChange();
      }
      return;
    }
    this.servedThisRally = 'player';
    const pinch = this.pinchToss;
    if (this.serveStage==='float' && pinch?.active && pinch.pinch.duration>=.18 &&
        pinch.palm.distanceToSquared(this.ball.pos) < .24**2) this.onSqueeze(pinch,true);
    if (this.serveStage === 'float') {
      const hands = this.input.handsOnly || this.input.hands.some(h=>h.active && h.isHand);
      this.hint = hands ? 'Pinch to toss • Hold near the ball to pick it up' : 'Trigger or pinch to toss • Swing to serve';
      const fp = this.floatPoint(_c);
      this.ball.pos.lerp(fp, Math.min(1, gdt * 6));
      this.ball.vel.set(0, 0, 0);
      this.ball.pos.y += Math.sin(this.time * 3) * 0.0015;
      if (this.xr && this.mode !== 'coach' && !this.input.hands.some(h=>h.isHand && h.selecting)) this.collidePlayer(1);
    } else if (this.serveStage === 'held' && this.heldBy) {
      this.hint = 'Lift your hand and release to toss';
      this.ball.pos.copy(this.heldBy.palm);
      this.ball.pos.y += .12;
      this.ball.vel.set(0, 0, 0);
    } else if (this.serveStage === 'toss') {
      this.hint = 'Swing through the ball to serve';
      this.physicsStep(gdt, false);
    }
  }

  /** Ha a gép nem érte volna el a labdát, menet közben újratervez (hátha mégis odaér). */
  retryAI(dt) {
    if (this.mode !== 'match' || this.phase !== 'rally') return;
    const plan = this.ai.plan;
    if (!plan || !plan.miss || this.servePending === 'ai' || this.touches.ai >= 3) return;
    this.aiRetryTimer = (this.aiRetryTimer || 0) - dt;
    if (this.aiRetryTimer > 0) return;
    this.aiRetryTimer = 0.12;
    const b = this.ball;
    if (b.pos.z > 0 && b.vel.z >= 0) return;
    this.ai.replan(b.pos, b.vel, this.touches.ai + 1, { net: this.net, spin: this.ball.spin, playerPos: this.playerPos(), retry: true });
  }

  updateAIHit(gdt) {
    if (this.mode !== 'match' || this.phase !== 'rally') return;
    const plan = this.ai.plan;
    if (!plan || plan.leave || plan.miss) return;
    if (plan.elapsed < plan.t - gdt * 0.5) return;
    const standErr = this.ai.pos.distanceTo(plan.stand);
    const ballErr = this.ball.pos.distanceTo(plan.contact);
    if (standErr < 0.45 && ballErr < 0.6 && this.ball.pos.z < 0) {
      if (this.lastToucher==='player') this.ai.tactics.readShot(this.ball.pos.x,this.court.w);
      const { v, kind } = this.ai.computeHit(this.ball.pos, this.net, this.playerPos(), this.ball.spin);
      const dv = v.distanceTo(this.ball.vel);
      this.ball.vel.copy(v);

      this.audio.play(kind === 'spike' ? 'spike' : dv > 5 ? 'hit' : 'bump', this.ball.pos, clamp(dv / 10, 0.4, 1));
      this.ball.compress(v,dv);
      if (this.fx && this.settings.arcade) {
        _col.setRGB(kind === 'spike' ? 2.0 : 1.7, kind === 'spike' ? 0.55 : 0.5, kind === 'spike' ? 0.2 : 0.45);
        this.fx.impact(this.ball.pos, _n.copy(v).normalize(), dv, _col);
      }
      this.ai.pose = kind === 'spike' ? 'spike' : plan.kind;
      this.ai.poseTimer = kind === 'spike' ? .32 : .3;
      this.ai.plan = null;
      this.touches.ai++;
      this.rallyHits++;
      this.lastToucher = 'ai';
      this.hadAiTouch = true;
      this.tape.sample(this, 0, true);
      this.afterBallChange();
    } else {
      this.ai.plan = { miss: true };
    }
  }

  finishDrill() {
    this.phase = 'over';
    this.target.visible = false;
    const { score, inside, hits, bullseyes, bestStreak, count } = this.train;
    const challenge = this.mode === 'challenge';
    if (challenge && this.series === 'party') {
      this.party.finish(this.train);
      this.showStandings();
      return;
    }
    const daily = challenge && this.series === 'daily';
    const record = daily ? score > this.dailyBest : score > this.best[this.mode];
    let best = this.best[this.mode];
    let footer = '';
    if (daily) {
      const result = finishDaily(this.day, score);
      footer = result.saved ? `Daily streak: ${result.streak}` : 'Daily score could not be saved';
      best = result.best;
    } else if (record) {
      best = this.best[this.mode] = score;
      saveBest(this.best);
    }
    this.openPage({
      id: 'result', title: record ? 'NEW BEST!' : daily ? 'Daily complete' : 'Drill complete',
      subtitle: `${score} / ${count * 50} pts   •   ${daily ? 'Best today' : 'Best'} ${best}`,
      stats: [[inside, 'In bounds'], [hits, 'On target'], [bullseyes, 'Bullseyes'], [bestStreak, 'Best streak']],
      items: [
        { label: 'Play Again', primary: true, action: () => this.restartMode() },
        { label: 'Main Menu', action: () => this.showMain() },
      ],
      footer,
    });
  }

  nextAfterPoint() {
    if (this.mode==='spike') {
      if (this.spike.done) return this.finishSpike();
      return this.spike.prepare(this);
    }
    if (this.mode==='block') {
      if (this.block.done) return this.finishBlock();
      return this.block.prepare(this);
    }
    if (this.mode === 'receive') {
      if (this.receive.done) return this.finishReceive();
      return this.setupServe();
    }
    if (this.mode === 'coach') return this.coach.advance();
    if (this.isDrill) {
      const challenge = this.mode === 'challenge';
      if (this.train.left <= 0) return this.finishDrill();
      this.train.left--;
      if (challenge) {
        this.placeTarget();
        this.setupServe();
      } else this.launchMachineBall();
      return;
    }
    if (this.mode !== 'match') return;
    if (this.matchOver) {
      const w = this.matchOver;
      this.matchOver = null;
      this.phase = 'over';
      if (w === 'player') {
        this.audio.play('cheer', null, 1);
        this.cheer = true;
        if (this.fx && (this.world.timeMode==='night' || this.settings.arcade)) this.fx.fireworks(10, 1.2);
        if (this.fx) { this.burstConfetti(new THREE.Vector3(this.input.head.x, this.input.head.y + 1.5, this.input.head.z - 1.2), 420); }
      }
      this.showMatchResult(w === 'player');
      return;
    }
    if (this.setBreak) {
      this.setBreak = false;
      this.toast.show('SET OVER', `${this.score.player} : ${this.score.ai}`, '#ffd25a', 2.2);
      if (this.fx && (this.world.timeMode==='night' || this.settings.arcade) && this.score.player > this.score.ai) this.fx.fireworks(5, 0.9);
      this.score = { player: 0, ai: 0 };
    }
    this.setupServe();
  }

  updateScoreboard() {
    let st;
    if (this.mode === 'match') {
      st = { kind: 'match', opponent: this.opponentName.toUpperCase(), p: this.score.player, a: this.score.ai, ps: this.sets.player, as: this.sets.ai, target: this.targetPoints, server: this.server };
      st.situation = this.phase==='point' ? '' :
        matchSituation(st.p, st.a, st.target, this.sets, this.setsToWin);
      if (this.phase === 'serve' && this.server === 'player') st.hint = this.hint;
      else if (this.phase === 'rally') st.hint = `Touches ${this.touches.player}/3  •  Rally ${this.rallyHits}` +
        (this.lastSpeed ? `  •  ${this.lastSpeed} km/h` : '');
      else if (this.phase === 'serve') st.hint = `${this.opponentName} to serve`;
    } else if (this.mode === 'coach') {
      st = this.coach.scoreboard();
    } else if (this.mode==='spike') {
      st = this.spike.scoreboard(this.phase);
    } else if (this.mode==='block') {
      st = this.block.scoreboard(this.phase);
    } else if (this.mode==='receive') {
      st = this.receive.scoreboard(this.phase);
    } else if (this.mode === 'challenge') {
      const prefix = this.series === 'party' ? `P${this.party.player} • SERVE` : this.series === 'daily' ? 'DAILY' : 'SERVE';
      const detail = this.series === 'party' ? `Bullseyes ${this.train.bullseyes}` :
        this.series === 'daily' ? `Best today ${this.dailyBest}` : `Best ${this.best.challenge}`;
      st = { kind: 'other', title: `${prefix} ${this.train.count - this.train.left} / ${this.train.count}`,
        big: `${this.train.score} pts`, small: `On target ${this.train.hits} · ${detail}`,
        hint: this.phase === 'serve' ? this.hint : 'Court +10   •   Ring +30   •   Center +50' };
    } else if (this.mode === 'training') {
      st = { kind: 'other', title: 'TRAINING', big: `${this.train.score} pts`, small: `Balls left ${this.train.left} · Best ${this.best.training}` };
      if (this.phase === 'rally') st.hint = `Touches ${this.touches.player}/3 – Aim for the red circle`;
    } else if (this.mode === 'keepup') {
      st = { kind: 'other', title: 'KEEP IT UP', big: String(this.keep.count), small: `Best ${this.best.keepup}` };
    } else {
      st = { kind: 'other', title: 'VR VOLLEYBALL', big: 'Beach Cup', small: 'Choose a game mode', hint: 'Stay within your play area' };
    }
    this.scoreboard.set(st);
  }

  // ---------------------------------------------------------------- XR
  onXRStart(session) {
    this.xr = true;
    this.trackingLost = 0;
    this.trackedOnce = false;
    session.addEventListener('visibilitychange', () => {
      if (session === this.xrSession && session.visibilityState !== 'visible') this.pause();
    });
    this.xrSession = session;
    // A headset system recenter changes the reference origin. Realign once
    // on the next tracked frame, after WebXR has applied the new transform.
    this.referenceSpace = this.renderer.xr.getReferenceSpace();
    this.onSpaceReset = () => { this.pendingRecenter = true; };
    this.referenceSpace.addEventListener('reset',this.onSpaceReset);
    this.pendingRecenter = true;
    // a ‘bounded-floor’ (őrkeret) méretéből automatikus pályaméret
    session.requestReferenceSpace('bounded-floor').then((space) => {
      if (session !== this.xrSession) return;
      const pts = space.boundsGeometry;
      if (!pts || pts.length < 3) return;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
      const side = clamp(Math.min(maxX - minX, maxZ - minZ) - 0.3, 1.8, 9);
      this.playArea = { w: side, d: side };
      // Bounds describe available space, never where the player is standing.
      if (this.phase === 'menu' && this.settings.courtMode==='small' && this.settings.court==='auto') {
        this.applyCourt();
        this.input.updateHead();
        if (this.menu.visible) this.placeMenu();
      }
    }).catch(() => { /* no bounds available */ });
    if (this.input.handsOnly) {
      this.openPage({
        id:'hand-start', title:'Show your hands',
        subtitle:'Set your controllers down. Hold your hands open\nin front of you so the headset can see them.',
        items:[{label:'Waiting for hand tracking…',disabled:true}],
        footer:'Enable hand tracking in your headset settings.',
      });
    } else {
      this.showMain();
      this.restoreStandings();
    }
  }

  restoreStandings() {
    if (this.pendingStandings) {
      this.pendingStandings = false;
      this.showStandings();
    }
  }

  onXREnd() {
    this.pendingStandings ||= this.menu.page?.id === 'standings';
    this.xr = false;
    this.xrSession = null;
    this.playArea = null;
    this.referenceSpace.removeEventListener('reset',this.onSpaceReset);
    this.referenceSpace = null;
    this.pendingRecenter = false;
    this.input.floorOffset = 0;
    this.applyCourt();
    this.camera.position.set(0, 1.65, 0);
    this.camera.quaternion.identity();
    this.rig.rotation.set(0, 0, 0);
    this.recenter(false);
    this.input.setLaser(false);
    this.showMain();
  }

  checkTracking(dt) {
    if (this.pinchToss && !this.pinchToss.active) this.cancelPinch();
    const tracking = this.mode==='block' ? this.input.hands.every(h=>h.active) :
      this.input.hands.some(h=>h.active);
    if (tracking) {
      if (this.menu.page?.id==='hand-start') {
        this.recenter();
        this.showMain();
        this.restoreStandings();
      } else if (this.trackingLost>.6 && this.input.handsOnly && this.menu.page?.id==='pause') {
        // The player may have turned around while tracking was interrupted.
        this.trackingLost = 0;
        this.showPause();
      }
      this.trackedOnce = true;
      this.trackingLost = 0;
    } else if (this.trackedOnce && this.isPlaying()) {
      this.trackingLost += dt;
      if (this.trackingLost > 0.6) this.pause();
    }
  }

  xrFrame() {
    if (!this.pendingRecenter) return;
    const frame = this.renderer.xr.getFrame();
    if (frame?.getViewerPose(this.referenceSpace)) this.recenter();
  }
}
