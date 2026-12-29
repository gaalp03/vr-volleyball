() => {
  const g = window.__game;
  const check = (condition, name) => { if (!condition) throw Error(name); };
  const select = label => {
    const item = g.menu.items.find(i => i.label === label);
    check(item && !item.disabled, 'Expected available option ' + label);
    item.action();
  };
  const point = winner => {
    g.phase = 'rally';
    g.endRally(winner, 'Test', '');
    g.nextAfterPoint();
  };
  g.desktop.lock = () => {};
  const prefs = JSON.stringify(g.settings);
  select('Beach Tour');
  check(g.menu.items[1].disabled, 'Rival locked before first win');
  select('Rio');
  select('Start Match');
  g.desktopServe();
  g.desktopHit('attack');
  g.ball.pos.set(0, 0.105, -1.4);
  g.onLand();
  g.nextAfterPoint();
  check(g.stats.aces === 1 && g.stats.peak > 0, 'Ace and speed');
  point('ai');
  g.showMain();
  select('Beach Tour');
  select('Rio');
  select('Continue   1 : 1');
  check(g.server === 'ai' && g.stats.aces === 1, 'Stats and serve restored');
  for (let i = 0; i < 4; i++) point('player');
  check(g.phase === 'over' && g.tour.stars === 3 && !g.tour.saves[0], 'Three stars won');
  select('Next • Skye');
  select('Start Match');
  check(g.ai.style === 'short' && g.ai.athlete.number === '12', 'Opponent changed');
  for (let i = 0; i < 7; i++) point('ai');
  check(g.tour.cleared === 1 && !g.tour.saves[1], 'Loss leaves next rival locked');
  select('Play Again');
  for (const [i, points] of [[1, 7], [2, 9], [3, 11], [4, 15]]) {
    check(g.stage === i && g.targetPoints === points, 'Tour stage and target');
    g.score.player = g.score.ai = points - 1;
    point('player');
    check(g.phase === 'serve', 'One point lead is insufficient');
    point('player');
    check(g.tour.cleared === i + 1 && g.menu.page.id === 'result', 'Unlocked stage');
    if (i !== 4) {
      g.menu.items[0].action();
      select('Start Match');
    }
  }
  check(g.menu.page.title === 'CUP CHAMPION', 'Final victory');
  select('Beach Tour');
  select('Ball Locker');
  select('Champion');
  check(g.ball.kit.label === 'Champion', 'Equip reward');
  select('Back');
  select('Main Menu');
  select('Quick Match');
  check(g.ai.athlete.number === '7' && g.targetPoints === g.settings.points &&
    g.diff.label === 'Normal' && JSON.stringify(g.settings) === prefs, 'Quick Match restored');
  g.showMain();
  select('Beach Tour');
  select('Kai');
  select('Start Match');
  point('ai');
}
