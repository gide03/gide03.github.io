# Blog

Posts in Markdown, in English and Indonesian, with room for pictures.

## Add a post

1. Copy `posts/_template/` to `posts/<name>/`. The name becomes the address: `blog/<name>/`.
2. Write `en.md` and `id.md`. The lines at the top need `title`, `date` (YYYY-MM-DD) and `summary`; `stack` is optional. With one language only, both show that one.
3. Put the pictures in the same folder and name them in the text: `![Caption](photo.jpg)`. Pictures on lines below each other become a row, cut to 4:3; a row of pictures named `...-tall.jpg` is upright (4:5), and one of `...-wide.jpg` is 16:9.
   A video works the same way: `![Caption](trial.mp4)`, 16:9; `trial.jpg` next to it shows until it plays. Compress it and take its location out first:
   `ffmpeg -i in.mp4 -map_metadata -1 -c:v libx264 -preset slow -crf 23 -pix_fmt yuv420p -c:a copy -movflags +faststart trial.mp4`
4. See it with `npm run dev -w blog`, at http://localhost:5176.

A picture that is named but not in the folder shows as a dashed box with its file name in the dev server.
A build leaves it out and prints a warning. The page reloads by itself when you add the file.

Link to another post with `[text](<name>/)`, without `../`: the address of every post starts from `blog/`.

A live demo is an app of its own in `apps/`. Link to it with `[text](../<app>/)`; the link works in the built site, not in the dev server of the blog.

## Files

| Path | Purpose |
|---|---|
| `posts.plugin.mjs` | Vite plugin: Markdown to modules, pictures, one page per post |
| `src/` | List of posts and the reader. The basic style is the `style.css` of the portfolio page |
