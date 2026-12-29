# Beach Cup • VR Volleyball

A single-player beach volleyball game built with Three.js and WebXR. Play in a compatible headset with controllers or hand tracking, or on desktop with a mouse and keyboard.

## Run locally

From the repository root, run `python3 -m http.server 8000` and open [localhost](http://localhost:8000). Assets, fonts and Three.js are local. No build step is needed.

For a headset, serve this directory over HTTPS. With a USB-connected development headset, you can also run `adb reverse tcp:8000 tcp:8000` and visit `http://localhost:8000` in the headset browser. The Pages workflow targets main and requires GitHub Actions as the Pages source.

## Play safely

Clear your play area, set your headset boundary and check the court size in Settings before playing. Auto uses the reported bounds when available and falls back to a 3.5 × 3 m half-court. Choose a smaller court if needed. Stay inside your boundary even if that means missing a shot.

| Mode | Goal |
| --- | --- |
| Quick Match | Beat the CPU by two points. Choose 11, 15, 21 or 25 points and a single set or best of three. |
| Serve Challenge | Take ten serves at changing targets. One strike per serve. Aim for 500 points. |
| Target Training | Return 20 machine feeds in up to three touches each. |
| Keep It Up | Keep the ball airborne for as many touches as possible. |

Both target drills award 10 points in bounds, 30 inside the ring or 50 in the center. Only the highest applicable score counts. The on-target total includes bullseyes. Settings and records are saved in this browser on this origin.

| Action | VR | Desktop |
| --- | --- | --- |
| Move | Step within your boundary or enable stick movement | WASD, Shift to run |
| Toss | Pull trigger or hold grip and release | E |
| Strike | Swing one hand | Aim with mouse, left click |
| Pass | Join hands at waist height | Space or right click |
| Set | Raise both hands above your head | F |
| Pause | A or X | Esc or M |
| Recenter | Press thumbstick | Automatic at start |
| Menu | Point and trigger, pinch or touch | Click |

Choose Sunset or Night in Settings. High graphics enable shadows and extra effects. Bloom runs only on desktop. For testing, use `?q=normal`, `?q=high`, `?time=night` or `?bloom=0`.

## Verification

Run `python tests/smoke.py` from the project root with Python Playwright and Chromium installed. It starts a temporary local server, controls the game clock and checks all four modes, scoring, restart, pause and persistence.

Before a Quest release, test the actual headset for frame timing, tracking loss, hand and controller switching, boundary handling, recentering, audio, haptics, and session exit and re-entry. This repository contains the WebXR game. Store packaging and device validation are separate steps.

## Code and assets

- `src/main.js` manages rendering, the launcher and XR sessions.
- `src/game.js`, `physics.js`, `player.js`, `opponent.js` and `athlete.js` handle rules, motion and input.
- `src/world.js`, `sky.js`, `glow.js`, `ball.js`, `fx.js` and `audio.js` create the arena and feedback.
- `src/config.js`, `ui.js` and `lobby.css` provide settings, menus and records.
- Barlow Condensed is bundled under the [SIL Open Font License](assets/OFL.txt). Three.js is bundled under its [MIT license](vendor/three/LICENSE).
