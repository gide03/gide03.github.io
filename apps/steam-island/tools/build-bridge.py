# Makes public/models/bridge.glb: the wooden truss bridge over the pond, in the place of the one that cut-bridge.py takes out of the island.
# Every timber is a solid of its own with hewn corners and a slightly uneven surface. The grain runs along each timber; it is drawn by this script
# (colour and normal map, and the rings on sawn ends), so it stays sharp up close. Plates and bolts are iron, the feet of the posts are stone.
# Places are measured along the bridge (u), across it (s) and up (z) from MIDDLE, the same as in fix-bridge.py. The model is written in the frame
# of the island, so the page adds it without moving it.
# Run: blender -b --factory-startup -P build-bridge.py -- <out.glb>
import bpy, bmesh, sys, math, random
import numpy as np
from mathutils import Matrix, Vector

out = sys.argv[sys.argv.index('--') + 1]
MIDDLE, ALONG = Vector((7.35, 9.15, 0)), Vector((0.8904, -0.4552, 0))
GRAIN = (1024, 1024)                       # pixels along and across the grain
LONG, WIDE = 2.0, 1.0                      # how much timber one picture covers
rnd = random.Random(7)
rng = np.random.default_rng(11)

# ---- pictures ----
def noise(w, h, nx, ny):
    """Smooth noise with nx by ny bumps that repeats at the edges."""
    grid = rng.random((ny, nx))
    x, y = np.arange(w) / w * nx, np.arange(h) / h * ny
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = x - x0, y - y0
    fx, fy = fx * fx * (3 - 2 * fx), (fy * fy * (3 - 2 * fy))[:, None]
    a, b = grid[y0 % ny][:, x0 % nx], grid[y0 % ny][:, (x0 + 1) % nx]
    c, d = grid[(y0 + 1) % ny][:, x0 % nx], grid[(y0 + 1) % ny][:, (x0 + 1) % nx]
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy
def mix(stops, t):
    t = np.clip(t, 0, 1)
    return np.stack([np.interp(t, [s[0] for s in stops], [s[1][i] for s in stops]) for i in range(3)], -1)
def image(name, rgb, data=False):
    h, w = rgb.shape[:2]
    im = bpy.data.images.new(name, w, h, is_data=data)
    im.pixels.foreach_set(np.concatenate([np.clip(rgb, 0, 1), np.ones((h, w, 1))], -1).astype(np.float32).ravel())
    im.pack()
    return im
def normals(height, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(height)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * 0.5 + 0.5

w, h = GRAIN
X, Y = np.meshgrid(np.arange(w) / w, np.arange(h) / h)
rings = Y * 26 + noise(w, h, 3, 7) * 2.6 + noise(w, h, 7, 24) * 0.55     # year rings: lines along the timber that wander
knot = np.zeros((h, w))
for kx, ky, size in ((0.17, 0.22, 0.020), (0.62, 0.47, 0.026), (0.41, 0.80, 0.017), (0.88, 0.68, 0.021)):
    dx, dy = (X - kx + 0.5) % 1 - 0.5, (Y - ky + 0.5) % 1 - 0.5
    far = np.sqrt((dx * LONG / 1.9) ** 2 + (dy * WIDE) ** 2) / size
    rings += np.sign(dy) * 2.4 * np.exp(-(far / 2.6) ** 2)               # the grain flows round the knot
    knot = np.maximum(knot, np.clip(1.35 - far, 0, 1))
late = np.abs((rings % 1) - 0.5) * 2                                     # 1 at the thin dark line of each ring
line = np.clip((late - 0.62) / 0.38, 0, 1) ** 1.6
fibre = noise(w, h, 10, 512) * 0.6 + noise(w, h, 28, 256) * 0.4
broad = noise(w, h, 3, 12)
crack = np.zeros((h, w))
for _ in range(16):
    cx, cy, length = rng.random(), rng.random(), 0.06 + 0.16 * rng.random()
    dx, dy = (X - cx + 0.5) % 1 - 0.5, (Y - cy - 0.004 * np.sin(X * 2 * np.pi * 5 + cy * 40) + 0.5) % 1 - 0.5
    crack = np.maximum(crack, np.clip(1 - np.abs(dy) / (0.0026 * np.clip(1 - (dx / length) ** 2, 1e-3, 1)), 0, 1) * (np.abs(dx) < length))
tone = 0.80 - 0.50 * line - 0.30 * (fibre - 0.5) - 0.24 * (broad - 0.5) - 0.60 * knot - 0.85 * crack
wood = [(0, (0.13, 0.07, 0.04)), (0.3, (0.36, 0.21, 0.12)), (0.6, (0.60, 0.39, 0.23)), (1, (0.80, 0.57, 0.36))]
relief = 0.55 * (1 - line) + 0.35 * fibre - 0.5 * knot * (0.5 + 0.5 * np.cos(rings * 9)) - 1.6 * crack
grain, grain_normal = image('wood', mix(wood, tone)), image('wood_normal', normals(relief, 1.5), True)

n = 256
ex, ey = np.meshgrid(np.arange(n) / n - 0.47, np.arange(n) / n - 0.54)
turn = np.arctan2(ey, ex)
far = np.hypot(ex, ey) * (1 + 0.05 * np.sin(turn * 3 + 1) + 0.03 * np.sin(turn * 7))
line = np.clip((np.abs((far * 17 % 1) - 0.5) * 2 - 0.55) / 0.45, 0, 1)
split = np.zeros((n, n))
for at in (0.4, 1.9, 3.3, 5.1): split = np.maximum(split, np.clip(1 - np.abs(np.angle(np.exp(1j * (turn - at)))) * far * 60, 0, 1) * (far < 0.42) * (far > 0.03))
sawn = image('wood_end', mix(wood, 0.72 - 0.42 * line - 0.2 * (noise(n, n, 60, 60) - 0.5) - 0.7 * split))

def material(name, picture=None, bumps=None, colour=(1, 1, 1), rough=0.85, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = True
    t, b = m.node_tree, m.node_tree.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = rough, metal
    b.inputs['Base Color'].default_value = (*colour, 1)
    if picture:
        p = t.nodes.new('ShaderNodeTexImage')
        p.image = picture
        c, mul = t.nodes.new('ShaderNodeVertexColor'), t.nodes.new('ShaderNodeMix')
        c.layer_name = 'Color'
        mul.data_type, mul.blend_type = 'RGBA', 'MULTIPLY'
        mul.inputs[0].default_value = 1
        t.links.new(p.outputs[0], mul.inputs[6]); t.links.new(c.outputs[0], mul.inputs[7]); t.links.new(mul.outputs[2], b.inputs['Base Color'])
    if bumps:
        p, k = t.nodes.new('ShaderNodeTexImage'), t.nodes.new('ShaderNodeNormalMap')
        p.image = bumps
        t.links.new(p.outputs[0], k.inputs['Color']); t.links.new(k.outputs[0], b.inputs['Normal'])
    return m
WOOD, END, IRON, STONE = range(4)
materials = [material('bridge_wood', grain, grain_normal), material('bridge_wood_end', sawn), material('bridge_iron', colour=(0.045, 0.045, 0.05), rough=0.5, metal=0.6),
             material('bridge_stone', colour=(0.42, 0.37, 0.30), rough=0.95)]

# ---- shapes ----
bm = bmesh.new()
uv, tint = bm.loops.layers.uv.new('UVMap'), bm.loops.layers.color.new('Color')
def paint(face, places, shade, mat):
    face.material_index = mat
    for l, p in zip(face.loops, places): l[uv].uv, l[tint] = p, (*shade, 1)

def timber(a, b, width, height, side=(0, 1, 0), cut=0.022, rough=0.006, shade=1.0, round_=0):
    """A timber from a to b. `side` is the direction of its width. With round_ it is a log with that many sides."""
    a, b = Vector(a), Vector(b)
    axis = (b - a).normalized()
    side = Vector(side)
    side = (side - axis * side.dot(axis)).normalized()
    up = axis.cross(side)
    x, y = width / 2, height / 2
    if round_: ring = [(x * math.cos(2 * math.pi * i / round_), y * math.sin(2 * math.pi * i / round_)) for i in range(round_)]
    else: ring = [(x, -y + cut), (x, y - cut), (x - cut, y), (-x + cut, y), (-x, y - cut), (-x, -y + cut), (-x + cut, -y), (x - cut, -y)]
    length = (b - a).length
    count = max(2, round(length / 0.45))
    k = shade * rnd.uniform(0.80, 1.0)
    tone = (k, k * rnd.uniform(0.94, 1.0), k * rnd.uniform(0.86, 1.0))
    stations = [(0, 1 - 0.5 * cut / x)] + [(cut * 0.7 if i == 0 else length - cut * 0.7 if i == count else length * i / count + rnd.uniform(-0.06, 0.06), 1) for i in range(count + 1)] + [(length, 1 - 0.5 * cut / x)]
    rows = [[bm.verts.new(a + axis * t + side * (px * size + rnd.uniform(-rough, rough)) + up * (py * size + rnd.uniform(-rough, rough))) for px, py in ring] for t, size in stations]
    around = [0]
    for i, p in enumerate(ring):
        q = ring[(i + 1) % len(ring)]
        around.append(around[-1] + math.hypot(q[0] - p[0], q[1] - p[1]))
    u0, v0 = rnd.random(), rnd.random()
    for j in range(len(rows) - 1):
        for i in range(len(ring)):
            i2 = (i + 1) % len(ring)
            f = bm.faces.new((rows[j][i], rows[j][i2], rows[j + 1][i2], rows[j + 1][i]))
            ua, ub = u0 + stations[j][0] / LONG, u0 + stations[j + 1][0] / LONG
            va, vb = v0 + around[i] / WIDE, v0 + around[i + 1] / WIDE
            edge = 1.0 if round_ or i % 2 == 0 else 1.18                            # the hewn corners catch the light
            paint(f, [(ua, va), (ua, vb), (ub, vb), (ub, va)], [min(1, c * edge) for c in tone], WOOD)
    big = max(width, height) * 1.05
    for row, turned in ((rows[0], True), (rows[-1], False)):
        order = list(reversed(range(len(ring)))) if turned else list(range(len(ring)))
        f = bm.faces.new([row[i] for i in order])
        paint(f, [(0.5 + ring[i][0] / big, 0.5 + ring[i][1] / big) for i in order], [c * 0.92 for c in tone], END)

def disc(at, axis, r, t, mat, sides=6):
    axis = Vector(axis).normalized()
    p = axis.orthogonal().normalized()
    q = axis.cross(p)
    rows = [[bm.verts.new(Vector(at) + axis * d + (p * math.cos(2 * math.pi * i / sides) + q * math.sin(2 * math.pi * i / sides)) * r * k) for i in range(sides)] for d, k in ((0, 1), (t * 0.65, 1), (t, 0.72))]
    for j in range(2):
        for i in range(sides): paint(bm.faces.new((rows[j][i], rows[j][(i + 1) % sides], rows[j + 1][(i + 1) % sides], rows[j + 1][i])), [(0, 0)] * 4, (1, 1, 1), mat)
    paint(bm.faces.new(rows[2]), [(0, 0)] * sides, (1, 1, 1), mat)
def plate(at, out_, wide, high, tilt=0.0):
    """An iron plate on the side of a truss, with a bolt in each corner. out_ is 1 or -1: the direction across the bridge that it faces."""
    c, s_ = math.cos(tilt), math.sin(tilt)
    e, g, o = Vector((c, 0, s_)), Vector((-s_, 0, c)), Vector((0, out_, 0))
    at = Vector(at)
    ring = [e * x * wide / 2 + g * y * high / 2 for x, y in ((-1, -0.75), (-0.8, -1), (0.8, -1), (1, -0.75), (1, 0.75), (0.8, 1), (-0.8, 1), (-1, 0.75))]
    if e.cross(g).dot(o) < 0: ring.reverse()
    low, top = [bm.verts.new(at + p) for p in ring], [bm.verts.new(at + p + o * 0.014) for p in ring]
    for i in range(8): paint(bm.faces.new((low[i], low[(i + 1) % 8], top[(i + 1) % 8], top[i])), [(0, 0)] * 4, (1, 1, 1), IRON)
    paint(bm.faces.new(top), [(0, 0)] * 8, (1, 1, 1), IRON)
    for x in (-1, 1):
        for y in (-1, 1): disc(at + e * x * wide * 0.34 + g * y * high * 0.28 + o * 0.012, o, 0.024, 0.022, IRON)

START, END_ = -4.14, 3.98                  # the ends of the deck
TOP = 0.48                                 # the deck
CHORD = 1.36                               # the middle of each truss, across
BEAMS = (-3.75, -2.95, -2.1, -1.2, -0.3, 0.55, 1.6, 2.45, 3.45)

# Cross beams and three stringers under the deck, and the boards.
for u in BEAMS: timber((u, -1.80 + rnd.uniform(-0.05, 0.05), 0.165), (u, 1.80 + rnd.uniform(-0.05, 0.05), 0.165), 0.17, 0.17, side=(1, 0, 0), shade=0.85)
for s in (-0.75, 0, 0.75): timber((START + 0.12, s, 0.315), (END_ - 0.12, s, 0.315), 0.13, 0.13, shade=0.8)
rows = 8
wide = 2 * (CHORD - 0.17) / rows
for i in range(rows):
    s = -CHORD + 0.17 + wide * (i + 0.5)
    joints = sorted(rnd.sample(BEAMS[2:7], 2 if i % 2 else 1))
    ends = [START + rnd.uniform(-0.07, 0.05)] + joints + [END_ + rnd.uniform(-0.05, 0.07)]
    for a, b in zip(ends, ends[1:]):
        z = TOP - 0.045 + rnd.uniform(-0.008, 0.008)
        timber((a + 0.006, s, z), (b - 0.006, s + rnd.uniform(-0.004, 0.004), z), wide - 0.018, 0.09, cut=0.014, rough=0.0045)
        for u in [a + 0.07, b - 0.07] + [u for u in BEAMS if a + 0.3 < u < b - 0.3]:
            for d in (-0.27, 0.27): disc((u + rnd.uniform(-0.01, 0.01), s + d * wide, z + 0.043), (0, 0, 1), 0.013, 0.009, IRON)

# The two trusses.
UPRIGHTS = (-2.50, -0.98, 0.86, 2.40)
LOW, HIGH = 0.41, 2.19                     # the middle of the lower and of the upper chord
for side in (-1, 1):
    s = side * CHORD
    timber((START - 0.02, s, LOW), (END_ + 0.02, s, LOW), 0.30, 0.28, cut=0.032, rough=0.008)
    timber((-2.78, s, HIGH), (2.68, s, HIGH), 0.28, 0.26, cut=0.032, rough=0.008)
    timber((-3.62, s, LOW + 0.10), (-2.60, s, HIGH + 0.02), 0.26, 0.24, cut=0.028, rough=0.007)
    timber((3.50, s, LOW + 0.10), (2.50, s, HIGH + 0.02), 0.26, 0.24, cut=0.028, rough=0.007)
    for u in UPRIGHTS: timber((u, s, LOW + 0.10), (u, s, HIGH - 0.10), 0.19, 0.19)
    for (a, za), (b, zb), off in (((-2.42, HIGH - 0.14), (-1.08, LOW + 0.14), 0), ((-0.90, HIGH - 0.14), (0.78, LOW + 0.14), 0.05), ((0.78, HIGH - 0.14), (-0.90, LOW + 0.14), -0.05), ((2.32, HIGH - 0.14), (0.96, LOW + 0.14), 0)):
        timber((a, s + off, za), (b, s + off, zb), 0.10, 0.16, cut=0.018)
    for face in (-1, 1):
        for u in UPRIGHTS: plate((u, s + face * 0.150, LOW + 0.03), face, 0.36, 0.17)
        for u in UPRIGHTS[1:3]: plate((u, s + face * 0.140, HIGH - 0.02), face, 0.36, 0.16)
        for u, tilt in ((-2.62, 0.5), (2.52, -0.5)): plate((u, s + face * 0.142, HIGH - 0.05), face, 0.40, 0.18, tilt)
        for u in (-3.52, 3.40): plate((u, s + face * 0.150, LOW + 0.03), face, 0.32, 0.17)
    disc((-0.06, s + side * 0.098, 1.30), (0, side, 0), 0.035, 0.03, IRON, 8)

# Two trestles in the pond.
for u in (-1.65, 1.20):
    timber((u, -1.72, -0.03), (u, 1.72, -0.03), 0.30, 0.22, side=(1, 0, 0), cut=0.03, rough=0.008, shade=0.9)
    for s in (-1.28, 1.28):
        timber((u, s, -1.50), (u, s, -0.12), 0.36, 0.36, rough=0.008, shade=0.82, round_=12)
        disc((u, s, -1.62), (0, 0, 1), 0.50, 0.50, STONE, 9)
        disc((u, s, -0.36), (0, 0, 1), 0.192, 0.06, IRON, 12)
    timber((u + 0.10, -1.24, -1.02), (u + 0.10, 1.24, -0.30), 0.07, 0.15, side=(1, 0, 0), cut=0.014, shade=0.85)
    timber((u - 0.10, 1.24, -1.02), (u - 0.10, -1.24, -0.30), 0.07, 0.15, side=(1, 0, 0), cut=0.014, shade=0.85)

across = Vector((-ALONG.y, ALONG.x, 0))
bm.transform(Matrix.Translation(MIDDLE) @ Matrix((ALONG, across, (0, 0, 1))).transposed().to_4x4())
bm.normal_update()
mesh = bpy.data.meshes.new('bridge')
bm.to_mesh(mesh)
bm.free()
for m in materials: mesh.materials.append(m)
mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
mesh.set_sharp_from_angle(angle=math.radians(33))
obj = bpy.data.objects.new('bridge', mesh)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
bpy.context.scene.collection.objects.link(obj)
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
print('BRIDGE', sum(len(f.vertices) - 2 for f in mesh.polygons), 'triangles')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_image_format='WEBP', export_image_quality=88,
                          export_vertex_color='MATERIAL', export_animations=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                          export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=13)
