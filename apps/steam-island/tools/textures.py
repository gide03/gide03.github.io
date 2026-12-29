# Makes the two pictures the vehicles share: colour (2048) and normal map (1024), as WebP.
# Run: python textures.py <folder with the two PNG files> <out dir>
import glob, os, sys
from PIL import Image

src, out = sys.argv[1:3]
for kind, size, quality in (('basecolor', 2048, 86), ('normal', 1024, 92)):
    im = Image.open(glob.glob(os.path.join(src, '*_%s.png' % kind))[0]).convert('RGB')
    if im.width != size: im = im.resize((size, size), Image.LANCZOS)
    name = os.path.join(out, 'train-%s.webp' % ('color' if kind == 'basecolor' else 'normal'))
    im.save(name, 'WEBP', quality=quality, method=6)
    print(name, os.path.getsize(name))
