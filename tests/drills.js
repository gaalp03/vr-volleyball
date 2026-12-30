() => {
  const g = window.__game;
  const check = (v, msg) => { if (!v) throw Error(msg); };
  const select = label => g.menu.items.find(i => i.label === label).action();
  function turn(scores) {
    const positions = [];
    for (const score of scores) {
      check(g.phase === 'serve', 'Expected serve');
      g.onSelect(g.input.hands[0]);
      testContact('hand');
      positions.push(g.target.position.toArray());
      g.trainResult(score, 'Test');
      g.nextAfterPoint();
    }
    check(g.phase === 'over', 'Expected results');
    return JSON.stringify(positions);
  }
  select('Serve Party');
  select('3 Players');
  const course = turn([50, 30, 0, 0, 0]);
  select('Start Player 2');
  check(turn([30, 30, 10, 10, 0]) === course, 'Identical second course');
  select('Start Player 3');
  check(turn([0, 0, 0, 0, 0]) === course, 'Identical third course');
  check(g.menu.page.title === 'Player 1 wins!', 'Bullseye tiebreaker');
  select('Rematch');
  check(g.party.player === 1 && g.train.count === 5, 'Party restart');
  g.pause();
  select('Main Menu');
  localStorage.setItem('beach-cup-daily-v1', '{malformed');
  select('Daily Targets');
  select('Start Daily');
  const daily = turn(Array(10).fill(50));
  select('Play Again');
  check(daily === turn(Array(10).fill(10)), 'Repeatable daily course');
  select('Main Menu');
  select('Daily Targets');
  check(g.menu.page.footer.includes('500 / 500') && g.menu.page.footer.endsWith('1'), 'Daily best and streak');
  check(g.best.challenge === 340, 'Daily and party scores stay separate');
  select('Main Menu');
}
