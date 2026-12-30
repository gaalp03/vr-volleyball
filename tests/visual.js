() => {
  const g = window.__game;
  const check = (v, why) => { if (!v) throw new Error(why); };
  const tracks = g.fx.footprints;
  const head = g.input.head.clone().set(0,1.6,2);
  const input = {head, fwd:g.input.fwd, right:g.input.right};
  const hidden = {root:{visible:false}};
  tracks.clear();
  tracks.update(.02,true,input,hidden);
  head.z = 1.99;
  tracks.update(.02,true,input,hidden);
  head.z = 4;
  tracks.update(.02,true,input,hidden);
  check(tracks.mesh.count === 0, 'Head bob and recenter must not leave prints');
  for (let i=0; i<51; i++) {
    head.x = i%2 ? 0 : .5;
    tracks.update(.02,true,input,hidden);
  }
  check(tracks.mesh.count === 40, 'Footprint pool must be bounded');
  check(tracks.data.getY(3) === -tracks.data.getY(4), 'Alternating footprints');
  const body = g.ai.athlete.rig.body;
  const weights = body.geometry.attributes.skinWeight;
  check(body.skeleton.bones.length === 14, 'Opponent skeleton');
  for (let i=0; i<weights.count; i++) {
    check(Math.abs(weights.getX(i)+weights.getY(i)-1)<1e-5, 'Invalid skin weights');
  }
  for (const [quality, time] of [['normal','day'],['high','night'],['high','sunset'],['normal','night']]) {
    const w = g.world;
    w.setQuality(quality);
    w.setTimeOfDay(time);
    g.renderer.render(g.scene,g.camera);
    const lights = g.scene.children.filter(c => c.isSpotLight && c.visible);
    check(lights.length === (quality === 'high' && time === 'night' ? 2 : 0), 'Floodlight state');
    check(w.sections.every(s => s.mesh.geometry === s.variants[quality] && s.mesh.count <= 16), 'Spectator batches');
    check(g.renderer.info.render.triangles > 0, 'Empty scene');
    check(body.skeleton.boneMatrices.every(Number.isFinite), 'Non-finite opponent pose');
    check(g.renderer.info.programs.every(p => p.diagnostics?.runnable !== false), 'Shader compile error');
  }
  tracks.update(23,true,input,hidden);
  check(tracks.mesh.count === 0, 'Old footprints should expire');
}
