# Paints the train: one livery for all four vehicles. Crimson bodies with brass lines and cream windows, slate roofs, charcoal frames and red spokes.
# The picture of the source was blurred, and it had no windows on one side of the coach and no planks on one end of the boxcar.
# Nothing of it is used here: each point of the picture gets its colour from where it lies on the vehicle, so both sides are equal and lines are sharp.
#  1. Lays the four models out on one new picture (new texture coordinates; the shape and the shading stay as they are).
#  2. Paints it, and darkens corners and places that little light reaches.
# Works on the GLB files that split-train.py and fix-tender.py write, and can run again on its own result: change a colour below and run it.
# Run: blender -b --factory-startup -P paint-train.py -- <models dir> <out dir>     (the two dirs can be the same; about a minute)
import bpy, bmesh, os, sys, math
import numpy as np

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
SIZE, SMALL, AO_SIZE = 4096, 2048, 2048
rgb = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], dtype=np.float32)
RED, RED_DARK, CREAM, BRASS = rgb('a3202a'), rgb('6f151d'), rgb('f0dfb8'), rgb('e0a83c')
COAL, FRAME, ROOF, ROOF_LINE, STEEL = rgb('32373d'), rgb('2b2e33'), rgb('56636f'), rgb('43505b'), rgb('a9b0b5')
GLASS, GLASS_LIGHT, WOOD, WOOD_LINE, LAMP = rgb('2c4654'), rgb('55798a'), rgb('b9834c'), rgb('6b4526'), rgb('fff3cf')
VEHICLES = ['locomotive', 'tender', 'coach', 'boxcar']     # in Blender they face -y; x is across, z is up

# ---- brushes. c is the colour of each point; a brush lays a colour over it where the mask is 1. ----
SOFT = 0.004                                               # width of a soft edge, about one pixel
def band(v, a, b): return np.clip((v - a) / SOFT + 0.5, 0, 1) * np.clip((b - v) / SOFT + 0.5, 0, 1)
def rect(u, v, u0, u1, v0, v1): return band(u, u0, u1) * band(v, v0, v1)
def outline(u, v, u0, u1, v0, v1, w): return rect(u, v, u0, u1, v0, v1) - rect(u, v, u0 + w, u1 - w, v0 + w, v1 - w)
def ring(r, a, b): return band(r, a, b)
def stroke(u, v, p, q, w):
    """A line from p to q."""
    d = np.array(q, float) - p
    t = np.clip(((u - p[0]) * d[0] + (v - p[1]) * d[1]) / (d @ d), 0, 1)
    return band(np.hypot(u - p[0] - t * d[0], v - p[1] - t * d[1]), -1, w / 2)
def lay(c, colour, mask): c += (colour - c) * mask[:, None]
def fill(p, colour): return np.repeat(colour[None], len(p), 0).astype(np.float32)

def window(c, u, v, u0, u1, v0, v1, frame=CREAM, bar=True):
    lay(c, frame, rect(u, v, u0, u1, v0, v1))
    a, b, d, e = u0 + 0.022, u1 - 0.022, v0 + 0.022, v1 - 0.022
    lay(c, GLASS, rect(u, v, a, b, d, e))
    k = (u - a) + (v - d) * 0.6                             # two slanted reflections
    lay(c, GLASS_LIGHT, rect(u, v, a, b, d, e) * np.maximum(band(k, 0.10, 0.17), band(k, 0.20, 0.225)))
    if bar: lay(c, frame, rect(u, v, u0, u1, e - (e - d) * 0.3 - 0.008, e - (e - d) * 0.3 + 0.008))

def planks(c, along, across, width, base, line):
    """Boards that run along `along`; each board has its own shade and some grain."""
    n = np.floor(across / width)
    shade = 1 + 0.10 * np.sin(n * 12.9898 + 4) + 0.03 * np.sin(along * 9 + n * 5 + np.sin(across * 160 + n) * 1.5)
    c[:] = base * shade[:, None]
    f = np.abs(across / width - np.round(across / width)) * width
    lay(c, line, band(f, -1, 0.006))

# ---- the things that every vehicle has ----
def wheel(p, n, lo, hi):
    """p is measured from the middle of the wheel."""
    c, size = fill(p, FRAME), (hi[2] - lo[2]) / 2
    if abs(n[0]) < 0.5:
        c[:] = STEEL * 0.72
        return c
    r, turn = np.hypot(p[:, 1], p[:, 2]) / size, np.arctan2(p[:, 2], p[:, 1])
    count = 10 if size > 0.3 else 8
    off = np.abs((turn / (2 * math.pi) * count + 0.5) % 1 - 0.5) * 2 * math.pi / count * r * size
    lay(c, RED, band(off, -1, 0.016 if size > 0.3 else 0.013))
    lay(c, RED, ring(r, 0.68, 0.78))
    lay(c, STEEL * 0.72, ring(r, 0.78, 2))
    lay(c, BRASS, ring(r, -1, 0.2))
    return c

def small_part(p, n, lo, hi, length):
    """Buffers, couplings, steps, rails, ladders."""
    mid, size = (lo + hi) / 2, hi - lo
    if abs(mid[1]) > length / 2 - 0.12 and 0.2 < size[0] < 0.3 and 0.2 < size[2] < 0.3:             # the plate of a buffer
        c = fill(p, STEEL)
        lay(c, RED, band(np.hypot(p[:, 0] - mid[0], p[:, 2] - mid[2]), -1, 0.055))
        return c
    if size[1] > 0.15 and size[0] < 0.1 and size[2] < 0.1 and abs(mid[0]) > 0.3 and abs(mid[1]) > length / 2 - 0.4: return fill(p, RED)   # its stem
    return fill(p, FRAME)

def roof(p, step, half):
    c = fill(p, ROOF)
    lay(c, ROOF_LINE, band(np.abs(p[:, 1] / step - np.round(p[:, 1] / step)) * step, -1, 0.012))
    lay(c, CREAM, band(np.abs(p[:, 0]), half, 9))            # a cream edge along the eaves
    return c

# ---- the vehicles. p: points of one face, n: its direction, lo and hi: the box of the part it belongs to, z: lowest and highest point of the face ----
def locomotive(p, n, lo, hi, z):
    x, y, h = p.T
    a, size, mid = np.abs(x), hi - lo, (lo + hi) / 2
    c = fill(p, COAL)
    if size[1] > 3:                                          # cab, roof, running board and frame
        if z[0] > 1.76: return roof(p, 0.36, 0.635)
        if n[2] < -0.5: return fill(p, FRAME)
        if z[1] < 0.86 and z[0] > 0.7 and n[2] > 0.5: return fill(p, COAL)
        if p[:, 1].mean() > 0.9 and h.mean() > 0.62 and p[:, 1].mean() < 2.2:
            c = fill(p, RED)
            if abs(n[0]) > 0.6:
                lay(c, BRASS, outline(y, h, 1.03, 1.99, 0.84, 1.135, 0.016))
                lay(c, BRASS, rect(y, h, 0.9, 2.2, 1.165, 1.185))
                for u in (1.06, 1.54): window(c, y, h, u, u + 0.42, 1.225, 1.66)
            else:
                spots = ((0.05, 0.225), (0.29, 0.465)) if n[1] > 0 else ((0.33, 0.49),)
                for u, w in spots: window(c, a, h, u, w, 1.225, 1.62)
                if n[1] > 0:
                    lay(c, BRASS, rect(a, h, -1, 1, 1.165, 1.185))
                    lay(c, BRASS, outline(a, h, 0.05, 0.47, 0.72, 1.135, 0.014))
                    lay(c, RED_DARK, band(a, -1, 0.006))
            return c
        c = fill(p, FRAME)
        if abs(n[0]) > 0.6: lay(c, RED, band(h, 0.735, 0.80) * band(y, -9, 1.3))
        return c
    if size[1] > 2.5:                                        # boiler
        if n[1] < -0.7:
            r = np.hypot(x, h - 1.19)
            lay(c, BRASS, ring(r, 0.33, 0.348))
            for u in (1.05, 1.32): lay(c, FRAME, rect(x, h, 0.1, 0.36, u - 0.015, u + 0.015))
            return c
        lay(c, FRAME, band(y, -9, -1.42))                     # the smokebox
        for u in (-1.40, -0.87, -0.35, 0.22, 0.72): lay(c, BRASS, band(y, u - 0.022, u + 0.022))
        return c
    if hi[2] > 2.5:                                          # chimney and its cap
        if lo[2] > 2.5: return fill(p, BRASS)
        lay(c, BRASS, np.maximum(band(h, 2.47, 9), band(h, 1.0, 1.655)))
        lay(c, RED, band(h, 2.02, 2.075))
        return c
    if lo[2] > 1.55 and mid[1] < -1.5:                       # headlight
        c = fill(p, BRASS)
        if n[1] < -0.5: lay(c, LAMP, band(np.hypot(x - mid[0], h - 1.92), -1, 0.115))
        return c
    if lo[2] > 1.55 and mid[1] < 0.7:                         # the two domes
        c = fill(p, BRASS)
        lay(c, RED, band(h, lo[2] + 0.06, lo[2] + 0.10))
        return c
    if lo[2] > 1.95: return fill(p, ROOF_LINE)                # hatch in the roof
    if lo[2] > 1.1 and mid[1] < -1.5 or lo[2] > 1.6 or lo[2] > 0.82 and size[1] > 0.4: return fill(p, BRASS)   # knob, whistle, pipes and air tanks
    if mid[1] < -2.2 and size[0] > 1: return fill(p, RED)     # cowcatcher
    if hi[1] < -2.0 and lo[2] < 0.3: return fill(p, RED)
    if mid[1] < -1.6 and size[0] > 1:                         # front platform
        if n[2] < 0.5: c = fill(p, RED)
        return c
    if 0.6 < size[1] < 0.9 and lo[2] < 0.3:                   # cylinders
        lay(c, BRASS, np.maximum(band(y, lo[1] - 1, lo[1] + 0.05), band(y, hi[1] - 0.05, hi[1] + 1)))
        return c
    if mid[1] < -1.5 and lo[2] < 0.3: return fill(p, STEEL * 0.75)
    return small_part(p, n, lo, hi, 5.44)

def tender(p, n, lo, hi, z):
    x, y, h = p.T
    size, mid = hi - lo, (lo + hi) / 2
    if size[1] > 2 and size[0] > 1:                          # coal box
        outside = n[0] * mid_sign(x) > 0.6 and np.abs(x).mean() > 0.5
        if outside and h.mean() > 0.6:
            c = fill(p, RED)
            lay(c, COAL, band(h, 1.43, 9))
            lay(c, BRASS, band(h, 1.41, 1.43))
            lay(c, BRASS, outline(y, h, -0.95, 0.74, 0.62, 1.33, 0.018))
            lay(c, CREAM, outline(y, h, -0.915, 0.705, 0.655, 1.295, 0.008))
            for w, k in ((0.21, BRASS), (0.185, RED_DARK)): lay(c, k, band(np.hypot(y + 0.105, h - 0.975), -1, w))    # a round badge with a wheel
            r, turn = np.hypot(y + 0.105, h - 0.975), np.arctan2(h - 0.975, y + 0.105)
            off = np.abs((turn / (2 * math.pi) * 8 + 0.5) % 1 - 0.5) * 2 * math.pi / 8 * r
            lay(c, BRASS, np.maximum(band(off, -1, 0.009) * band(r, -1, 0.13), np.maximum(ring(r, 0.115, 0.14), ring(r, -1, 0.035))))
            return c
        if n[1] < -0.6 and y.mean() < -0.95 and h.mean() > 0.6:
            c = fill(p, RED)
            lay(c, COAL, band(h, 1.43, 9))
            lay(c, BRASS, outline(x, h, -0.54, 0.54, 0.62, 1.33, 0.018))
            return c
        return fill(p, COAL)
    if size[0] > 1 and size[2] > 0.7 and size[1] < 0.1:       # the wall behind the ladder
        if n[1] < 0.5: return fill(p, COAL)
        c = fill(p, RED)
        lay(c, BRASS, outline(x, h, -0.54, 0.54, 0.56, 1.17, 0.018))
        return c
    if size[0] > 1 and size[1] > 1.5 and lo[2] > 1:           # coal: each lump has its own shade
        return fill(p, COAL * (0.8 + 0.7 * ((abs(p.mean(0) @ (91.7, 47.3, 23.1))) % 1)))
    if size[0] > 1 and lo[2] > 0.6: return fill(p, FRAME)     # bands of the wall
    if abs(mid[0]) > 0.6 and lo[2] > 0.6: return fill(p, BRASS)   # grab rails
    if size[0] > 1 and size[2] > 0.15 and size[1] < 0.1 and lo[2] > 0.3: return fill(p, RED)    # the beams at the ends
    return small_part(p, n, lo, hi, 2.6)

def mid_sign(x): return 1 if x.mean() > 0 else -1

def coach(p, n, lo, hi, z):
    x, y, h = p.T
    a, size = np.abs(x), hi - lo
    if size[1] > 4:                                          # body, roof, floor
        if z[0] > 1.36: return roof(p, 0.44, 0.625) if n[2] > -0.3 else fill(p, CREAM * 0.8)
        if h.mean() < 0.53 or abs(n[2]) > 0.6:
            return fill(p, FRAME)
        c = fill(p, RED)
        lay(c, FRAME, band(h, -9, 0.545))
        if abs(n[0]) > 0.6:
            lay(c, CREAM, band(h, 0.865, 1.30))
            for u in (0.855, 1.30): lay(c, BRASS, band(h, u - 0.012, u + 0.012))
            for k in range(8):                               # eight windows
                u = -1.68 + k * 0.4325
                window(c, y, h, u, u + 0.3325, 0.92, 1.25, RED)
            for k in range(4): lay(c, BRASS, outline(y, h, -1.76 + k * 0.89, -1.76 + k * 0.89 + 0.85, 0.595, 0.815, 0.012))
        else:
            lay(c, CREAM, band(h, 0.865, 1.30) * band(a, 0.30, 9))
            for u in (0.855, 1.30): lay(c, BRASS, band(h, u - 0.012, u + 0.012) * band(a, 0.30, 9))
            lay(c, BRASS, outline(a, h, -1, 0.31, 0.3, 1.345, 0.014))         # a double door
            lay(c, RED_DARK, band(a, -1, 0.006))
            window(c, a, h, 0.045, 0.255, 0.92, 1.25, CREAM, False)
            lay(c, BRASS, outline(a, h, 0.045, 0.255, 0.6, 0.85, 0.012))
        return c
    if size[1] > 3:                                          # the raised part of the roof
        if n[2] > 0.5 or abs(n[1]) > 0.5: return roof(p, 0.44, 9)
        c = fill(p, RED)
        if abs(n[0]) > 0.5:
            for k in range(8):
                u = -1.68 + k * 0.4325
                lay(c, CREAM, rect(y, h, u, u + 0.3325, 1.635, 1.755))
                lay(c, GLASS, rect(y, h, u + 0.016, u + 0.3165, 1.651, 1.739))
        return c
    if size[2] > 0.8: return fill(p, RED)                    # the posts at the corners
    if lo[2] > 0.45 and size[2] < 0.5: return fill(p, BRASS)  # the rails of the platforms
    return small_part(p, n, lo, hi, 4.7)

def boxcar(p, n, lo, hi, z):
    x, y, h = p.T
    size = hi - lo
    if size[1] > 3.2:                                        # body and roof
        if z[0] > 1.55 and (abs(n[2]) > 0.4 or np.abs(x).mean() > 0.675): return roof(p, 0.44, 0.665) if n[2] > -0.3 else fill(p, ROOF_LINE)
        if z[0] > 1.55 and np.abs(y).min() > 1.56: return fill(p, CREAM)      # the ends of the roof
        if abs(n[2]) > 0.6: return fill(p, FRAME)
        c = fill(p, WOOD)
        planks(c, y if abs(n[0]) > 0.6 else x, h - 0.5, 0.108, WOOD, WOOD_LINE)
        def beam(mask):                                      # a red beam with a dark edge
            lay(c, RED, mask)
        u, half = (y, 1.55) if abs(n[0]) > 0.6 else (x, 0.67)
        if abs(n[0]) > 0.6:
            for a, b in (((-1.50, 0.56), (-0.99, 1.52)), ((-0.93, 1.52), (-0.36, 0.56)), ((0.60, 0.56), (1.03, 1.52)), ((1.09, 1.52), (1.50, 0.56))):
                lay(c, WOOD_LINE, stroke(u, h, a, b, 0.076)); beam(stroke(u, h, a, b, 0.06))
            for k in (-0.96, 1.06): lay(c, WOOD_LINE, band(u, k - 0.043, k + 0.043)); beam(band(u, k - 0.035, k + 0.035))
            door = rect(u, h, -0.34, 0.58, 0.4, 1.56)
            d = c.copy()
            planks(d, h, u - 0.12, 0.092, RED, RED_DARK)
            c += (d - c) * door[:, None]
            lay(c, BRASS, outline(u, h, -0.34, 0.58, 0.545, 1.53, 0.022))
            for k in (0.72, 1.36): lay(c, BRASS, rect(u, h, -0.34, 0.58, k - 0.014, k + 0.014))
        else:
            for k in (-0.21, 0.21): lay(c, WOOD_LINE, band(u, k - 0.038, k + 0.038)); beam(band(u, k - 0.03, k + 0.03))
        beam(np.maximum(band(np.abs(u), half - 0.055, 9), np.maximum(band(h, 0, 0.545), band(h, 1.53, 1.60) if abs(n[0]) > 0.6 else band(h, 1.56, 1.60))))
        return c
    if size[1] > 2: return fill(p, FRAME)
    if lo[2] > 0.8 or 0.4 < lo[2] and size[2] > 0.4: return fill(p, BRASS)      # the bar of the door
    return small_part(p, n, lo, hi, 3.6)

PAINT = {'locomotive': locomotive, 'tender': tender, 'coach': coach, 'boxcar': boxcar}

# ---- load. The files keep a corner once per old texture seam: join those, or the new layout falls into slivers. Hard edges stay. ----
bpy.ops.wm.read_factory_settings(use_empty=True)
scene, parts, made = bpy.context.scene, {}, {}
for name in VEHICLES:
    known = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(src, name + '.glb'))
    made[name] = [o for o in bpy.data.objects if o not in known]
    for o in made[name]:
        mesh = o.data
        normals = np.empty(len(mesh.loops) * 3, dtype=np.float32)
        mesh.corner_normals.foreach_get('vector', normals)
        normals = normals.reshape(-1, 3)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        keep = bm.loops.layers.float_vector.new('keep')
        first, target, i = {}, {}, 0
        for f in bm.faces:
            for l in f.loops:
                l[keep] = normals[i]
                key = (*(round(c, 3) for c in l.vert.co), *(round(float(c), 1) + 0.0 for c in normals[i]))
                other = first.setdefault(key, l.vert)
                if other is not l.vert and l.vert not in target and other not in target: target[l.vert] = other
                i += 1
        bmesh.ops.weld_verts(bm, targetmap=target)
        normals = [tuple(l[keep]) for f in bm.faces for l in f.loops]
        bm.loops.layers.float_vector.remove(keep)
        bm.to_mesh(mesh)
        bm.free()
        mesh.normals_split_custom_set(normals)
        mesh.materials.clear()

meshes = [o for name in VEHICLES for o in made[name]]
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0.0, correct_aspect=False, scale_to_bounds=False)
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=0.0016)
bpy.ops.object.mode_set(mode='OBJECT')

# ---- the dark corners. The vehicles stand apart, so that none darkens another. ----
for i, name in enumerate(VEHICLES):
    root = next(o for o in made[name] if o.parent is None)
    root.location.x += i * 20
scene.render.engine = 'CYCLES'
scene.cycles.samples = 24
scene.world = scene.world or bpy.data.worlds.new('world')
scene.world.light_settings.distance = 0.5
dark = bpy.data.images.new('dark', AO_SIZE, AO_SIZE, float_buffer=True, is_data=True)
material = bpy.data.materials.new('train')
material.use_nodes = True
node = material.node_tree.nodes.new('ShaderNodeTexImage')
node.image = dark
material.node_tree.nodes.active = node
for o in meshes: o.data.materials.append(material)
bpy.ops.object.bake(type='AO', margin=8)
ao = np.empty(AO_SIZE * AO_SIZE * 4, dtype=np.float32)
dark.pixels.foreach_get(ao)
ao = ao.reshape(AO_SIZE, AO_SIZE, 4)[..., 0]

# ---- paint ----
picture = np.zeros((SIZE, SIZE, 3), dtype=np.float32)
done = np.zeros((SIZE, SIZE), dtype=bool)
REACH = 0.8                                                # paint a little over the edge of a face, so that no edge is left out
for name in VEHICLES:
    for o in made[name]:
        mesh = o.data
        mesh.calc_loop_triangles()
        co = np.array([v.co for v in mesh.vertices])
        uv = np.array([d.uv for d in mesh.uv_layers.active.data]) * SIZE - 0.5
        # Which part a face belongs to: faces that touch, also across a hard edge.
        spot = {}
        same = np.array([spot.setdefault(tuple(np.round(c, 3)), len(spot)) for c in co])
        up = list(range(len(spot)))
        def top(i):
            while up[i] != i: up[i] = up[up[i]]; i = up[i]
            return i
        for f in mesh.polygons:
            v = [same[i] for i in f.vertices]
            for k in v[1:]: up[top(k)] = top(v[0])
        belongs = np.array([top(i) for i in same])
        boxes = {b: (co[belongs == b].min(0), co[belongs == b].max(0)) for b in set(belongs)}
        rolling = o.name.startswith('wheel')
        for t in mesh.loop_triangles:
            q, v = uv[list(t.loops)], co[list(t.vertices)]
            lo, hi = np.maximum(np.floor(q.min(0) - 1), 0).astype(int), np.minimum(np.ceil(q.max(0) + 1), SIZE - 1).astype(int)
            det = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
            if abs(det) < 1e-9: continue
            X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
            k1 = ((X - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (Y - q[0, 1])) / det
            k2 = ((q[1, 0] - q[0, 0]) * (Y - q[0, 1]) - (X - q[0, 0]) * (q[1, 1] - q[0, 1])) / det
            k0 = 1 - k1 - k2
            sides = [np.linalg.norm(q[(i + 1) % 3] - q[(i + 2) % 3]) / abs(det) for i in range(3)]      # one pixel, as a share of the height
            real = (k0 >= 0) & (k1 >= 0) & (k2 >= 0)
            inside = (k0 >= -REACH * sides[0]) & (k1 >= -REACH * sides[1]) & (k2 >= -REACH * sides[2])
            inside &= real | ~done[Y, X]
            if not inside.any(): continue
            p = k0[inside][:, None] * v[0] + k1[inside][:, None] * v[1] + k2[inside][:, None] * v[2]
            n = np.array(t.normal)
            box = boxes[belongs[t.vertices[0]]]
            if rolling: c = wheel(p, n, co.min(0), co.max(0))
            elif o.name.startswith('rod'): c = fill(p, STEEL)
            else: c = PAINT[name](p, n, *box, (v[:, 2].min(), v[:, 2].max()))
            picture[Y[inside], X[inside]] = c
            done[Y[inside], X[inside]] |= real[inside]
filled = picture.any(-1)
print('PAINTED %.0f%% of the picture' % (100 * filled.mean()))
def neighbours(a):
    for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)): yield np.roll(a, step, axis)
for _ in range(10):                                        # let the colours run over their edges, for the smaller copies of the picture
    total, count = np.zeros_like(picture), np.zeros((SIZE, SIZE), dtype=np.float32)
    for a, m in zip(neighbours(picture), neighbours(filled)): total += a * m[..., None]; count += m
    new = ~filled & (count > 0)
    picture[new] = total[new] / count[new][:, None]
    filled |= new
picture[~filled] = FRAME
ao = (ao + sum(neighbours(ao))) / 5                        # takes the grain out
ao = ao.repeat(SIZE // AO_SIZE, 0).repeat(SIZE // AO_SIZE, 1)
picture *= (0.5 + 0.5 * np.clip(ao, 0, 1) ** 0.8)[..., None]

# ---- write ----
def save(a, file):
    size = len(a)
    image = bpy.data.images.new(file, size, size)
    image.pixels.foreach_set(np.concatenate([np.clip(a, 0, 1), np.ones((size, size, 1), dtype=np.float32)], -1).astype(np.float32).ravel())
    scene.render.image_settings.file_format, scene.render.image_settings.quality = 'WEBP', 90
    scene.render.image_settings.color_mode = 'RGB'
    scene.view_settings.view_transform = 'Raw' if 'Raw' in [i.identifier for i in scene.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'
    image.file_format = 'WEBP'
    image.save(filepath=os.path.join(out, file), quality=90)
    print(file, os.path.getsize(os.path.join(out, file)))
save(picture, 'train-color.webp')
half = SIZE // SMALL
save(picture.reshape(SMALL, half, SMALL, half, 3).mean((1, 3)), 'train-color-2k.webp')
for i, name in enumerate(VEHICLES):
    bpy.ops.object.select_all(action='DESELECT')
    for o in made[name]:
        o.select_set(True)
        if o.parent is None: o.location.x -= i * 20; bpy.context.view_layer.objects.active = o
        o.name = o.name.split('.')[0]                      # the names are unique within a file, not here
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, name + '.glb'), export_format='GLB', use_selection=True, export_image_format='NONE', export_yup=True,
                              export_apply=True, export_animations=False, export_extras=True)
