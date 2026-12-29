# Steam Island

A diorama in the browser: a steam train runs around a floating island, through a tunnel and past three stations.
Each station stands for one kind of project in the portfolio: Robotics, Metering and Personal blog. Its name floats over it and links to the demo.
Drawn with three.js. The island and the train are models. The track, the tunnel portal, the things at the stations, the clouds and the smoke are built by code.

| File | Purpose |
|---|---|
| `src/track.ts` | The track: one closed loop along the track bed of the island model, the point and direction at any distance along it, and `sweep`, which pulls a cross-section along it (ballast, rails, tunnel lining) |
| `src/island.ts` | Loads the island model and its pictures, and finds the height of the ground at a point |
| `src/scenery.ts` | Ballast, sleepers and rails, the tunnel lining and portal, clouds, floating rocks, stars |
| `src/stations.ts` | The three stations: a name board each, the robotics station with its moving robot arm and dish, an electricity meter that counts, a notice board and a post box |
| `src/train.ts` | Loads the four vehicles, places each on two points of the track, turns the wheels and moves the rods, and makes the smoke |
| `src/world.ts` | The one frame loop: train, smoke, day and night, and the three views (island, follow, cab) |
| `src/sound.ts` | The whistle, made with the Web Audio API |
| `src/noise.ts` | Random numbers with a seed, so the sky is the same on every visit |
| `src/parts.ts` | The matt material that the built things share |
| `src/App.tsx`, `src/i18n.ts`, `src/style.css` | The page, in English and Indonesian |
| `public/models/` | The island and the four vehicles (GLB, no pictures inside), and a colour and a normal map for the island and for the train |
| `public/draco/` | The Draco decoder of three.js (`examples/jsm/libs/draco/gltf/`), copied: the island GLB is Draco-compressed. Copy it again when three.js is updated |
| `tools/` | How the files in `public/models/` were made |

## Run, build

From the repository root:

```
npm run dev -w steam-island          # http://localhost:5176
npm run build -- steam-island        # writes dist/steam-island/
npm run typecheck -w steam-island
```

With the dev server, `camera`, `controls`, `train`, `track` and `scenery` are on `window`, to look around from the console.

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
python tools/textures.py train color-4k.png <normal.png> 2048 1 public/models         # needs opencv and pillow
```

## The island model

The source is one FBX file (148 MB) with one mesh of 4.9 million triangles. A train is part of that mesh. The source files are not in the repository.

`tools/build-island.py` makes `island.glb` from it:

- it cuts the train out: along the part of the loop where the train stands, everything above the track bed goes, and the hole is closed;
- it presses the model's own rails and sleepers flat into the bed. They are soft and wider than our train. The page draws its own on top:
  ballast, a sleeper every 0.46 units, and two steel rails at the gauge of our wheels;
- it opens the rock where the track comes out of the tunnel. The rock of the model is solid there, and only the other end has an arch.
  The page puts a stone portal in the opening and a dark lining inside;
- it reduces the mesh to 300,000 triangles with hard edges, makes it 40 times larger with the track bed at y = 0, and writes a Draco-compressed GLB (1.9 MB).

The centre line of the track was measured once from the model and is a list of numbers (`COEF` in the script, `FIT` in `src/track.ts`): keep the two the same.
The colour map of the source is 1024 pixels. It goes through the same two tools as the train's, with a weaker grade.

```
blender -b --factory-startup -P tools/build-island.py -- <island.fbx> island-full.glb
blender -b --factory-startup -P tools/cut-station.py -- island-full.glb public/models/island.glb      # always after build-island.py
blender -b --factory-startup -P tools/fix-bridge.py -- public/models/island.glb public/models/island.glb  # after build-island.py too
python tools/upscale.py realesr-general-x4v3.pth <basecolor.jpg> island-4k.png 4096
python tools/textures.py island island-4k.png <normal.jpg> 1024 0.45 public/models
```

`tools/cut-station.py` takes the station that is part of the source (platform, shelter, lamp, tower, robot arm) out of `island.glb` and closes the ground
with grass. The robotics station below stands there.

`tools/fix-bridge.py` joins the wooden bridge to the land. In the source its ends hang in the air. The script lowers the bridge, shortens its posts
and slopes the ground up to the deck. It stops without writing when the bridge is joined already.

## The robotics station

`tools/robot-station.sculta` is the source of `robot-station.glb`: a script for [Sculta](https://github.com/wrong-nebula/sculta). It has no textures;
colours are in the materials and the corners. Its origin is the middle of the track, and its platforms follow the curve of the track.
The nodes `dish` and `turn` turn around y; `upper`, `fore` and `hand` turn around z. The page joins all other meshes that share a material.

```
sculta eval --strict --scene --out public/models/robot-station.glb tools/robot-station.sculta
```

Everything in `public/models/` is 7.8 MB. A visitor downloads 6.7 MB of it, a phone 4.9 MB.

## What to change where

- Where a station is, where its name board and its own thing stand, and what the board says: `PLACES` in `stations.ts`. The robotics model: `ROBOTICS`.
- What a station's label says and where it links to: `station` in `i18n.ts` and `STATIONS` in `App.tsx`.
- Where the tunnel begins and ends: `TUNNEL` in `island.ts` (and `MOUTH` in `tools/build-island.py` for the opening in the rock).
- Order and spacing of the vehicles: `VEHICLES` and `GAP` in `train.ts`.
