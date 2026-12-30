# Steam Island

A diorama in the browser: a steam train runs around a floating island, through a tunnel and past three stations.
Each station stands for one kind of project in the portfolio. The page is a tour: the page opens with the train coming out of the tunnel on its way to Personal blog, and the button on the card drives it on to Metering and to Robotics. A visitor who asks for little motion finds the train standing at the blog.
A station without a demo is marked as ongoing. "Explore freely" opens the controls for speed and view. The light follows the clock of the visitor: morning from 5, day from 10, evening from 15, night from 18. A menu shows another time for this visit. The sky is dark in all of them.
Drawn with three.js. The island and the train are models. The track, the tunnel portal, the things at the stations, the clouds and the smoke are built by code.

| File | Purpose |
|---|---|
| `src/track.ts` | The track: one closed loop along the track bed of the island model, the point and direction at any distance along it, and `sweep`, which pulls a cross-section along it (ballast, rails, tunnel lining) |
| `src/island.ts` | Loads the island, its big tree and their pictures, puts the tree in its place (`TREE`), and finds the height of the ground at a point |
| `src/tunnel.ts` | The stone lining of the tunnel, and the mound with an arch of blocks where the train comes out |
| `src/scenery.ts` | Ballast, sleepers and rails, clouds, floating rocks, stars |
| `src/stations.ts` | The three stations: loads their models, puts them beside the track with a name board each, and moves their parts: robot arm and dish, meters |
| `src/bridge.ts` | Loads the wooden bridge over the pond |
| `src/water.ts` | The water of the pond: a sheet of flat triangles that moves, coloured by depth, with foam at the banks |
| `src/ropebridge.ts` | The rope bridge from the garden to the foot of the big tree (`public/models/rope-bridge.glb`), its lamps, and the photos in its four frames (`public/photos/`); the view "Photos" walks past them |
| `src/crossing.ts` | The level crossing: deck, post with cross and lamps, and the barrier that closes before the train comes and opens behind it |
| `src/train.ts` | Loads the four vehicles, places each on two points of the track, turns the wheels and moves the rods |
| `src/birds.ts` | The birds around the big tree: how they fly by day, and how they go into the crown at night |
| `src/glow.ts` | The fireflies at night and the glare of the headlight |
| `src/smoke.ts` | The smoke and the steam of the whistle: small soft particles, fewer of them on a phone |
| `src/daylight.ts` | The light of the morning, the day, the evening and the night, and the hours at which they begin |
| `src/world.ts` | The one frame loop: train, smoke, day and night, the ride to a station, and the four views (tour, island, follow, cab) |
| `src/progress.ts` | Counts how much of the models and pictures has arrived, for the bar on the loading screen |
| `src/sound.ts` | The whistle, the train, and the frogs, crickets and birds, made with the Web Audio API. On from the start, as soon as the browser allows it: often that is the first click or tap. The page remembers when a visitor turns it off |
| `src/music.ts` | The song: chords, tune and instruments. No sound files, so nothing to download and no licence to keep |
| `src/noise.ts` | Random numbers with a seed, so the sky is the same on every visit |
| `src/parts.ts` | The matt material that the built things share |
| `src/App.tsx`, `src/i18n.ts`, `src/style.css` | The page, in English and Indonesian |
| `public/models/` | The island, its big tree, the stations and the four vehicles (GLB), a colour and a normal map for the island with its tree, and a colour map for the train |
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

`tools/fix-tender.py` closes the holes of the tender. In the source some plates look inwards, so the page does not draw them, and the coal box has no wall
at the end with the ladder. The script turns the faces with Hullyeah (`tools/fix-tender.hull`), gives thin plates a back, and adds the wall.

`tools/paint-train.py` paints all four vehicles in one livery: crimson bodies with brass lines, cream around the windows, slate roofs with a cream edge,
charcoal frames and red spokes. The colour map of the source is not used: it was blurred, one side of the coach had no windows and one end of the boxcar no planks.
The script gives the models new texture coordinates and colours each point of the picture by where it lies on the vehicle, so windows, planks and lines are sharp
and both sides are equal. It writes the colour map at 4096 pixels, and at 2048 for phones. To change a colour, change it at the top of the script and run it
again on `public/models`.

```
blender -b --factory-startup -P tools/split-train.py -- <train.fbx> public/models
blender -b --factory-startup -P tools/fix-tender.py -- public/models/tender.glb public/models/tender.glb <hullyeah.mjs>  # always after split-train.py
blender -b --factory-startup -P tools/paint-train.py -- public/models public/models      # last; after fix-tender.py
```

## The island model

The source is one FBX file (148 MB) with one mesh of 4.9 million triangles. A train is part of that mesh. The source files are not in the repository.

`tools/build-island.py` makes `island.glb` from it:

- it cuts the train out: along the part of the loop where the train stands, everything above the track bed goes, and the hole is closed;
- it presses the model's own rails and sleepers flat into the bed. They are soft and wider than our train. The page draws its own on top:
  ballast, a sleeper every 0.46 units, and two steel rails at the gauge of our wheels;
- it opens the rock where the track comes out of the tunnel. The rock of the model is solid there, and only the other end has an arch.
  `tools/cut-tunnel.py` bores the rest, and the page lines it with stone;
- it reduces the mesh to 300,000 triangles with hard edges, makes it 40 times larger with the track bed at y = 0, and writes a Draco-compressed GLB (1.9 MB).

The centre line of the track was measured once from the model and is a list of numbers (`COEF` in the script, `FIT` in `src/track.ts`): keep the two the same.
The colour map of the source is 1024 pixels. `tools/upscale.py` enlarges it 4 times with Real-ESRGAN (`realesr-general-x4v3`, about 40 seconds on a CPU) and saves it at 4096.
`tools/textures.py` then adds local contrast, lightens the shadows, strengthens the colours and sharpens, and writes the WebP files. A phone loads the colour map at 2048.

```
blender -b --factory-startup -P tools/build-island.py -- <island.fbx> island-full.glb
blender -b --factory-startup -P tools/cut-station.py -- island-full.glb public/models/island.glb      # always after build-island.py
blender -b --factory-startup -P tools/fix-bridge.py -- public/models/island.glb public/models/island.glb  # after build-island.py too
blender -b --factory-startup -P tools/cut-bridge.py -- public/models/island.glb public/models/island-color.webp public/models/island.glb  # after fix-bridge.py
blender -b --factory-startup -P tools/build-bridge.py -- public/models/bridge.glb
blender -b --factory-startup -P tools/cut-crossing.py -- public/models/island.glb public/models/island.glb  # after build-island.py too
blender -b --factory-startup -P tools/cut-tunnel.py -- public/models/island.glb public/models/island.glb    # after build-island.py too
blender -b --factory-startup -P tools/cut-tree.py -- public/models/island.glb public/models/island-color-2k.webp public/models/island.glb public/models/tree.glb  # last, and once
python tools/upscale.py realesr-general-x4v3.pth <basecolor.jpg> island-4k.png 4096
python tools/textures.py island island-4k.png <normal.jpg> 1024 0.45 public/models
```

`tools/cut-station.py` takes the stations that are part of the source (two stations with platforms, and the garden by the bridge) out of `island.glb` and closes
the ground with grass. The three models below stand there. Names after the files cut only those: `robotics`, `metering`, `blog`.

`tools/fix-bridge.py` joins the wooden bridge to the land. In the source its ends hang in the air. The script lowers the bridge, shortens its posts
and slopes the ground up to the deck. It stops without writing when the bridge is joined already.

`tools/build-bridge.py` makes the wooden bridge that the page shows, `bridge.glb`: each timber is a solid of its own, and the script draws the wood grain. The bridge of
the source was blurred. `tools/cut-bridge.py` takes it out of `island.glb` and closes the ground. It stops without writing when the bridge is gone already.

`tools/cut-crossing.py` takes the old level crossing out: its post, cross and barrier were melted into one lump. `src/crossing.ts` builds the new one.

`tools/cut-tunnel.py` bores the tunnel. In the source a wall of rock stands behind the arch, and the arch is lower than the chimney of the locomotive.

`tools/cut-tree.py` takes the big tree out of `island.glb` and saves it as `tree.glb`, with its origin at the foot of the trunk. In the source, tree and ground are
one surface: the script follows the colour of bark from the trunk along the roots, closes the ground with grass, and lets the roots reach into it.
The texture fades to the colour of the ground at the ends of the roots; those triangles take the colour of the nearest clean bark.
The script also takes out the small rope bridge that was melted into the trunk. `src/ropebridge.ts` puts the new one there. A second run on the same island finds no trunk and stops.

## The station models

Each station is a script for [Sculta](https://github.com/wrong-nebula/sculta). The models have no textures; colours are in the materials and the corners.
The origin of each is the middle of the track, and its platforms follow the curve of the track. The page moves the nodes named here
and joins all other meshes that share a material. Materials named `lamp_warm` light up at night; `lamp_amber` also burns by day.

| Script | Model | What stands there | Nodes that move |
|---|---|---|---|
| `robot-station.sculta` | `robot-station.glb` | Solar shelter, control tower, robot arm | `dish` and `turn` around y; `upper`, `fore` and `hand` around z |
| `metering-station.sculta` | `metering-station.glb` | Smart meter, old meter with a disc, meter house, power pole, shelter, water tower with a flow meter | `disc` around y, `needle` around x. The page lays the counting display on `lcd`; the material `pulse_red` flashes |
| `blog-station.sculta` | `blog-station.glb` | Pergola with a writer's desk, board with posts, letter box, flower beds, a garden bench, lamp post, bush, planter | none |

```
sculta eval --strict --scene --out blog.glb tools/blog-station.sculta      # the same for the other two
npx @gltf-transform/cli@4 draco blog.glb public/models/blog-station.glb --quantize-position 14 --quantize-normal 10 --quantize-color 10
```

Everything in `public/models/` is 6.1 MB. A visitor downloads 5.2 MB of it, a phone 3.8 MB. After a change in size, set the kilobytes in the `track` and `load` calls too: the loading bar uses them.

## On a phone

`smallScreen()` in `island.ts` decides. A phone gets smaller pictures, at most 1.5 pixels per CSS pixel, a shadow map of 1024 that is drawn in every third frame, and no lamps in the scene in the morning and by day.
When the frames still take more than 25 ms, `easeOff` in `world.ts` lowers the number of pixels in steps, down to 1 per CSS pixel.

## What to change where

- Where a station is, where its name board and its model stand, and what the board says: `PLACES` in `stations.ts`.
- What a station's label and card say: `station` in `i18n.ts`. The order of the tour and the demo of a station: `STATIONS` in `App.tsx`. A station without `demo` is shown as ongoing.
- How fast the train drives between stations, and where the tour camera is: `CRUISE`, `PARKED` and `RIDE` in `world.ts`.
- Where the tunnel begins and ends: `TUNNEL` in `island.ts` (and `BORE` in `tools/cut-tunnel.py` for the opening in the rock).
- Where the level crossing is, and how early and how fast its barrier closes: the numbers at the top of `crossing.ts`.
- The colours of the train: the top of `tools/paint-train.py`.
- Order and spacing of the vehicles: `VEHICLES` and `GAP` in `train.ts`.
