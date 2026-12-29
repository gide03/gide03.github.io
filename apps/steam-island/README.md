# Steam Island

A diorama in the browser: a steam train runs around a floating island, through a tunnel and over a stream that falls off the edge.
Drawn with three.js. The island, the track and the scenery are built by code when the page loads. Only the train is a model.

| File | Purpose |
|---|---|
| `src/track.ts` | The track: one closed loop, the point and direction at any distance along it, and `sweep`, which pulls a cross-section along it (ballast, rails, tunnel lining, platform) |
| `src/land.ts` | The height of the ground at any point (mountain, flat track bed, lake, stream) and the island mesh with its rock underside |
| `src/scenery.ts` | Track, tunnel faces, bridge, water and waterfall, station, water tower, trees, rocks, clouds, stars |
| `src/train.ts` | Loads the four vehicles, places each on two points of the track, turns the wheels and moves the rods, and makes the smoke |
| `src/world.ts` | The one frame loop: train, smoke, day and night, and the three views (island, follow, cab) |
| `src/sound.ts` | The whistle, made with the Web Audio API |
| `src/noise.ts` | Random numbers with a seed, so the island is the same on every visit |
| `src/App.tsx`, `src/i18n.ts`, `src/style.css` | The page, in English and Indonesian |
| `public/models/` | The four vehicles (GLB, no pictures inside) and the colour and normal map they share |
| `tools/` | How the files in `public/models/` were made |

## Run, build

From the repository root:

```
npm run dev -w steam-island          # http://localhost:5176
npm run build -- steam-island        # writes dist/steam-island/
npm run typecheck -w steam-island
```

With the dev server, `camera` and `controls` are on `window`, to look around from the console.

## The train model

The source is one FBX file with one mesh: locomotive, tender, coach and boxcar stand side by side and share one texture.
The source files are not in the repository (18 MB).

`tools/split-train.py` cuts the mesh into one GLB per vehicle. Each vehicle is centred, stands on y = 0 and faces +z, at 10 times the source size. It also:

- makes every wheel, and the rod between the driving wheels on each side of the locomotive, an object of its own (`wheel_N`, `rod_N`)
  with its origin at its centre, so the page can turn a wheel by the distance travelled divided by its radius;
- gives the bodies hard edges. The source shades every edge round, which looks soft. An edge sharper than 38 degrees is now a hard edge;
- puts the chimney cap down on the chimney: in the source it floats above it.

The colour map of the source is 2048 pixels for all four vehicles, dark and soft. `tools/upscale.py` enlarges it 4 times with Real-ESRGAN
(`realesr-general-x4v3`, about 40 seconds on a CPU) and saves it at 4096. `tools/textures.py` then adds local contrast, lightens the shadows,
strengthens the colours and sharpens, and writes the WebP files. A phone loads the colour map at 2048.
The enlarging makes lines crisper. It does not add detail that the source does not have: large surfaces stay plain.

```
blender -b --factory-startup -P tools/split-train.py -- <train.fbx> public/models
python tools/upscale.py realesr-general-x4v3.pth <basecolor.png> color-4k.png 4096     # needs torch and spandrel
python tools/textures.py color-4k.png <normal.png> public/models                       # needs opencv and pillow
```

Everything in `public/models/` is 2.7 MB. A visitor downloads 2.3 MB of it, a phone 1.2 MB.

## What to change where

- Shape of the loop: `radius` in `track.ts`. The ground, the tunnel, the bridge and the station follow it.
- Where the tunnel, the stream and the station are: the three angles at the top of `land.ts`.
- Order and spacing of the vehicles: `VEHICLES` and `GAP` in `train.ts`.
