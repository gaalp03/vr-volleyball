"""Run with Playwright for Python and Chromium installed."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from shutil import which
from playwright.sync_api import sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def smoke():
    errors = []
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={"width": 960, "height": 600})
        page.set_default_timeout(90000)
        page.on("console", lambda m: errors.append(m.text[:600]) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://127.0.0.1:{server.server_port}/?q=normal&sky=128")
        page.wait_for_function("!!window.__game")
        page.click("header button")
        assert page.locator("dialog").is_visible()
        page.keyboard.press("Escape")
        # Freeze the render loop and step the game clock deterministically.
        page.evaluate("window.__game.renderer.setAnimationLoop(null)")
        page.click('[data-time="day"]')
        assert page.evaluate('window.__game.world.timeMode==="day"')
        page.click('[data-time="sunset"]')
        page.click("#desk-btn")
        assert all(page.evaluate('window.__game.audio.samples'))
        page.keyboard.press('ArrowDown')
        page.keyboard.press('Enter')
        assert page.evaluate('window.__game.menu.page.id==="tour"')
        page.keyboard.press('Escape')
        assert page.evaluate('window.__game.menu.page.id==="main"')
        page.evaluate(Path("tests/scenarios.js").read_text())
        page.evaluate(Path("tests/coach.js").read_text())
        page.evaluate(Path("tests/drills.js").read_text())
        page.evaluate(Path("tests/tour.js").read_text())
        page.evaluate(Path("tests/endgames.js").read_text())
        page.evaluate(Path("tests/visual.js").read_text())
        page.click("#corner")
        assert page.locator("#challenge").inner_text() == "340"
        assert page.evaluate("!window.__game.audio.ambient.isPlaying")
        page.reload()
        page.wait_for_function("!!window.__game")
        assert page.locator("#challenge").inner_text() == "340"
        assert page.evaluate("window.__game.tour.stars === 7 && window.__game.ball.kit.label === 'Champion'")
        assert page.evaluate("window.__game.tour.saves[2].ai === 1")
        assert page.evaluate("window.__game.best.pressure === 1")
        assert page.evaluate("window.__game.settings.reduced && window.__game.input.haptics === 0")
        assert not errors, errors
        browser.close()
        server.shutdown()
        print("Desktop smoke tests passed")


if __name__ == "__main__":
    smoke()
