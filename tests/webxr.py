"""Simulate WebXR on a Quest 3 profile. Supply a local IWER browser build."""
from pathlib import Path
import sys
from smoke import Handler, ThreadingHTTPServer, Thread, sync_playwright, which


def run(runtime):
    errors = []
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={"width": 640, "height": 360})
        page.on("pageerror", lambda e: (errors.append(str(e)), print(e.stack[:600])))
        page.set_default_timeout(90000)
        page.on('console', lambda m: errors.append(m.text[:600]) if m.type == 'error' else None)
        page.add_init_script(script=Path(runtime).read_text() + """
          window.device = new IWER.XRDevice(IWER.metaQuest3);
          device.installRuntime({forceInstall:true});
        """)
        page.goto(f"http://127.0.0.1:{server.server_port}/?q=normal&sky=128")
        page.wait_for_function("!!window.__game")
        page.evaluate("""() => {
          window.g=window.__game;
          const render = g.renderer.render.bind(g.renderer);
          // Exercise the skinned mesh shader once per input mode. Keep
          // processing input every frame even on a software renderer.
          g.drawn = new Set();
          const prepare=g.world.view.prepare.bind(g.world.view);
          g.stereoPasses=0;
          g.world.view.prepare=camera=>{
            if (camera.isArrayCamera && camera.cameras.length===2) g.stereoPasses++;
            prepare(camera);
          };
          g.renderer.render = (...args) => {
            if (!g.xr || !g.input.hands.every(h=>h.active)) return;
            const mode = g.input.hands[0].isHand ? 'hands' : 'controllers';
            if (!g.drawn.has(mode)) {
              render(...args);
              g.drawn.add(mode);
            }
          };
        }""")
        page.click('[data-input="auto"]')
        page.click("#vr-btn")
        page.wait_for_function('g.xr && g.input.hands.every(h=>h.active)', timeout=90000)
        page.wait_for_function("!g.pendingRecenter")
        print('Tracked controllers', page.evaluate("g.input.hands.map(h=>[h.handedness,h.laser.visible])"))
        assert page.evaluate('g.input.hands.every(h=>h.laser.visible)')
        page.wait_for_function("g.drawn.has('controllers')")
        # Point at the actual menu surface and use the emulated trigger.
        for label, destination in [('Practice', 'practice'), ('Serve Challenge', 'serve')]:
            page.evaluate("""label => {
              const m=g.menu, i=m.items.findIndex(it=>it.label===label);
              const uv=m.center(i);
              const p=g.rig.worldToLocal(m.mesh.localToWorld(g.input.head.clone().set(
                m.width*(uv.x-.5), m.height*(uv.y-.5), 0)));
              device.controllers.right.position.set(p.x,p.y,p.z+.65);
              device.controllers.right.quaternion.set(0,0,0,1);
            }""", label)
            page.wait_for_function("label => g.menu.items[g.menu.hover]?.label === label", arg=label, timeout=6000)
            assert page.evaluate("g.menu.pointers.some(p=>p.visible)")
            assert page.evaluate("g.menu.glass.lens.getZ(1+g.menu.hover)>0")
            page.evaluate("device.controllers.right.updateButtonValue('trigger',1)")
            page.wait_for_function("page => g.phase===page || g.menu.page?.id===page", arg=destination, timeout=6000)
            page.evaluate("device.controllers.right.updateButtonValue('trigger',0)")
            page.wait_for_function("!g.input.hands.some(h=>h.selecting)")
        print('Menu selection via controller ray')
        page.evaluate("device.controllers.right.updateButtonValue('trigger',1)")
        page.wait_for_function("g.serveStage==='toss'")
        page.evaluate("device.controllers.right.updateButtonValue('trigger',0)")
        print('Trigger toss')
        # Move the tracked grip into the rising ball from the player's side.
        page.evaluate('''() => {
          const arm=g.input.hands.find(h=>h.handedness==='right');
          const ctrl=device.controllers.right;
          const original=g.update.bind(g);
          let frame=0;
          g.update=dt=>{
            original(dt);
            if(g.serveStage!=='toss' || g.phase!=='serve') { g.update=original; return; }
            const target=g.ball.pos.clone();
            target.y-=.08;
            target.z+=Math.max(.05,.42-(frame++)*.05);
            const delta=g.rig.worldToLocal(target).sub(g.rig.worldToLocal(arm.palm.clone()));
            ctrl.position.x+=delta.x; ctrl.position.y+=delta.y; ctrl.position.z+=delta.z;
          };
        }''')
        page.wait_for_function("g.lastToucher==='player' && g.lastSpeed>0",timeout=6000)
        print('Grip impact registered')
        page.evaluate("device.primaryInputMode='hand'")
        page.wait_for_function('g.input.hands.every(h=>h.isHand && h.active)')
        page.wait_for_function("g.drawn.has('hands')")
        assert page.evaluate('g.stereoPasses>=2'), 'Visibility must use both eyes in each input mode'
        assert page.evaluate('''g.input.hands.every(h=>h.handRig.tracked && h.glove.visible &&
          h.sleeve.visible && h.sleeve.geometry.attributes.position.array.every(Number.isFinite) &&
          h.palm.distanceTo(h.wrist)>.025 && h.palm.distanceTo(h.wrist)<.11 &&
          h.handRig.bones.length===16 && h.handRig.bones.every(b=>b.matrix.elements.every(Number.isFinite)) &&
          Math.sign(h.glove.matrix.determinant())===(h.handedness==='right'?-1:1))''')
        # Starting a two-hand pause must leave the serve untouched.
        page.evaluate("g.showMain();g.startMatch()")
        page.wait_for_function("g.phase==='serve' && g.serveStage==='float'")
        page.evaluate("Object.values(device.hands).forEach(h=>h.updatePinchValue(1))")
        page.wait_for_function("g.phase==='paused'")
        assert page.evaluate("g.serveStage==='float' && g.pausedPhase==='serve'")
        page.evaluate("Object.values(device.hands).forEach(h=>h.updatePinchValue(0))")
        page.wait_for_function("g.input.hands.every(h=>!h.selecting)")
        page.evaluate("g.resume();device.hands.right.updatePinchValue(1)")
        page.wait_for_function("g.input.hands.some(h=>h.selecting)")
        assert page.evaluate("g.serveStage==='float'")
        page.evaluate("device.hands.right.updatePinchValue(0)")
        page.wait_for_function("g.serveStage==='toss'",timeout=5000)
        print('Hand switch, two-hand pause without a toss, single pinch release')
        page.evaluate('g.xrSession.end()')
        page.wait_for_function("!g.xr && !document.querySelector('#overlay').classList.contains('hidden')")
        page.evaluate("device.primaryInputMode='controller'")
        page.click('#vr-btn')
        page.wait_for_function("g.xr && g.menu.visible && g.input.hands.every(h=>h.active)")
        page.wait_for_function("!g.pendingRecenter")
        assert page.evaluate('''g.input.hands.every(h=>!h.handRig.tracked && h.glove.visible &&
            Math.abs(h.palm.distanceTo(h.wrist)-.073)<.001)''')
        # A fully tilted stick reaches the net but cannot carry the
        # player through it. Stationary hands should not gain velocity.
        page.evaluate("""() => {
          g.setCourtMode('full');
          g.startMatch();
          device.controllers.left.updateAxes('thumbstick', 0, -1);
        }""")
        page.wait_for_function('g.input.head.z < 1.5', timeout=10000)
        assert page.evaluate('g.input.hands.every(h=>h.vel.length()<0.1)')
        page.wait_for_function('g.input.head.z < 0.351',timeout=10000)
        page.wait_for_timeout(200)
        assert page.evaluate('Math.abs(g.input.head.z - 0.35) < 0.001')
        page.evaluate("device.controllers.left.updateAxes('thumbstick',0,1)")
        page.wait_for_function('g.input.head.z > 0.8', timeout=10000)
        page.evaluate('g.pause()')
        stopped = page.evaluate('g.input.head.z')
        page.wait_for_timeout(200)
        assert abs(page.evaluate('g.input.head.z') - stopped) < 0.001
        print('Stick speed isolation, net limit and pause')
        # Place the tracked grip in the path of a real incoming float.
        # Let the normal contact solver grade the pass without injecting a hit.
        page.evaluate('''() => {
          device.controllers.left.updateAxes('thumbstick',0,0);
          g.showMain();
          g.setCourtMode('small');
          g.recenter();
          g.startReceive('float');
          const ctrl=device.controllers.right;
          const arm=g.input.hands.find(h=>h.handedness==='right');
          const original=g.update.bind(g);
          g.update=dt=>{
            original(dt);
            if(g.receive.history.length) { g.update=original; return; }
            if(g.phase!=='rally' || g.ball.pos.z<0 || g.ball.pos.y>1.8) return;
            const target=g.ball.pos.clone();
            target.y=1.05;
            target.z+=.08;
            const delta=g.rig.worldToLocal(target).sub(g.rig.worldToLocal(arm.palm.clone()));
            ctrl.position.x+=delta.x; ctrl.position.y+=delta.y; ctrl.position.z+=delta.z;
          };
        }''')
        page.wait_for_function('g.receive.history.length>0',timeout=15000)
        assert page.evaluate('g.receive.contacts===1 && g.receive.score>0')
        print('Serve Lab float received via tracked controller')
        # Both controller grips cover the middle lane. Actual swept contacts
        # and sand landing determine the grade.
        page.evaluate('g.showMain();g.startBlock(true)')
        page.wait_for_function('g.blockGuide.visible && Math.abs(g.input.head.z-.83)<.001')
        page.evaluate('''() => {
          for (const hand of g.input.hands) {
            const ctrl = device.controllers[hand.handedness];
            const target = hand.palm.clone().set(hand.handedness==='left'?-.09:.09,g.block.top+.22,.40);
            const delta=g.rig.worldToLocal(target).sub(g.rig.worldToLocal(hand.palm.clone()));
            ctrl.position.x+=delta.x; ctrl.position.y+=delta.y; ctrl.position.z+=delta.z;
          }
          device.controllers.left.updateAxes('thumbstick',0,-1);
        }''')
        page.wait_for_function('g.input.blocking', timeout=5000)
        assert page.evaluate("""g.input.hands.every(h=>h.sleeve.visible &&
          h.sleeve.cuff.position.distanceTo(h.wrist)<.04 &&
          h.sleeve.geometry.attributes.position.array.every(Number.isFinite))""")
        page.wait_for_function('g.block.history.length===1', timeout=15000)
        assert page.evaluate('g.block.score===50 && Math.abs(g.input.head.z-.83)<.001')
        page.evaluate("device.controllers.left.updateAxes('thumbstick',0,0)")
        print('Two-controller block, first impact and stationary training spot')
        page.evaluate("device.primaryInputMode='hand'")
        page.wait_for_function('g.input.hands.every(h=>h.isHand && h.active)')
        page.evaluate('g.startBlock(true)')
        page.evaluate("Object.values(device.hands).forEach(h=>h.updatePinchValue(1))")
        page.wait_for_function("g.phase==='paused' && g.input.pinchTime>=.6",timeout=6000)
        assert page.evaluate("g.input.hands.every(h=>h.isHand && h.active && h.selecting)")
        assert page.evaluate("g.mode==='block' && g.pausedPhase==='serve'")
        page.evaluate("Object.values(device.hands).forEach(h=>h.updatePinchValue(0))")
        print('Two-pinch pause during stationary block training')
        page.evaluate('g.xrSession.end()')
        page.wait_for_function('!g.xr')
        assert not errors, errors
        browser.close()
        server.shutdown()
        print('WebXR emulation passed')


if __name__ == '__main__':
    run(sys.argv[1])
