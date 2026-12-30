() => {
  const g = window.__game;
  const check = (v, msg) => { if (!v) throw Error(msg); };
  const select = label => g.menu.items.find(i=>i.label===label).action();
  const assertLayout = () => {
    const m = g.menu;
    check(m.regions.length===m.items.length,'Missing region');
    for (let i=0;i<m.items.length;i++) {
      const uv=m.center(i);
      check(m.itemAt(uv)===i && uv.x>0 && uv.x<1 && uv.y>0 && uv.y<1,'Invalid button location');
    }
    check(m.itemAt({x:0,y:0})===-1,'Background must ignore input');
  };
  const land = (x,z,side) => {
    g.phase='rally';
    g.lastToucher=side;
    g.ball.pos.set(x,.105,z);
    g.onLand();
    g.nextAfterPoint();
  };
  g.showMain();
  assertLayout();
  const campaign = JSON.stringify(g.tour.saves);
  const wins = g.best.wins;
  const rules = JSON.stringify(g.settings);
  const sets = g.settings.sets;
  g.settings.sets=3;
  select('Practice');
  select('Pressure Play');
  assertLayout();
  select('Close it out');
  g.updateScoreboard();
  check(g.scoreboard.state.situation==='MATCH POINT' && g.score.player===10 && g.score.ai===9,'Closing scenario');
  land(.2,-1,'player');
  check(g.phase==='over' && (g.best.pressure&1),'Practice win');
  select('Shot Chart');
  assertLayout();
  check(g.chart.visible.length===1 && g.chart.visible[0].inside,'Landing recorded');
  g.menu.items[0].action(1);
  check(g.chart.filter==='player' && g.chart.visible.length===1,'Player chart');
  g.menu.items[0].action(1);
  check(g.chart.visible.length===0,'CPU chart');
  select('Back');
  select('Pressure Play');
  select('Break the tie');
  g.updateScoreboard();
  check(g.scoreboard.state.situation==='DEUCE' && g.server==='ai','Deuce');
  land(g.court.w,1,'ai');
  check(g.phase==='serve' && g.score.player===11 && !g.chart.dots[0].inside,'Win-by-two rule');
  g.pause();
  select('Shot Chart');
  select('Back');
  select('Restart');
  check(g.chart.dots.length===0 && g.score.ai===g.score.player,'Restart scenario');
  g.pause();
  select('Main Menu');
  select('Practice');
  select('Pressure Play');
  select('Save the match');
  check(g.difficulty==='hard' && g.ai.style==='power' && g.score.player===8,'Comeback');
  for(let i=0;i<65;i++)g.chart.land({x:0,z:-1},g.court,'ai',true);
  check(g.chart.dots.length===60,'Bounded chart');
  land(0,1,'ai');
  check(g.phase==='over' && !(g.best.pressure&4),'Loss');
  select('Main Menu');
  g.settings.sets=sets;
  check(!g.endgame && g.targetPoints===g.settings.points && g.best.wins===wins,'No scenario leaks');
  check(JSON.stringify(g.settings)===rules && campaign===JSON.stringify(g.tour.saves),'Tour saves and preferences intact');
}
