async () => {
  const {solveShot,simulate}=await import('/src/physics.js');
  const {ZONE_Z,laneX}=await import('/src/spikes.js');
  const g=window.__game;
  const check=(v,msg)=>{ if(!v) throw Error(msg); };
  const select=(label,dir=1)=>{
    const menu=g.menu,i=menu.items.findIndex(it=>it.label===label);
    check(i>=0 && menu.itemAt(menu.center(i))===i,'Missing control '+label);
    menu.items[i].action(dir);
  };
  const until=fn=>{
    for(let i=0;i<750 && !fn();i++) g.update(1/90);
    check(fn(),'Stuck in '+g.phase);
  };
  const campaign=JSON.stringify(g.tour.saves);
  const prefs=JSON.stringify(g.settings);
  const normal=JSON.stringify(g.court);
  g.showMain();
  select('Practice');
  select('Spike Lab');
  select('Hitting side');
  select('Start Session');
  check(g.mode==='spike' && g.spike.side==='Left' && g.ai.pos.x>0,'Left handed start');
  check(Math.abs(g.input.head.z-1.36)<.001 && g.net.top<g.input.head.y,'Stationary practice court');
  until(()=>g.spikeGuide.window.visible);
  const pos=g.ball.pos.clone();
  g.pause();
  g.update(.032);
  check(g.ball.pos.equals(pos) && !g.spikeGuide.visible,'Freeze the ball and hide guides');
  select('Recenter');
  g.update(.01);
  check(g.phase==='rally' && g.spikeGuide.window.visible,'Resume from the same feed');
  until(()=>g.phase==='point');
  check(g.spike.records.length===1 && !g.spike.score,'Untouched set');
  const guide=g.spikeGuide;
  g.pause();
  select('Restart');
  check(g.spike.side==='Left' && !g.spike.records.length && guide===g.spikeGuide,'Reuse guide and hitting side');
  for(let n=0;n<9;n++) {
    until(()=>g.phase==='rally' && g.rallyTime>=g.spike.duration-.012);
    const dest=g.ball.pos.clone().set(laneX(g.spike.lane),.105,ZONE_Z);
    const v=solveShot(g.ball.pos,dest,.57);
    g.ball.vel.copy(v);
    g.onPlayerTouch({kind:'hand',hand:{vel:v}});
    check(g.ball.vel.equals(v),'No correction to the contact');
    check(Math.abs(g.spike.shot.ms)<=25,'Strike time');
    until(()=>g.phase==='point');
    check(g.spike.score===(n+1)*50,'Real net and target landing at shot '+(n+1));
    check(g.spikeGuide.trail.visible!==g.settings.reduced,'Reduced effects');
    if(n===4) g.nextAfterPoint();
    else until(()=>g.phase!=='point');
  }
  check(g.best.spike===450 && g.menu.page.id==='spikeResult','Session personal best');
  check(g.spike.hits===9 && !g.spikeGuide.visible,'All targets reached');
  select('Review strike');
  check(g.menu.page.spike.index===0,'Review wrap forward');
  select('Review strike',-1);
  check(g.menu.page.spike.index===8,'Review wrap back');
  select('Play Again');
  check(g.spikeGuide===guide && g.spike.side==='Left','Play again');
  g.pause();
  select('Main Menu');
  check(JSON.stringify(g.court)===normal && !g.spikeGuide.visible,'Restore court');
  check(JSON.stringify(g.settings)===prefs && JSON.stringify(g.tour.saves)===campaign,'Preserve settings and tour');

  select('Settings');
  select('Quick Match returns');
  select('Back');
  select('Quick Match');
  const ai=g.ai;
  check(ai.receiveHeight>1 && ai.receiveHeight<1.2,'Quick Match receiving height');
  ai.plan={kind:'bump',attackSeq:false};
  ai.diff={...ai.diff,aiError:0};
  const from=g.input.head.clone().set(.4,1.3,-1.7);
  const spin=from.clone();
  const shot=ai.computeHit(from,g.net,g.playerPos(),spin);
  let nearest=Infinity;
  simulate(from,shot.v,{net:g.net,spin,cb:(t,p,v)=>{
    if(v.y<0 && Math.abs(p.y-ai.receiveHeight)<.04) nearest=Math.min(nearest,Math.hypot(p.x,p.z-g.input.head.z));
  }});
  check(nearest<.6,'Receive a Quick Match return without stepping');
  g.showMain();
  // Resume a sample point so this isolation test does not write a Tour save.
  g.startMatch(0,{player:0,ai:1,server:'ai'});
  check(ai.receiveHeight===null,'Tour tactics remain open');
  g.showMain();
  select('Settings');
  select('Quick Match returns');
  select('Back');
  select('Quick Match');
  check(ai.receiveHeight===null,'Open court returns');
  g.showMain();
  select('Settings');
  select('Quick Match returns');
  select('Back');
  check(JSON.stringify(g.settings)===prefs && JSON.stringify(g.tour.saves)===campaign,'Restore auto placement');
}
