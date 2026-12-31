"""Pack the local import map and resources into one HTML file for HTTPS hosting on a WebXR device."""
import base64
import json
from pathlib import Path
import posixpath
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
RELATIVE = re.compile(r"""(\bfrom\s*['"])(\.{1,2}/[^'"]+)""")
PREFIX = "cup/"


def data(mime, content):
    return f'data:{mime};base64,' + base64.b64encode(content).decode('ascii')


def pack():
    page = (ROOT / 'index.html').read_text(encoding='utf-8')
    page = re.sub(r' *<a class="gallery-link".*?</a>\n', '', page)
    css = (ROOT / 'src/lobby.css').read_text(encoding='utf-8')
    css = css.replace('../assets/barlow.ttf', data('font/ttf', (ROOT/'assets/barlow.ttf').read_bytes()))
    css = css.replace('../assets/inter.woff2', data('font/woff2', (ROOT/'assets/inter.woff2').read_bytes()))
    page = page.replace('./assets/beach.webp', data('image/webp', (ROOT/'assets/beach.webp').read_bytes()))
    page = page.replace('<link rel="stylesheet" href="./src/lobby.css">', '<style>' + css + '</style>')
    modules = {}
    for folder in ['src', 'vendor/three']:
        for path in sorted((ROOT / folder).rglob('*.js')):
            if 'addons' in path.parts:
                continue
            name = path.relative_to(ROOT).as_posix()
            def resolve(match):
                target = posixpath.normpath(posixpath.join(posixpath.dirname(name), match[2]))
                if not (ROOT / target).is_file():
                    raise FileNotFoundError(target)
                return match[1] + PREFIX + target
            code = path.read_text(encoding='utf-8')
            if name == 'src/audio.js':
                for asset in sorted((ROOT / 'assets/sound').iterdir()):
                    key = './assets/sound/' + asset.name
                    mime = {'.mp3': 'audio/mpeg', '.wav': 'audio/wav'}[asset.suffix]
                    if key not in code:
                        raise ValueError(f'Unused audio asset {key}')
                    code = code.replace(key, data(mime, asset.read_bytes()))
            if name == 'src/coast.js':
                for asset in sorted((ROOT / 'assets/coast').iterdir()):
                    key = './assets/coast/' + asset.name
                    mime = {'.webp': 'image/webp', '.jpg': 'image/jpeg'}[asset.suffix]
                    code = code.replace(key, data(mime, asset.read_bytes()))
            code = RELATIVE.sub(resolve, code)
            key = 'three' if name == 'vendor/three/three.module.js' else PREFIX + name
            modules[key] = data('text/javascript', code.encode('utf-8'))
    start = page.index('<script type="importmap">') + len('<script type="importmap">')
    end = page.index('</script>', start)
    page = page[:start] + json.dumps({'imports': modules}) + page[end:]
    page = page.replace("import('./src/main.js')", "import('cup/src/main.js')")
    for license_path in ['assets/OFL.txt', 'assets/Inter-OFL.txt', 'vendor/three/LICENSE', 'assets/CREDITS.md']:
        notice = (ROOT / license_path).read_text(encoding='utf-8')
        page = page.replace('</body>', '<script type="text/plain">\n' + notice + '\n</script>\n</body>')
    return page


if __name__ == '__main__':
    output = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('Beach-Cup.html')
    output.write_text(pack(), encoding='utf-8')
    print(output, output.stat().st_size, 'bytes')
