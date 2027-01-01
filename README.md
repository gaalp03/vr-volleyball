# Beach Cup • VR Volleyball

An English-language beach volleyball game exclusively for immersive WebXR, built with Three.js. Take on five rivals, practice your timing or pass the headset around for a local serve contest.

## Start a game

Open the HTTPS game URL in Meta Quest Browser or another browser that supports immersive VR. Keep **Hand tracking** selected, choose **Room scale** and your lighting, then select **Enter VR**. Choose **Auto** to allow controllers as well. Gameplay runs only inside an active immersive session. Other devices can read the instructions and [view photos](photos/) without loading the 3D scene.

- **Local development** — Run `python3 -m http.server 8000` from the repository root. With a USB-connected development headset, use `adb reverse tcp:8000 tcp:8000` and open `http://localhost:8000` in the headset browser.
- **Single-file hosting** — Run `python3 tools/standalone.py Beach-Cup.html` to embed the game, assets and license notices in one HTML file for HTTPS hosting. The separate photo gallery stays out of the bundle.
- **First rally** — Select **Practice → Guided Warm-up**. The four exercises teach passing, setting, serving and attacking with immediate feedback and retries.

Clear your play area, set your headset boundary and check the selected court before playing. Stay within your real boundary even if you miss a shot. The virtual court lines do not represent the boundary.

**Room scale** uses the reported play area when available. Auto falls back to a 3.5 × 3 m half-court. Choose a smaller size in Settings if needed. **Full court** uses a 16 × 8 m court. In **Auto**, controllers enable stick movement for extra reach. Hand tracking works best on a small court.

Choose **Day**, **Sunset** or **Night** on the launcher to set the lighting for play. The cover illustration stays the same. In the headset, aim at a tile and press the trigger or pinch to enter a mode. The circular cursor shows the point of selection.

### In the headset

**Recenter** puts the midpoint between your eyes over the middle of your half, facing the net. Block Lab starts closer to the tape. Stand in a safe spot, look in the direction you want to play and choose **Recenter** on the main menu. During a match, hold both pinches to pause and choose **Recenter** to resume from that spot. If the panel is behind you, hold both pinches for 1.6 seconds in total to bring it back in front of you. Play stays paused until you choose **Resume**. You can also use the headset’s system recenter. The game realigns on the next tracked frame after a WebXR reference space reset.

The court aligns when you enter VR and when a mode starts. Moving around afterwards moves your player. The headset boundary only supplies dimensions for automatic court sizing. Recenter leaves your real boundary unchanged.

The glass menu picks up the court’s sky color as you move. Point at a button to light its rim, then pull the trigger or pinch to select it. Choose **Settings → Comfort & Controls → Reduced effects** for steadier highlights, immediate focus changes and a more opaque menu. See the [menu gallery](photos/) for the launcher, sunset and night views.

**Settings → Quick Match returns** controls how much space you need. **Auto** uses **In reach** with the Hand tracking launcher option and **Open court** with the Auto controls option. You can also choose either placement directly. In reach aims successful computer serves and attacks at forearm height roughly 40 cm in front of you. It also brings assisted passes closer for your second touch. The opponent picks a target before striking. Stepping afterwards changes where you stand relative to the free flight. Leave missed shots outside your safe reach. This setting only applies to Quick Match.

## Choose a mode

| Mode | Goal |
| --- | --- |
| Beach Tour | Beat Rio, Skye, Kai, Blaze and Nova in matches to 5, 7, 9, 11 and 15 points. Win by two. Each rival plays differently and unlocks a ball design. |
| Quick Match | Choose Easy, Normal or Hard, a points target of 11, 15, 21 or 25 and a single set or best of three. Win each set by two. |
| Daily Targets | Take 10 serves at a repeatable sequence on Normal. A new course starts at midnight UTC. Finish on consecutive days to build a streak. |
| Serve Party | Two to four players take turns on one device. Each player gets the same five targets. Bullseyes break a points tie. Equal bullseye counts share the win. |
| Serve Lab | Receive 10 jump serves in Practice. Choose Float, Slice, Topspin or Mixed serves. |
| Spike Lab | Take nine sets from Skye. Choose a hitting side and time your swing to land the ball in the highlighted circle. |
| Block Lab | Defend eight attacks in a stationary drill. Start with hand guides and work up to match pace. |
| Pressure Play | Open Practice to play a one-set finish to 11. Close out a 10–9 lead against Rio, break a 10–10 tie against Kai or come back from 8–10 against Blaze. Win by two. Each scenario awards its own persistent star. |
| Practice | Try the warm-up, take 10 serves in Serve Challenge, return 20 feeds in Target Training or count consecutive touches in Keep It Up. |

In Serve Challenge, Target Training, Serve Party and Daily Targets, a shot scores 10 points in bounds, 30 inside the ring or 50 in the center. Only the highest applicable score counts. The on-target total includes bullseyes. Serve modes allow one strike per toss. Return machine feeds in up to three touches.

**Beach Tour** awards a star for a win, one for winning with an ace and one for winning by three or more points. Accumulate all 15 stars across repeat victories. Select **Ball Locker** to equip a reward. Unfinished Tour matches save after each point. Return to the same rival and select **Continue** to resume. Settings, records and progress use local browser storage on the same origin. Clearing site data clears progress. Storage-restricted browsers may only keep progress for the current session.

The [comparison gallery](photos/compare.html) shows the previous and current models, stands and sand from matching camera positions. Each rival has a fitted uniform, distinct facial proportions, hair, stance and movement cadence. Tour scenery changes with the round. The court dimensions, net preset and time of day remain under your control.

| Round | Opponent | Setting |
| --- | --- | --- |
| Open | Rio | Pacific Beach |
| Qualifier | Skye | Coral Pier |
| Quarterfinal | Kai | Basalt Cove |
| Semifinal | Blaze | Coral Pier |
| Final | Nova | Basalt Cove |

**Pressure Play** uses each rival’s normal tactics. You serve against Rio and receive against Kai and Blaze. The scenarios keep Tour progress, ordinary match wins, difficulty and set preferences separate.

### Reading the serve

Rivals choose a target during the toss. Floats have little spin. Slices bend sideways and topspin serves dip faster. The opponent’s jumping hand follows the ball through the strike. On Normal and Hard, a rival starts adjusting its defensive position after three returns. It tracks up to six shots that reached the opposing player or landed in bounds on that side. Use a different lane to catch the opponent moving the wrong way.

**Practice → Serve Lab** offers a mixed set and a separate set for each serve type. Watch the server, bring your forearms together and let the ball rise in front of you. The game grades the projected flight immediately after contact, without correcting your aim. Only the highest score on each ball counts.

| First touch | Points |
| --- | ---: |
| Miss the serve | 0 |
| Contact the ball | 10 |
| Lift the ball at least 15 cm above head height with an upward speed of at least 1 m/s | 30 |
| Make that lift descend to head height in bounds on your side, within 95 cm horizontally and no more than 25 cm behind you | 50 |

The results show each attempt, your longest run of controlled passes and a suggested drill for your lowest average in a mixed set. A ten-ball session can set a local best out of 500.

**Repeat last serve** gives you five tries at the most recent playable opponent serve. The game reuses the release position, velocity, spin and match speed. This option is available in Serve Lab while the page is open and the court dimensions and net height match. You can also launch it from the final Match Report. Repeats do not change your record or Tour progress.

### Practicing a spike

**Practice → Spike Lab** places you near a practice net adjusted to your eye height. Pick Left or Right to mirror the sets and targets. Keep both feet on the floor. Skye sets the ball toward a ring in front of your hitting shoulder. The ring turns green just before the ball arrives. Swing one hand forward to drive the ball into the turquoise circle. You can keep your other hand up for balance. If both hands move forward together above your head, the game recognizes a set. Each lane comes up three times. The final three sets arrive faster.

| Result | Points |
| --- | ---: |
| Land inside the active circle | 50 |
| Clear the net and land elsewhere in the far court | 30 |
| Make a forward, one-handed strike | 10 |
| Miss the set, hold still, set or pass | 0 |

Only the highest result counts. The session best is out of 450. The drill uses the flight from your actual strike. If you miss, it checks the nearest forward swing for early, late, high, low or sideways movement. Without a clear swing it shows a general cue. A row of dots traces the outgoing ball until the next set. **Reduced effects** removes the dots and keeps the timing ring a constant size.

On the results screen, use the arrows on **Review strike** to inspect all nine attempts. Each view shows the first sand contact, initial ball speed and the timing of the touch relative to the center of the ring. **On time** means within 65 ms either way. The dashed line connects the strike and landing in plan view. Distant misses appear at the edge. **Play Again** repeats the same side. Leaving the drill restores your match court.

### Defending the net

**Practice → Block Lab** sets the practice net near your current eye height, from 1.05 to 2.10 m, and places you facing Blaze. Choose a safe spot, face forward and start with both hands in view. Keep your feet planted. You can play seated. The drill disables stick movement and pauses if it loses either hand for more than 0.6 seconds. Leaving the drill restores your court settings.

- **Guided** repeats eight attacks at a slower pace. Match your hands to the cyan outlines. They fade just before the strike.
- **Match pace** shuffles the eight attacks and removes the outlines. Watch the set and Blaze’s hitting shoulder. Raise both hands above the tape as he jumps.

Hold the hands about a ball width apart. A gap between them lets the ball through. Angle the pair to aim the rebound. A touch scores 10, sending the ball over the net scores 30 and landing it in the opposing court scores 50. Only the highest score on each attack counts. Each pace keeps a separate local best out of 400. Neither affects Tour saves or wins.

In a **match**, raise both hands near the net to block an incoming attack. The ball must reach your side. The block counts as your first touch under beach rules. A deflection back onto your side leaves two more touches. Blocks use the physical rebound without shot correction. Serve receives and overhead sets further from the net keep their usual controls.

### Reviewing a match

**Match Report** appears in Pause or on the result screen after a point. It shows the last 16 point winners, your record on serve and receive, average ball speed off your touches, shot distribution at the net, contact types including blocks and a coaching tip. A dark center marks points you served. Report totals cover the current match session. Loading a saved Tour match starts a fresh report.

**Shot Chart** appears in Pause and match results after a ball lands. It shows the last 60 landings in the current match session. Filter by the player who last touched the ball. Blue marks your touch and coral marks the opponent’s. A hollow circle denotes an out ball. A white ring highlights the latest visible landing. Long misses appear at the outer edge. The chart clears when you restart or load a match.

**Shot Chart → Line Review** zooms in on each landing in the selected filter. Use the arrows to step through them. The dot shows first sand contact. The ring outlines the ball. A contact on the 6 cm strip or its outside edge is in. The game interpolates the instant of contact within the physics step and shows the distance to the edge for close calls within 15 cm.

**Rally Review** is available from Pause after a completed point and from the match recap. Watch the last point or the rally with the most touches from above and from the side. Switch between 0.25×, 0.5× and 1× speed. The board keeps up to the last 24 seconds of each highlighted rally in memory. It uses ball and player positions without recording video or sound. Replays do not carry over to a saved match.

## Hand tracking

Enable hand tracking in the headset settings and allow the browser to access your hands. Set the controllers down and show your open hands to the headset. **Hand tracking** is the default and requires the WebXR hand-tracking feature. The game waits for tracked joints and ignores controller input, even if a controller wakes up. **Auto** accepts both sources and gives a tracked hand priority over a controller on the same side.

Under **Practice → Hand Tracking**, the two hand indicators show when the headset sees your hands. Pinch once on each side, then hold a pass and an overhead set for a moment each. The four checks use the same poses as the game. They reset when you leave the screen. **How to Play** also opens this check.

Aim and pinch to select a button, or step closer within your boundary and touch it with your index fingertip. A short pinch and release tosses automatically. To throw the ball yourself, hold a pinch near the waiting ball until it follows your palm. Lift, release and strike with the other hand. Holding both pinches for 0.6 seconds pauses play. Losing the holding hand or starting a two-hand pause cancels the pickup. If tracking drops for more than 0.6 seconds during play, the game pauses. Show your hands again and choose **Resume** or **Recenter**.

If a fingertip disappears, the game keeps the palm active while it can still locate the wrist and enough knuckles. Open your hand again after a pinch is interrupted. When the runtime supplies joints without select events, the game measures thumb-to-index distance. Open fingers extend the contact area for shots and blocks. Hand tracking uses physical steps, so leave balls outside your safe reach.

## Controls

| Action | Controllers in Auto mode | Hand tracking |
| --- | --- | --- |
| Move | Step within your boundary or use a stick when enabled | Step within your boundary |
| Toss | Pull the trigger or hold grip near the ball and release | Pinch briefly, or hold near the ball, lift and release |
| Strike | Swing one hand | Swing one hand |
| Pass | Join hands at waist height | Join hands at waist height |
| Set | Raise both hands above your head | Raise both hands above your head |
| Block | Raise both hands above the tape near the net | Raise both hands above the tape near the net |
| Pause | Press A or X | Hold both pinches for 0.6 s |
| Recenter | Press a thumbstick or select Recenter | Choose Recenter or hold both pinches for 1.6 s |
| Menu | Aim and pull the trigger | Point and pinch or touch the panel |

With controllers the avatar uses an open hand aligned to each grip. With WebXR hand tracking, the fingers follow the tracked joints. The wristband turns green for a pass, gold for a set and cyan for a block. Shoulder and elbow positions are estimated from the headset and tracked wrists. The footprints on your side of the court are estimated from horizontal travel. The opponent leaves prints on landing. Shallow impacts drag sand in the direction of travel. Reduced effects keeps the mark and skips flying sand.

**Settings → Comfort & Controls** adjusts the landing marker, effects and toss side. Auto mode also exposes vibration, stick movement and speed. The default **Sport** style uses brief ball compression at contact, a faint trail on fast shots and a small spray of sand when the opponent plants a foot. **Arcade** adds longer, brighter trails, impact flashes and point celebrations. Reduced effects also disables net vibration and starts replays paused. Choose Pacific Day, Sunset or Night in Settings. High graphics add more crowd detail, directional shadows during daylight and two crossing floodlights at night. Contact shadows stay visible after dark.

## Verification

Run the following checks from the repository root with Node 24+, Python 3, Playwright for Python and Chromium installed. IWER is only needed for the WebXR test.

```sh
node tests/physics.mjs
node tests/daily.mjs
node tests/serves.mjs
node tests/blocks.mjs
node tests/spikes.mjs
node tests/athletes.mjs
node tests/visibility.mjs
node tests/hands.mjs
python3 tests/smoke.py
python3 tools/standalone.py Beach-Cup.html
python3 tests/offline.py Beach-Cup.html
npm install --prefix /tmp/beach-xr --ignore-scripts --no-audit --no-fund iwer@2.10.0
python3 tests/webxr.py /tmp/beach-xr/node_modules/iwer/build/iwer.min.js
python3 tests/hands.py /tmp/beach-xr/node_modules/iwer/build/iwer.min.js
```

- Spike Lab tests cover 126 sets, left and right feeds, all three lanes, timing, scoring and 840 Quick Match flights with spin. The browser checks the full nine-ball sequence, the replay controls and personal bests. The hands-only session swings a tracked palm through a descending set.
- The Node checks cover spin, net clearance and predicted landings for 36 shots, the replay buffer, stick limits, frame timing, daily rollover and damaged storage. Serve tests cover 960 simulated flights, pass grading, opponent tendencies, line calls and report history. Block tests cover 168 attacks at seven net heights and three hand depths, paired contacts, net motion and arm geometry. Athlete tests compare the five face meshes and check 5,640 animation frames for crossed feet, sunken ankles and invalid bone transforms.
- The browser checks verify the headset requirement, session failure handling, launcher lighting and bundled audio. They simulate WebXR availability for the game logic tests. They step the game clock, combining simulated input, live ball physics and scripted outcomes to check menus, scoring, endgame scenarios, chart filters, records and reloads. They also check palm placement on jump serves and spikes, repeatable serves and line decisions on fast shots. Visual checks cover both graphics presets, three lighting modes, shader compilation, character skin weights, rival changes, venue selection, ball compression, trails, reduced effects and the footprint pool. The single-file test loads the packed HTML into Chromium with networking disabled and simulated XR support.
- The WebXR check uses an emulated Quest 3 profile. It renders stereo frames for both controllers and tracked hands and exercises controller selection, tossing, grip contact, receiving a float, blocking with both controllers, hand tracking, two-pinch pause in Block Lab, stick movement and session re-entry. This is a functional check. Test performance on physical hardware.
- The hands-only session verifies that connected controllers are ignored. It covers a rotated start near a corner, late boundary data, physical steps, system reset and a pinch on **Recenter** during a full-court pause. It checks pinch selection, fingertip taps, the four practice gestures, interruption of a held toss, lifting the ball and striking it with the opposite hand. The Node tests also cover joint occlusion, recovery without false velocity and fingertip block contacts.
- For reproducible scene comparisons, use URL parameters such as `?q=normal&time=day` or `?q=high&time=night`.

### Rendering measurements

Run `python3 tests/render_budget.py /tmp/beach-views` to capture six JPEGs and `draws.json`. The test uses a single 520 × 520 camera with a 90° field of view, a 128 px sky cubemap, daylight and a full court against Kai at Basalt Cove. It counts triangles and calls submitted to Three.js, including the High preset’s shadow pass. The baseline uses the same script against commit `2724e80`.

| Preset | View | Baseline triangles | Current triangles | Reduction | Draw calls before → after |
| --- | --- | ---: | ---: | ---: | ---: |
| Performance | Net | 169,104 | 77,292 | 54.3% | 60 → 57 |
| Performance | Stands | 175,082 | 76,472 | 56.3% | 39 → 31 |
| Performance | Behind player | 130,832 | 29,472 | 77.5% | 32 → 29 |
| High | Net | 279,368 | 160,690 | 42.5% | 81 → 78 |
| High | Stands | 291,922 | 166,682 | 42.9% | 60 → 52 |
| High | Behind player | 232,932 | 109,800 | 52.9% | 53 → 50 |

The Performance scene’s geometry arrays went from 8,839,388 to 4,301,744 bytes. This counts distinct arrays attached to scene objects, including indices and instance attributes. Textures, alternate geometry, culling data and driver allocations are outside this measurement. Frame rate and total memory use require separate device measurements.

`tests/visibility.mjs` covers the union of both eyes, triangle edges crossing the view boundary, stable buffers when visibility stays constant and offscreen shadow casters. The near opponent uses 23,020 skin triangles and the distant version uses 6,400. Both use the same positions, skin weights and bones. Two switching distances keep small head movements from repeatedly changing detail.

### Quest validation

On the target headset, play a match and select **Pause → Frame Timing**. The report uses the most recent 1,800 active animation frame intervals for the current game. It shows average callback FPS, the 95th percentile and maximum interval in milliseconds, and sample duration. It excludes menus and pauses. Reset the samples to repeat a measurement. These figures measure browser callbacks, which can differ from headset compositor performance.

Check both graphics modes, all lighting presets and both court sizes on the actual device. Verify tracking loss and recovery, controller and hand switching, boundary handling, recentering, audio, haptics, headset removal, session re-entry and comfort during extended play.

This repository contains the WebXR game. Meta Store packaging, device validation and submission remain separate release steps. The GitHub Pages workflow targets `main` and requires GitHub Actions as the Pages source.

## Code and assets

- `src/main.js` manages rendering, the launcher and XR sessions.
- `src/game.js`, `physics.js`, `player.js`, `opponent.js` and `athlete.js` handle rules, motion, input and opponents.
- `src/serves.js` handles spin profiles, defensive coverage and Serve Lab. `src/report.js` tracks session statistics.
- `src/spikes.js` runs the partner sets, strike timing and target display in Spike Lab.
- `src/blocks.js` models raised hands and runs Block Lab. `src/arms.js` fits the player’s sleeves to tracked wrists. `src/net.js` animates the mesh and tape around the impact point.
- `src/endgames.js` defines the three pressure scenarios, match-point logic and landing chart.
- `src/tour.js`, `coach.js`, `drills.js` and `replay.js` handle progress, training, challenges and reviews.
- `src/visibility.js` selects visible scenery and seats for both eyes.
- `src/world.js`, `sky.js`, `glow.js`, `ball.js`, `fx.js` and `audio.js` create the arena and feedback.
- `src/config.js`, `ui.js`, `timing.js` and `lobby.css` provide settings, menus, measurements and the launcher.
- `src/glass.js` draws the panel and control lenses together using the court’s existing sky cubemap. The shader approximates refraction with that map. The scene behind the panel shows through alpha blending. Hover changes per-button attributes without uploading the text canvas again.
- [Inter](assets/Inter-OFL.txt) is the local menu typeface. Barlow Condensed is bundled under the [SIL Open Font License](assets/OFL.txt). Three.js is bundled under its [MIT license](vendor/three/LICENSE).
- `src/rig.js`, `src/identity.js` and `src/kit.js` animate a skinned opponent with a fitted team uniform. `src/floodlights.js` builds four light towers. `src/venue.js` builds the referee chair, team areas, lighthouse, pier and rock formations.
- `src/hand.js` animates the XR hands. `src/gestures.js` handles pinches and the practice check. `src/footprints.js` places up to 40 fading footprints in one draw call.
- The [asset credits and build instructions](assets/CREDITS.md) cover the bundled CC0 athlete geometry and sky captures, plus the original sand maps, cover and audio assets.
