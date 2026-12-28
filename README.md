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
| `tree.js` | Tree and text editor for array and structure values |
| `setup.js` | Meter setup tab: associations, objects, open and save |
| `model.js` | Meter file checks, A-XDR encoding, example meters. Format: [MODEL.md](MODEL.md) |
| `frames.js` | Splits HDLC frames into labelled fields |
| `engine/meter.c` | C code around Gurux: the server, its access rules and the client |
| `engine.js` | Built from `engine/` with `engine/build.sh` |
| `engine/gurux/` | Unmodified Gurux source, commit `4804e6cdc588859c34797547db82bfba0dd82b5c` |

To change page text, edit the element in `index.html` and the matching `data-i` key in `PAGE_ID` (`i18n.js`).
Add `?lang=id` to a link to open the Indonesian version.

Publish the folder as is on GitHub Pages, Cloudflare Pages or Netlify. Keep `engine/` and `LICENSE` with it:
the license requires the source to be available.

## License

GPL-2.0-only, see [LICENSE](LICENSE). Gurux DLMS C is copyright Gurux Ltd.
