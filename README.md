# Portfolio

One repository for the whole site: a static portfolio page at the root, and one React app per live demo in `apps/`.
The published site is the build output in `dist/`.

| Path | Purpose |
|---|---|
| `index.html`, `style.css` | Portfolio page, with the English text. Static, no build |
| `projects.js` | The project catalog. Copy a block to add a project; one with a demo becomes a short link under the island |
| `site.js` | Indonesian page text, language switch, draws the catalog |
| `portrait.webp` | The photo beside the introduction, 608x760; a phone shows a square part of it |
| `steam-island.webp`, `steam-island-night.webp` | The island under the introduction, by day and for dark mode, 1600x760 |
| `apps/virtual-meter/` | DLMS/COSEM meter demo |
| `apps/virtual-pju/` | Street light mesh demo |
| `apps/virtual-gimbal/` | Camera gimbal demo: sensor fusion and control, made for a phone |
| `apps/steam-island/` | Steam train diorama on a floating island, in three.js |
| `apps/particle-filter/` | Particle filter demo: a robot finds its position with encoders and a camera |
| `apps/blog/` | Blog in Markdown. How to add a post: `apps/blog/README.md` |
| `docs/3d-tools.md` | The 3D tools (Blender, Sculta, Hullyeah, BoneDry): which one to use, and how to run it |
| `scripts/build.mjs` | Builds everything into `dist/` |
| `scripts/vite.app.mjs` | Vite settings shared by the apps: React, React Compiler, relative links |

To change page text, edit the element in `index.html` and the matching `data-i` key in `PAGE_ID` (`site.js`).
Add `?lang=id` to a link to open the Indonesian version.

## Build and view

```
npm install
npm run build      # dist/ is the page, dist/<app>/ is each demo
npm run preview    # http://localhost:5500
```

`npm run preview:phone` serves the same on the local network, to open the site on a phone. Windows Firewall must let Node accept connections.

`npm run build -- virtual-gimbal` rebuilds one app. To work on an app with live reload, run `npm run dev -w virtual-gimbal`.
`npm run typecheck` and `npm test` run the checks of every app.

Each app is Vite, React and TypeScript, and has its own README. Its C code is compiled to WebAssembly ahead of time and
the result is kept in the app, so building the site needs only Node.

## Publish

The page links to the demos as `virtual-meter/` and so on, and the demos link back with `../`, so `dist/` works under any path.
`.github/workflows/pages.yml` builds and publishes it to GitHub Pages on every push to `main`
(in the repository settings, set Pages to "GitHub Actions").

## Add a demo

1. Copy the layout of an existing app into `apps/<name>/`. Its `vite.config.mjs` only calls `appConfig`.
2. Add a block with `demo:"<name>/"` to `projects.js`. It becomes a short link under the island on the portfolio page.
