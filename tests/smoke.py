"""Run with Playwright for Python and Chromium installed."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from shutil import which
from playwright.sync_api import sync_playwright


# Capability stub only for deterministic unit scenarios. tests/webxr.py
# uses the full IWER session with tracked input and actual select events.
CAPABILITY = """Object.defineProperty(navigator, "xr", {
    configurable: true, value: {
        isSessionSupported: async type => type === "immersive-vr",
        requestSession: async () => { throw Error('Headset unavailable'); }
    }
})"""


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def smoke():
    errors = []
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={"width": 960, "height": 600})
        page.set_default_timeout(140000)
        page.on("console", lambda m: errors.append(m.text[:600]) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://127.0.0.1:{server.server_port}/?q=normal&sky=128")
        page.wait_for_function("document.querySelector('#vr-status').textContent.includes('required')")
        assert page.locator('#vr-btn').is_hidden() and page.locator('.setup').is_hidden()
        assert page.locator('.gallery-link').is_visible()
        assert not page.locator('#app canvas').count()
        assert not page.evaluate('!!window.__game')
        page.click("header button")
        assert page.locator("dialog").is_visible()
        page.click("dialog button")
        page.add_init_script(CAPABILITY)
        page.reload()
        page.wait_for_function("!!window.__game || document.getElementById('vr-status').textContent.includes('could not load')")
        assert page.evaluate('!!window.__game'), errors
        assert page.locator('[data-input="hands"]').get_attribute('aria-pressed') == 'true'
        page.click('#vr-btn')
        assert 'Headset unavailable' in page.locator('#vr-status').inner_text()
        assert page.locator('#vr-btn').is_enabled()
        assert page.evaluate('!window.__game.xr && !window.__game.audio.ready')
        page.evaluate("window.__game.showSettings(true)")
        assert page.evaluate("window.__game.menu.items.every(i=>!i.label.match(/Stick|Vibration/))")
        page.click('[data-input="auto"]')
        page.click('[data-time="day"]')
        assert page.evaluate('window.__game.world.timeMode==="day"')
        page.click('[data-time="sunset"]')
        page.evaluate("""() => {
            const g = window.__game;
            g.renderer.setAnimationLoop(null);
            g.audio.init(g.scene);
            g.xr = true;
            g.recenter();
            g.showMain();
            // Replay a fixed post-contact velocity for scoring and replay tests.
            window.testContact = kind => {
                g.ball.vel.set(0, 5.3, kind === 'hand' ? -2.7 : 0);
                g.onPlayerTouch({kind});
            };
        }""")
        assert all(page.evaluate('window.__game.audio.samples'))
        page.evaluate(Path("tests/scenarios.js").read_text())
        page.evaluate(Path("tests/coach.js").read_text())
        page.evaluate(Path("tests/drills.js").read_text())
        page.evaluate(Path("tests/receive.js").read_text())
        page.evaluate(Path("tests/blocks.js").read_text())
        page.evaluate(Path("tests/spikes.js").read_text())
        reach = page.evaluate(Path("tests/attacks.js").read_text())
        print("128 attacks, max palm to center distances in meters", reach)
        page.evaluate(Path("tests/tour.js").read_text())
        page.evaluate(Path("tests/endgames.js").read_text())
        page.evaluate(Path("tests/visual.js").read_text())
        page.evaluate("window.__game.audio.setForeground(false)")
        assert page.evaluate("!window.__game.audio.ambient.isPlaying")
        page.reload()
        page.wait_for_function("!!window.__game || document.getElementById('vr-status').textContent.includes('could not load')")
        assert page.evaluate('!!window.__game'), errors
        assert page.locator("#challenge").inner_text() == "340"
        assert page.evaluate("window.__game.tour.stars === 7 && window.__game.ball.kit.label === 'Champion'")
        assert page.evaluate("window.__game.tour.saves[2].ai === 1")
        assert page.evaluate("window.__game.best.pressure === 1")
        assert page.evaluate("window.__game.best.receive === 250")
        assert page.evaluate("window.__game.best.blockGuided === 400")
        assert page.evaluate("window.__game.best.spike === 450")
        assert page.evaluate("window.__game.settings.reduced && window.__game.input.haptics === 0")
        assert not errors, errors
        browser.close()
        server.shutdown()
        print("VR access, game scenarios and rendering tests passed")


if __name__ == "__main__":
    smoke()
