"""Measure single-camera render submissions from reproducible court views."""
from pathlib import Path
import base64
import json
import sys
from smoke import Handler, ThreadingHTTPServer, Thread, sync_playwright, CAPABILITY, which

def measure(folder):
    folder.mkdir(parents=True, exist_ok=True)
    with ThreadingHTTPServer(("127.0.0.1",0),Handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever,daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'),args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width':520,'height':520})
        errors=[]
        page.on('console',lambda m:errors.append(m.text[:400]) if m.type=='error' else None)
        page.on('pageerror',lambda e:errors.append(e.stack[:400]))
        page.add_init_script(CAPABILITY)
        page.set_default_timeout(160000)
        page.goto(f'http://127.0.0.1:{server.server_port}/?q=normal&time=day&sky=128')
        page.wait_for_function("window.__game || document.querySelector('#vr-status').textContent.includes('could not load')")
        assert not errors,errors
        page.evaluate("""() => {
          const g=window.__game, r=g.renderer, w=g.world;
          r.setAnimationLoop(null);
          g.xr=true;
          g.recenter();
          g.settings.courtMode='full';
          g.tour.medals.fill(1);
          g.startMatch(2);
          for(let i=0;i<60;i++)g.update(1/90);
          g.toast.mesh.visible=false;
          g.camera.fov=90;
          g.camera.updateProjectionMatrix();
          const buffer=r.renderBufferDirect.bind(r);
          let draws={};
          r.renderBufferDirect=(camera,scene,geo,mat,obj,group)=>{
            const before=r.info.render.triangles;
            buffer(camera,scene,geo,mat,obj,group);
            const label=Object.keys(w).find(k=>w[k]===obj) || (w.sections.some(s=>s.mesh===obj) ? 'crowd' :
              obj.name || (obj.isSkinnedMesh?'skin':obj.type+'#'+obj.id));
            const id=(camera.isOrthographicCamera?'shadow/':'')+label;
            draws[id]=(draws[id]||0)+r.info.render.triangles-before;
          };
          // Count unique typed arrays on scene geometry, including the
          // current index and instancing data. Excludes textures, driver
          // overhead and CPU copies used for culling.
          function geometryBytes() {
            const arrays=new Set();
            g.scene.traverse(obj=>{
              if (!obj.geometry) return;
              const geo=obj.geometry;
              for (const attr of [geo.index,...Object.values(geo.attributes),obj.instanceMatrix,obj.instanceColor]) {
                if (attr?.array) arrays.add(attr.array);
              }
            });
            let total=0;
            for (const array of arrays) total+=array.byteLength;
            return total;
          }
          window.capture=(q,yaw)=>{
            if (q!==w.quality) {w.setQuality(q);g.ball.setQuality(q);g.fx.setQuality(q);}
            g.camera.rotation.set(.04,yaw,0,'YXZ');
            g.input.updateHead();
            g.update(1/90);
            draws={};
            r.render(g.scene,g.camera);
            const {triangles,calls}=r.info.render;
            return {triangles,calls,draws,geometryBytes:geometryBytes(),pixels:r.domElement.toDataURL('image/jpeg',.97).split(',')[1]};
          };
        }""")
        results={}
        for q in ['normal','high']:
            for view,yaw in [('net',0),('stands',-1.42),('back',3.14)]:
                name=q+'-'+view
                sample=page.evaluate('([q,yaw])=>capture(q,yaw)',[q,yaw])
                assert not errors,errors
                (folder/(name+'.jpg')).write_bytes(base64.b64decode(sample.pop('pixels')))
                results[name]=sample
                assert sample['triangles'] > 0 and sample['calls'] > 0, name
                print(name,sample['calls'],'calls,',sample['triangles'],'triangles,',
                      sample['geometryBytes'],'geometry bytes',flush=True)
        (folder/'draws.json').write_text(json.dumps(results,indent=2)+'\n')
        browser.close()

if __name__=='__main__':
    if len(sys.argv)!=2:
        raise SystemExit('Usage: python3 tests/render_budget.py OUTPUT_DIRECTORY')
    measure(Path(sys.argv[1]))
