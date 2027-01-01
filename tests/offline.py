"""Test the complete single-file build with network access disabled."""
import sys
from smoke import CAPABILITY
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright


def run(path):
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width': 1024, 'height': 640})
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.context.set_offline(True)
        page.evaluate(CAPABILITY)
        page.set_content(Path(path).read_text(encoding="utf-8"), timeout=140000)
        page.wait_for_function('!!window.__game', timeout=140000)
        page.evaluate("""() => {
            const g=window.__game;
            g.renderer.setAnimationLoop(null);
            g.audio.init(g.scene);
            g.xr=true;
            g.recenter();
            g.showMain();
            g.startMatch();
            g.onSelect(g.input.hands[0]);
            g.update(1/60);
        }""")
        page.evaluate("document.fonts.ready")
        assert page.evaluate("document.fonts.check('620 36px Inter') && document.fonts.check('64px Barlow')")
        assert all(page.evaluate("window.__game.audio.samples")), "Bundled audio decode failed"
        assert page.evaluate("document.getElementById('key-art').naturalWidth>0"), "Bundled cover decode failed"
        assert page.evaluate("window.__game.serveStage === 'toss'")
        page.evaluate("window.__game.pause()")
        assert page.evaluate("window.__game.phase === 'paused'")
        assert page.evaluate("""() => {
            const g=window.__game;
            g.showMain();
            g.startReceive('slice');
            for (let frame=0;frame<900 && !g.receive.history.length;frame++) g.update(1/72);
            return g.phase==='point' && g.serveType==='slice' && g.receive.history[0]===0;
        }""")
        assert page.evaluate("""() => {
            const g=window.__game;
            g.showMain();
            g.startBlock(true);
            g.update(1/72);
            const guide = g.blockGuide.visible;
            for (let frame=0;frame<900 && !g.block.history.length;frame++) g.update(1/72);
            return guide && !g.blockGuide.visible && g.block.history[0]===0;
        }""")
        assert page.evaluate("""() => {
            const g=window.__game;
            g.showMain();
            g.startSpike('Left');
            let ring=false;
            for (let frame=0;frame<900 && !g.spike.records.length;frame++) {
                g.update(1/72);
                ring ||= g.spikeGuide.window.visible;
            }
            return ring && g.phase==='point' && g.spike.score===0 && g.spike.side==='Left';
        }""")
        assert not errors, errors
        browser.close()
        print('Single-file assets, audio, toss, pause, Serve Lab, Block Lab and Spike Lab passed')


if __name__ == '__main__':
    run(sys.argv[1])
