async () => {
  // Start a sequence just after a return has crossed the net. Vary set
  // height and horizontal placement with a reproducible random stream.
  const g = window.__game;
  const {rng} = await import('./src/util.js');
  const nativeRandom = Math.random;
  Math.random = rng(33);
  try {
    const select = label => g.menu.items.find(i=>i.label===label).action();
    select('Practice');
    select('Pressure Play');
    select('Save the match');
    const ai = g.ai;
    const maxDistance = [0,0,0];
    for (const hz of [45,72,90,120]) {
      const dt = g.diff.timeScale/hz;
      for (let shot=0; shot<32; shot++) {
        ai.setup(g.court,g.diff,g.opponent);
        ai.diff = {...ai.diff, aiError:0, aiAttack:1};
        g.phase='rally';
        g.servedThisRally=g.lastToucher='player';
        g.touches={player:1,ai:0};
        g.ball.pos.set(0,3,-.25);
        g.ball.vel.set(0,.15,-1.7);
        g.ball.spin.set(0,0,0);
        g.afterBallChange();
        for (let k=0;k<6*hz && g.phase==='rally' && g.touches.ai<3;++k) {
          const index = g.touches.ai;
          g.physicsStep(dt,true);
          g.updateAIHit(dt);
          g.retryAI(1/hz);
          ai.update(dt,g.ball.pos);
          if (g.touches.ai===index) continue;
          const palms = ai.athlete.handWorld.map(v=>ai.root.localToWorld(v.clone()));
          const distance = index===2 ? palms[0].distanceTo(g.ball.pos) :
            Math.min(...palms.map(p=>p.distanceTo(g.ball.pos)));
          maxDistance[index]=Math.max(distance,maxDistance[index]);
        }
        if (g.touches.ai!==3 || ai.pose!=='spike' || ai.jump<.4) {
          throw Error('Interrupted three-touch attack at '+hz+' Hz, shot '+shot);
        }
      }
    }
    if (!maxDistance.every(n=>n>0 && n<.16)) throw Error('Hand to ball center distances '+maxDistance);
    return maxDistance;
  } finally {
    Math.random = nativeRandom;
    g.showMain();
  }
}
