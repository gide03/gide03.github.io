# Portfolio

Static site: profile, project catalog, skills and contact. It needs no build.

| File | Purpose |
|---|---|
| `index.html`, `style.css` | Page, with the English text |
| `projects.js` | The project catalog. Copy a block to add a project |
| `site.js` | Indonesian page text, language switch, draws the catalog |
| `virtual-meter-*.webp` | Pictures of the virtual meter, for light and dark mode |

To change page text, edit the element in `index.html` and the matching `data-i` key in `PAGE_ID` (`site.js`).
Add `?lang=id` to a link to open the Indonesian version.

Each live demo is a site of its own, in the repositories `virtual-meter` and `virtual-pju`. Links use `virtual-meter/`,
so publish this site as `<user>.github.io` and the demos as `<user>.github.io/virtual-meter/` and so on.

To view both locally, keep the folders side by side and run
`npx browser-sync@3 start --config bs-config.js`, then open http://localhost:5500.
