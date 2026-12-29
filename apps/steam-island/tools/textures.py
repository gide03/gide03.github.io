# Makes the pictures of a model, as WebP: the colour map at 4096 and at 2048 (for phones), and the normal map.
# The colour map of the source is soft. It is first enlarged with upscale.py, then graded here:
# more local contrast, lighter shadows, stronger colours, sharper edges. `strength` 1 is the full grade (the dark train), 0 is none.
# Run: python textures.py <name> <enlarged colour PNG, 4096> <normal picture of the source> <normal size> <strength> <out dir>
#   train:  python textures.py train color_4k.png normal.png 2048 1 ../public/models
#   island: python textures.py island island_4k.png normal.jpg 1024 0.45 ../public/models
import os, sys
import cv2, numpy as np
from PIL import Image

name, colour, normal, normal_size, strength, out = sys.argv[1:7]
normal_size, k = int(normal_size), float(strength)

def grade(bgr):
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    light = cv2.createCLAHE(clipLimit=1 + k, tileGridSize=(16, 16)).apply(lab[..., 0])     # local contrast
    lab[..., 0] = (255 * (light / 255.0) ** (1 - 0.2 * k)).astype(np.uint8)                # lighter shadows
    hsv = cv2.cvtColor(cv2.cvtColor(lab, cv2.COLOR_LAB2BGR), cv2.COLOR_BGR2HSV).astype(np.float32)
    hsv[..., 1] = np.clip(hsv[..., 1] * (1 + 0.3 * k), 0, 255)                             # stronger colours
    bgr = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR)
    soft = cv2.GaussianBlur(bgr, (0, 0), 2.2)
    return cv2.addWeighted(bgr, 1 + 0.8 * k, soft, -0.8 * k, 0)                            # unsharp mask

def save(rgb, file, size, quality):
    im = Image.fromarray(rgb)
    if im.width != size: im = im.resize((size, size), Image.LANCZOS)
    path = os.path.join(out, file)
    im.save(path, 'WEBP', quality=quality, method=6)
    print(path, os.path.getsize(path))

graded = cv2.cvtColor(grade(cv2.cvtColor(np.asarray(Image.open(colour).convert('RGB')), cv2.COLOR_RGB2BGR)), cv2.COLOR_BGR2RGB)
save(graded, name + '-color.webp', 4096, 88)
save(graded, name + '-color-2k.webp', 2048, 88)
save(np.asarray(Image.open(normal).convert('RGB')), name + '-normal.webp', normal_size, 92)
