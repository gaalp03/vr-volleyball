// VR-ban is használható 3D felület: neon üveg menü, LED kivetítős eredményjelző, felugró üzenetek
import * as THREE from 'three';
import { BALL_R, LINE_WIDTH } from './config.js';
import { BLOCK_COUNT } from './blocks.js';
import { SPIKE_COURT, SPIKE_COUNT, ZONE_RADIUS, ZONE_Z, laneX, timing } from './spikes.js';
import { Glass } from './glass.js';

const FONT = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

function roundRect(g, x, y, w, h, r) {
  r = Math.min(r, h / 2, w / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function makeCanvasPlane(cw, ch, width, opts = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = cw; canvas.height = ch;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const height = (width * ch) / cw;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false,
    depthTest: opts.depthTest !== false, side: THREE.DoubleSide, fog: false,
  });
  // a tónusleképezés (ACES) kicsit tompít: ezt egyenlítjük ki
  mat.color.setScalar(opts.gain || 1.25);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  mesh.renderOrder = opts.renderOrder || 0;
  return { canvas, ctx, tex, mesh, width, height };
}

/** Kis röplabda ikon (adogató jelző, díszítés). */
function ballIcon(g, x, y, r) {
  g.save();
  g.translate(x, y);
  g.fillStyle = '#ffd23a';
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#1b4fc4';
  g.lineWidth = r * 0.16;
  for (let i = 0; i < 3; i++) {
    g.rotate((Math.PI * 2) / 3);
    g.beginPath(); g.arc(r * 0.95, 0, r * 0.95, Math.PI * 0.62, Math.PI * 1.38); g.stroke();
  }
  g.restore();
}

const DISPLAY = 'Barlow, Impact, sans-serif';

// All main actions have a 24-unit line icon. Draw on the existing menu texture
// so neither the number of draw calls nor the raycast geometry changes.
const icons = {
  Sun: 'M17 12A5 5 0 1 1 7 12A5 5 0 1 1 17 12 M12 2V4 M12 20V22 M2 12H4 M20 12H22 M5 5L6 6 M18 18L19 19 M5 19L6 18 M18 6L19 5',
  Sunset: 'M2 16H22 M5 20H19 M6 16A6 6 0 0 1 18 16 M12 3V6 M3 7L5 9 M21 7L19 9',
  Moon: 'M21 15A10 10 0 1 1 9 3A9 9 0 0 0 21 15Z',
  Safety: 'M12 2L21 6V12Q20 19 12 22Q4 19 3 12V6Z M8 12L11 15L16 9',
  'Beach Tour': 'M6 3H18V9A6 6 0 0 1 6 9Z M6 5H2Q2 12 7 12 M18 5H22Q22 12 17 12 M12 15V20 M7 21H17',
  'Quick Match': 'M14 2L4 14H11L10 22L20 9H13Z',
  'Daily Targets': 'M21 12A9 9 0 1 1 12 3 M17 12A5 5 0 1 1 12 7 M12 12L21 3 M16 8V4L19 1V5H23L20 8Z',
  'Serve Party': 'M11 8A4 4 0 1 1 3 8A4 4 0 1 1 11 8 M1 20V18Q7 11 13 18V20 M15 5A4 4 0 1 1 15 13 M17 16Q22 16 22 20',
  Practice: 'M6 15L10 3H14L18 15 M8 10H16 M4 16H20L22 21H2Z',
  Court: 'M2 5H22V19H2Z M12 5V19 M7 5V19 M17 5V19',
  'Ball Locker': 'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12 M12 12Q8 7 14 2 M12 12Q18 10 20 18 M12 12Q10 19 3 16 M6 20Q13 19 15 12 M22 10Q18 6 11 8 M7 4Q3 8 8 16',
  Settings: 'M2 6H5M10 6H22 M2 17H14M19 17H22 M10 6A2.5 2.5 0 1 1 5 6A2.5 2.5 0 1 1 10 6 M19 17A2.5 2.5 0 1 1 14 17A2.5 2.5 0 1 1 19 17',
  'How to Play': 'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12 M9 9C9 4 17 5 15 10Q12 12 12 14 M12 17V17.1',
  Recenter: 'M20 12A8 8 0 1 1 4 12A8 8 0 1 1 20 12 M12 1V7 M12 17V23 M1 12H7 M17 12H23',
};
const paths = new Map(Object.entries(icons).map(([id, path]) => [id, new Path2D(path)]));

function drawIcon(g, name, x, y, color) {
  const path = paths.get(name);
  if (!path) return;
  g.save();
  g.translate(x - 24, y - 24);
  g.scale(2, 2);
  g.strokeStyle = color;
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = 1.8;
  g.stroke(path);
  g.restore();
}

const gold = '#ffce3b', navy = '#07182c', white = '#f6faff';

function box(g, x,y,w,h, fill, radius=18, edge=null, weight=2) {
  roundRect(g,x,y,w,h,radius);
  g.fillStyle = fill;
  g.fill();
  if (edge) {
    g.lineWidth = weight;
    g.strokeStyle = edge;
    g.stroke();
  }
}

function type(g, title, x, y, font, color, width, align='left') {
  g.font = font;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(String(title),x,y,width);
}

// Show a shaded panel pattern using the equipped kit's three colors.
function kitBall(g, colors,x,y,r) {
  g.save();
  g.translate(x,y);
  g.rotate(-.27);
  g.scale(r,r);
  g.beginPath();
  g.arc(0,0,1,0,Math.PI*2);
  g.clip();
  g.fillStyle = colors[1];
  g.fillRect(-1,-1,2,2);
  for (let i=0; i<3; i++) {
    g.rotate(Math.PI*2/3);
    const panel = new Path2D('M0 0Q-.72 -.37 -.91 -.8L.6 -1.32Q.8 -.24 0 0');
    g.fillStyle = colors[i];
    g.fill(panel);
    g.strokeStyle = '#09122185';
    g.lineWidth = .018;
    g.stroke(panel);
    g.stroke(new Path2D('M-.5 -.26Q.03 -.35 .06 -1.03 M.24 -.09Q.59 -.43 .36 -.97'));
  }
  const shade = g.createRadialGradient(-.36,-.48,.06,0,0,1.05);
  shade.addColorStop(0,'#ffffff97');
  shade.addColorStop(.4,'#ffffff00');
  shade.addColorStop(.92,'#06162b80');
  shade.addColorStop(1,'#ffffff6b');
  g.fillStyle = shade;
  g.fillRect(-1,-1,2,2);
  g.restore();
}

// The print layer is redrawn only when content changes. Leave the space
// around every control transparent for the shader's rounded optical edge.
const accents = [
  ['#ffd07a','#f48348',[1,.29,.08]],
  ['#67f3ee','#0ba7af',[.02,.92,.89]],
  ['#ffa4c3','#e95d8b',[1,.17,.4]],
  ['#b2b4ff','#6874ef',[.36,.3,1]],
];

function bead(g, name, x, y, colors) {
  g.save();
  const grad = g.createLinearGradient(x-16,y-48,x+18,y+50);
  grad.addColorStop(0,colors[0]);
  grad.addColorStop(1,colors[1]);
  g.shadowColor = colors[1]+'55';
  g.shadowBlur = 32;
  g.shadowOffsetY = 9;
  box(g,x-48,y-48,96,96,grad,48);
  g.shadowColor='transparent';
  const gloss = g.createLinearGradient(x-12,y-48,x+12,y+48);
  gloss.addColorStop(0,'#ffffffee');
  gloss.addColorStop(.28,'#ffffff04');
  gloss.addColorStop(.73,'#ffffff00');
  gloss.addColorStop(1,'#ffffff66');
  box(g,x-47,y-47,94,94,gloss,48,'#ffffff70',2);
  g.shadowColor='#161c5040';
  g.shadowBlur=6;
  g.shadowOffsetY=3;
  g.translate(x,y);
  g.scale(1.12,1.12);
  drawIcon(g,name,0,0,'#fff');
  g.restore();
}

function arrow(g,x,y,size,color,stem=false) {
  g.save();
  g.translate(x,y);
  g.scale(size/24,size/24);
  g.lineJoin = g.lineCap = 'round';
  g.lineWidth = 2.4;
  g.strokeStyle = color;
  g.stroke(new Path2D(stem ? 'M-10 0H10 M2 -8L10 0L2 8' : 'M-4 -8L4 0L-4 8'));
  g.restore();
}

function drawHome(menu) {
  const {ctx:g, items, page, art, canvas:{width:W,height:H}} = menu;
  const meta = page.meta;
  g.clearRect(0,0,W,H);
  g.save();
  g.letterSpacing = '-2px';
  g.save();
  g.translate(99,93);
  g.scale(1.54,1.54);
  drawIcon(g,'Ball Locker',0,0,white);
  g.restore();
  type(g,'Beach Cup',154,97,`750 69px ${FONT}`,white,552);
  g.letterSpacing = '0px';
  type(g,meta.score,1252,96,`550 34px ${FONT}`,'#eef5ff',580,'right');
  const label = meta.scene;
  box(g,1302,52,312,84,'#12203c6b',42,'#ffffff55');
  drawIcon(g,label==='Night'?'Moon':label==='Sunset'?'Sunset':'Sun',1362,94,'#ffe0a6');
  type(g,label,1410,96,`650 35px ${FONT}`,white,175);

  const x = 56, y = 172, w = 673, h = 628;
  menu.regions[0] = {x,y,w,h,r:52};
  g.save();
  roundRect(g,x+6,y+6,w-12,h-12,47);
  g.clip();
  if (art.naturalWidth) {
    const sw = Math.min(art.naturalWidth, art.naturalHeight*w/h);
    g.drawImage(art,(art.naturalWidth-sw)*.89,0,sw,art.naturalHeight,x,y,w,h);
  }
  const fade = g.createLinearGradient(0,y,0,y+h);
  fade.addColorStop(0,'#06172e04');
  fade.addColorStop(.34,'#06172e00');
  fade.addColorStop(.68,'#07152bba');
  fade.addColorStop(1,'#061126ed');
  g.fillStyle = fade;
  g.fillRect(x,y,w,h);
  box(g,x+34,y+33,222,70,'#14223ba8',35,'#ffffff6b');
  drawIcon(g,'Beach Tour',x+81,y+69,'#ffde98');
  type(g,'Career',x+121,y+69,`650 32px ${FONT}`,white,116);
  g.letterSpacing = '-3px';
  type(g,items[0].label,x+44,y+h-260,`760 84px ${FONT}`,white,w-80);
  g.letterSpacing = '0px';
  type(g,meta.tour,x+48,y+h-187,`550 37px ${FONT}`,'#eff5ff',w-90);
  const cta = g.createLinearGradient(x,y+h-130,x,y+h-36);
  cta.addColorStop(0,'#fff');
  cta.addColorStop(.48,'#e1f4ff');
  cta.addColorStop(1,'#badaf5');
  box(g,x+40,y+h-131,w-80,94,cta,47,'#ffffffcf',3);
  type(g,meta.cta,x+85,y+h-82,`700 40px ${FONT}`,navy,w-220);
  arrow(g,x+w-105,y+h-84,45,navy,true);
  g.restore();

  for (let j=0; j<4; j++) {
    const item = items[j+1];
    const ax = 751+(j%2)*447, ay = y+Math.floor(j/2)*324;
    const accent = accents[j];
    menu.regions[j+1] = {x:ax,y:ay,w:425,h:304,r:50,tint:accent[2]};
    bead(g,item.label,ax+87,ay+83,accent);
    arrow(g,ax+366,ay+69,35,'#ffffffa8');
    g.letterSpacing = '-1.5px';
    type(g,item.label,ax+36,ay+187,`690 50px ${FONT}`,white,358);
    g.letterSpacing = '0px';
    type(g,item.note,ax+38,ay+246,`500 35px ${FONT}`,'#e4edf9',355);
  }

  const span = (W-112+16)/(items.length-5);
  for (let i=5;i<items.length;i++) {
    const ax = x+(i-5)*span, ay = 831, item = items[i];
    menu.regions[i] = {x:ax,y:ay,w:span-16,h:111,r:56};
    const title = item.value || item.label;
    g.font = `610 34px ${FONT}`;
    const tw = Math.min(g.measureText(title).width,span-122);
    const start = ax + (span-16-tw-65)/2;
    if (item.label==='Ball Locker') kitBall(g,meta.colors,start+24,ay+56,31);
    else drawIcon(g,item.label,start+24,ay+56,'#e2f5ff');
    type(g,title,start+65,ay+58,g.font,white,tw);
  }
  const tip = page.subtitle.replace('\n',' ');
  g.font = `500 32px ${FONT}`;
  const tw = Math.min(W-196,g.measureText(tip).width);
  drawIcon(g,'Safety',W/2-tw/2-34,1025,'#b4e8ff');
  type(g,tip,W/2-tw/2+12,1027,g.font,'#e9f4ff',tw);
  g.restore();
  menu.glass.layout(menu,{x:10,y:10,w:W-20,h:H-20,r:88});
  menu.tex.needsUpdate = true;
}

// Orthographic replay of the scoring instant. Use the actual court dimensions,
// tape width and ball radius. Only the contact point decides the call.
function drawLineReview(g, detail, offset) {
  const {w,d,x,z,edgeX,edgeZ,inside,call,by} = detail;
  const scale = Math.min(1150,680/(Math.abs(z-edgeZ)+.26),310/(Math.abs(x-edgeX)+.26));
  const X = courtZ => 512 - (courtZ-(z+edgeZ)/2)*scale;
  const Y = courtX => 461 + (courtX-(x+edgeX)/2)*scale;
  const px = X(z), py = Y(x);
  const tone = inside ? mint : coral;
  g.save();
  g.translate(0,offset);
  g.save();
  roundRect(g,64,233,896,452,38);
  g.clip();
  const surface = g.createLinearGradient(64,233,800,685);
  surface.addColorStop(0,'#38415a');
  surface.addColorStop(1,'#111f35');
  g.fillStyle = surface;
  g.fillRect(64,233,896,452);
  const left = X(d), top = Y(-w/2);
  g.fillStyle = '#187788';
  g.fillRect(left,top,2*d*scale,w*scale);
  const strip = Math.max(2,LINE_WIDTH*scale);
  g.strokeStyle = '#73d0eb';
  g.lineWidth = strip;
  g.strokeRect(left+strip/2,top+strip/2,2*d*scale-strip,w*scale-strip);
  // A 10 cm grid on close calls. Coarsen it on long misses.
  let cell = scale*.10;
  while (cell<48) cell *= 2;
  g.fillStyle = '#f6ffff17';
  for(let u=64+(X(edgeZ)-64)%cell;u<960;u+=cell) g.fillRect(u,233,1.8,452);
  for(let v=233+(Y(edgeX)-233)%cell;v<685;v+=cell) g.fillRect(64,v,896,1.8);
  const r = BALL_R*scale;
  g.beginPath();
  g.arc(px,py,r,0,Math.PI*2);
  g.fillStyle = '#0412245c';
  g.fill();
  g.strokeStyle = '#ebf8ffcc';
  g.lineWidth = 3;
  g.stroke();
  g.beginPath();
  g.moveTo(px,py);
  g.lineTo(X(edgeZ),Y(edgeX));
  g.strokeStyle = '#071629';
  g.lineWidth = 8;
  g.stroke();
  g.lineWidth = 4;
  g.strokeStyle = '#fcfcff';
  g.stroke();
  box(g,px-15,py-15,30,30,tone,15,navy,5);
  g.restore();
  type(g,call,70,744,textFace(38,670),tone,630);
  type(g,by,951,744,textFace(34),white,206,'right');
  g.restore();
}

function drawChart(g,chart,offset) {
  g.save();
  g.translate(0,offset);
  const dots = chart.visible;
  const total = dots.length, inside = dots.filter(d=>d.inside).length;
  box(g,64,236,896,452,'#06172b',22);
  box(g,141,303,742,320,'#20425a',2,'#99bcce',4);
  g.fillStyle = '#ffffff';
  g.fillRect(507,285,10,356);
  const blue = '#62dffc', red = '#ff8b79';
  for (const point of dots) {
    // The left baseline is the local player's end. Clamp long misses to
    // the outer margin, preserving whether the landing was in bounds.
    const x = 512 - THREE.MathUtils.clamp(point.z,-1.13,1.13)*371;
    const y = 463 + THREE.MathUtils.clamp(point.x,-1.26,1.26)*160;
    const color = point.hitter==='player' ? blue : red;
    g.beginPath();
    g.arc(x,y,13,0,Math.PI*2);
    g.strokeStyle = '#021629';
    g.lineWidth = 6;
    g.stroke();
    if (point.inside) { g.fillStyle=color; g.fill(); }
    else { g.strokeStyle=color; g.lineWidth=5; g.stroke(); }
    if (point===dots.at(-1)) {
      g.beginPath();
      g.arc(x,y,23,0,Math.PI*2);
      g.strokeStyle=white;
      g.lineWidth=3;
      g.stroke();
    }
  }
  type(g,'Your touch',72,743,`bold 34px ${FONT}`,blue,215);
  type(g,'Opponent',950,743,`bold 34px ${FONT}`,red,200,'right');
  type(g,`${inside} in   /   ${total-inside} out`,512,743,`bold 38px ${FONT}`,white,415,'center');
  g.restore();
}

const mint = '#85f3df', ice = '#9bdeff', coral = '#ffae97';
const textFace = (size,weight=580) => `${weight} ${size}px ${FONT}`;

// The plot is drawn once per page, beneath the same type layer as the buttons.
function drawReport(g, report, offset) {
  g.save();
  g.translate(0,offset);
  const x = 64, w = 896;
  box(g,x,232,w,200,'#06162b94',35,'#c7e9ff41');
  type(g,'Last 16 points',96,278,textFace(36,660),white,360);
  type(g,'You',686,278,textFace(32),mint,106);
  type(g,'Rival',842,278,textFace(32),coral,106);
  box(g,652,264,22,22,mint,11);
  box(g,808,264,22,22,coral,11);
  const step = 842/16;
  for (let i=0;i<16;i++) {
    const cx = 91+(i+.5)*step;
    const point = report.points[i];
    box(g,cx-17,327,34,70,'#e1f4ff12',17);
    if (!point) continue;
    const color = point.won ? mint : coral;
    const cy = point.won ? 344 : 380;
    box(g,cx-17,cy-17,34,34,color,17);
    if (point.server==='player') box(g,cx-7,cy-7,14,14,navy,7);
  }
  for (const [j,key] of ['player','ai'].entries()) {
    const {won,played} = report[key];
    const left = x + j*456;
    box(g,left,448,440,143,'#ffffff14',30,'#ffffff38');
    type(g,j ? 'Won receiving' : 'Won serving',left+28,487,textFace(32),white,380);
    type(g,played ? `${won} of ${played}` : '—',left+28,548,textFace(46,680),j ? ice : mint,380);
  }
  box(g,x,609,w,236,'#071c32a8',30,'#c7e9ff41');
  type(g,'Shots over the net',96,653,textFace(34,650),white,500);
  type(g,`Avg. hit  ${report.average} km/h`,928,653,textFace(31),ice,360,'right');
  const scale = 246/Math.max(1,...report.lanes);
  for (const [i,label] of ['Left','Center','Right'].entries()) {
    const left = 96+i*291;
    const amount = report.lanes[i];
    type(g,label,left,716,textFace(31),white,164);
    type(g,amount,left+246,716,textFace(34,690),mint,80,'right');
    box(g,left,747,246,14,'#deefff29',7);
    if (amount) box(g,left,747,amount*scale,14,mint,7);
  }
  const mix = `Forearm ${report.passes}   •   Sets ${report.sets}   •   One hand ${report.strikes}   •   Blocks ${report.blocks}`;
  type(g,mix,512,803,textFace(31),white,820,'center');
  g.restore();
}

function drawDrillGuide(g, page, offset) {
  const block = page.id==='block', spike = page.id==='spike';
  g.save();
  g.translate(0,offset);
  box(g,64,302,896,357,'#06162b94',36,'#c7e9ff41');
  type(g,spike ? 'Nine sets' : block ? 'Eight attacks' : 'First touch',101,355,textFace(40,650),white,360);
  type(g,`Best   ${page.drillBest} / ${spike ? SPIKE_COUNT*50 : block ? BLOCK_COUNT*50 : 500}`,922,355,textFace(36),ice,381,'right');
  const scores = spike ? [
    [50,mint,'Target','Land in the turquoise circle'],
    [30,ice,'In','Land in the far court'],
    [10,'#ffde90','Strike','Hit it with one hand'],
  ] : block ? [
    [50,mint,'Stuff','Land the block in their court'],
    [30,ice,'Over','Send the ball back over the net'],
    [10,'#ffde90','Touch','Meet the ball above the tape'],
  ] : [
    [50,mint,'Control','Keep the next touch within reach'],
    [30,ice,'Lift','Send the ball above your head'],
    [10,'#ffde90','Touch','Make contact with the serve'],
  ];
  for (const [i,[n,color,label,tip]] of scores.entries()) {
    const y = 436 + 81*i;
    box(g,96,y-29,93,58,color+'26',22);
    type(g,`+${n}`,143,y,textFace(35,660),color,80,'center');
    type(g,label,210,y,textFace(36,650),color,156);
    type(g,tip,382,y,textFace(33),white,542);
  }
  g.restore();
}

// Plan view of the selected landing. Distances use the same scale on both
// axes so the target circles match the scoring radius on the sand.
function drawSpikeReview(g,{lab,index},offset) {
  const {lane,shot,points,x,z} = lab.records[index];
  const tint = points===50 ? mint : points===30 ? ice : points ? gold : coral;
  g.save();
  g.translate(0,offset);
  box(g,64,234,896,493,'#06172cc4',38,'#b7dfff44');
  const scale=77, cx=337, net=576;
  const w=SPIKE_COURT.w*scale, depth=SPIKE_COURT.d*scale;
  const dot=(x,y,r,color,edge)=>{
    g.beginPath();
    g.arc(x,y,r,0,Math.PI*2);
    g.fillStyle=color;
    g.fill();
    if (edge) { g.strokeStyle=edge; g.lineWidth=4; g.stroke(); }
  };
  g.fillStyle='#775b47';
  g.fillRect(cx-w/2,net-depth,w,depth);
  g.fillStyle='#433e3c';
  g.fillRect(cx-w/2,net,w,105);
  g.strokeStyle='#fff5dc';
  g.lineWidth=4;
  g.strokeRect(cx-w/2,net-depth,w,depth);
  for (const l of [-1,0,1]) {
    const active=l===lane;
    dot(cx+laneX(l)*scale,net+ZONE_Z*scale,ZONE_RADIUS*scale,
      active ? '#115659' : '#ffffff11',active ? mint : '#ffffff52');
  }
  g.fillStyle='#cbe9ff';
  g.fillRect(cx-w/2-9,net-4,w+18,8);
  const markX=THREE.MathUtils.clamp(cx+x*scale,96,577);
  const markY=THREE.MathUtils.clamp(net+z*scale,253,694);
  if (shot) {
    const sx=cx+shot.x*scale, sy=net+shot.z*scale;
    g.beginPath();
    g.moveTo(sx,sy);
    g.lineTo(markX,markY);
    g.strokeStyle='#ffffffba';
    g.lineWidth=5;
    g.setLineDash([9,11]);
    g.stroke();
    g.setLineDash([]);
    dot(sx,sy,8,ice,navy);
  }
  dot(markX,markY,15,tint,navy);
  dot(markX,markY,5,navy);
  type(g,'Strike '+(index+1),630,303,textFace(36),white,275);
  type(g,points ? '+'+points+' pts' : 'Miss',630,373,textFace(60,710),tint,292);
  type(g,shot ? shot.speed+' km/h' : 'No contact',630,463,textFace(43,660),white,296);
  type(g,shot ? timing(shot.ms) : 'Try again',630,529,textFace(36),ice,287);
  box(g,623,581,299,84,'#ffffff14',28);
  type(g,'Peak  '+lab.peak+' km/h',772,623,textFace(32,640),white,273,'center');
  drawReceives(g,lab.records.map(r=>r.points),751);
  const width=896/lab.records.length;
  box(g,76+index*width,837,width-24,7,white,4);
  g.restore();
}

function drawReceives(g, history, y) {
  g.save();
  const width = 896/history.length;
  for (const [i,n] of history.entries()) {
    const x = 64+i*width;
    const tint = n===50 ? mint : n===30 ? ice : n===10 ? '#ffde90' : coral;
    box(g,x+5,y,width-10,81,'#07192b9c',25,tint+'78');
    type(g,n || '×',x+width/2,y+41,textFace(39,680),tint,width-18,'center');
  }
  g.restore();
}

// The hand check reuses the menu texture. Redraw only on a status change
// or a completed exercise, keeping the live rig at headset frame rate.
function drawHandPractice(g,practice,offset) {
  g.save();
  g.translate(0,offset);
  const states = practice ? [practice.left,practice.right] : ['Waiting','Waiting'];
  for (const [i,status] of states.entries()) {
    const x=64+i*458;
    const pinched=status==='Pinching';
    const color=pinched ? '#ffe19c' : status==='Tracked' ? mint : ice;
    box(g,x,282,438,189,'#061b32a6',37,color+'66');
    type(g,i ? 'Right hand' : 'Left hand',x+165,347,textFace(38,680),white,251);
    box(g,x+166,404,17,17,color,9);
    type(g,status,x+195,412,textFace(31),color,222);

    // Mirror the palm and knuckle chains as seen by the wearer.
    g.save();
    g.translate(x+83,383);
    g.scale(i ? -1 : 1,1);
    g.lineCap='round';
    g.lineJoin='round';
    g.lineWidth=7;
    g.strokeStyle=color;
    const fingers=[
      [[24,27],[41,9],[53,-10],pinched ? [46,-29] : [63,-23]],
      [[21,-7],[25,-31],pinched ? [39,-42] : [26,-51],pinched ? [46,-29] : [27,-65]],
      [[2,-13],[1,-40],[0,-60],[-1,-77]],
      [[-17,-10],[-21,-34],[-23,-51],[-24,-65]],
      [[-33,-3],[-40,-22],[-44,-35],[-47,-45]],
    ];
    g.beginPath();
    g.moveTo(-20,55);
    g.lineTo(-33,-3);
    for(const finger of [...fingers].reverse()) g.lineTo(...finger[0]);
    g.lineTo(17,55);
    g.closePath();
    g.fillStyle=color+'28';
    g.fill();
    g.stroke();
    for(const finger of fingers) {
      g.beginPath();
      g.moveTo(...finger[0]);
      for(let j=1;j<4;j++) g.lineTo(...finger[j]);
      g.stroke();
      for(const [x,y] of finger) {
        g.beginPath();g.arc(x,y,5,0,Math.PI*2);g.fillStyle=color;g.fill();
      }
    }
    g.restore();
  }

  if (!practice) {
    type(g,'The menu opens automatically.',512,552,textFace(38,660),white,891,'center');
    type(g,'Point and pinch to choose a game.',512,616,textFace(32,520),ice,888,'center');
    g.restore();
    return;
  }
  for (const [i,name] of ['Left pinch','Right pinch','Pass','Set'].entries()) {
    const done=practice.done & (1<<i);
    const x=64+227*i;
    box(g,x,498,215,100,done ? '#196459bd' : '#102942a6',26,done ? mint : '#ffffff47');
    box(g,x+24,527,35,35,done ? mint : '#06162b66',18,done ? null : '#b4cde8');
    type(g,done ? '✓' : i+1,x+41,545,textFace(25,730),done ? navy : ice,29,'center');
    type(g,name,x+72,547,textFace(30,610),done ? mint : white,127);
  }
  type(g,practice.hint,512,656,textFace(37,660),white,886,'center');
  type(g,'To serve, pinch and hold near the ball, then lift and release.',
    512,721,textFace(30,520),'#c3dff7',881,'center');
  g.restore();
}

export class MenuPanel {
  constructor(sky) {
    const p = makeCanvasPlane(1024, 1280, 1.05, { depthTest: false, renderOrder: 50, gain: 1.2 });
    Object.assign(this, p);
    // Keep a single raycast target. Swap only its geometry and canvas
    // between the mode selector and compact secondary pages.
    const wide = makeCanvasPlane(1680,1120,1.94,{depthTest:false,renderOrder:50});
    const surface = ({canvas,ctx,tex,width,height,mesh}) => {
      mesh.material.toneMapped = false;
      mesh.material.color.setScalar(1);
      return {canvas,ctx,tex,width,height,geometry:mesh.geometry,material:mesh.material};
    };
    this.glass = new Glass(this.mesh, sky);
    this.compact = surface(p);
    this.wide = surface(wide);
    this.art = document.getElementById('key-art');
    this.art.addEventListener('load', () => { if (this.page) this.draw(); });
    this.regions = [];
    // A small cursor lives on the panel, so a ray remains visible over
    // opaque UI. Moving it never repaints the 1680 px menu texture.
    const cursor = document.createElement('canvas');
    cursor.width = cursor.height = 64;
    const c = cursor.getContext('2d');
    for (const [radius, color] of [[31,'#03162d77'],[27,'#f8feff'],[20,'#11304dcc'],[13,'#c1f7ff']]) {
      c.beginPath(); c.arc(32,32,radius,0,Math.PI*2); c.fillStyle=color; c.fill();
    }
    const cursorMap = new THREE.CanvasTexture(cursor);
    cursorMap.colorSpace = THREE.SRGBColorSpace;
    const cursorGeo = new THREE.PlaneGeometry(.032,.032);
    this.pointers = [0,1].map(() => {
      const cursor = new THREE.Mesh(cursorGeo,new THREE.MeshBasicMaterial({
        map:cursorMap,transparent:true,depthWrite:false,depthTest:false,toneMapped:false,
      }));
      cursor.renderOrder = 52;
      cursor.visible = false;
      this.mesh.add(cursor);
      return cursor;
    });
    this.items = [];
    this.hover = -1;
    this.page = null;
    this.mesh.visible = false;
    this.rowH = 104;
    this.top = 250;
    // The local typeface may still be loading when the first texture is drawn.
    document.fonts.load('64px Barlow').catch(() => {});
    document.fonts.ready.then(() => { if (this.page) this.draw(); });
  }

  point(hand, hit) {
    const marker = this.pointers[hand.index];
    marker.visible = Boolean(hit);
    if (!hit) return;
    marker.position.set((hit.uv.x-.5)*this.width,(hit.uv.y-.5)*this.height,.003);
    const valid = hit.index>=0 && !this.items[hit.index].disabled;
    if (valid) this.glass.u.focus.value.set((hit.uv.x-.5)*this.canvas.width,(hit.uv.y-.5)*this.canvas.height);
    marker.material.opacity = valid ? 1 : .53;
    marker.scale.setScalar(hand.selecting ? .76 : 1);
  }

  show(page) {
    for (const p of this.pointers) p.visible = false;
    const layout = page.id === 'main' ? this.wide : this.compact;
    const {geometry, material, ...surface} = layout;
    this.mesh.geometry = geometry;
    this.mesh.material = material;
    Object.assign(this,surface);
    this.page = page;
    this.items = page.items;
    this.hover = -1;
    this.mesh.visible = true;
    this.draw();
  }

  hide() { this.mesh.visible = false; this.page = null; }

  get visible() { return this.mesh.visible; }

  drawStats(stats, top) {
    const g = this.ctx;
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    stats.forEach(([value, name], i) => {
      const x = 176 + i * 224;
      box(g,x-106,top,212,150,'#ffffff17',32,'#ffffff45');
      g.fillStyle = '#b7ebff';
      g.font = `730 49px ${FONT}`;
      g.fillText(String(value), x, top + 55, 190);
      g.font = `600 28px ${FONT}`;
      g.fillStyle = '#d7e8ff';
      g.fillText(name, x, top + 112, 190);
    });
    g.restore();
  }

  drawTourRow(it, x, y, width, textColor) {
    const g = this.ctx;
    g.save();
    g.textAlign = 'left';
    g.fillStyle = textColor;
    g.font = `690 40px ${FONT}`;
    if (it.colors) {
      // Preview all three panel colors without allocating a 3D model per row.
      g.fillText(it.label, x + 135, y);
      kitBall(g,it.colors,x+75,y,37);
    } else {
      g.fillStyle = it.accent;
      roundRect(g, x + 26, y - 21, 10, 42, 5);
      g.fill();
      g.fillStyle = textColor;
      g.fillText(it.label, x + 58, y);
      g.font = `600 33px ${FONT}`;
      g.fillText(it.event, x + 230, y, 258);
      g.font = '40px Arial';
      g.fillStyle = it.stars ? '#ffb326' : textColor;
      g.fillText('★'.repeat(it.stars) + '☆'.repeat(3 - it.stars), x + 512, y);
    }
    g.textAlign = 'right';
    g.font = `700 34px ${FONT}`;
    g.fillStyle = textColor;
    g.fillText(it.disabled && !it.colors ? 'Locked' : it.detail, x + width - 36, y, it.colors ? 340 : 215);
    g.restore();
  }

  draw() {
    const g = this.ctx;
    const W = this.canvas.width, Hc = this.canvas.height;
    const page = this.page;
    this.regions.length = 0;
    if (this.canvas === this.wide.canvas) return drawHome(this);
    const n = this.items.length;
    const subLines = page.subtitle ? String(page.subtitle).split('\n') : [];
    const subTop = 182;
    this.top = Math.max(236, subLines.length ? subTop + subLines.length * 42 + 8 : 200);
    if (page.stats) this.top += 200;
    if (page.id === 'review') this.top = 668;
    if (page.chart || page.detail) this.top = 808;
    if (page.report || page.spike) this.top = 876;
    if (page.practice) this.top = 786;
    if (page.id==='hand-start') this.top = 705;
    if (page.drillBest!==undefined) this.top = 699;
    if (page.history) this.top += 104;
    const footH = page.footer ? 74 : 34;
    this.rowH = Math.min(104, Math.floor((Hc - 30 - this.top - footH) / Math.max(1, n)));
    const k = this.rowH / 104;
    const used = this.top + n * this.rowH + footH;
    const offset = page.id==='review' ? 0 : Math.max(0, Math.floor((Hc-used)/2)-10);
    this.top += offset;
    g.clearRect(0, 0, W, Hc);

    g.save();
    g.translate(0,offset);
    g.letterSpacing = '-2px';
    type(g,page.title,66,95,`720 69px ${FONT}`,white,W-130);
    g.letterSpacing = '0px';
    if (subLines.length) {
      subLines.forEach((ln, i) => type(g,ln,68,subTop + i*42,`490 34px ${FONT}`,'#e4efff',W-136));
    }
    g.restore();

    g.textBaseline = 'middle';
    if (page.detail) drawLineReview(g,page.detail,offset);
    if (page.chart) drawChart(g,page.chart,offset);
    if (page.stats) this.drawStats(page.stats, this.top - (page.history ? 296 : 192));
    if (page.drillBest!==undefined) drawDrillGuide(g,page,offset);
    if (page.history) drawReceives(g,page.history,this.top-116);
    if (page.report) drawReport(g,page.report,offset);
    if (page.spike) drawSpikeReview(g,page.spike,offset);
    if (page.practice || page.id==='hand-start') drawHandPractice(g,page.practice,offset);
    this.items.forEach((it, i) => {
      const y = this.top + i * this.rowH;
      const bh = this.rowH - 16, x0 = 64, bw = W - 128;
      this.regions[i] = {x:x0,y,w:bw,h:bh,r:bh/2,finish:it.disabled ? 3 : it.primary ? 2 : 1};
      const txt = it.disabled ? '#c1d0e7' : it.primary ? navy : white;
      g.fillStyle = txt;
      const cy = y + bh / 2 + 1;
      g.font = `620 ${Math.round(40 * Math.max(0.82, k))}px ${FONT}`;
      if (it.event || it.colors) {
        this.drawTourRow(it, x0, cy, bw, txt);
      } else if (it.complete !== undefined) {
        const color = it.complete ? gold : '#abc8dd';
        type(g,it.complete ? '★' : '☆',x0+66,cy,'48px Arial',color,64,'center');
        type(g,it.label,x0+123,cy,`660 42px ${FONT}`,txt,470);
        type(g,it.value,x0+bw-44,cy,`bold 44px ${FONT}`,'#bdeaff',210,'right');
      } else if (it.earned !== undefined) {
        g.textAlign = 'left';
        g.fillStyle = it.earned ? '#ffd45c' : '#c1d5eb';
        g.fillText((it.earned ? '★   ' : '☆   ') + it.label, x0 + 40, cy, bw - 80);
      } else if (it.value !== undefined) {
        if (it.value === 'On' || it.value === 'Off') {
          const on = it.value === 'On';
          type(g,it.label,x0+42,cy,g.font,txt,bw-290);
          type(g,it.value,x0+bw-148,cy,`560 32px ${FONT}`,txt,92,'right');
          box(g,x0+bw-126,cy-24,90,48,on?'#2ac782':'#06152c77',24,'#ffffff50');
          box(g,x0+bw-(on?79:121),cy-19,38,38,'#f8fdff',19);
          return;
        }
        const titleFont = g.font;
        g.font = `570 ${Math.round(36 * Math.max(0.85, k))}px ${FONT}`;
        const vx = x0 + bw - 78;
        const vw = Math.min(g.measureText(it.value).width,361);
        type(g,it.value,vx,cy,g.font,it.disabled ? txt : '#c9edff',vw,'right');
        type(g,it.label,x0+42,cy,titleFont,txt,vx-vw-x0-105);
        if (!it.disabled) {
          arrow(g,vx+36,cy,30,'#d0efff');
          arrow(g,vx-vw-30,cy,-30,'#d0efff');
        }
        // Keep the entire back arrow clickable even for short values.
        this.regions[i].backEdge = vx-vw-12;
      } else {
        g.textAlign = 'center';
        g.fillText(it.label, W / 2, cy, bw - 80);
        if (it.label==='Back') arrow(g,x0+51,cy,-36,txt);
        else if (!it.primary && !it.disabled) arrow(g,x0+bw-51,cy,32,'#d8eaff');
      }
    });
    if (page.footer) {
      g.textAlign = 'center';
      g.fillStyle = '#a9c3e6';
      g.font = `500 30px ${FONT}`;
      g.fillText(page.footer, W / 2, this.top + n * this.rowH + 30, W - 100);
    }
    this.glass.layout(this,{x:20,y:20+offset,w:W-40,h:used-12,r:69});
    this.tex.needsUpdate = true;
  }

  /** uv → gomb index (−1 ha semmi). */
  itemAt(uv) {
    if (!uv) return -1;
    const x = uv.x * this.canvas.width;
    const y = (1 - uv.y) * this.canvas.height;
    return this.regions.findIndex(b => {
      // Ignore the transparent area outside the lens's rounded corners.
      const r = Math.min(b.r,b.w/2,b.h/2);
      const dx = Math.max(0, Math.abs(x-b.x-b.w/2)-b.w/2+r);
      const dy = Math.max(0, Math.abs(y-b.y-b.h/2)-b.h/2+r);
      return dx*dx+dy*dy<=r*r;
    });
  }

  center(index) {
    const b = this.regions[index];
    return { x:(b.x+b.w/2)/this.canvas.width, y:1-(b.y+b.h/2)/this.canvas.height };
  }

  setHover(i, dt, reduced) {
    this.hover = i;
    this.glass.update(this, dt, reduced);
  }

  /** Bal/jobb oldali kattintás – értékek visszaléptetéséhez. */
  sideAt(uv) {
    const b = this.regions[this.itemAt(uv)];
    return uv && uv.x*this.canvas.width < (b?.backEdge ?? this.canvas.width/2) ? -1 : 1;
  }
}

// LED fal: a vászon tartalma pixelenként (LED pontokként) jelenik meg, távolról simán összemosódik
const LED_VS = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const LED_FS = /* glsl */`
uniform sampler2D map;
uniform vec2 uGrid;
uniform float uGain;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 cells = vUv * uGrid;
  vec2 cid = floor(cells) + 0.5;
  float px = max(fwidth(cells.x), fwidth(cells.y));
  // Once an LED spans fewer than two pixels, sample the continuous glyph.
  float distanceFade = smoothstep(.3, .65, px);
  vec2 uv = mix(cid/uGrid, vUv, distanceFade);
  vec3 c = textureGrad(map, uv, dFdx(vUv), dFdy(vUv)).rgb;
  vec2 f = fract(cells) - 0.5;
  float d = length(f);
  float dotm = 1.0 - smoothstep(0.36 - px * 0.5, 0.36 + px * 0.5, d);
  float m = mix(dotm * 1.55, 0.68, distanceFade);
  float scan = 1.0 + (1.-distanceFade) * 0.04 * sin(vUv.y * 40.0 - uTime * 6.0);
  vec3 col = c * m * uGain * scan + vec3(0.004, 0.006, 0.01);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Eredményjelző: LED kivetítő fém kerettel és lábakkal. */
export class Scoreboard {
  constructor() {
    const cw = 1024, ch = 400;
    const canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    const SW = 2.4, SH = (SW * ch) / cw;
    this.SW = SW; this.SH = SH;
    this.mesh = new THREE.Group();
    this.screenMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.tex }, uGrid: { value: new THREE.Vector2(384, 150) }, uGain: { value: 2.1 }, uTime: { value: 0 } },
      vertexShader: LED_VS, fragmentShader: LED_FS, fog: false,
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), this.screenMat);
    screen.position.z = 0.061;
    this.screen = screen;
    const metal = new THREE.MeshStandardMaterial({ color: 0x252a33, metalness: 0.75, roughness: 0.38 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(SW + 0.18, SH + 0.18, 0.12), metal);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(SW + 0.18, 0.045, 0.125), new THREE.MeshStandardMaterial({
      color: 0x101010, emissive: new THREE.Color(1.0, 0.55, 0.15), emissiveIntensity: 2.2,
    }));
    strip.position.y = -SH / 2 - 0.09;
    const top = new THREE.Mesh(new THREE.BoxGeometry(SW + 0.18, 0.03, 0.125), new THREE.MeshStandardMaterial({
      color: 0x101010, emissive: new THREE.Color(0.2, 0.8, 1.2), emissiveIntensity: 2.0,
    }));
    top.position.y = SH / 2 + 0.09;
    this.legs = [];
    const legGeo = new THREE.CylinderGeometry(0.05, 0.06, 1, 12);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, metal);
      leg.position.x = s * SW * 0.36;
      leg.position.z = -0.02;
      this.legs.push(leg);
      this.mesh.add(leg);
    }
    this.mesh.add(frame, screen, strip, top);
    this.state = null;
  }

  /** Elhelyezés: a lábak mindig a földig érnek. */
  place(x, y, z, s) {
    this.mesh.position.set(x, y, z);
    this.mesh.scale.setScalar(s);
    const legTop = -this.SH / 2 - 0.09;
    const len = Math.max(0.1, y / s + legTop);
    for (const L of this.legs) {
      L.scale.y = len;
      L.position.y = legTop - len / 2;
    }
  }

  update(dt) { this.screenMat.uniforms.uTime.value += dt; }

  matches(next) {
    for (const key in next) if (next[key] !== this.state[key]) return false;
    for (const key in this.state) if (!(key in next)) return false;
    return true;
  }

  set(state) {
    // Only primitive fields reach the board. Skip serializing text and
    // allocating a cache key for every frame of an unchanged rally.
    if (this.state && this.matches(state)) return;
    this.state = state;
    const g = this.ctx;
    const W = 1024, H = 400;
    g.fillStyle = '#000000';
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    const glowText = (txt, x, y, font, color, blur = 18) => {
      g.save();
      g.font = font;
      g.shadowColor = color;
      g.shadowBlur = blur;
      g.fillStyle = color;
      g.fillText(txt, x, y, W - 80);
      g.restore();
    };
    if (state.kind === 'match') {
      const panel = (x,label,score,color,serving) => {
        box(g,x,15,350,253,'#0c2036',16);
        g.fillStyle = color;
        g.fillRect(x+12,15,326,10);
        type(g,label,x+175,67,`62px ${DISPLAY}`,color,297,'center');
        type(g,score,x+175,171,`172px ${DISPLAY}`,white,207,'center');
        if (serving) ballIcon(g,x+305,174,23);
      };
      panel(8,'YOU',state.p,'#67d9ff',state.server==='player');
      panel(666,state.opponent,state.a,'#ff8b72',state.server==='ai');
      type(g,'SETS',512,60,`58px ${DISPLAY}`,gold,255,'center');
      type(g,`${state.ps}  –  ${state.as}`,512,133,`bold 72px ${FONT}`,white,272,'center');
      type(g,state.situation || `TO ${state.target}`,512,223,`62px ${DISPLAY}`,gold,277,'center');
    } else {
      glowText(state.title, 512, 66, `64px ${DISPLAY}`, '#ffd25a', 5);
      glowText(state.big, 512, 172, `108px ${DISPLAY}`, '#ffffff', 6);
      glowText(state.small || '', 512, 250, `700 48px ${FONT}`, '#c0f1ff', 2);
      ballIcon(g, 80, 66, 26);
      ballIcon(g, W - 80, 66, 26);
    }
    // alsó futó sáv
    const bar = g.createLinearGradient(0, 0, W, 0);
    bar.addColorStop(0, 'rgba(62,232,255,0.0)');
    bar.addColorStop(0.5, 'rgba(62,232,255,0.8)');
    bar.addColorStop(1, 'rgba(62,232,255,0.0)');
    g.fillStyle = bar;
    g.fillRect(40, 282, W - 80, 3);
    if (state.hint) {
      const lines = state.hint.split('\n');
      lines.forEach((ln, i) => glowText(ln, 512, 340 + i * 49 - (lines.length - 1) * 25, `700 ${lines.length>1 ? 44 : 52}px ${FONT}`, '#baffd5', 2));
    } else {
      glowText('BEACH CUP   /   PRO SERIES', 512, 334, `51px ${DISPLAY}`, '#ffd243', 2);
    }
    this.tex.needsUpdate = true;
  }
}

const backOut = (x) => {
  const c1 = 1.9, c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

/** Felugró üzenet ("Kint!", "Pont!", stb.) – neon felirat, rugós megjelenés. */
export class Toast {
  constructor() {
    const p = makeCanvasPlane(1024, 256, 1.7, { depthTest: false, renderOrder: 40, gain: 1.25 });
    Object.assign(this, p);
    this.mesh.visible = false;
    this.timer = 0;
    this.age = 0;
  }

  show(text, sub = '', color = '#ffffff', seconds = 2) {
    const g = this.ctx;
    g.clearRect(0, 0, 1024, 256);
    g.save();
    const shade = g.createLinearGradient(0,30,0,226);
    shade.addColorStop(0,'#304d6bcf');
    shade.addColorStop(.6,'#08172bef');
    shade.addColorStop(1,'#183351ec');
    box(g,26,30,972,196,shade,88,'#d9f3ffb3',3);
    type(g,text,512,sub ? 98 : 128,`730 ${sub ? 66 : 78}px ${FONT}`,color,825,'center');
    g.restore();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (sub) {
      g.font = `600 44px ${FONT}`;
      g.fillStyle = '#e8eefc';
      g.fillText(sub, 512, 182, 870);
    }
    this.tex.needsUpdate = true;
    this.mesh.visible = true;
    this.timer = seconds;
    this.age = 0;
  }

  update(dt) {
    if (!this.mesh.visible) return;
    this.timer -= dt;
    this.age += dt;
    const x = Math.min(1, this.age / 0.25);
    const k = this.reduced ? 1 : 0.84 + 0.16 * backOut(x);
    const scale = k * (this.size || 1);
    this.mesh.scale.set(scale, scale, 1);
    this.mesh.material.opacity = Math.min(1, this.timer * 3.5, this.age * 8);
    if (this.timer <= 0) this.mesh.visible = false;
  }
}
