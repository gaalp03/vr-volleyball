// Each exercise uses the same collision and serve events as a match.
const STEPS = [
  {
    label: 'Pass', kind: 'platform',
    xr: 'Bring your hands together at waist height.\nKeep them green as the ball drops.',
    desktop: 'Let the falling ball come within reach.\nPress Space to pass it upward.',
    hint: ['Hands together • Waist height', 'Space to pass'],
  },
  {
    label: 'Set', kind: 'set',
    xr: 'Raise both hands above your forehead.\nKeep them yellow and lift into the ball.',
    desktop: 'Watch the ball above your head.\nPress F to set it upward.',
    hint: ['Both hands above your head', 'F to set'],
  },
  {
    label: 'Serve', kind: 'serve',
    xr: 'Pull the trigger or pinch to toss.\nSwing through the ball and clear the net.',
    desktop: 'Press E to toss. Aim across the net.\nLeft click to serve into the court.',
    hint: ['Toss, then swing forward', 'E to toss • Click to serve'],
  },
  {
    label: 'Attack', kind: 'hand',
    xr: 'Watch the ball drop. Swing one hand\nforward to land it across the net.',
    desktop: 'Aim for open sand across the net.\nLeft click to attack as the ball drops.',
    hint: ['Swing forward with one hand', 'Aim across the net • Click to strike'],
  },
];

export class Coach {
  constructor(game) {
    this.game = game;
  }

  get step() { return STEPS[this.index]; }
  get hint() { return this.step.hint[this.game.xr ? 0 : 1]; }

  show(index = 0) {
    const g = this.game;
    this.index = index;
    if (index === STEPS.length) {
      g.audio.play('cheer', null, 0.6);
      g.openPage({
        id: 'graduate', title: 'Ready to play!',
        subtitle: 'Pass, set, serve and attack complete',
        items: [
          { label: 'Beach Tour', primary: true, action: () => g.showTour() },
          { label: 'Repeat Warm-up', action: () => this.show() },
          { label: 'Main Menu', action: () => g.showMain() },
        ],
      });
      return;
    }
    const lesson = this.step;
    g.openPage({
      id: 'lesson', title: `${index + 1} / ${STEPS.length}   ${lesson.label}`,
      subtitle: g.xr ? lesson.xr : lesson.desktop,
      items: [
        { label: 'Start Exercise', primary: true, action: () => this.start() },
        { label: 'Main Menu', action: () => g.showMain() },
      ],
      footer: g.xr ? 'Face the net and stay inside your boundary' : 'Watch for the green ring when the ball is in reach',
    });
  }

  start() {
    const g = this.game;
    g.beginMode('coach');
    g.ai.setVisible(false);
    g.machine.visible = false;
    this.feed();
  }

  feed() {
    const g = this.game;
    this.passed = false;
    g.server = 'player';
    g.setupServe();
    if (this.step.kind === 'serve') return;
    g.phase = 'rally';
    g.ball.pos.copy(g.input.head).addScaledVector(g.input.fwd, 0.38);
    g.ball.pos.y += 1.05;
    g.ball.vel.set(0, 1.4, 0);
    g.ball.resetTrail();
    g.afterBallChange();
  }

  contact(kind) {
    const g = this.game;
    if (g.lastToucher === 'player') return this.finish(false, 'One touch only');
    if (kind !== this.step.kind) return this.finish(false, this.hint);
    g.lastToucher = 'player';
    if (kind === 'hand') {
      g.applyAssist('attack', false, kind);
      g.afterBallChange();
    } else {
      g.applyAssist('pass', false, kind);
      this.finish(g.ball.vel.y > 0, 'Lift the ball upward');
    }
  }

  finish(passed, tip) {
    const g = this.game;
    if (g.phase !== 'rally') return;
    this.passed = passed;
    g.ball.showMarker(null);
    g.phase = 'point';
    g.pointTimer = 1.65;
    g.toast.show(passed ? 'NICE WORK!' : 'TRY AGAIN', passed ? this.step.label + ' complete' : tip,
      passed ? '#80ffca' : '#ffcc66', 1.5);
    if (passed) g.audio.play('cheer', null, 0.35);
  }

  advance() {
    if (!this.passed) return this.feed();
    this.game.phase = 'over';
    this.show(this.index + 1);
  }

  scoreboard() {
    return {
      kind: 'other', title: 'WARM-UP', big: this.step.label,
      small: `Exercise ${this.index + 1} of ${STEPS.length}`, hint: this.hint,
    };
  }
}
