() => {
  const g=window.__game;
  const check=(v,msg)=>{if(!v) throw Error(msg);};
  const select=label=>{
    const i=g.menu.items.findIndex(it=>it.label===label);
    check(i>=0 && g.menu.itemAt(g.menu.center(i))===i,'Missing control '+label);
    g.menu.items[i].action(1);
  };
  const wait=(until,hz=90)=>{
    for(let i=0;i<1200 && !until();i++) g.update(1/hz);
    check(until(),'Timeout at '+g.phase+' '+g.block?.stage);
  };
  const preferences=JSON.stringify(g.settings);
  const original=JSON.stringify(g.court);
  const campaign=JSON.stringify(g.tour.saves);
  const [left,right]=g.input.hands;
  const hands=(x,y,z,width=.18)=>{
    for(const hand of g.input.hands){
      hand.active=true;
      hand.palm.set(x+(hand===left ? -1 : 1)*width/2,y,z);
      hand.palmPrev.copy(hand.palm);
      hand.elbow.copy(hand.palm).y-=.26;
      hand.elbowPrev.copy(hand.elbow);
      hand.vel.set(0,0,0);
    }
    g.input.setPose=true;
  };
  g.showMain();
  select('Practice');
  select('Block Lab');
  select('Training');
  select('Start Session');
  g.update(1/90);
  check(g.mode==='block' && g.difficulty==='hard' && !g.blockGuide.visible,'Fast mode');
  check(Math.abs(g.input.head.z-.83)<.001,'Practice spot');
  wait(()=>g.block.stage==='set');
  left.active=right.active=true;
  g.checkTracking(.01);
  left.active=false;
  g.checkTracking(.5);
  check(g.phase==='serve','Brief occlusion');
  g.checkTracking(.11);
  check(g.phase==='paused','Missing blocking hand');
  left.active=true;
  g.checkTracking(.01);
  const frozen=g.ball.pos.clone();
  for(let i=0;i<50;i++)g.update(1/90);
  check(frozen.distanceTo(g.ball.pos)===0,'Set moved while paused');
  select('Restart');
  check(g.block.stage==='ready' && !g.block.guided,'Keep difficulty');
  hands(g.block.lane,g.block.top+.22,.4,.52);
  wait(()=>g.phase==='point');
  check(g.block.history[0]===0,'Ball passes through open hands');
  g.pause();
  select('Main Menu');
  check(JSON.stringify(g.court)===original,'Net height restored');
  select('Practice');
  select('Block Lab');
  select('Start Session');
  g.update(1/90);
  check(g.blockGuide.visible && g.block.guided && g.net.top===g.block.top,'Guided mode');
  let pulses=[];
  const oldPulse=g.input.pulse;
  g.input.pulse=h=>pulses.push(h.index);
  for(let i=0;i<8;i++){
    const hz=[45,72,90,120][i%4];
    hands(g.block.lane,g.block.top+.22,.4);
    wait(()=>g.phase==='rally',hz);
    const palm=g.ai.root.localToWorld(g.ai.athlete.handWorld[0].clone());
    check(g.ai.jump>.4 && palm.distanceTo(g.ball.pos)<.17,'Attack reach '+palm.distanceTo(g.ball.pos));
    check(!g.blockGuide.visible,'Guide stays off during flight');
    wait(()=>g.phase==='point',hz);
    check(g.block.history.length===i+1 && g.block.history[i]===50,'Clean block '+i+' '+g.block.history);
    g.nextAfterPoint();
  }
  g.input.pulse=oldPulse;
  check(pulses.includes(left.index) && pulses.includes(right.index),'Haptic feedback');
  check(g.menu.page.id==='blockResult' && g.best.blockGuided===400 && g.best.block===0,'Separate records');
  select('Try Match Pace');
  check(!g.block.guided && g.block.history.length===0,'Change pace');
  g.pause();
  select('Main Menu');
  check(!g.blockGuide.visible && JSON.stringify(g.court)===original,'Exit restores court');
  check(preferences===JSON.stringify(g.settings) && campaign===JSON.stringify(g.tour.saves),'Practice is isolated');

  // A block in a live beach match consumes one touch. It cannot turn a
  // serve into a block, reach through the net or trigger an assisted set.
  g.startMatch();
  g.phase='rally';
  g.server=g.servedThisRally='ai';
  g.servePending='ai';
  g.lastToucher='ai';
  g.touches.ai=1;
  hands(0,g.net.top+.19,.4);
  g.ball.pos.set(0,g.net.top+.24,-.04);
  g.ball.vel.set(0,-2,6);
  g.collidePlayer(1);
  check(!g.defending && !g.report.blocks && g.lastToucher==='ai','Serve excluded');
  g.servePending=null;
  g.hadAiTouch=true;
  g.collidePlayer(1);
  check(!g.report.blocks && g.lastToucher==='ai','No reach through net');
  g.onCross(-.01);
  g.ball.pos.z=.27;
  g.collidePlayer(1);
  check(g.report.blocks===1 && g.touches.player===1 && g.report.sets===0 && g.ball.vel.z<0,'Block contact');
  g.collidePlayer(1);
  check(g.report.blocks===1 && g.touches.player===1,'Only one touch');
  g.ball.pos.set(0,.105,-1);
  g.onLand();
  check(g.score.player===1 && g.stats.aces===0,'Point from block');
  g.input.setPose=false;
  left.active=right.active=false;
  g.showMain();
}
