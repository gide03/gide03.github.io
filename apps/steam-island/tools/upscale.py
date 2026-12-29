# Enlarges a picture 4 times with Real-ESRGAN (in tiles, on the CPU) and saves it at `size`.
# Run: python upscale.py <weights .pth> <picture> <out picture> <size>   (weights: realesr-general-x4v3.pth from the Real-ESRGAN releases)
import sys, time
import numpy as np, torch
from PIL import Image
from spandrel import ModelLoader
weights, src, out, size = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
model = ModelLoader().load_from_file(weights).eval()
im = np.asarray(Image.open(src).convert('RGB'), dtype=np.float32) / 255
H, W, _ = im.shape
S, TILE, PAD = model.scale, 384, 16
res = np.zeros((H * S, W * S, 3), dtype=np.float32)
t0 = time.time()
with torch.no_grad():
    for y in range(0, H, TILE):
        for x in range(0, W, TILE):
            y0, x0, y1, x1 = max(0, y - PAD), max(0, x - PAD), min(H, y + TILE + PAD), min(W, x + TILE + PAD)
            t = torch.from_numpy(im[y0:y1, x0:x1]).permute(2, 0, 1).unsqueeze(0)
            o = model(t).squeeze(0).permute(1, 2, 0).clamp(0, 1).numpy()
            ye, xe = min(H, y + TILE), min(W, x + TILE)
            res[y * S:ye * S, x * S:xe * S] = o[(y - y0) * S:(ye - y0) * S, (x - x0) * S:(xe - x0) * S]
        print('row', y, round(time.time() - t0), 's', flush=True)
Image.fromarray((res * 255 + 0.5).astype(np.uint8)).resize((size, size), Image.LANCZOS).save(out)
print('done', out)
