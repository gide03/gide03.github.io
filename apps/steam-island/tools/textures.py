# Makes the pictures the vehicles share, as WebP: the colour map at 4096 and at 2048 (for phones), and the normal map at 2048.
# The colour map of the source is dark and soft. It is first enlarged with upscale.py, then graded here:
# more local contrast, lighter shadows, stronger colours, sharper edges.
# Run: python textures.py <enlarged colour PNG, 4096> <normal PNG of the source> <out dir>
import os, sys
import cv2, numpy as np
from PIL import Image

colour, normal, out = sys.argv[1:4]

def grade(bgr):
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    light = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(16, 16)).apply(lab[..., 0])      # local contrast
    lab[..., 0] = (255 * (light / 255.0) ** 0.8).astype(np.uint8)                          # lighter shadows
    hsv = cv2.cvtColor(cv2.cvtColor(lab, cv2.COLOR_LAB2BGR), cv2.COLOR_BGR2HSV).astype(np.float32)
    hsv[..., 1] = np.clip(hsv[..., 1] * 1.3, 0, 255)                                       # stronger colours
    bgr = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR)
    soft = cv2.GaussianBlur(bgr, (0, 0), 2.2)
    return cv2.addWeighted(bgr, 1.8, soft, -0.8, 0)                                        # unsharp mask

def save(rgb, name, size, quality):
    im = Image.fromarray(rgb)
    if im.width != size: im = im.resize((size, size), Image.LANCZOS)
    path = os.path.join(out, name)
    im.save(path, 'WEBP', quality=quality, method=6)
    print(path, os.path.getsize(path))

graded = cv2.cvtColor(grade(cv2.cvtColor(np.asarray(Image.open(colour).convert('RGB')), cv2.COLOR_RGB2BGR)), cv2.COLOR_BGR2RGB)
save(graded, 'train-color.webp', 4096, 88)
save(graded, 'train-color-2k.webp', 2048, 88)
save(np.asarray(Image.open(normal).convert('RGB')), 'train-normal.webp', 2048, 92)
