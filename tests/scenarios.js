() => {
  const g = window.__game;
  const check = (condition, name) => { if (!condition) throw Error(name); };
  const select = label => g.menu.items.find(item => item.label === label).action();
  g.desktop.lock = () => {};
  select('Court');
  check(g.court.w === 8 && g.court.d === 8 && g.input.head.z === 4, 'Full beach court');
  select('Quick Match');
  g.pause();
  select('Settings');
  check(!g.menu.items.some(item => item.label === 'Difficulty'), 'Pause locks match rules');
  select('Back');
  select('Resume');
  g.checkTracking(1);
  check(g.phase === 'serve', 'No pause without tracked controllers');
  g.input.hands[0].active = true;
  g.checkTracking(0.1);
  g.input.hands[0].active = false;
  g.checkTracking(0.7);
  check(g.phase === 'paused', 'Tracking loss pauses play');
  select('Resume');
  g.heldBy = { active: false };
  g.serveStage = 'held';
  g.updateServe(0.01);
  check(g.serveStage === 'float' && !g.heldBy, 'Released lost controller');
  g.showMain();
  select('Court');
  check(g.court.w === 3.5 && g.input.head.z === 1.5, 'Room scale');
  select('Practice');
  select('Serve Challenge');
  g.pause();
  select('Resume');
  check(g.phase === 'serve', 'Resume serve');
  g.desktopServe();
  g.update(0.05);
  g.desktopHit('attack');
  check(g.phase === 'rally', 'Serve was struck');
  for (let i = 0; i < 180 && g.phase === 'rally'; i++) g.update(1 / 60);
  check(g.phase === 'point', 'Serve resolved');
  g.restartMode();
  for (let i = 0; i < 10; i++) {
    check(g.phase === 'serve' && g.train.left === 9 - i, 'Serve counter');
    g.desktopServe();
    g.desktopHit('attack');
    g.ball.pos.copy(g.target.position);
    if (i === 0) g.onPlayerTouch({ kind: 'hand' });
    else if (i === 1) {
      g.ball.pos.y = 0.1;
      g.onCross(1);
    } else {
      if (i === 2) g.ball.pos.set(0, 0.1, -0.05);
      if (i === 3) g.ball.pos.x += 0.6 * g.targetR;
      g.onLand();
    }
    check(g.phase === 'point', 'Point resolved');
    g.nextAfterPoint();
  }
  check(g.phase === 'over' && g.train.inside === 8 && g.train.hits === 7 &&
    g.train.bullseyes === 6 && g.best.challenge === 340, 'Challenge breakdown');
  select('Play Again');
  check(g.train.score === 0 && g.train.left === 9, 'Restart challenge');
  g.showMain();
  select('Quick Match');
  g.score.player = g.settings.points - 1;
  g.phase = 'rally';
  g.endRally('player', 'Test', '');
  g.nextAfterPoint();
  check(g.best.wins === 1, 'Match win');
  select('Main Menu');
  select('Practice');
  select('Target Training');
  for (let i = 0; i < 20; i++) {
    g.nextAfterPoint();
    g.trainResult(10, 'Test');
  }
  g.nextAfterPoint();
  check(g.best.training === 200 && g.best.challenge === 340, 'Separate records');
  select('Main Menu');
  select('Practice');
  select('Keep It Up');
  g.keepupOver();
  check(g.phase === 'over', 'Keep-up result');
  select('Main Menu');
  select('Settings');
  select('Comfort & Controls');
  select('Reduced effects');
  g.fx.fireworks(3);
  check(g.ball.reduced && !g.fx.pending.length, 'Reduced effects');
  select('VR vibration');
  check(g.input.haptics === 0, 'Vibration disabled');
  select('VR serve side');
  check(g.settings.serveSide === 'Right', 'Right-handed serve');
  select('Mouse speed');
  check(g.desktop.sensitivity === 1.25, 'Sensitivity multiplier');
  select('Back');
  select('Back');
  select('How to Play');
  select('Back');
}
