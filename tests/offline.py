"""Test the complete single-file build with network access disabled."""
import sys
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
        page.set_content(Path(path).read_text(encoding="utf-8"), timeout=140000)
        page.wait_for_function('!!window.__game', timeout=140000)
        page.evaluate('window.__game.renderer.setAnimationLoop(null)')
        page.click('#desk-btn')
        assert all(page.evaluate("window.__game.audio.samples")), "Bundled audio decode failed"
        page.evaluate("""() => {
            const g=window.__game;
            g.desktop.dom.requestPointerLock = () => Promise.reject(new Error('Blocked for test'));
            g.startMatch();
            g.update(1/60);
        }""")
        page.keyboard.press('e')
        page.mouse.click(512, 320)
        assert page.evaluate("window.__game.phase === 'rally' && window.__game.desktop.freeAim")
        page.keyboard.press('Escape')
        assert page.evaluate("window.__game.phase === 'paused' && !window.__game.desktop.freeAim")
        assert not errors, errors
        browser.close()
        print('Offline toss, fallback aim, strike, pause passed')


if __name__ == '__main__':
    run(sys.argv[1])
