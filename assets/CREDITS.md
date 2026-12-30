# Beach Cup asset sources

## Menu type

The [Inter](https://rsms.me/inter/) Latin variable font by the Inter Project Authors is bundled from `@fontsource-variable/inter@6.0.1` as `assets/inter.woff2` under the [SIL Open Font License 1.1](Inter-OFL.txt).

## Coast

These [Poly Haven](https://polyhaven.com/license) assets are CC0 1.0.

- [Belfast Sunset (Pure Sky)](https://polyhaven.com/a/belfast_sunset_puresky) by Dimitrios Savva, Greg Zaal and Jarod Guest supplies the sunset sky.
- [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) by Greg Zaal and Jarod Guest supplies the daytime sky.
- [Sand 01](https://polyhaven.com/a/sand_01) by Rob Tuytel supplies the 1K diffuse and OpenGL normal maps in `coast/sand.jpg` and `coast/relief.jpg`.

The game decompresses each sky in a shader to light the scene and generate reflections. To rebuild the upper hemisphere texture from the 4K Radiance HDR download, run this pipeline from the project root using Node and FFmpeg. Use the Belfast file and `sunset.webp` for the other sky.

```sh
node tools/sky.mjs kloofendal_48d_partly_cloudy_puresky_4k.hdr | ffmpeg -loglevel error -f rawvideo -pix_fmt rgb24 -s 4096x1024 -i pipe:0 -c:v libwebp -quality 96 -y assets/coast/day.webp
```

## Athlete and hands

The game uses geometry and weights derived from four [MakeHuman data files](https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data). These files are marked CC0 in their headers. Credits include Data Collection AB, Joel Palmius, Jonas Hauquier and original artist Manuel Bastioni.

- `3dobjs/base.obj`
- `targets/macrodetails/caucasian-male-young.target`
- `targets/macrodetails/universal-male-young-maxmuscle-averageweight.target`
- `rigs/default_weights.mhw`

To regenerate the meshes, put these files together in a single directory and run `python3 tools/athlete.py /path/to/inputs` from the project root with NumPy installed. The bake applies the shape targets, removes covered geometry and remaps the weights to the game skeletons. Clothing, movement and lighting are implemented in game code.

The game ships with the baked assets. No external asset services are needed during play.

## Cover and sound

- `beach.png` is original AI-generated key art for the launcher and Beach Tour panel. It depicts a fictional athlete and is separate from the in-game 3D models.
- The effects in `sound/` were generated for Beach Cup with OpenAI Sound. The three ball contacts are edited mono WAVs. The stereo surf bed is an 18-second crossfaded loop. The crowd response and surf are compressed as MP3. Web Audio decodes the files on entry, with procedural playback available while loading.
