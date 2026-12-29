# Takes the old stations out of island.glb: the models of the three .sculta scripts stand there now.
# Everything above the grass inside a region of REGIONS goes, and the holes are closed with grass.
# At the tunnel the old slab is pressed down instead, because boulder and slab are one surface. The new slab covers that.
# Works on the finished island.glb: run it after build-island.py, which starts from the source and brings the old stations back.
# Run: blender -b --factory-startup -P cut-station.py -- <island.glb> <out.glb> [station ...]     without a name it cuts all three
import bpy, bmesh, sys, math
from mathutils import Vector

src, out, *names = sys.argv[sys.argv.index('--') + 1:]
SHARP = 32                                    # the same as in build-island.py
SCALE = 40.0
# From and to angle (degrees, counter-clockwise from +x, seen from above), and from and to sideways from the track centre line (positive is away from
# the island centre): between the ballast and the stones of the rim on the outer side, up to the bushes on the inner side.
# A region with two more numbers takes only what is higher than the first and lower than the second: what hangs over the rim, or stands under a tree.
REGIONS = {
    'robotics': [(157.3, 200.5, 1.0, 3.42)],
    'metering': [(266.5, 292.8, 1.28, 3.6), (263.7, 300.0, -3.75, -1.28)],
    'blog': [(7.0, 41.5, 1.28, 3.9), (5.0, 43.0, 0.9, 6.0, 0.36, 9.0), (3.0, 17.5, -5.6, -1.28, 0.17, 3.6)]
}
# Round things in the garden: angle, sideways, radius, and the height from where they go. A region would slice through them.
# With a height below the grass the ground goes too and is made new, because the foot of the old thing is melted into it.
ROUND = {'blog': [
    (6.24, -5.83, 1.05, -0.2), (0.92, -5.26, 0.55, -0.2), (8.37, -5.09, 0.5, -0.2), (4.5, -5.0, 0.5, -0.2),             # the bushes and the lamp
    (356.0, -5.1, 0.85, 0.15), (353.4, -4.65, 0.85, 0.15), (351.4, -4.2, 1.05, 0.15), (353.5, -5.65, 0.75, 0.15), (351.0, -5.1, 0.75, 0.15),   # the planter
    (11.8, -1.95, 0.8, -0.2)                                                                                             # the ink pot
]}
BOULDER = (153.0, 157.3)                      # the slab is pressed down between these angles
GRASS, SLAB = 0.14, 0.55                      # the grass is lower than this; the old slab is lower than this
LAWN = (174.5, 2.6)                           # angle and side of a spot of plain grass: the new ground takes its colour
regions = [g for n in names or REGIONS for g in REGIONS[n]]
COEF = [0.38412, 0.00224, -0.00168, -0.00477, -0.00226, 0.00109, -0.00064, 0.00141, 0.00079, -0.00033, -0.00029, 0.00013, -0.00004]

def track_radius(t):
    return SCALE * (COEF[0] + sum(COEF[2 * k - 1] * math.cos(k * t) + COEF[2 * k] * math.sin(k * t) for k in range(1, len(COEF) // 2 + 1)))
def place(co):
    t = math.atan2(co.y, co.x)
    return math.degrees(t) % 360, math.hypot(co.x, co.y) - track_radius(t)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
obj = next(o for o in bpy.data.objects if o.type == 'MESH')
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
mesh = obj.data
before = len(mesh.polygons)
if 'custom_normal' in mesh.attributes: mesh.attributes.remove(mesh.attributes['custom_normal'])

bm = bmesh.new()
bm.from_mesh(mesh)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)    # the file keeps a corner once per hard edge or texture seam
uv = bm.loops.layers.uv.active

# The colour of the new ground: the texture coordinate of the grass triangle at LAWN.
t = math.radians(LAWN[0])
r = track_radius(t) + LAWN[1]
spot = Vector((r * math.cos(t), r * math.sin(t), 0))
lawn = min((f for f in bm.faces if f.normal.z > 0.9 and all(-0.2 < v.co.z < GRASS for v in f.verts)), key=lambda f: (f.calc_center_median() - spot).length)
green = sum((l[uv].uv for l in lawn.loops), Vector((0, 0))) / len(lawn.loops)

def at(angle, side):
    t = math.radians(angle)
    return Vector((math.cos(t), math.sin(t))) * (track_radius(t) + side)
rounds = [(at(a, s), r, low) for n in names or REGIONS for a, s, r, low in ROUND.get(n, [])]
def old(f):
    top, middle = max(v.co.z for v in f.verts), f.calc_center_median()
    a, s = place(middle)
    for a0, a1, s0, s1, *heights in regions:
        low, high = heights or (0.3 if s > 3.2 else GRASS, 99)    # the stones of the rim begin at 3.2 and are lower than the old platforms
        if a0 < a < a1 and s0 < s < s1 and top >= low and -0.3 < middle.z < high: return True
    return s < -1.28 and -0.3 < middle.z < 2.75 and any(top >= low and (middle.to_2d() - c).length < r for c, r, low in rounds)
kill = [f for f in bm.faces if old(f)]
open_before = {e for e in bm.edges if e.is_boundary}
bmesh.ops.delete(bm, geom=kill, context='FACES')
rim = [e for e in bm.edges if e.is_boundary and e not in open_before]
for v in {v for e in rim for v in e.verts}:               # stumps of walls that stick out of the grass
    a, s = place(v.co)
    if s < 3.4 and not BOULDER[0] < a < BOULDER[1] + 0.5: v.co.z = min(v.co.z, 0.1)
    elif s >= 3.4: v.co.z = min(v.co.z, 0.3)
made = bmesh.ops.triangle_fill(bm, edges=rim, use_beauty=True, use_dissolve=False, normal=(0, 0, 1))['geom']
made = [g for g in made if isinstance(g, bmesh.types.BMFace)]
for f in made:
    f.normal_update()
    if f.normal.z < 0: f.normal_flip()
    for l in f.loops: l[uv].uv = green
pressed = 0
for v in bm.verts if 'robotics' in names or not names else ():
    a, s = place(v.co)
    if BOULDER[0] < a <= BOULDER[1] + 0.5 and 1.0 < s < 3.5 and 0.2 < v.co.z < SLAB: v.co.z = 0.2; pressed += 1
left = sum(1 for e in rim if e.is_valid and e.is_boundary)
bm.to_mesh(mesh)
bm.free()

mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
mesh.set_sharp_from_angle(angle=math.radians(SHARP))
print('STATIONS', *(names or REGIONS), 'removed', len(kill), 'new ground', len(made), 'edges left open', left, 'pressed', pressed, 'triangles', before, '->', len(mesh.polygons))
obj.name = mesh.name = 'island'
mesh.materials.clear()
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='NONE', export_yup=True, export_apply=True,
                          export_animations=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                          export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
