# Virtual Meter

A DLMS/COSEM smart meter that runs in the browser. The meter (server) and its client both run the
[Gurux DLMS C](https://github.com/Gurux/GuruxDLMS.c) stack, compiled to WebAssembly.
The page is a Vite + React + TypeScript app. Its build is static files: no server is needed to host it.

Run these from the root of the repository:

| Command | Purpose |
|---|---|
| `npm run dev -w virtual-meter` | Development server on `http://localhost:5173` |
| `npm run typecheck -w virtual-meter` | Type check |
| `npm run build -w virtual-meter` | Build into `dist/virtual-meter/` |

| File | Purpose |
|---|---|
| `index.html`, `src/main.tsx`, `src/App.tsx` | Page and its layout |
| `src/style.css` | Styles, light and dark |
| `src/i18n.ts` | All text, in English and Indonesian |
| `src/engine.ts` | Loads `engine.js` and wraps its functions |
| `src/meter/state.ts` | Everything the page keeps while it runs |
| `src/meter/snapshot.ts` | The copy of the state that the components draw, and the `useMeter` hook |
| `src/meter/sim.ts` | Load simulation, meter display, loading a meter file into the engine |
| `src/meter/client.ts`, `format.ts` | Client: login, read, write, execute, frame log |
| `src/meter/external.ts` | Serves a DLMS client outside the page |
| `src/meter/setup.ts` | Meter setup: associations, objects, open and save |
| `src/lib/model.ts` | Meter file checks, A-XDR encoding, example meters. Format: [MODEL.md](MODEL.md) |
| `src/lib/frames.ts` | Splits HDLC and TCP wrapper frames into labelled fields |
| `src/lib/xml.ts` | Translates frames to XML, with the tags of the Gurux DLMS translator |
| `src/lib/tree.ts`, `values.ts` | State of the tree and text editor for array and structure values |
| `src/components/` | One file per part of the page: meter, client tab, frame log, setup tab, value editor |
| `public/bridge.js` | Optional Node.js program that gives the meter a TCP port |
| `public/engine.js` | Built from `engine/` with `engine/build.sh`. The page loads it with a script tag |
| `engine/meter.c` | C code around Gurux: the server, its access rules and the client |
| `engine/gurux/` | Unmodified Gurux source, commit `4804e6cdc588859c34797547db82bfba0dd82b5c` |

The files in `src/meter/` hold the state and change it. The components only draw a copy of it and call these files,
so a change to the protocol logic does not touch a component.

## Rebuild the engine

`engine/build.sh` needs Emscripten's `emcc` on PATH, or Docker:

    docker run --rm -v "$PWD:/src" emscripten/emsdk apps/virtual-meter/engine/build.sh

It writes `public/engine.js`. The file is committed, so the page builds without a C compiler.

## Read the meter with GXDLMSDirector

1. Open the page from a web server: the development server, or the built site. A page opened as a file cannot use the bridge.
2. Run `node apps/virtual-meter/public/bridge.js` from the root of the repository. A visitor of the built site downloads
   `bridge.js` from the link on the page and runs `node bridge.js`. It has no dependencies and accepts connections from this computer only.
3. On the page, open "Read this meter with GXDLMSDirector" and press "Connect to the bridge".
4. In GXDLMSDirector, add a device: TCP/IP, host `127.0.0.1`, port 4059, HDLC or wrapper, logical name referencing,
   physical server address 1. Take the client address and password from Meter setup, for example client 48,
   low authentication, `87654321`.

The meter serves one client at a time, and the page shows every frame. The bridge accepts a page on `localhost` or `127.0.0.1`,
on any port. For a page on another host, give its origin: `node bridge.js https://example.github.io`.
The page always looks for the bridge at `http://127.0.0.1:4060`.

To change page text, edit both languages in `src/i18n.ts`. Add `?lang=id` to a link to open the Indonesian version.

The link to the portfolio points one level up (`../`), which fits `<user>.github.io/virtual-meter/`.
All other links are relative, so the built site works under any path.

## License

GPL-2.0-only, see [LICENSE](LICENSE). Gurux DLMS C is copyright Gurux Ltd.

The license requires the source to be available with the built site. The build does this itself: it copies `LICENSE`
and the complete source (`engine/`, `src/`, `public/` and the build settings) into `dist/virtual-meter/source/`,
and writes `source.html`, which lists every file. The footer of the page links to both.
