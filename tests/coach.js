() => {
  const g = window.__game;
  const check = (v, msg) => { if (!v) throw Error(msg); };
  const select = label => g.menu.items.find(i => i.label === label).action();
  function waitUntil(phase) {
    for (let i = 0; i < 360 && g.phase !== phase; i++) g.update(1 / 60);
    check(g.phase === phase, 'Expected ' + phase);
  }
  select('Practice');
  select('Guided Warm-up');
  select('Start Exercise');
  g.desktopHit('set');
  check(g.phase === 'point' && !g.coach.passed, 'Wrong technique retries');
  waitUntil('rally');
  g.desktopHit('pass');
  waitUntil('over');
  select('Start Exercise');
  g.desktopHit('set');
  waitUntil('over');
  select('Start Exercise');
  g.desktopServe();
  g.update(0.05);
  g.desktopHit('attack');
  waitUntil('over');
  select('Start Exercise');
  g.desktopHit('attack');
  waitUntil('over');
  check(g.menu.page.id === 'graduate', 'Completed all four exercises');
  select('Main Menu');
}
