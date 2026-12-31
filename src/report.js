// Session-only match notes. Do not mix a partial session after resuming a
// Tour save with the lifetime figures in its checkpoint.
export class MatchReport {
  constructor() {
    this.points = [];
    this.player = { won:0, played:0 };
    this.ai = { won:0, played:0 };
    this.hits = 0;
    this.speed = 0;
    this.peak = 0;
    this.longest = 0;
    this.passes = 0;
    this.sets = 0;
    this.blocks = 0;
    this.strikes = 0;
    this.lanes = [0,0,0];
  }

  contact(kind,speed) {
    this.hits++;
    this.speed += speed;
    this.peak = Math.max(this.peak,speed);
    if (kind==='platform' || kind==='arm') this.passes++;
    else if (kind==='set') this.sets++;
    else if (kind==='block') this.blocks++;
    else this.strikes++;
  }

  cross(x,width) {
    this.lanes[x<-width/6 ? 0 : x>width/6 ? 2 : 1]++;
  }

  finish(winner,server,touches) {
    this[server].played++;
    if (winner==='player') this[server].won++;
    this.longest = Math.max(touches,this.longest);
    if (this.points.length===16) this.points.shift();
    this.points.push({won:winner==='player',server});
  }

  get average() { return this.hits ? Math.round(this.speed / this.hits) : 0; }
  get advice() {
    const {ai,player,lanes} = this;
    if (ai.played>=2 && ai.won*2<ai.played) return 'On receive, join your forearms and lift the first touch.';
    if (player.played>=2 && player.won*2<player.played) return 'Aim your serve into space and recover to the center.';
    const total = lanes[0]+lanes[1]+lanes[2];
    if (total>=3 && Math.max(...lanes)>=.66*total) {
      return ['Try the right lane on the next attack.','Mix in a shot toward either sideline.',
        'Try the left lane on the next attack.'][lanes.indexOf(Math.max(...lanes))];
    }
    if (!this.sets && this.hits>=4) return 'Try a high second touch to set up a stronger attack.';
    return 'Watch the server’s hand and stay balanced at contact.';
  }
}
