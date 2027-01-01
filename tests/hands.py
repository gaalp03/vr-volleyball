"""Play with IWER joints. Verify court placement and reject controller inputs."""
from pathlib import Path
import sys
from smoke import Handler, ThreadingHTTPServer, Thread, sync_playwright, which


def run(runtime):
    errors = []
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={"width": 640, "height": 360})
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text[:500]) if m.type == 'error' else None)
        page.set_default_timeout(120000)
        page.add_init_script(Path(runtime).read_text() + """
          window.device = new IWER.XRDevice(IWER.metaQuest3);
          device.installRuntime({forceInstall:true});
          device.position.set(1.44,1.6,-1.44);
          device.quaternion.set(0,Math.sin(Math.PI/8),0,Math.cos(Math.PI/8));
          const request=navigator.xr.requestSession.bind(navigator.xr);
          navigator.xr.requestSession=async (mode,options)=>{
            window.requested=options;
            const session=await request(mode,options);
            // IWER does not supply a boundary. Simulate a delayed room report.
            const space=session.requestReferenceSpace.bind(session);
            session.requestReferenceSpace=async type=>{
              const ref=await space(type);
              if(type==='bounded-floor') {
                Object.defineProperty(ref,'boundsGeometry',{value:[
                  {x:-1.65,z:-1.65},{x:1.65,z:-1.65},{x:1.65,z:1.65},{x:-1.65,z:1.65},
                ]});
                await new Promise(resolve=>window.reportBounds=resolve);
              }
              return ref;
            };
            return session;
          };
        """)
        page.goto(f"http://127.0.0.1:{server.server_port}/?q=normal&sky=128")
        page.wait_for_function('!!window.__game')
        page.evaluate("""() => {
          window.g=window.__game;
          // The stereo shader passes are exercised in webxr.py. Keep tracking
          // at full speed on a software renderer for the gesture tests.
          g.renderer.render=()=>{};
          window.centered=()=>{
            const {head,fwd}=g.input, spot=g.playerSpot();
            const eyes=g.renderer.xr.getCamera().cameras;
            const middle=eyes[0].position.clone().lerp(eyes[1].position,.5);
            return g.rig.localToWorld(middle).distanceTo(head)<.001 &&
              Math.abs(head.x)<.001 && Math.abs(head.z-spot.z)<.001 &&
              Math.abs(head.y-1.6)<.001 && Math.abs(fwd.x)<.001 && fwd.z<-.999;
          };
          window.hand=side=>g.input.hands.find(h=>h.handedness===side);
          window.target=label=>{
            const m=g.menu,uv=m.center(m.items.findIndex(i=>i.label===label));
            return m.mesh.localToWorld(g.input.head.clone().set(m.width*(uv.x-.5),m.height*(uv.y-.5),0));
          };
          window.move=(side,p,tip=false)=>{
            const h=hand(side), deviceHand=device.hands[side];
            const current=tip ? h.handRig.indexTip : h.palm;
            const delta=g.rig.worldToLocal(p).sub(g.rig.worldToLocal(current.clone()));
            deviceHand.position.x+=delta.x;
            deviceHand.position.y+=delta.y;
            deviceHand.position.z+=delta.z;
          };
        }""")
        page.click('#vr-btn')
        page.wait_for_function("g.xr && !g.pendingRecenter && !!window.reportBounds")
        assert page.evaluate("g.input.handsOnly && requested.requiredFeatures.includes('hand-tracking')")
        assert page.evaluate("g.menu.page.id==='hand-start' && centered()")
        page.evaluate("device.controllers.right.updateButtonValue('trigger',1)")
        page.wait_for_function("g.input.slots.some(s=>s.source && !s.source.hand)")
        assert page.evaluate("g.input.hands.every(h=>!h.connected && !h.active && !h.glove.visible && !h.laser.visible && !h.selecting)")
        page.evaluate("device.controllers.right.updateButtonValue('trigger',0);device.primaryInputMode='hand'")
        page.wait_for_function("g.menu.page.id==='main' && g.input.hands.every(h=>h.isHand && h.active && h.pinch.armed)")
        assert page.evaluate("centered()")
        print('Hands required, controller input ignored, rotated spawn near a room corner')
        page.evaluate("device.position.set(-1.32,1.6,1.32)")
        page.wait_for_function("Math.abs(g.input.head.x)>g.court.w/2 || g.input.head.z>g.court.d")
        page.evaluate("g.menu.items.find(i=>i.label==='Recenter').action()")
        assert page.evaluate("centered()")
        page.evaluate("reportBounds()")
        page.wait_for_function('!!g.playArea')
        assert page.evaluate("centered() && Math.abs(g.court.d-3)<.001")
        page.evaluate("device.position.x+=.23")
        page.wait_for_function("Math.abs(g.input.head.x)>.1")
        page.evaluate("device.recenter()")
        page.wait_for_function("centered() && Math.abs(g.rig.rotation.y)<.001")
        assert page.evaluate("Math.abs(g.menu.mesh.position.x)<.001 && Math.abs(g.menu.mesh.position.z-.35)<.001")
        print('Recenter, late bounds, room-scale walking and headset reset passed')
        page.set_default_timeout(7000)
        page.evaluate("device.hands.left.position.set(-.35,1.8,-.4)")

        def select(label, destination):
            page.evaluate("""label=>{
              const p=g.rig.worldToLocal(target(label));
              device.hands.right.position.set(p.x,p.y,p.z+.65);
              device.hands.right.quaternion.set(0,0,0,1);
            }""", label)
            page.wait_for_function("label=>g.menu.items[g.menu.hover]?.label===label", arg=label)
            page.evaluate("device.hands.right.updatePinchValue(1)")
            page.wait_for_function("id=>g.menu.page?.id===id || g.phase===id", arg=destination)
            page.evaluate("device.hands.right.updatePinchValue(0)")
            page.wait_for_function("!hand('right').selecting")

        select('Practice', 'practice')
        select('Hand Tracking', 'hands')
        assert page.evaluate('g.menu.page.practice.done===0')
        page.evaluate("device.hands.right.position.set(.35,1.8,-.4)")
        for side, mark in [('left', 1), ('right', 2)]:
            page.evaluate('side=>device.hands[side].updatePinchValue(1)', side)
            page.wait_for_function('mark=>g.menu.page.practice.done&mark', arg=mark)
            page.evaluate('side=>device.hands[side].updatePinchValue(0)', side)
            page.wait_for_function("!g.input.hands.some(h=>h.selecting)")
        for y, mark in [(1.02, 4), (1.78, 8)]:
            page.evaluate("""y=>{
              move('left',g.input.head.clone().set(-.08,y,1.05));
              move('right',g.input.head.clone().set(.08,y,1.05));
            }""", y)
            page.wait_for_function('mark=>g.menu.page.practice.done&mark', arg=mark)
        assert page.evaluate('g.menu.page.practice.done===15')
        print('Hands-only menu, left and right pinch, pass and set passed')

        page.evaluate("move('right',target('Try Again'),true)")
        page.wait_for_function('g.menu.page.practice.done===0')
        assert page.evaluate("hand('right').poking && hand('right').palm.distanceTo(target('Try Again'))>.06")
        page.evaluate("device.hands.right.position.set(.3,1.6,-.4)")
        page.wait_for_function("!hand('right').poking && g.pokeCooldown<=0")
        select('Back', 'practice')
        select('Back', 'main')
        page.evaluate("device.position.x=.38")
        page.wait_for_function("g.input.head.x>.37")
        select('Quick Match', 'serve')
        assert page.evaluate("centered()")
        page.evaluate("device.position.set(-1.2,1.6,.93);device.quaternion.set(0,1,0,0)")
        page.wait_for_function("g.input.fwd.z>.99")
        page.evaluate("g.pause();g.menu.items.find(i=>i.label==='Recenter').action()")
        assert page.evaluate("centered() && g.phase==='serve'")
        page.evaluate("device.recenter()")
        page.wait_for_function("centered() && Math.abs(g.rig.rotation.y)<.001 && g.input.hands.every(h=>h.vel.length()<.001)")
        print('Quick Match and pause recenter place the wearer facing the net')
        assert page.evaluate("g.serveStage==='float'")
        print('Index tap and menu pinch leave the serve untouched')

        def pick_up():
            page.evaluate("""() => {
              move('right',g.ball.pos.clone().add(g.input.head.clone().set(0,-.12,0)));
              device.hands.right.updatePinchValue(1);
            }""")
            page.wait_for_function("g.serveStage==='held' && g.heldBy===hand('right')")
            assert page.evaluate("Math.abs(g.ball.pos.y-hand('right').palm.y-.12)<.001")

        pick_up()
        page.evaluate("device.hands.left.updatePinchValue(1)")
        page.wait_for_function("g.phase==='paused'")
        assert page.evaluate("g.serveStage==='float' && !g.heldBy && !g.pinchToss")
        page.evaluate("Object.values(device.hands).forEach(h=>h.updatePinchValue(0))")
        page.wait_for_function("!g.input.hands.some(h=>h.selecting)")
        select('Resume', 'serve')
        pick_up()
        page.evaluate("device.hands.right.connected=false")
        page.wait_for_function("g.serveStage==='float' && !g.heldBy")
        assert page.evaluate("g.phase==='serve' && !g.pinchToss")
        page.evaluate("device.hands.right.updatePinchValue(0);device.hands.right.connected=true")
        page.wait_for_function("hand('right')?.active && hand('right').pinch.armed")
        print('Two-hand pause and loss of the holding hand cancel the toss')
        pick_up()
        page.evaluate("device.hands.right.position.y+=.13")
        page.wait_for_function("g.ball.pos.y>1.39")
        page.evaluate("device.hands.right.updatePinchValue(0)")
        page.wait_for_function("g.serveStage==='toss'")
        assert page.evaluate("g.ignoreHand===hand('right') && !g.heldBy && g.ball.vel.y>0")
        print('Tracked lift and release launched a manual toss')
        # Move only the opposite XR hand through the actual ball trajectory.
        page.evaluate('''() => {
          const update=g.update.bind(g);
          let frame=0;
          g.update=dt=>{
            update(dt);
            if(g.serveStage!=='toss' || g.phase!=='serve') { g.update=update; return; }
            const point=g.ball.pos.clone();
            point.z+=Math.max(.06,.45-(frame++)*.05);
            point.y-=.055;
            move('left',point);
          };
        }''')
        page.wait_for_function("g.lastToucher==='player' && g.lastSpeed>0")
        print('Open tracked hand struck the serve')
        # Use the same joint samples as the match, without injecting a
        # strike. Move the palm through a descending set in the window.
        page.evaluate("g.showMain()")
        select('Practice','practice')
        select('Spike Lab','spike')
        select('Start Session','serve')
        assert page.evaluate("centered() && g.mode==='spike'")
        page.evaluate("""() => {
          // A fixed 90 Hz clock makes the palm travel at 2.8 m/s regardless
          // of the load on the software renderer. Keep the WebXR joints live.
          const update=g.update.bind(g), input=g.input.update.bind(g.input);
          const step=1/90;
          // Hold a still guide hand up next to the hitting shoulder.
          // It should form a set only while both palms are stationary.
          window.pairedBeforeSwing=false;
          g.input.update=(_, ...args)=>input(step,...args);
          g.update=()=>{
            update(step);
            if(g.phase==='point' || g.spike.shot) {
              g.update=update;
              g.input.update=input;
              return;
            }
            move('left',g.spike.contact.clone().set(-.06,1.64,1.12));
            if (g.phase==='serve' && g.input.setPose) pairedBeforeSwing=true;
            const p=g.spike.contact.clone();
            const t=g.phase==='rally' ? (g.rallyTime-g.spike.duration)/g.diff.timeScale+step : -1;
            p.z+=Math.max(.05,Math.min(.4,.19-t*2.8));
            move('right',p);
          };
        }""")
        page.wait_for_function('g.phase==="point"',timeout=15000)
        assert page.evaluate("""pairedBeforeSwing && g.spike.records.length===1 && g.spike.score>=10 &&
          g.spike.shot.swung && g.spike.shot.speed>0 && g.spike.shot.kind==='hand'"""), page.evaluate(
            "[pairedBeforeSwing,g.spike.records,g.spike.attempt,hand('right')?.palm.toArray()]")
        print('Tracked spike with no injected contact',page.evaluate("g.spike.shot.speed"),'km/h')
        page.evaluate("device.hands.right.position.set(.35,1.35,-.4)")
        # Controllers returning in the middle of a game must not substitute
        # for lost XRHands or start a serve. Restore the pause UI in view.
        page.evaluate("g.showMain();g.setCourtMode('full');g.startMatch()")
        assert page.evaluate("centered() && g.input.head.z===4 && g.ai.receiveHeight>1")
        page.evaluate("device.primaryInputMode='controller'")
        page.wait_for_function("g.phase==='paused'")
        assert page.evaluate("g.menu.page.title==='Hands out of view' && g.input.hands.every(h=>!h.connected)")
        page.evaluate("device.position.set(.56,1.6,-.41);device.primaryInputMode='hand'")
        page.wait_for_function("g.menu.page.title==='Paused' && g.input.hands.every(h=>h.active && h.pinch.armed)")
        assert page.evaluate("Math.abs(g.menu.mesh.position.x-.56)<.001")
        select('Recenter','serve')
        assert page.evaluate("centered() && g.serveStage==='float' && g.ball.pos.distanceTo(g.floatPoint(g.input.head.clone()))<.03")
        print('Loss and recovery, full court and real pinch on Recenter passed')
        # Keep holding after Pause. Turning around moves the old menu
        # behind the player. No button or target ray is needed for recovery.
        page.evaluate("Object.values(device.hands).forEach(h=>h.updatePinchValue(1))")
        page.wait_for_function("g.phase==='paused'")
        page.evaluate("device.position.set(-1.3,1.6,1.2);device.quaternion.set(0,1,0,0)")
        page.wait_for_function("g.input.fwd.z>.99")
        page.wait_for_function("centered() && g.input.pinchTime>=1.6")
        assert page.evaluate("g.phase==='paused' && Math.abs(g.menu.mesh.position.z-2.85)<.001")
        page.evaluate("device.position.x+=.2")
        page.wait_for_function("g.input.pinchTime>1.82")
        assert page.evaluate("Math.abs(g.input.head.x+.2)<.001"), 'Holding must not pin the player in place'
        page.evaluate("Object.values(device.hands).forEach(h=>h.updatePinchValue(0))")
        page.wait_for_function("g.input.pinchTime===0")
        assert page.evaluate("g.phase==='paused' && g.serveStage==='float'")
        print('Long two-hand hold recovers an offscreen pause menu exactly once')
        page.evaluate('g.xrSession.end()')
        page.wait_for_function('!g.xr')
        assert not errors,errors
        browser.close()
        server.shutdown()


if __name__ == '__main__':
    run(sys.argv[1])
