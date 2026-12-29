# Virtual Street Lights

24 street light nodes (PJU) and one gateway that form their own RF mesh, in the browser.
Every pole runs its own copy of the same C firmware, compiled to WebAssembly.
The page is a Vite + React + TypeScript app. Its build is static files that work under any path.

Run these from the root of the repository:

| Command | Purpose |
|---|---|
| `npm run dev -w virtual-pju` | Dev server |
| `npm run build -w virtual-pju` | Build into `dist/virtual-pju/` |
| `npm run typecheck -w virtual-pju` | Type check |
| `npm test -w virtual-pju` | Firmware tests without a page, in Node |

| File | Purpose |
|---|---|
| `firmware/node.c` | One node: contactor, metering, lamp hours, reports |
| `firmware/diagnose.c` | Fault checks: lamp out or weak, stuck contactor, wrong light sensor, old lamp |
| `firmware/gateway.c` | Commands to single nodes: route, repeats, confirmation |
| `firmware/light.c` | Light sensor to lamp decision: filter, hysteresis, delay |
| `firmware/mesh.c` | Self-forming tree: beacons, link cost, parent choice, forwarding, retries |
| `firmware/frame.c` | Radio frame with CRC-16. The format is in `frame.h` |
| `sim/sim.c` | Everything that is not firmware: sky, lamps, mains and radio |
| `public/engine.js` | Built from `firmware/` and `sim/` with `build.sh`. Needs Emscripten; the file is committed, so the page builds without it |
| `src/engine.ts` | Loads `engine.js` and gives its functions types |
| `src/sim.ts` | The running simulation: clock loop, alerts, commands, and what the page shows of them |
| `src/components/` | One file per part of the page: map, controls, alerts, selected pole, radio frames |
| `src/i18n.ts` | All text, in English and Indonesian |
| `src/style.css` | The look, light and dark |
| `test/mesh.js` | The tests. They load the same `public/engine.js` as the page |

`firmware/` has no operating system or hardware calls. A board provides four functions
(`hal_send`, `hal_random`, `hal_save`, and `hal_deliver` on the gateway) and calls `node_tick` with fresh measurements.
The gateway also calls `gateway_tick`, and `gateway_report` for every report. The code has not run on a real board yet.

The map, the clock and the packets follow the simulation, so `src/sim.ts` hands them to painters that write to the page
directly, about ten times a second. React draws only what changes when the visitor or the gateway does something:
the selection, the alerts, the selected pole and its radio frames.

`engine.js` is a classic script, not a module. The page loads it with a script tag from the folder it is served from.
The build also copies `firmware/` next to the page, because the footer links to the sources.

## What is simulated

- The radio model has distance, fixed obstacles and random loss. It has no collisions, airtime or interference.
- The sun rises at 6:00 and sets at 18:00.
- Faults are injected by the simulator. The node finds them from its own measurements and its neighbours' beacons.
- Every node clock has its own error, up to 40 ppm. The gateway corrects it with each beacon.
- Frames are neither encrypted nor authenticated. A real network needs both, above all for commands.
