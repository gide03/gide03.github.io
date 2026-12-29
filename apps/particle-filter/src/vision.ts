// Finds the coloured posts in the picture of the robot's camera: a filter on hue, then the size and place of each blob.
import type { Sighting } from './filter.ts';

export const WIDTH = 240, HEIGHT = 180, VIEW_ANGLE = 50;             // picture in pixels, vertical angle of view in degrees
export const FOCAL = HEIGHT / 2 / Math.tan(VIEW_ANGLE * Math.PI / 360);   // in pixels
const HUE_SPAN = 14, MIN_PIXELS = 12;

export interface Blob { id: number; left: number; right: number; top: number; bottom: number }

/** Which of the hues a pixel has, or -1. Grey, dark and other colours do not count. */
export function classify(r: number, g: number, b: number, hues: number[]): number {
  const max = Math.max(r, g, b), span = max - Math.min(r, g, b);
  if (max < 90 || span < 0.7 * max) return -1;
  const h = 60 * (max === r ? (g - b) / span : max === g ? 2 + (b - r) / span : 4 + (r - g) / span);
  return hues.findIndex(x => Math.abs(((h - x + 540) % 360) - 180) < HUE_SPAN);
}

/** One box per colour. Also turns every other pixel dim and grey, to show what the filter lets through. Rows run from top to bottom. */
export function findBlobs(rgba: Uint8ClampedArray, hues: number[]): Blob[] {
  const boxes = hues.map((_, id) => ({ id, left: WIDTH, right: -1, top: HEIGHT, bottom: -1, count: 0 }));
  for (let y = 0, i = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++, i += 4) {
    const id = classify(rgba[i], rgba[i + 1], rgba[i + 2], hues);
    if (id < 0) {
      rgba[i] = rgba[i + 1] = rgba[i + 2] = 0.35 * (0.3 * rgba[i] + 0.6 * rgba[i + 1] + 0.1 * rgba[i + 2]);
      continue;
    }
    const b = boxes[id];
    b.count++;
    if (x < b.left) b.left = x;
    if (x > b.right) b.right = x;
    if (y < b.top) b.top = y;
    if (y > b.bottom) b.bottom = y;
  }
  return boxes.filter(b => b.count >= MIN_PIXELS);
}

/** A post of known height that looks h pixels high stands at FOCAL * height / h. A post cut off by the edge of the picture has no known height. */
export function toSightings(blobs: Blob[], postHeight: number): Sighting[] {
  return blobs.filter(b => b.left > 0 && b.right < WIDTH - 1 && b.top > 0 && b.bottom < HEIGHT - 1).map(b => {
    const depth = FOCAL * postHeight / (b.bottom - b.top + 1);
    const bearing = -Math.atan(((b.left + b.right + 1) / 2 - WIDTH / 2) / FOCAL);
    return { id: b.id, range: depth / Math.cos(bearing), bearing };
  });
}
