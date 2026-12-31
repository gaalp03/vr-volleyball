# Beach Cup asset sources

## Menu type

The [Inter](https://rsms.me/inter/) Latin variable font by the Inter Project Authors is bundled from `@fontsource-variable/inter@6.0.1` as `assets/inter.woff2` under the [SIL Open Font License 1.1](Inter-OFL.txt).

## Coast

These [Poly Haven](https://polyhaven.com/license) assets are CC0 1.0.

- [Belfast Sunset (Pure Sky)](https://polyhaven.com/a/belfast_sunset_puresky) by Dimitrios Savva, Greg Zaal and Jarod Guest supplies the sunset sky.
- [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal and Jarod Guest supplies the daytime sky.

The original sand and relief maps are baked with `node tools/sand.mjs` using FFmpeg.

The game decompresses each sky in a shader to light the scene and generate reflections. To rebuild the upper hemisphere texture from the 4K Radiance HDR download, run this pipeline from the project root using Node and FFmpeg. Use the Belfast file and `sunset.webp` for the other sky.

```sh
node tools/sky.mjs kloofendal_48d_partly_cloudy_puresky_4k.hdr | ffmpeg -loglevel error -f rawvideo -pix_fmt rgb24 -s 4096x1024 -i pipe:0 -c:v libwebp -quality 96 -y assets/coast/day.webp
```

## Athlete and hands

The game uses geometry and weights derived from [MakeHuman data files](https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data). These files are marked CC0 in their headers. Credits include Data Collection AB, Joel Palmius, Jonas Hauquier and original artist Manuel Bastioni.

- `3dobjs/base.obj`
- `targets/macrodetails/caucasian-male-young.target`
- `targets/macrodetails/universal-male-young-maxmuscle-averageweight.target`
- `rigs/default_weights.mhw`
- The CC0 targets under `targets/expression/units/caucasian/` named `eye-{left,right}-closure`, `eyebrows-{left,right}-{up,down}`, `mouth-corner-puller`, `mouth-depression` and `mouth-open`, each with the `.target` extension.
- The CC0 [MakeHuman system assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html) material `skins/young_caucasian_male/young_lightskinned_male_diffuse.png`. The game stores only a per-vertex tint for the exposed areas of the clothed model.

To regenerate the meshes, put these files together in a single directory and run the following from the project root with NumPy, FFmpeg and Node installed.

```sh
python3 tools/athlete.py /path/to/inputs
npm install --prefix /tmp/cup-opt --ignore-scripts --no-audit --no-fund meshoptimizer@0.25.0
node tools/athlete-lod.mjs /tmp/cup-opt/node_modules/meshoptimizer
```

The first bake applies the shape targets, removes covered geometry, groups the vertices used by expressions and remaps the weights to the game skeletons. The second uses [meshoptimizer](https://github.com/zeux/meshoptimizer) offline to generate a smaller index list for the same skinned vertices. Always regenerate the two together. Clothing, movement and lighting are implemented in game code.

The game ships with the baked assets. No external asset services are needed during play.

## Cover and sound

- `beach.webp` is original AI-generated key art for the launcher and Beach Tour panel. It depicts a fictional athlete and is separate from the in-game 3D models.
- The effects in `sound/` were generated for Beach Cup with OpenAI Sound. The three ball contacts are edited mono WAVs. The stereo surf bed is an 18-second crossfaded loop. The crowd response and surf are compressed as MP3. Web Audio decodes the files on entry, with procedural playback available while loading.
