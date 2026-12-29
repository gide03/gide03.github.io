// Local live server: this site at /, the demos next to it at /virtual-meter/ and /virtual-pju/, as on GitHub Pages.
// Run: npx browser-sync@3 start --config bs-config.js
const files = '*.{html,css,js,svg,webp}';
module.exports = {
  server: { baseDir: '.', routes: { '/virtual-meter': '../virtual-meter', '/virtual-pju': '../virtual-pju' } },
  files: [files, '../virtual-meter/' + files, '../virtual-pju/' + files],
  port: 5500, ui: false, open: false, notify: false, ghostMode: false
};
