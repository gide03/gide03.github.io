# Portfolio

Static site with a working DLMS/COSEM smart meter. The meter (server) and its client both run the
[Gurux DLMS C](https://github.com/Gurux/GuruxDLMS.c) stack, compiled to WebAssembly.
Open `index.html` to view it: no server or build is needed.

| File | Purpose |
|---|---|
| `index.html`, `style.css` | Page, with the English text |
| `i18n.js` | Indonesian text and all dynamic text |
| `app.js` | Load simulation, meter display, link to the engine |
| `client.js` | Client tab: login, object list, read, write, execute, frame log |
| `external.js` | Serves a DLMS client outside the page |
| `bridge.js` | Optional Node.js program that gives the meter a TCP port |
| `tree.js` | Tree and text editor for array and structure values |
| `setup.js` | Meter setup tab: associations, objects, open and save |
| `model.js` | Meter file checks, A-XDR encoding, example meters. Format: [MODEL.md](MODEL.md) |
| `frames.js` | Splits HDLC and TCP wrapper frames into labelled fields |
| `engine/meter.c` | C code around Gurux: the server, its access rules and the client |
| `engine.js` | Built from `engine/` with `engine/build.sh` |
| `engine/gurux/` | Unmodified Gurux source, commit `4804e6cdc588859c34797547db82bfba0dd82b5c` |

## Read the meter with GXDLMSDirector

1. Serve this folder on localhost and open the page. A page opened as a file cannot use the bridge.
2. Run `node bridge.js`. It has no dependencies and accepts connections from this computer only.
3. On the page, open "Read this meter with GXDLMSDirector" and press "Connect to the bridge".
4. In GXDLMSDirector, add a device: TCP/IP, host `127.0.0.1`, port 4059, HDLC or wrapper, logical name referencing,
   physical server address 1. Take the client address and password from Meter setup, for example client 48,
   low authentication, `87654321`.

The meter serves one client at a time, and the page shows every frame. For a page that is not on localhost,
give its origin: `node bridge.js https://example.github.io`.

To change page text, edit the element in `index.html` and the matching `data-i` key in `PAGE_ID` (`i18n.js`).
Add `?lang=id` to a link to open the Indonesian version.

Publish the folder as is on GitHub Pages, Cloudflare Pages or Netlify. Keep `engine/` and `LICENSE` with it:
the license requires the source to be available.

## License

GPL-2.0-only, see [LICENSE](LICENSE). Gurux DLMS C is copyright Gurux Ltd.
