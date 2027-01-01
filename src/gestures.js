// Some WebXR runtimes send select events for pinches. Others expose only
// joints. Resolve both paths once per frame after both poses are current.
export class Pinch {
  constructor() { this.reset(); }

  reset() {
    this.native = null;
    this.down = this.armed = false;
    this.duration = 0;
  }

  update(gap, dt) {
    // A missing fingertip is not a deliberate release. Wait for an open
    // hand again so tracking recovery cannot fire an old menu click or toss.
    if (!Number.isFinite(gap)) {
      const wasDown = this.down;
      this.reset();
      return wasDown ? 'selectcancel' : null;
    }
    const closed = this.native ?? (gap < (this.down ? .028 : .016));
    if (!this.armed) {
      this.armed = !closed && gap >= .028;
      return null;
    }
    this.duration = closed ? this.duration + dt : 0;
    if (this.down === closed) return null;
    this.down = closed;
    return closed ? 'selectstart' : 'selectend';
  }
}

// A short check in the practice menu. Only real tracked hands can earn
// the four marks. Entering the page with a pinch held doesn't count.
export class HandPractice {
  constructor(input) {
    this.done = 0;
    this.left = this.right = '';
    this.pose = 0;
    this.hold = 0;
    this.ready = false;
    this.update(input,0);
  }

  status(hand) {
    if (!hand?.connected) return 'Not detected';
    if (!hand.isHand) return 'Controller';
    if (!hand.active) return 'Out of view';
    if (!hand.pinch.armed) return 'Open hand';
    return hand.selecting ? 'Pinching' : 'Tracked';
  }

  update(input,dt) {
    const left = input.hands.find(h=>h.handedness==='left' && h.connected);
    const right = input.hands.find(h=>h.handedness==='right' && h.connected);
    const l=this.status(left), r=this.status(right);
    const before=this.done;
    if (this.ready) {
      if (l==='Pinching') this.done |= 1;
      if (r==='Pinching') this.done |= 2;
    } else if (!input.hands.some(h=>h.selecting)) this.ready=true;
    const both = l==='Tracked' && r==='Tracked';
    const pose = !both ? 0 : input.platform.active ? 4 : input.setPose ? 8 : 0;
    if (pose!==this.pose) this.hold=0;
    this.pose=pose;
    if (pose && (this.hold+=dt)>=.24) this.done |= pose;
    const changed = before!==this.done || this.left!==l || this.right!==r;
    this.left=l;
    this.right=r;
    return changed;
  }

  get hint() {
    if (this.left==='Controller' || this.right==='Controller')
      return 'Set your controllers down and show your hands.';
    if (this.done===15) return 'All four moves tracked. Try a warm-up.';
    if (this.left==='Not detected' && this.right==='Not detected')
      return 'Enable hand tracking in your headset settings.';
    if (!(this.done&1)) return 'Pinch your left thumb and index finger together.';
    if (!(this.done&2)) return 'Now pinch with your right hand.';
    if (!(this.done&4)) return 'Join your hands at waist height for a pass.';
    return 'Raise both hands above your forehead for a set.';
  }
}
