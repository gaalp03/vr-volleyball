# Beach Cup • VR Volleyball

An English-language beach volleyball game exclusively for immersive WebXR, built with Three.js. Take on five rivals, practice your timing or pass the headset around for a local serve contest.

## Start a game

Open the HTTPS game URL in Meta Quest Browser or another browser that supports immersive VR. Choose your court and lighting, then select **Enter VR**. Gameplay runs only inside an active immersive session. Other devices can read the instructions and [view photos](photos/) without loading the 3D scene.

- **Local development** — Run `python3 -m http.server 8000` from the repository root. With a USB-connected development headset, use `adb reverse tcp:8000 tcp:8000` and open `http://localhost:8000` in the headset browser.
- **Single-file hosting** — Run `python3 tools/standalone.py Beach-Cup.html` to embed the game, assets and license notices in one HTML file for HTTPS hosting. The separate photo gallery stays out of the bundle.
- **First rally** — Select **Practice → Guided Warm-up**. The four exercises teach passing, setting, serving and attacking with immediate feedback and retries.

Clear your play area, set your headset boundary and check the selected court before playing. Stay within your real boundary even if you miss a shot. The virtual court lines do not represent the boundary.

**Room scale** uses the reported play area when available. Auto falls back to a 3.5 × 3 m half-court. Choose a smaller size in Settings if needed. **Full court** uses a 16 × 8 m court and enables stick movement in VR. Use controllers for full-court movement. Hand tracking works best on a small court.

Choose **Day**, **Sunset** or **Night** on the launcher to set the lighting for play. The cover illustration stays the same. In the headset, aim at a tile and press the trigger or pinch to enter a mode. The circular cursor shows the point of selection.

### In the headset

The glass menu picks up the court’s sky color as you move. Point at a button to light its rim, then pull the trigger or pinch to select it. Choose **Settings → Comfort & Controls → Reduced effects** for steadier highlights, immediate focus changes and a more opaque menu. See the [menu gallery](photos/) for the launcher, sunset and night views.

## Choose a mode

| Mode | Goal |
| --- | --- |
| Beach Tour | Beat Rio, Skye, Kai, Blaze and Nova in matches to 5, 7, 9, 11 and 15 points. Win by two. Each rival plays differently and unlocks a ball design. |
| Quick Match | Choose Easy, Normal or Hard, a points target of 11, 15, 21 or 25 and a single set or best of three. Win each set by two. |
| Daily Targets | Take 10 serves at a repeatable sequence on Normal. A new course starts at midnight UTC. Finish on consecutive days to build a streak. |
| Serve Party | Two to four players take turns on one device. Each player gets the same five targets. Bullseyes break a points tie. Equal bullseye counts share the win. |
| Pressure Play | Open Practice to play a one-set finish to 11. Close out a 10–9 lead against Rio, break a 10–10 tie against Kai or come back from 8–10 against Blaze. Win by two. Each scenario awards its own persistent star. |
| Practice | Try the warm-up, take 10 serves in Serve Challenge, return 20 feeds in Target Training or count consecutive touches in Keep It Up. |

A target shot scores 10 points in bounds, 30 inside the ring or 50 in the center. Only the highest applicable score counts. The on-target total includes bullseyes. Serve modes allow one strike per toss. Return machine feeds in up to three touches.

**Beach Tour** awards a star for a win, one for winning with an ace and one for winning by three or more points. Accumulate all 15 stars across repeat victories. Select **Ball Locker** to equip a reward. Unfinished Tour matches save after each point. Return to the same rival and select **Continue** to resume. Settings, records and progress use local browser storage on the same origin. Clearing site data clears progress. Storage-restricted browsers may only keep progress for the current session.

**Pressure Play** uses each rival’s normal tactics. You serve against Rio and receive against Kai and Blaze. The scenarios keep Tour progress, ordinary match wins, difficulty and set preferences separate.

**Shot Chart** appears in Pause and match results after a ball lands. It shows the last 60 landings in the current match session. Filter by the player who last touched the ball. Blue marks your touch and coral marks the opponent’s. A hollow circle denotes an out ball. Long misses appear at the outer edge. The chart clears when you restart or load a match.

**Rally Review** is available from Pause after a completed point and from the match recap. Watch the last point or the rally with the most touches from above and from the side. Switch between 0.25×, 0.5× and 1× speed. The board keeps up to the last 24 seconds of each highlighted rally in memory. It uses ball and player positions without recording video or sound. Replays do not carry over to a saved match.

## Controls

| Action | Tracked controllers | Hand tracking |
| --- | --- | --- |
| Move | Step within your boundary or use a stick when enabled | Step within your boundary |
| Toss | Pull the trigger or hold grip near the ball and release | Pinch and release with one hand |
| Strike | Swing one hand | Swing one hand |
| Pass | Join hands at waist height | Join hands at waist height |
| Set | Raise both hands above your head | Raise both hands above your head |
| Pause | Press A or X | Hold both pinches |
| Recenter | Press a thumbstick or select Recenter | Select Recenter in the menu |
| Menu | Aim and pull the trigger | Point and pinch or touch the panel |

With controllers the avatar uses an open hand aligned to each grip. With WebXR hand tracking, the fingers follow the tracked joints. The wristband turns green in a passing stance and gold in a setting stance. The footprints on your side of the court are estimated from horizontal travel. The opponent leaves prints on landing.

**Settings → Comfort & Controls** adjusts the landing marker, effects, toss side, vibration, stick movement and speed. The default **Sport** style uses brief ball compression at contact and saves confetti for major celebrations. **Arcade** adds trails, impact flashes and point celebrations. Reduced effects disables these effects and starts replays paused. Choose Pacific Day, Sunset or Night in Settings. High graphics enable shadows and extra crowd detail.

## Verification

Run the following checks from the repository root with Node 24+, Python 3, Playwright for Python and Chromium installed. IWER is only needed for the WebXR test.

```sh
node tests/physics.mjs
node tests/daily.mjs
python3 tests/smoke.py
python3 tools/standalone.py Beach-Cup.html
python3 tests/offline.py Beach-Cup.html
npm install --prefix /tmp/beach-xr --ignore-scripts --no-audit --no-fund iwer@2.10.0
python3 tests/webxr.py /tmp/beach-xr/node_modules/iwer/build/iwer.min.js
```

- The Node checks cover spin, net clearance and predicted landings for 36 shots, the replay buffer, stick limits, frame timing, daily rollover and damaged storage.
- The browser checks verify the headset requirement, session failure handling, launcher lighting and bundled audio. They simulate WebXR availability for the game logic tests. They step the game clock, combining simulated input, live ball physics and scripted outcomes to check menus, scoring, endgame scenarios, chart filters, records and reloads. Visual checks cover both graphics presets, three lighting modes, shader compilation, character skin weights, ball compression and the footprint pool. The single-file test loads the packed HTML into Chromium with networking disabled and simulated XR support.
- The WebXR check uses an emulated Quest 3 profile. It renders stereo frames for both controllers and tracked hands and exercises controller selection, tossing, grip contact, hand tracking, pause, stick movement and session re-entry. This is a functional check. Test performance on physical hardware.
- For reproducible scene comparisons, use URL parameters such as `?q=normal&time=day` or `?q=high&time=night`.

### Quest validation

On the target headset, play a match and select **Pause → Frame Timing**. The report uses the most recent 1,800 active animation frame intervals for the current game. It shows average callback FPS, the 95th percentile and maximum interval in milliseconds, and sample duration. It excludes menus and pauses. Reset the samples to repeat a measurement. These figures measure browser callbacks, which can differ from headset compositor performance.

Check both graphics modes, all lighting presets and both court sizes on the actual device. Verify tracking loss and recovery, controller and hand switching, boundary handling, recentering, audio, haptics, headset removal, session re-entry and comfort during extended play.

This repository contains the WebXR game. Meta Store packaging, device validation and submission remain separate release steps. The GitHub Pages workflow targets `main` and requires GitHub Actions as the Pages source.

## Code and assets

- `src/main.js` manages rendering, the launcher and XR sessions.
- `src/game.js`, `physics.js`, `player.js`, `opponent.js` and `athlete.js` handle rules, motion, input and opponents.
- `src/endgames.js` defines the three pressure scenarios, match-point logic and landing chart.
- `src/tour.js`, `coach.js`, `drills.js` and `replay.js` handle progress, training, challenges and reviews.
- `src/world.js`, `sky.js`, `glow.js`, `ball.js`, `fx.js` and `audio.js` create the arena and feedback.
- `src/config.js`, `ui.js`, `timing.js` and `lobby.css` provide settings, menus, measurements and the launcher.
- `src/glass.js` draws the panel and control lenses together using the court’s existing sky cubemap. The shader approximates refraction with that map. The scene behind the panel shows through alpha blending. Hover changes per-button attributes without uploading the text canvas again.
- [Inter](assets/Inter-OFL.txt) is the local menu typeface. Barlow Condensed is bundled under the [SIL Open Font License](assets/OFL.txt). Three.js is bundled under its [MIT license](vendor/three/LICENSE).
- `src/rig.js` and `src/kit.js` animate a skinned opponent with a fitted team uniform. `src/floodlights.js` builds four light towers. High quality adds cross-lighting at night and dynamic shadows.
- `src/hand.js` animates the XR hands. `src/footprints.js` places up to 40 fading footprints in one draw call.
- The [asset credits and build instructions](assets/CREDITS.md) cover the bundled CC0 athlete geometry, sky captures and sand textures, plus the original cover and audio assets.
