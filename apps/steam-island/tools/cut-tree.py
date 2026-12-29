# Takes the big tree out of island.glb and saves it as a model of its own, tree.glb. The page puts it back (TREE in src/island.ts).
# Also takes out the small rope bridge that was melted into the trunk: src/ropebridge.ts builds a new one there.
# The tree is one surface with the ground, so it is found by growing: from the trunk over every triangle with the colour of bark, and everything above CROWN.
# The hole in the island is closed with grass. The tree gets a skirt that reaches into the ground and a closed bottom.
# Works on the finished island.glb: run it once, after build-island.py. A second run finds no trunk and stops.
# Run: blender -b --factory-startup -P cut-tree.py -- <island.glb> <island-color-2k.webp> <out island.glb> <out tree.glb>
import bpy, bmesh, sys, math
import numpy as np
from mathutils import Vector, kdtree
from mathutils.bvhtree import BVHTree

src, picture, out_island, out_tree = sys.argv[sys.argv.index('--') + 1:][:4]
SHARP = 32                                    # the same as in build-island.py
FOOT = Vector((0.1, -0.7, 0.0))               # middle of the trunk: the origin of tree.glb. In the page this is (0.1, 0, 0.7)
CROWN = (7.0, 13.0)                           # above this height, and nearer to the middle than this, everything is tree
TRUNK = 3.9                                   # nearer to FOOT than this is trunk
# The roots as lines from the trunk to the tip, seen from above. Bark is only looked for along them: the ground has patches of the same brown.
ROOTS = [[(0.1, 1.4), (-1.7, 3.8), (-3.2, 5.5)], [(1.4, 1.4), (2.4, 3.6), (3.75, 6.75)], [(2.4, -0.5), (4.8, -0.25), (7.7, -0.5)],
         [(1.4, -2.6), (3.4, -4.8), (5.9, -6.7)], [(3.4, -4.8), (3.25, -7.2)], [(-0.7, -2.9), (-1.7, -5.8), (-2.4, -8.9)], [(-1.0, -5.5), (0.1, -7.3)],
         [(-1.7, -1.7), (-4.3, -2.9), (-6.8, -4.1)], [(-4.1, -3.1), (-4.5, -4.2)], [(-1.7, 0.5), (-4.3, 1.45), (-6.8, 1.35)]]
WIDTH = 1.2                                   # half the width of the strip along a root
CORE = 0.3                                    # this near to the line everything is root: some tips are pale
PALE = [4, 6, 8]                              # the lines whose tips are pale: there everything that sticks out of the ground is root
# The old bridge: where it starts at the trunk, its direction in degrees, and the strip it stands in (from, to, half the width). The same place as in src/ropebridge.ts.
BRIDGE = (Vector((2.7, -1.8)), -21.8, -0.5, 4.45, 0.95)
SKIRT = 0.5                                   # how far the tree reaches into the ground
LAWN = (-5.5, -6.0)                           # a spot of plain grass: the new ground takes its colour

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
obj = next(o for o in bpy.data.objects if o.type == 'MESH')
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
mesh = obj.data
if 'custom_normal' in mesh.attributes: mesh.attributes.remove(mesh.attributes['custom_normal'])
image = bpy.data.images.load(picture)
W, H = image.size
pixels = np.array(image.pixels[:], dtype=np.float32).reshape(H, W, 4)

bm = bmesh.new()
bm.from_mesh(mesh)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)    # the file keeps a corner once per hard edge or texture seam
bm.faces.ensure_lookup_table()
uv = bm.loops.layers.uv.active

def colour(f):
    middle = sum((l[uv].uv for l in f.loops), Vector((0, 0))) / 3
    spots = [middle] + [middle.lerp(l[uv].uv, 0.6) for l in f.loops]
    return np.mean([pixels[min(H - 1, max(0, int(p.y * H))), min(W - 1, max(0, int(p.x * W))), :3] for p in spots], axis=0)
def bark(f):
    r, g, b = colour(f)
    return r > 1.17 * g and r > 1.55 * b
def beside(p, lines=ROOTS):
    """Distance from p to the nearest root line."""
    best = 99
    for line in lines:
        for a, b in zip(line, line[1:]):
            a, b = Vector(a), Vector(b)
            t = min(1, max(0, (p - a).dot(b - a) / (b - a).length_squared))
            best = min(best, (p - a.lerp(b, t)).length)
    return best
def near(f):
    c = f.calc_center_median()
    if c.z > CROWN[0]: return c.xy.length < CROWN[1]
    return c.z > -2.5 and ((c - FOOT).xy.length < TRUNK or beside(c.xy) < WIDTH)

def on_bridge(f):
    """How far along the old bridge and how far beside its middle, or None outside its strip."""
    c = f.calc_center_median()
    start, turn, u0, u1, half = BRIDGE
    d = Vector((math.cos(math.radians(turn)), math.sin(math.radians(turn))))
    u, v = (c.xy - start).dot(d), (c.xy - start).dot(Vector((-d.y, d.x)))
    return (u, v) if u0 < u < u1 and abs(v) < half and -0.5 < c.z < 2.2 else None
deck = {f for f in bm.faces if (at := on_bridge(f)) and at[0] > 0.1 and abs(at[1]) < 0.78}      # never tree
floor = kdtree.KDTree(len(bm.verts))
for i, v in enumerate(bm.verts): floor.insert(Vector((v.co.x, v.co.y, 0)), i)
floor.balance()
heights = [v.co.z for v in bm.verts]
def level_at(c):
    z = sorted(heights[i] for _, i, _ in floor.find_range(Vector((c.x, c.y, 0)), 1.2))
    return z[len(z) // 8]
def raised(f):
    """A triangle of a pale root tip: near its line, and higher than the ground around it."""
    c = f.calc_center_median()
    return beside(c.xy, [ROOTS[i] for i in PALE]) < 0.75 and c.z > level_at(c) + 0.1
def lawn_like(f):
    """Level and low: ground, whatever its colour."""
    c = f.calc_center_median()
    return c.z < 1 and f.normal.z > 0.9 and c.z < level_at(c) + 0.22

# 1. grow from the trunk
seeds = [f for f in bm.faces if near(f) and 4 < f.calc_center_median().z < CROWN[0] and (f.calc_center_median() - FOOT).xy.length < 3.2]
if not seeds: sys.exit('no trunk: the tree is already cut out')
tree, todo = set(seeds), list(seeds)
while todo:
    f = todo.pop()
    for e in f.edges:
        for g in e.link_faces:
            if g not in tree and g not in deck and near(g) and (g.calc_center_median().z > CROWN[0] or beside(g.calc_center_median().xy) < CORE or bark(g) or raised(g)) and not lawn_like(g):
                tree.add(g); todo.append(g)
# 2. a calm outline: a triangle goes with two of its three neighbours, and islands of ground inside the tree go with the tree
for _ in range(6):
    zone = {g for f in tree for e in f.edges for g in e.link_faces}
    count = {f: sum(any(g is not f and g in tree for g in e.link_faces) for e in f.edges) for f in zone}
    tree |= {f for f in zone if f not in tree and f not in deck and near(f) and count[f] >= 2 and not lawn_like(f)}
bridge = {f for f in bm.faces if f not in tree and on_bridge(f)}
seen = tree | bridge
for start in [f for f in bm.faces if f not in tree and near(f)]:
    if start in seen: continue
    part, todo = [start], [start]
    seen.add(start)
    while todo:
        for e in todo.pop().edges:
            for g in e.link_faces:
                if g not in seen: seen.add(g); part.append(g); todo.append(g)
    if len(part) < 300: tree.update(part)

trunk = max(seeds, key=lambda f: f.calc_area())
brown = sum((l[uv].uv for l in trunk.loops), Vector((0, 0))) / 3     # a spot of bark, for the parts of the tree in the ground

def save(bm, name, path):
    m = bpy.data.meshes.new(name)
    bm.to_mesh(m)
    m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    m.set_sharp_from_angle(angle=math.radians(SHARP))
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_image_format='NONE', export_yup=True, export_apply=True,
                              export_animations=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                              export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
    return len(m.polygons)

# 3. the tree by itself
index = {f.index for f in tree}
solo = bm.copy()
solo.faces.ensure_lookup_table()
# The texture fades to the colour of the ground at the ends of the roots. Such a triangle takes the colour of the nearest clean bark.
layer = solo.loops.layers.uv.active
def clean(f):
    p0, p1, p2 = (l[layer].uv for l in f.loops)
    for q in [(p0 * i + p1 * j + p2 * (6 - i - j)) / 6 for i in range(7) for j in range(7 - i)]:
        r, g, b = pixels[min(H - 1, max(0, int(q.y * H))), min(W - 1, max(0, int(q.x * W))), :3]
        if not (r > 1.28 * g and r > 1.75 * b): return False
    return True
wood = [solo.faces[i] for i in index if solo.faces[i].calc_center_median().z < 4.5]
good = [f for f in wood if clean(f)]
bank = kdtree.KDTree(len(good))
for i, f in enumerate(good): bank.insert(f.calc_center_median(), i)
bank.balance()
bark_uv = [sum((l[layer].uv for l in f.loops), Vector((0, 0))) / 3 for f in good]
stained = set(wood) - set(good)
for f in stained:
    for l in f.loops: l[layer].uv = bark_uv[bank.find(f.calc_center_median())[1]]
print('TREE recoloured', len(stained), 'of', len(wood), 'triangles near the ground')
bmesh.ops.delete(solo, geom=[f for f in solo.faces if f.index not in index], context='FACES')

# 4. the island without it: grass over the hole, cut into small triangles and relaxed so that it runs smoothly from rim to rim
spot = Vector((*LAWN, 0))
lawn = min((f for f in bm.faces if f not in tree and f not in bridge and f.normal.z > 0.9 and colour(f)[1] > 1.05 * colour(f)[0] and (f.calc_center_median() - spot).length < 3),
           key=lambda f: (f.calc_center_median() - spot).length)
green = sum((l[uv].uv for l in lawn.loops), Vector((0, 0))) / 3
before = {e for e in bm.edges if e.is_boundary}
open_before = len(before)
bmesh.ops.delete(bm, geom=list(tree | bridge), context='FACES')
# Scraps that hang loose now go too, and so does the ground around a corner where the hole touches itself: only a simple outline can be filled.
for _ in range(20):
    seen, waste = set(), set()
    for start in {f for e in bm.edges if e.is_boundary and e not in before for f in e.link_faces}:
        if start in seen: continue
        part, todo = [start], [start]
        seen.add(start)
        while todo:
            for e in todo.pop().edges:
                for g in e.link_faces:
                    if g not in seen: seen.add(g); part.append(g); todo.append(g)
        if len(part) < 300: waste.update(part)
    for v in {v for e in bm.edges if e.is_boundary and e not in before for v in e.verts}:
        if sum(e.is_boundary for e in v.link_edges) > 2: waste.update(v.link_faces)
    if not waste: break
    bmesh.ops.delete(bm, geom=list(waste), context='FACES')
rim = [e for e in bm.edges if e.is_boundary and e not in before]
# The rim follows the bark, which starts a little above the ground: down to the lowest ground nearby.
corners = {v for e in rim for v in e.verts}
ground = kdtree.KDTree(len(corners))
for i, v in enumerate(corners): ground.insert(Vector((v.co.x, v.co.y, 0)), i)
ground.balance()
height = [v.co.z for v in corners]
level = {}
for v in corners:
    z = sorted(height[i] for _, i, _ in ground.find_range(Vector((v.co.x, v.co.y, 0)), 1.0))
    level[v] = z[len(z) // 5] + 0.12
for v, z in level.items(): v.co.z = min(v.co.z, z)
tops = [v.co.z for v in corners]
mark = bm.faces.layers.int.new('fill')                    # new ground; pieces of a cut triangle inherit the mark
for g in bmesh.ops.triangle_fill(bm, edges=rim, use_beauty=True, normal=(0, 0, 1))['geom']:
    if isinstance(g, bmesh.types.BMFace): g[mark] = 1
# What the first fill leaves open is closed loop by loop.
rest = [e for e in bm.edges if e.is_boundary and e not in before]
extra = bmesh.ops.holes_fill(bm, edges=rest, sides=0)['faces']
for g in extra: g[mark] = 1
bmesh.ops.triangulate(bm, faces=extra)
print('TREE first fill left', len(rest), 'edges open; second fill made', len(extra), 'faces')
for _ in range(6):
    long = [e for e in bm.edges if len(e.link_faces) == 2 and all(f[mark] for f in e.link_faces) and e.calc_length() > 0.6]
    if not long: break
    bmesh.ops.subdivide_edges(bm, edges=long, cuts=1)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if f[mark] and len(f.verts) > 3])
    inner = [v for v in bm.verts if v.link_faces and all(f[mark] for f in v.link_faces) and not v.is_boundary]
    for _ in range(60): bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
fill = [f for f in bm.faces if f[mark]]
for f in fill:
    f.normal_update()
    if f.normal.z < 0: f.normal_flip()
    for l in f.loops: l[uv].uv = green
new_ground = len(fill)
bm.faces.layers.int.remove(mark)
left = sum(1 for e in bm.edges if e.is_boundary) - open_before
# 5. the foot of the tree. What does not stick out of the new ground is ground that came along with a root: it goes.
turf = BVHTree.FromBMesh(bm)
def above(v):
    hit = turf.ray_cast(Vector((v.co.x, v.co.y, 3)), Vector((0, 0, -1)))[0]
    return v.co.z - hit.z if hit else 9
tall = {v: above(v) for v in solo.verts if v.co.z < 1.2}
flat = [f for f in solo.faces if all(tall.get(v, 9) < 0.16 for v in f.verts)]
bmesh.ops.delete(solo, geom=flat, context='FACES')
seen, crumbs = set(), []
for start in solo.faces:                                  # and what hangs loose after that
    if start in seen: continue
    part, todo = [start], [start]
    seen.add(start)
    while todo:
        for e in todo.pop().edges:
            for g in e.link_faces:
                if g not in seen: seen.add(g); part.append(g); todo.append(g)
    if len(part) < 60 and max(v.co.z for f in part for v in f.verts) < 3: crumbs += part
bmesh.ops.delete(solo, geom=crumbs, context='FACES')
print('TREE dropped', len(flat), 'level and', len(crumbs), 'loose triangles')
edge = [e for e in solo.edges if e.is_boundary and max(v.co.z for v in e.verts) < 4]
made = bmesh.ops.extrude_edge_only(solo, edges=edge)['geom']
foot = [g for g in made if isinstance(g, bmesh.types.BMVert)]
low = min(v.co.z for v in foot) - SKIRT
for v in foot: v.co.z = low                              # down to one level: this also closes the gap where the bridge met the trunk
walls = {g for g in made if isinstance(g, bmesh.types.BMFace)}
for f in walls:
    for l in f.loops: l[layer].uv = brown
bottom = bmesh.ops.triangle_fill(solo, edges=[e for e in solo.edges if e.is_boundary and all(v in set(foot) for v in e.verts)], use_beauty=True, normal=(0, 0, -1))['geom']
for f in bottom:
    if isinstance(f, bmesh.types.BMFace):
        for l in f.loops: l[layer].uv = brown
for f in walls:                                           # a wall faces the same way as the bark above it: they run along the shared edge in opposite directions
    for l in f.loops:
        other = l.link_loop_radial_next
        if other.face is not f and other.face not in walls and other.vert is l.vert: f.normal_flip(); break
for v in solo.verts: v.co -= FOOT
size = [max(v.co[i] for v in solo.verts) - min(v.co[i] for v in solo.verts) for i in range(3)]
open_tree = sum(e.is_boundary for e in solo.edges)
print('TREE triangles', len(tree), 'seeds', len(seeds), 'size', [round(s, 2) for s in size], 'open edges', open_tree)
print('TREE rim', len(rim), 'heights %.2f to %.2f' % (min(tops), max(tops)), 'new ground', new_ground, 'edges left open', left)
print('TREE saved: island', save(bm, 'island', out_island), 'triangles, tree', save(solo, 'tree', out_tree), 'triangles')
