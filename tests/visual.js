() => {
  const g = window.__game;
  const check = (v, why) => { if (!v) throw new Error(why); };
  const tracks = g.fx.footprints;
  const head = g.input.head.clone().set(0,1.6,2);
  const input = {head, fwd:g.input.fwd, right:g.input.right};
  const hidden = {root:{visible:false}};
  tracks.clear();
  tracks.update(.02,true,input,hidden);
  head.z = 1.99;
  tracks.update(.02,true,input,hidden);
  head.z = 4;
  tracks.update(.02,true,input,hidden);
  check(tracks.mesh.count === 0, 'Head bob and recenter must not leave prints');
  for (let i=0; i<51; i++) {
    head.x = i%2 ? 0 : .5;
    tracks.update(.02,true,input,hidden);
  }
  check(tracks.mesh.count === 40, 'Footprint pool must be bounded');
  check(tracks.data.getY(3) === -tracks.data.getY(4), 'Alternating footprints');
  const ball = g.ball;
  const {reduced,arcade} = ball;
  ball.reduced = ball.arcade = false;
  const position = ball.pos.clone();
  ball.compress(position.clone().set(.5,1,-1),17);
  ball.updateVisual(.016,0);
  check(ball.compression>0 && Math.abs(ball.mesh.matrix.determinant()-1)<1e-5,'Volume-preserving impact');
  check(position.distanceTo(ball.pos)===0 && position.setFromMatrixPosition(ball.mesh.matrix).distanceTo(ball.pos)<1e-6,'Collision center');
  for(let i=0;i<10;i++)ball.updateVisual(.016,i*.016);
  check(!ball.compression && !ball.glow.visible && !ball.trail.visible,'Sport ball recovery');
  const velocity = ball.vel.clone(), visible = ball.mesh.visible;
  ball.setVisible(true);
  ball.vel.set(12,1,1);
  ball.updateVisual(.016,.2);
  check(ball.trail.visible && !ball.glow.visible && ball.trailMat.uniforms.uAlpha.value<.2,'Faint Sport trail');
  ball.reduced = true;
  ball.updateVisual(.016,.22);
  check(!ball.trail.visible && !ball.glow.visible, 'Reduced effects hide the trail');
  ball.setVisible(visible);
  ball.vel.copy(velocity);
  ball.reduced = reduced;
  ball.arcade = arcade;

  const fx = g.fx;
  const oldReduction = fx.reduced;
  fx.setReduced(true);
  fx.sand(position,position.clone().set(8,-3,0));
  const stamp = fx.craterStamp;
  check(!fx.soft.queue.length && stamp.scale.z>stamp.scale.x && Math.abs(stamp.rotation.y-Math.PI/2)<.01,'Reduced effects preserve directional marks only');
  fx.sand(position,position.clone().set(0,-8,0));
  check(stamp.scale.z===stamp.scale.x,'Vertical impact is circular');
  fx.kickSand(0,0,g.ai.vel);
  check(!fx.soft.queue.length,'Reduced effects hide sand spray');
  fx.setReduced(false);
  fx.kickSand(0,0,g.ai.vel);
  check(fx.soft.queue.length>0 && fx.soft.queue.length<=9, 'Bounded foot spray');
  fx.setReduced(true);
  fx.setReduced(oldReduction);
  fx.update(.016);
  check(fx.craters.count>0 && fx.craterAlpha[0]===1, 'Visible impact marks');
  const idle=fx.soft.bb.aPos.version;
  fx.update(13);
  check(!fx.craters.count && !fx.craterIdx && idle===fx.soft.bb.aPos.version, 'Expired marks and idle spray');

  const menu = g.menu;
  g.showMain();
  const glass = menu.glass;
  const verifyLayout = () => {
    check(glass.mesh.geometry.instanceCount === menu.items.length+1, 'One lens per button plus the frame');
    for (const [i,r] of menu.regions.entries()) {
      check(menu.itemAt(menu.center(i))===i, 'Missing button centre');
      const corner = {x:(r.x+1)/menu.canvas.width, y:1-(r.y+1)/menu.canvas.height};
      check(menu.itemAt(corner)===-1,'Transparent corners must not grab the ray');
      const a = glass.rect;
      check(Math.abs(a.getX(i+1) - (r.x+r.w/2-menu.canvas.width/2))<.01
        && Math.abs(a.getY(i+1) - (menu.canvas.height/2-r.y-r.h/2))<.01, 'Lens and text registration');
    }
  };
  verifyLayout();
  const upload = menu.tex.version;
  menu.point({index:0}, {index:1,uv:menu.center(1)});
  menu.setHover(1,1/72,false);
  const energy = glass.lens.getZ(2);
  check(energy>0 && energy<1 && glass.u.motion.value===1,'Smooth focus');
  menu.setHover(2,1/72,true);
  check(glass.lens.getZ(2)===0 && glass.lens.getZ(3)===1 && !glass.u.motion.value,'Reduced effects');
  check(menu.tex.version===upload,'Hover uploaded a new menu texture');
  g.showHandPractice();
  verifyLayout();
  const handUpload=menu.tex.version;
  g.updateMenu(1/72);
  check(menu.tex.version===handUpload, 'Stable hand status must not repaint the panel');
  g.showSettings();
  verifyLayout();
  const row=menu.regions.find(r=>r.backEdge);
  const side=offset=>menu.sideAt({x:(row.backEdge+offset)/menu.canvas.width,y:1-(row.y+row.h/2)/menu.canvas.height});
  check(side(-18)===-1 && side(36)===1,'Both setting directions');
  g.showSettings(true);
  verifyLayout();
  g.showMain();
  const body = g.ai.athlete.rig.body;
  const weights = body.geometry.attributes.skinWeight;
  check(body.skeleton.bones.length === 14, 'Opponent skeleton');
  for (let i=0; i<weights.count; i++) {
    check(Math.abs(weights.getX(i)+weights.getY(i)-1)<1e-5, 'Invalid skin weights');
  }
  for (const [quality, time] of [['normal','day'],['high','night'],['high','sunset'],['normal','night']]) {
    const w = g.world;
    const reflection=g.scene.environment;
    w.setQuality(quality);
    w.setTimeOfDay(time);
    check(g.scene.environment===reflection, 'Reuse the environment target on lighting changes');
    menu.setHover(1,1/60,time==='night');
    check(glass.u.sky.value===g.scene.background, 'Updated menu sky');
    g.renderer.render(g.scene,g.camera);
    const lights = g.scene.children.filter(c => c.isSpotLight && c.visible);
    check(lights.length === (quality === 'high' && time === 'night' ? 2 : 0), 'Floodlight state');
    check(w.sun.castShadow === (quality==='high' && time!=='night'), 'Daylight shadows only');
    const front = w.sections.find(s=>s.front);
    check(front.mesh.geometry.index.count>w.spectators[quality].index.count, 'Extra detail in the front seats');
    check(w.sections.length===4 && w.sections.every(s => s.mesh.geometry===s.variants[quality] &&
      s.mesh.count <= w.view.batches.get(s.mesh).length && w.view.batches.get(s.mesh).length <= s.capacity &&
      s.variants.normal.attributes.iPar===s.variants.high.attributes.iPar), 'Spectator batches');
    check(g.renderer.info.render.triangles > 0, 'Empty scene');
    check(body.skeleton.boneMatrices.every(Number.isFinite), 'Non-finite opponent pose');
    check(g.renderer.info.programs.every(p => p.diagnostics?.runnable !== false), 'Shader compile error');
  }
  tracks.update(23,true,input,hidden);
  check(tracks.mesh.count === 0, 'Old footprints should expire');
}
