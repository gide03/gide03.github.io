# Particle filter

A robot on a field finds its position with wheel encoders and a camera. The page tells why, and lets a visitor disturb the robot.

| Path | Purpose |
|---|---|
| `src/filter.ts` | Particle filter: predict, weigh, resample, estimate. Knows nothing of the page |
| `src/sim.ts` | Robot, encoders, field and the default settings |
| `src/vision.ts` | Finds the posts by colour in the picture of the robot's camera |
| `src/scene.ts` | 3D view in three.js, and the picture of the robot's camera |
| `src/Demo.tsx` | Frame loop, controls and error plot |
| `src/text.tsx` | Page text in English and Indonesian |
| `test/filter.mjs` | Tests of the filter and the colour detection, `npm test -w particle-filter` |

`npm run dev -w particle-filter` serves it at http://localhost:5177.
