import * as THREE from 'three';
import { solveShot } from './physics.js';

// Fixed court coordinates keep a nine-ball run comparable between headsets.
// Left-hand feeds mirror both the setter and the sequence on the sand.
export const SPIKE_COURT = {w:5.4,d:4};
export const SPIKE_START = 1.36;
export const ZONE_RADIUS = .76;
export const ZONE_Z = -2.46;
const order = [0,-1,1,1,0,-1,-1,1,0];
export const SPIKE_COUNT = order.length;
const clamp = THREE.MathUtils.clamp;
const smooth = THREE.MathUtils.smoothstep;
export const laneName = lane => ['Left','Middle','Right'][lane+1];
export const laneX = lane => lane*1.72;

function swinging(hand) {
  return !!hand && !hand.selecting && hand.vel.z<-.45 && hand.vel.lengthSq()>.75**2;
}

export function missTip(attempt) {
  if (!attempt) return 'Watch the ball drop into the ring';
  const {dx,dy,dz,ms}=attempt;
  if (Math.abs(dy)>.17 && Math.abs(dy)>=Math.abs(dx))
    return dy>0 ? 'Swing a little lower' : 'Lift your hand to the ring';
  if (Math.abs(dx)>.17)
    return dx>0 ? 'Move your swing to the left' : 'Move your swing to the right';
  if (dz>.17) return 'Bring your palm farther forward';
  if (Math.abs(ms)>65)
    return ms<0 ? 'Early swing • Wait for the drop' : 'Late swing • Start a little earlier';
  return 'Open your hand and swing through';
}

export function spikeGrade(shot, landing, inside, crossed, lane, attempt) {
  if (!shot) return {points:0,tip:missTip(attempt)};
  if (shot.kind!=='hand') return {points:0,tip:'Use one open hand above the shoulder'};
  if (!shot.swung) return {points:0,tip:'Swing forward through the ball'};
  if (!crossed || landing.z>=0) return {points:10,tip:shot.ms>70 ?
    'Start earlier and meet the ball higher' : 'Drive forward above the tape'};
  if (!inside) return {points:10,tip:Math.abs(landing.x)>SPIKE_COURT.w/2 ?
    'Turn your palm toward the middle' : 'Roll your wrist over the ball'};
  const dx = landing.x - laneX(lane), dz = landing.z - ZONE_Z;
  if (Math.hypot(dx,dz)<=ZONE_RADIUS) return {points:50,tip:'On target • Repeat that swing'};
  const tip = Math.abs(dx)>Math.abs(dz) ?
    (dx>0 ? 'Aim a little farther left' : 'Aim a little farther right') :
    (dz>0 ? 'Follow through for more depth' : 'Angle the strike slightly down');
  return {points:30,tip};
}

export class SpikeLab {
  constructor(eye, side='Right') {
    this.eye = clamp(eye,1.05,2.1);
    this.side = side;
    this.sign = side==='Left' ? -1 : 1;
    this.top = Math.max(1.02,this.eye-.26);
    this.records = [];
    this.score = 0;
    this.contact = new THREE.Vector3();
  }

  get done() { return this.records.length===SPIKE_COUNT; }
  get lane() { return this.sign*order[this.records.length]; }
  get hits() { return this.records.filter(r=>r.points===50).length; }
  get inBounds() { return this.records.filter(r=>r.points>=30).length; }
  get peak() { return this.records.reduce((n,r)=>r.points ? Math.max(n,r.shot.speed) : n,0); }

  prepare(game) {
    const {ai,ball}=game;
    this.timer = this.frameTime = 0;
    this.crossed = false;
    this.attempt = this.shot = null;
    this.targetLane = this.lane;
    this.contact.set(this.sign*.23,this.eye+.17,SPIKE_START-.54);
    game.phase = 'serve';
    game.serveStage = 'set';
    game.lastToucher = null;
    game.touchCooldown = game.contactIgnore = game.ignoreTimer = game.rallyTime = 0;
    game.touches.player = game.touches.ai = 0;
    ai.pos.set(-this.sign*1.05,.29);
    ai.target.copy(ai.pos);
    ai.facing = this.sign*1.12;
    ai.pose = 'hold';
    ai.poseTimer = 2;
    ball.vel.set(0,0,0);
    ball.spin.set(0,0,0);
    ball.pos.set(ai.pos.x+this.sign*.34,1.19,.47);
    ball.showMarker(null);
    ball.resetTrail();
    game.spikeGuide.prepare(this);
  }

  // The setter raises the ball between both palms. At release, commit to a
  // free flight through the striking window. No aim correction after release.
  updateSet(game,dt) {
    const {ai,ball}=game;
    this.timer+=dt;
    const lift=smooth(this.timer,.42,1.02);
    const release=clamp(this.eye+.29,1.56,1.96);
    ai.pose=lift>.34 && release>1.74 ? 'set' : 'hold';
    const reach=release>1.74 ? .26 : .36;
    ball.pos.set(ai.pos.x+this.sign*(.34+lift*(reach-.34)),1.19+(release-1.19)*lift,.47-.04*lift);
    if (this.timer<1.12) return;
    ai.poseTimer=.17;
    game.phase='rally';
    // A compact set keeps the descending ball in the headset's upper
    // field of view, including for a shorter player.
    const extra=[.033,0,-.026][Math.floor(this.records.length/3)];
    this.duration=Math.max(.425,.477+extra+(this.eye-1.6)*.23);
    ball.vel.copy(solveShot(ball.pos,this.contact,this.duration));
    game.audio.play('bump',ball.pos,.52);
  }

  // Estimate the nearest forward swing even on a miss. Use the palm
  // position one ball + palm radius behind the center of the marked window.
  // Interpolate across frames to avoid timing against the follow-through.
  observe(game,dt) {
    this.frameTime=dt;
    if (this.shot) return;
    const goal=this.contact, plane=goal.z+.18;
    for (const hand of game.input.hands) {
      if (!hand.active || !swinging(hand)) continue;
      const a=hand.palmPrev, b=hand.palm;
      if (a.z-b.z<.001) continue;
      const f=clamp((a.z-plane)/(a.z-b.z),0,1);
      const ms=1000*(game.rallyTime-(1-f)*dt-this.duration)/game.diff.timeScale;
      if (Math.abs(ms)>420) continue;
      const dx=a.x+f*(b.x-a.x)-goal.x, dy=a.y+f*(b.y-a.y)-goal.y;
      const dz=a.z+f*(b.z-a.z)-plane;
      const distance=dx*dx+dy*dy+dz*dz;
      if (distance<(this.attempt?.distance ?? .50**2)) {
        this.attempt={distance,dx,dy,dz,ms};
      }
    }
  }

  strike(game,{kind,hand,alpha=1}) {
    if (this.shot) return;
    const {ball,diff,rallyTime}=game;
    const time = rallyTime - (1-alpha)*this.frameTime;
    const swung=swinging(hand);
    this.shot = {kind,swung,x:ball.pos.x,z:ball.pos.z,
      ms: Math.round(1000*(time-this.duration)/diff.timeScale),
      speed: Math.round(ball.vel.length()*3.6)};
    game.lastToucher='player';
    game.touches.player=1;
    game.spikeGuide.window.visible=false;
  }

  land(game,inside) {
    const p=game.ball.pos;
    const grade=spikeGrade(this.shot,p,inside,this.crossed,this.targetLane,this.attempt);
    const result={...grade,shot:this.shot,lane:this.targetLane,x:p.x,z:p.z};
    this.records.push(result);
    this.score+=result.points;
    game.phase='point';
    game.pointTimer=2.05;
    const title={0:'Try again',10:'Contact',30:'In bounds',50:'On target'}[result.points];
    game.toast.show(title.toUpperCase()+(result.points ? '  +'+result.points : ''),result.tip,
      result.points>=30 ? '#8dffe1' : '#ffe5ae',1.97);
    if (result.points===50) {
      game.audio.play('cheer',null,.52);
      game.cheer=true;
    }
  }

  scoreboard(phase) {
    const round=this.records.length+(phase==='point' ? 0 : 1);
    return {kind:'other',title:`SPIKE   •   ${round} / ${SPIKE_COUNT}   •   ${laneName(this.targetLane).toUpperCase()}`,
      big:`${this.score} pts`,
      small:this.shot ? `${this.shot.speed} km/h   •   ${timing(this.shot.ms)}` : `Targets  ${this.hits}   •   ${this.side} hand`,
      hint:phase==='point' ? this.records.at(-1).tip : 'Stay in place • Meet the falling ball'};
  }
}

export function timing(ms) {
  return Math.abs(ms)<=65 ? 'On time' : Math.abs(ms)+' ms '+(ms<0 ? 'early' : 'late');
}

// One reusable sand decal, one transparent contact ring and one instanced
// trace of the actual outgoing flight. No canvas uploads during a swing.
export class SpikeGuide extends THREE.Group {
  constructor() {
    super();
    const canvas=document.createElement('canvas');
    canvas.width=1024;
    canvas.height=384;
    this.map=new THREE.CanvasTexture(canvas);
    this.map.colorSpace=THREE.SRGBColorSpace;
    this.map.anisotropy=4;
    const zones=new THREE.Mesh(new THREE.PlaneGeometry(5.4,5.4*384/1024),
      new THREE.MeshBasicMaterial({map:this.map,transparent:true,depthWrite:false,toneMapped:false}));
    zones.rotation.x=-Math.PI/2;
    zones.position.set(0,.013,ZONE_Z);
    zones.renderOrder=1;
    const torus=new THREE.RingGeometry(.130,.137,72);
    this.window=new THREE.Mesh(torus,new THREE.MeshBasicMaterial({
      color:0x9fe5ff,transparent:true,opacity:.8,depthWrite:false,toneMapped:false,side:THREE.DoubleSide,
    }));
    this.trail=new THREE.InstancedMesh(new THREE.SphereGeometry(.018,6,4),
      new THREE.MeshBasicMaterial({color:0x9afdeb,toneMapped:false}),48);
    this.trail.frustumCulled=false;
    this.trail.count=0;
    this.matrixScratch=new THREE.Matrix4();
    this.lastDot=new THREE.Vector3();
    this.add(zones,this.window,this.trail);
  }

  prepare(lab) {
    this.visible=true;
    this.window.visible=false;
    this.window.position.copy(lab.contact);
    this.window.lookAt(0,lab.eye,SPIKE_START);
    this.trail.count=0;
    this.trail.visible=false;
    if (lab.targetLane===this.lane) return;
    this.lane=lab.targetLane;
    const g=this.map.image.getContext('2d');
    g.clearRect(0,0,1024,384);
    for (const lane of [-1,0,1]) {
      const active=lane===this.lane;
      const x=512+laneX(lane)*1024/SPIKE_COURT.w;
      const radius=ZONE_RADIUS*1024/SPIKE_COURT.w;
      const circle = (r,color,width=0)=>{
        g.beginPath();
        g.arc(x,192,radius*r,0,Math.PI*2);
        if (width) {g.strokeStyle=color;g.lineWidth=width;g.stroke();}
        else {g.fillStyle=color;g.fill();}
      };
      circle(1,active ? '#093f57dc' : '#15395739');
      g.setLineDash(active ? [] : [13,11]);
      circle(.965,active ? '#8bfff3' : '#ffffffae',10);
      g.setLineDash([]);
      if (active) {
        circle(.78,'#11d7cc',4);
        circle(.38,'#89fff1',5);
        circle(.20,'#fff2bb');
      }
    }
    this.map.needsUpdate=true;
  }

  update(game) {
    const lab=game.spike, phase=game.phase;
    this.visible=!game.menu.visible;
    if (!this.visible) return;
    const reduced=game.settings.reduced;
    const left=lab.duration-game.rallyTime;
    this.window.visible=phase==='rally' && !lab.shot && left>-.12;
    if (this.window.visible) {
      this.window.scale.setScalar(reduced ? 1 : 1+Math.max(0,left)*.65);
      this.window.material.color.setHex(left>.10 ? 0xa2e7ff : 0x7affbb);
    }
    this.trail.visible=!reduced && !!lab.shot;
    if (!this.trail.visible || phase!=='rally' || this.trail.count>=48) return;
    const p=game.ball.pos;
    if (this.trail.count && p.distanceToSquared(this.lastDot)<.15**2) return;
    this.lastDot.copy(p);
    this.trail.setMatrixAt(this.trail.count++,this.matrixScratch.makeTranslation(p.x,p.y,p.z));
    this.trail.instanceMatrix.needsUpdate=true;
  }
}
