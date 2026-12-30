() => {
  const g = window.__game;
  const check = (v, msg) => { if (!v) throw Error(msg); };
  const select = label => {
    const item = g.menu.items.find(i=>i.label.startsWith(label));
    check(item && !item.disabled, 'Missing '+label);
    item.action(1);
  };
  const wait = (condition, hz=90) => {
    for(let i=0;i<1200 && !condition();i++) g.update(1/hz);
    check(condition(),'Timed out at '+g.mode+' '+g.phase);
  };
  const serve = hz => {
    wait(()=>g.phase==='rally', hz);
    const palm = g.ai.root.localToWorld(g.ai.athlete.handWorld[0].clone());
    const gap = palm.distanceTo(g.ball.pos);
    check(g.ai.jump>.3 && gap>.055 && gap<.16,'Palm at jump serve contact, gap '+gap);
  };
  const end = () => wait(()=>g.phase==='point');
  const initial = JSON.stringify(g.settings);
  const campaign = JSON.stringify(g.tour.saves);
  const wins = g.best.wins;
  select('Practice');
  select('Serve Lab');
  select('Serve type');
  check(g.menu.items[1].value==='Float','Choose float');
  select('Start Session');
  serve();
  g.pause();
  select('Restart');
  check(g.phase==='serve' && g.receive.type==='float','Restart keeps serve type');
  g.pause();
  select('Main Menu');
  select('Practice');
  select('Serve Lab');
  select('Start Session');
  const lift = () => {
    g.ball.pos.set(g.input.head.x,1.1,g.input.head.z-.35);
    g.ball.vel.set(0,5,0);
    g.ball.spin.set(0,0,0);
    g.onPlayerTouch({kind:'platform'});
  };
  const types = new Set();
  for(let i=0;i<10;i++) {
    serve([45,72,80,90,120][i%5]);
    types.add(g.serveType);
    if(i%2===0) {
      wait(()=>g.ball.pos.z>0);
      lift();
    }
    end();
    check(g.receive.history[i]===(i%2===0 ? 50 : 0),'Exactly one graded receive per delivery');
    g.nextAfterPoint();
  }
  check(g.menu.page.id==='receiveResult' && g.receive.score===250 && g.best.receive===250 && types.size===3,'Mixed result');
  select('Train Slice');
  check(g.phase==='serve' && g.receive.type==='slice' && !g.receive.history.length,'Practice lowest average');
  g.pause();
  select('Main Menu');
  // Simulate a final lost point, then launch that exact serve from the report.
  g.startMatch();
  g.score.ai=g.targetPoints-1;
  g.server='ai';
  g.setupServe();
  g.ai.serveState.delivery = {type:'slice',direction:-1,duration:1.55,
    target:g.ball.pos.clone().set(.5,.105,1.6)};
  serve();
  const saved=g.matchServe;
  check(saved && saved.type==='slice','Stored serve');
  end();
  g.pause();
  select('Match Report');
  check(!g.menu.items.some(it=>it.label.startsWith('Practice last')), 'Cannot abandon a live game from report');
  select('Back');
  select('Resume');
  g.nextAfterPoint();
  select('Match Report');
  check(g.report.ai.played===1 && g.report.ai.won===0,'Report scoring');
  select('Practice last serve');
  for(let i=0;i<5;i++){
    serve();
    check(g.ball.pos.distanceTo(saved.from)<1e-6 && g.ball.vel.distanceTo(saved.hit)<1e-6 &&
      g.ball.spin.distanceTo(saved.spin)<1e-6,'Reproduced serve release');
    wait(()=>g.ball.pos.z>0);
    lift();
    g.nextAfterPoint();
  }
  check(g.menu.page.id==='receiveResult' && g.receive.clean===5 && g.best.receive===250,'Repeat is unranked');
  select('Main Menu');
  select('Court');
  select('Practice');
  select('Serve Lab');
  check(!g.menu.items.some(it=>it.label.startsWith('Repeat last')), 'No stale serve on different court');
  select('Back');
  select('Back');
  select('Court');
  check(JSON.stringify(g.settings)===initial && g.best.wins===wins &&
    JSON.stringify(g.tour.saves)===campaign,'Practice isolation');
}
