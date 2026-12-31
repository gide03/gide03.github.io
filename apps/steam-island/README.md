# Steam Island

A diorama in the browser: a steam train runs around a floating island, through a tunnel and past three stations.
Each station stands for one kind of project in the portfolio. The page is a tour: the page opens with the train coming out of the tunnel on its way to Personal blog, and the button on the card drives it on to Metering and to Robotics. A visitor who asks for little motion finds the train standing at the blog.
A station without a demo is marked as ongoing. "Explore freely" opens the controls for speed and view. The light follows the clock of the visitor: morning from 5, day from 10, evening from 15, night from 18. A menu shows another time for this visit. The sky is dark in all of them.
Drawn with three.js. The island with all that stands on it, the train included, is one model. The clouds, the smoke, the birds and the fireflies are built by code.

| File | Purpose |
|---|---|
| `src/island.ts` | Loads the model, makes it 100 times larger, gives out the parts that move (`take`) and makes one mesh of all the rest (`join`) |
| `src/track.ts` | The track: one closed loop along the rails of the model, and the point and direction at any distance along it. The model brings the centre line |
| `src/train.ts` | Takes the locomotive, the tender and the four carriages out of the model, rests each on its first and last axle, turns the wheels and moves the rods |
| `src/scenery.ts` | Puts the island together: stations, bridges, crossing, animals, and around it clouds, floating rocks and stars. Finds the tunnel between its two arches |
| `src/stations.ts` | The three stations: loads their models, makes them smaller and bends them to the track, takes what the island model has at these places out of it, and moves their parts: the robot arm and the dish, the meter that counts, its disc and the needle of the flow meter |
| `src/ropebridge.ts` | The photos in the four frames of the rope bridge (`public/photos/`) and its lamps; the view "Photos" flies to them and walks past them. The photos are fetched when the island is drawn |
| `src/crossing.ts` | The two level crossings: closes each barrier before the train comes and opens it behind it, and flashes the two red lamps. The model has a barrier at the road; the footpath gets a copy of it. In the model the post with the cross and the lamps faces along the track; the page turns it to the road |
| `src/birds.ts` | The birds around the big tree: how they fly by day, and how they go into the crown at night |
| `src/glow.ts` | The fireflies at night, the halo of each lamp and the glare of the headlight |
| `src/smoke.ts` | The smoke and the steam of the whistle: small soft particles, fewer of them on a phone |
| `src/daylight.ts` | The light of the morning, the day, the evening and the night, and the hours at which they begin |
| `src/world.ts` | The one frame loop: train, smoke, day and night, the ride to a station, and the five views (tour, island, follow, cab, photos) |
| `src/progress.ts` | Counts how much of the model has arrived, for the bar on the loading screen |
| `src/sound.ts` | The whistle, the train, and the frogs, crickets and birds, made with the Web Audio API. On from the start, as soon as the browser allows it: often that is the first click or tap. Every visit begins with it on |
| `src/music.ts` | The song: chords, tune and instruments. No sound files, so nothing to download and no licence to keep |
| `src/noise.ts` | Random numbers with a seed, so the sky is the same on every visit |
| `src/parts.ts` | `paint`, which makes one mesh of many and keeps the colour of each in its corners, and the matt material of the built things |
| `src/App.tsx`, `src/i18n.ts`, `src/style.css` | The page, in English and Indonesian |
| `public/models/island.glb` | The model |
| `public/draco/` | The Draco decoder of three.js (`examples/jsm/libs/draco/gltf/`), copied: the model is Draco-compressed. Copy it again when three.js is updated |
| `tools/pack-island.py` | Makes `island.glb` from the model as it was drawn |
| `tools/`, all other files | How the models of the earlier island were made. See the end of this file |

## Run, build

From the repository root:

```
npm run dev -w steam-island          # http://localhost:5176
npm run build -- steam-island        # writes dist/steam-island/
npm run typecheck -w steam-island
```

With the dev server, `camera`, `controls`, `train`, `track` and `scenery` are on `window`, to look around from the console.

## The model

The source is `railway_island.glb`: a low-poly island of 144,000 triangles without pictures, every colour a material. It is in metres and 0.4 m wide, with y up.
It is not in the repository (4.3 MB). It has its own demo page and three animations: `train_lap`, `birds_fly`, `animals_idle`.

```
python tools/pack-island.py <railway_island.glb> island-slim.glb
npx @gltf-transform/cli@4 draco island-slim.glb public/models/island.glb
```

`tools/pack-island.py` needs only Python. The page drives the train itself and flies its own birds, so the script

- writes the centre line of the track into the model: the way of the locomotive in `train_lap`, as `extras.track` of the node `train`, and the seconds of one lap as `extras.lap`;
- takes out `train_lap`, `birds_fly` and the six birds of the model. `animals_idle` stays: the page plays it.

`island.glb` is 0.6 MB. The three stations are models of their own, 0.7 MB together (see "The stations"). With the decoder and the photos a visitor downloads 1.7 MB. After a change in size, set the kilobytes in the `track` calls in `island.ts` and `stations.ts`: the loading bar uses them.

What the page needs from the model, by the name of the node:

| Node | What the page does with it |
|---|---|
| `train` | Its children are the vehicles, front to back. Each looks along +z with its origin on the rails. An axle is a child with `extras.wheel_radius`; the rods are `locomotive_side_rods`; `light_headlamp` is the place of the headlight |
| `name_board_blog`, `name_board_metering`, `name_board_robotics` | The name boards of the stations. The buildings that the model has at its stations are taken out (`REPLACED` in `stations.ts`) |
| `road_crossing` | The decks of the two level crossings |
| `cat` | Sat on a platform of the model; it is put on the platform of Metering |
| `robot_arm_lower` with `robot_arm_upper` below it, `lab_dish` | They move |
| `tunnel_arch` | The two arches of the tunnel: the smoke stops between them |
| `crossing_gate_arm`, `crossing_gate_post`, `crossing_signal` | The barrier turns up around its own z axis. The red lamps are the parts of the signal with the material `signal_red` below its cross |
| `photo_1` to `photo_4` | The frames on the rope bridge, each with texture coordinates |
| `great_tree_crown` | The birds fly around it and sleep in it |
| `light_...` | Places of lamps. Those named in `stations.ts` and `ropebridge.ts` light the ground at night |
| The animals that `animals_idle` moves | `ANIMALS` in `scenery.ts` names them |

Materials with a light of their own shine more at night: `lamp_glow`, `cottage_glow`, `window_glow`, `headlamp_glow`, `screen_glow`, `glass_cyan`, `owl_eye`. Every `lamp_glow` gets a halo.
A node that is not named here is scenery. The page joins all scenery into one mesh, so a new tree or house in the model needs no change in the page.

## The stations

`blog-station.glb`, `metering-station.glb` and `robot-station.glb` come from the `.sculta` files in `tools/` (see [docs/3d-tools.md](../../docs/3d-tools.md)). They are older than the island model: made for a track that curves evenly and for a larger train. `FIT` in `stations.ts` says for each how it goes onto the island:

- it is drawn at 0.72 of its size (`SIZE`), which suits the train and the houses of the island;
- its platforms, flower beds and fences are bent: each corner is as far along the track of the island, and as far beside it, as it was along the track it was made for. So a platform keeps its distance from the rails over its whole length;
- every other part stays straight, and goes where its middle goes. A part that stands on another one (`on`) goes with that one;
- trees, bushes and stones that the island model scatters there are left out (`clear`).

All that does not move becomes one mesh for each station, plus one for each material that shines. Together the three models have 150,000 triangles, as many as the island itself; more than half of them are the flowers and leaves of Personal blog.

## Drawing less

- An island where nothing but smoke and animals moves is drawn in every second frame (`still` in `tick`). The train, a camera on its way, a hand on the screen or a change of light make it draw every frame again, until 3 seconds after the last of them.
- The shadows are made again in every second frame, and in every frame of a still island; on a phone in every third, or every second of a still island.
- The photos of the rope bridge are fetched after the first picture is drawn.

## On a phone

`smallScreen()` in `island.ts` decides. A phone gets at most 1.5 pixels per CSS pixel, a shadow map of 1024 that is drawn in every third frame, fewer birds, fireflies and smoke, and no lamps in the scene in the morning and by day. At night it has four lamps that light the ground: one at each station and the beam of the headlight. A larger screen has fourteen.
When the frames still take more than 25 ms, `easeOff` in `world.ts` lowers the number of pixels in steps, down to 1 per CSS pixel.

## What to change where

- Where a station stands, where the train stops at it and where its name floats: `FIT` in `stations.ts`. The name board is part of the island model.
- What a station's label and card say: `station` in `i18n.ts`. The order of the tour and the demo of a station: `STATIONS` in `App.tsx`. A station without `demo` is shown as ongoing.
- How fast the train drives between stations, and where the tour camera is: `CRUISE`, `PARKED` and `RIDE` in `world.ts`.
- How early and how fast the barrier of the level crossing closes: the numbers at the top of `crossing.ts`.
- The photos on the rope bridge: `PHOTOS` in `ropebridge.ts`. How far the visitor stands from a picture, at first and after scrolling closer: `FAR` and `STAND` there. How long the flight to them takes: `FLIGHT` in `world.ts`.
- Which lamps light the ground at night, and how bright the windows and lamps are: `LAMPS` and `lights` in `stations.ts`, `GLOW` in `scenery.ts`.
- Spacing of the vehicles: `GAP` in `train.ts`. The colours of the train and of everything else: the materials of the model.

## The earlier island

Until the model above, the island and the train were separate models with pictures: an island of 300,000 triangles cut from a scan and a train in four files. The three stations, written in [Sculta](https://github.com/wrong-nebula/sculta), are from that time and are still used.
Their files are in the history of this repository. The scripts that made them are still in `tools/`: `build-island.py`, `cut-*.py`, `fix-*.py`, `build-bridge.py`, `split-train.py`, `paint-train.py`, `upscale.py` and `textures.py`.
The page does not use what they make.
