// VR-ban is használható 3D felület: neon üveg menü, LED kivetítős eredményjelző, felugró üzenetek
import * as THREE from 'three';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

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

function stripes(g,x,y,size,color) {
  g.save();
  g.translate(x,y);
  g.transform(1,0,-.32,1,0,0);
  g.fillStyle = color;
  for (let i=0; i<3; i++) g.fillRect(i*size*.43,0,size*.28,size);
  g.restore();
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

function drawHome(menu) {
  const {ctx:g, items, page, hover, art} = menu;
  const {canvas:{width:W,height:H}} = menu;
  g.clearRect(0,0,W,H);
  const bg = g.createLinearGradient(0,0,W,H);
  bg.addColorStop(0,'#102b47');
  bg.addColorStop(1,'#051324');
  box(g,8,8,W-16,H-16,bg,38,'#7091a8');
  stripes(g,76,68,46,gold);
  type(g,'BEACH CUP',145,90,`82px ${DISPLAY}`,white,510);
  const meta = page.meta;
  type(g,meta.scene, 1610,69,`42px ${DISPLAY}`,gold,730,'right');
  type(g,meta.score,1610,116,`600 31px ${FONT}`,'#d7e8f4',850,'right');

  function tile(index,x,y,w,h,fill) {
    menu.regions[index] = {x,y,w,h};
    const hot = index===hover;
    box(g,x,y,w,h,hot ? '#224666' : fill,22,hot ? gold : '#3a5873',hot?7:2);
    return hot;
  }
  const x = 56, y = 172, w = 673, h = 628;
  tile(0,x,y,w,h,navy);
  g.save();
  roundRect(g,x,y,w,h,22);
  g.clip();
  if (art.naturalWidth) {
    const sw = art.naturalHeight*w/h;
    g.drawImage(art,(art.naturalWidth-sw)*.89,0,sw,art.naturalHeight,x,y,w,h);
  }
  const fade = g.createLinearGradient(0,y,0,y+h);
  fade.addColorStop(0,'#06172e00');
  fade.addColorStop(.35,'#06172e0a');
  fade.addColorStop(.77,'#041429f4');
  fade.addColorStop(1,'#041429');
  g.fillStyle = fade;
  g.fillRect(x,y,w,h);
  box(g,x+28,y+28,224,66,'#091a32e8',13);
  drawIcon(g,'Beach Tour',x+70,y+62,gold);
  type(g,'CAREER',x+112,y+62,`37px ${DISPLAY}`,white,124);
  type(g,items[0].label.toUpperCase(),x+34,y+h-212,`100px ${DISPLAY}`,white,w-62);
  type(g,meta.tour,x+38,y+h-137,`600 36px ${FONT}`,'#e0ebf9',w-70);
  g.fillStyle = hover===0 ? '#fff1aa' : gold;
  g.fillRect(x,y+h-92,w,96);
  type(g,meta.cta,x+38,y+h-45,`50px ${DISPLAY}`,navy,w-154);
  type(g,'→',x+w-34,y+h-47,`bold 65px ${FONT}`,navy,72,'right');
  g.restore();
  if (hover===0) {
    roundRect(g,x,y,w,h,22);
    g.strokeStyle=gold;
    g.lineWidth=7;
    g.stroke();
  }

  const accents = ['#ffce3b','#53e4ce','#ff987e','#82c4ff'];
  for (let j=0; j<4; j++) {
    const item = items[j+1];
    const ax = 751+(j%2)*447, ay = y+Math.floor(j/2)*324;
    const accent = accents[j];
    const hot = tile(j+1,ax,ay,425,304,'#132f4d');
    g.save();
    roundRect(g,ax,ay,425,304,22);
    g.clip();
    g.translate(ax+66,ay+70);
    g.scale(1.42,1.42);
    drawIcon(g,item.label,0,0,hot ? gold : accent);
    g.restore();
    g.save();
    g.globalAlpha = hot ? .35 : .11;
    stripes(g,ax+327,ay+3,89,accent);
    g.restore();
    type(g,item.label.toUpperCase(),ax+34,ay+166,`62px ${DISPLAY}`,white,365);
    type(g,item.note,ax+36,ay+239,`600 35px ${FONT}`,'#c7daee',360);
  }

  const count = items.length-5;
  const span = (W-112+16)/count;
  for (let i=5;i<items.length;i++) {
    const ax = x+(i-5)*span, ay = 826, item = items[i];
    const hot = tile(i,ax,ay,span-16,122,'#0e243e');
    if (item.label==='Ball Locker') kitBall(g,meta.colors,ax+60,ay+61,34);
    else drawIcon(g,item.label,ax+60,ay+61,hot ? gold : '#a9cbdf');
    type(g,item.value || item.label,ax+107,ay+62,`bold 39px ${FONT}`,white,span-142);
  }
  const lines = page.subtitle.split('\n');
  lines.forEach((s,i)=>type(g,s,W/2,1027+(i-(lines.length-1)/2)*44,`600 34px ${FONT}`,'#c1d9e8',W-124,'center'));
  menu.tex.needsUpdate = true;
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
  }
  type(g,'Your touch',72,743,`bold 34px ${FONT}`,blue,215);
  type(g,'Opponent',950,743,`bold 34px ${FONT}`,red,200,'right');
  type(g,`${inside} in   /   ${total-inside} out`,512,743,`bold 38px ${FONT}`,white,415,'center');
  g.restore();
}

export class MenuPanel {
  constructor() {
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
    for (const [radius, color] of [[30,'#06152c'],[24,'#ffffff'],[16,'#07142b'],[10,'#ffce3b']]) {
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
    document.fonts.ready.then(() => { if (this.page) this.draw(); });
  }

  point(hand, hit) {
    const marker = this.pointers[hand.index];
    marker.visible = Boolean(hit);
    if (!hit) return;
    marker.position.set((hit.uv.x-.5)*this.width,(hit.uv.y-.5)*this.height,.003);
    const valid = hit.index>=0 && !this.items[hit.index].disabled;
    marker.material.opacity = valid ? 1 : .53;
    marker.scale.setScalar(hand.selecting ? .76 : 1);
  }

  show(page) {
    for (const p of this.pointers) p.visible = false;
    const layout = page.id === 'main' && (page.meta.xr || window.innerWidth >= window.innerHeight)
      ? this.wide : this.compact;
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

  drawStats(stats) {
    const g = this.ctx;
    const top = this.top - 192;
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    stats.forEach(([value, name], i) => {
      const x = 176 + i * 224;
      g.fillStyle = '#143450';
      roundRect(g, x - 106, top, 212, 150, 16);
      g.fill();
      g.fillStyle = '#ffd252';
      g.font = `900 49px ${FONT}`;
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
    g.font = `800 42px ${FONT}`;
    if (it.colors) {
      // Preview all three panel colors without allocating a 3D model per row.
      g.fillText(it.label, x + 135, y);
      kitBall(g,it.colors,x+75,y,37);
    } else {
      g.fillStyle = it.accent;
      roundRect(g, x + 20, y - 27, 11, 54, 6);
      g.fill();
      g.fillStyle = textColor;
      g.fillText(it.label, x + 58, y);
      g.font = `600 33px ${FONT}`;
      g.fillText(it.event, x + 248, y);
      g.font = '40px Arial';
      g.fillStyle = it.stars ? '#ffb326' : textColor;
      g.fillText('★'.repeat(it.stars) + '☆'.repeat(3 - it.stars), x + 512, y);
    }
    g.textAlign = 'right';
    g.font = `700 34px ${FONT}`;
    g.fillStyle = textColor;
    g.fillText(it.disabled && !it.colors ? 'Locked' : it.detail, x + width - 36, y);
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
    const subTop = 188 - (subLines.length - 1) * 21;
    this.top = Math.max(236, subLines.length ? subTop + subLines.length * 42 + 8 : 200);
    if (page.stats) this.top += 200;
    if (page.id === 'review') this.top = 668;
    if (page.chart) this.top = 808;
    const footH = page.footer ? 74 : 34;
    this.rowH = Math.min(104, Math.floor((Hc - 30 - this.top - footH) / Math.max(1, n)));
    const k = this.rowH / 104;
    const used = this.top + n * this.rowH + footH;
    const offset = page.id==='review' ? 0 : Math.max(0, Math.floor((Hc-used)/2)-10);
    this.top += offset;
    g.clearRect(0, 0, W, Hc);

    g.save();
    g.translate(0,offset);
    const bg = g.createLinearGradient(0, 0, W * .6, used);
    bg.addColorStop(0, '#112e49');
    bg.addColorStop(1, '#06172b');
    box(g,20,20,W-40,used-12,bg,35,'#7494ac',3);
    stripes(g,90,67,55,gold);
    type(g,page.title.toUpperCase(),181,95,`86px ${DISPLAY}`,white,W-244);
    if (subLines.length) {
      subLines.forEach((ln, i) => type(g,ln,68,subTop + i*42,`500 36px ${FONT}`,'#d2e8fa',W-136));
    }
    g.restore();

    g.textBaseline = 'middle';
    if (page.chart) drawChart(g,page.chart,offset);
    if (page.stats) this.drawStats(page.stats);
    this.items.forEach((it, i) => {
      const y = this.top + i * this.rowH;
      const bh = this.rowH - 16, x0 = 64, bw = W - 128;
      this.regions[i] = {x:x0,y,w:bw,h:bh};
      const hov = i === this.hover && !it.disabled;
      g.save();
      const active = it.primary || hov;
      const txt = it.disabled ? '#aec5da' : active ? navy : white;
      g.fillStyle = it.disabled ? '#0d2136' : hov ? '#dcf8ff' : it.primary ? gold : '#173653';
      roundRect(g, x0, y, bw, bh, 16);
      g.fill();
      if (!active && !it.disabled) {
        g.strokeStyle = '#40617e';
        g.lineWidth = 2;
        g.stroke();
      }
      g.restore();
      g.fillStyle = txt;
      const cy = y + bh / 2 + 2;
      g.font = `700 ${Math.round(44 * Math.max(0.82, k))}px ${FONT}`;
      const home = page.id === 'main';
      if (home) drawIcon(g, it.label, x0 + 60, cy - 2, active ? txt : '#ffcf46');
      if (home && it.value === undefined) {
        g.textAlign = 'left';
        g.fillText(it.label, x0 + 117, cy);
        if (it.note) {
          g.textAlign = 'right';
          g.fillStyle = active ? txt : '#c0d2f3';
          g.font = `600 32px ${FONT}`;
          g.fillText(it.note, x0 + bw - 38, cy, 340);
        } else {
          g.beginPath();
          g.moveTo(x0 + bw - 58, cy - 15);
          g.lineTo(x0 + bw - 44, cy - 2);
          g.lineTo(x0 + bw - 58, cy + 11);
          g.strokeStyle = active ? txt : '#bfceec';
          g.lineWidth = 5;
          g.stroke();
        }
      } else if (it.event || it.colors) {
        this.drawTourRow(it, x0, cy, bw, txt);
      } else if (it.complete !== undefined) {
        const color = hov ? navy : it.complete ? gold : '#abc8dd';
        type(g,it.complete ? '★' : '☆',x0+66,cy,'48px Arial',color,64,'center');
        type(g,it.label.toUpperCase(),x0+123,cy,`50px ${DISPLAY}`,txt,470);
        type(g,it.value,x0+bw-44,cy,`bold 44px ${FONT}`,hov ? navy : gold,210,'right');
      } else if (it.earned !== undefined) {
        g.textAlign = 'left';
        g.fillStyle = it.earned ? '#ffd45c' : '#c1d5eb';
        g.fillText((it.earned ? '★   ' : '☆   ') + it.label, x0 + 40, cy, bw - 80);
      } else if (it.value !== undefined) {
        g.textAlign = 'left';
        g.fillText(it.label, x0 + (home ? 117 : 40), cy);
        g.textAlign = 'right';
        g.font = `600 ${Math.round(38 * Math.max(0.85, k))}px ${FONT}`;
        const vx = x0 + bw - 74;
        const vw = Math.min(g.measureText(it.value).width, home ? 490 : 395);
        g.fillText(it.value, vx, cy, vw);
        // nyíl chipek
        g.fillStyle = hov ? 'rgba(28,15,46,0.85)' : 'rgba(62,232,255,0.9)';
        const tri = (x, dir) => {
          g.beginPath();
          g.moveTo(x + dir * 10, cy);
          g.lineTo(x - dir * 8, cy - 12);
          g.lineTo(x - dir * 8, cy + 12);
          g.closePath();
          g.fill();
        };
        tri(vx + 36, 1);
        tri(vx - vw - 30, -1);
        // Keep the entire back arrow clickable even for short values.
        this.regions[i].backEdge = vx-vw-12;
      } else {
        g.textAlign = 'center';
        g.fillText(it.label, W / 2, cy, bw - 48);
      }
    });
    if (page.footer) {
      g.textAlign = 'center';
      g.fillStyle = '#a9c3e6';
      g.font = `500 30px ${FONT}`;
      g.fillText(page.footer, W / 2, this.top + n * this.rowH + 30, W - 100);
    }
    this.tex.needsUpdate = true;
  }

  /** uv → gomb index (−1 ha semmi). */
  itemAt(uv) {
    if (!uv) return -1;
    const x = uv.x * this.canvas.width;
    const y = (1 - uv.y) * this.canvas.height;
    return this.regions.findIndex(b => x>=b.x && x<b.x+b.w && y>=b.y && y<b.y+b.h);
  }

  center(index) {
    const b = this.regions[index];
    return { x:(b.x+b.w/2)/this.canvas.width, y:1-(b.y+b.h/2)/this.canvas.height };
  }

  navigate(dx,dy) {
    const ids = this.items.map((it,i)=>it.disabled ? -1 : i).filter(i=>i>=0);
    if (!ids.length) return;
    if (!ids.includes(this.hover)) return this.setHover(ids[0]);
    const start = this.center(this.hover);
    let best = Infinity, next = this.hover;
    for (const id of ids) {
      const target = this.center(id);
      const x = (target.x-start.x)*this.width, y = (target.y-start.y)*this.height;
      const along = x*dx+y*dy, across = Math.abs(x*dy-y*dx);
      if (along <= .001) continue;
      const cost = along+across*1.6;
      if (cost < best) { best=cost; next=id; }
    }
    return this.setHover(next);
  }

  setHover(i) {
    if (i !== this.hover) { this.hover = i; this.draw(); return true; }
    return false;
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
  vec3 c = textureGrad(map, cid / uGrid, dFdx(vUv), dFdy(vUv)).rgb;
  vec2 f = fract(cells) - 0.5;
  float d = length(f);
  float px = max(fwidth(cells.x), fwidth(cells.y));
  float dotm = 1.0 - smoothstep(0.36 - px * 0.5, 0.36 + px * 0.5, d);
  float m = mix(dotm * 1.55, 0.62, smoothstep(0.35, 0.9, px));
  float scan = 0.96 + 0.04 * sin(vUv.y * 40.0 - uTime * 6.0);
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
      leg.castShadow = true;
      this.legs.push(leg);
      this.mesh.add(leg);
    }
    frame.castShadow = true;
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

  set(state) {
    this.state = state;
    const key = JSON.stringify(state);
    if (key === this._key) return;
    this._key = key;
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
      type(g,'SETS',512,60,`48px ${DISPLAY}`,gold,255,'center');
      type(g,`${state.ps}  –  ${state.as}`,512,133,`bold 72px ${FONT}`,white,272,'center');
      type(g,state.situation || `TO ${state.target}`,512,223,`53px ${DISPLAY}`,gold,277,'center');
    } else {
      glowText(state.title, 512, 66, `64px ${DISPLAY}`, '#ffd25a', 5);
      glowText(state.big, 512, 172, `108px ${DISPLAY}`, '#ffffff', 6);
      glowText(state.small || '', 512, 250, `600 38px ${FONT}`, '#9fe8ff', 8);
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
      lines.forEach((ln, i) => glowText(ln, 512, 330 + i * 40 - (lines.length - 1) * 20, `700 36px ${FONT}`, '#9dffc0', 8));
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
    box(g,26,30,972,196,'#05172def',24);
    stripes(g,76,63,38,color);
    type(g,text,512,sub ? 104 : 128,`${sub ? 90 : 108}px ${DISPLAY}`,color,748,'center');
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
