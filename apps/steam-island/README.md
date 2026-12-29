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
`tools/split-train.py` cuts it into one GLB per vehicle. Each vehicle is centred, stands on y = 0 and faces +z, at 10 times the source size.
Every wheel, and the rod between the driving wheels on each side of the locomotive, becomes an object of its own (`wheel_N`, `rod_N`)
with its origin at its centre, so the page can turn a wheel by the distance travelled divided by its radius.
It also puts the chimney cap down on the chimney: in the source it floats above it.
`tools/textures.py` turns the two PNG pictures into WebP. The source files are not in the repository (18 MB).

```
blender -b --factory-startup -P tools/split-train.py -- <train.fbx> public/models
python tools/textures.py <folder with the two PNG files> public/models
```

Everything in `public/models/` is 600 kB.

## What to change where

- Shape of the loop: `radius` in `track.ts`. The ground, the tunnel, the bridge and the station follow it.
- Where the tunnel, the stream and the station are: the three angles at the top of `land.ts`.
- Order and spacing of the vehicles: `VEHICLES` and `GAP` in `train.ts`.
