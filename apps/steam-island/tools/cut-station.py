# Takes the old robotics station out of island.glb (platform, shelter, lamp, tower and robot arm): robot-station.glb stands there now.
# Everything above the grass between ANGLES and beside the track goes, and the holes are closed with grass.
# Next to the boulder at the tunnel the old slab is pressed down instead, because boulder and slab are one surface. The new slab covers that.
# Works on the finished island.glb: run it after build-island.py, which starts from the source and brings the old station back.
# Run: blender -b --factory-startup -P cut-station.py -- <island.glb> <out.glb>
import bpy, bmesh, sys, math
from mathutils import Vector

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
SHARP = 32                                    # the same as in build-island.py
SCALE = 40.0
ANGLES = (157.3, 200.5)                       # degrees, counter-clockwise from +x, seen from above
BOULDER = 153.0                               # from here to ANGLES[0] the slab is pressed down
SIDE = (1.0, 3.42)                            # sideways from the track centre line: between the ballast and the stones of the rim
GRASS, SLAB = 0.14, 0.55                      # the grass is lower than this; the old slab is lower than this
LAWN = (174.5, 2.6)                           # angle and side of a spot of plain grass: the new ground takes its colour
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

def old(f):
    top = max(v.co.z for v in f.verts)
    a, s = place(f.calc_center_median())
    if top < (0.3 if s > 3.2 else GRASS): return False    # the stones of the rim begin at 3.2 and are lower than the old platform
    return ANGLES[0] < a < ANGLES[1] and SIDE[0] < s < SIDE[1] and f.calc_center_median().z > -0.3
kill = [f for f in bm.faces if old(f)]
open_before = {e for e in bm.edges if e.is_boundary}
bmesh.ops.delete(bm, geom=kill, context='FACES')
rim = [e for e in bm.edges if e.is_boundary and e not in open_before]
for v in {v for e in rim for v in e.verts}:               # stumps of walls that stick out of the grass
    a, s = place(v.co)
    if ANGLES[0] + 0.5 < a and s < 3.4: v.co.z = min(v.co.z, 0.1)
made = bmesh.ops.triangle_fill(bm, edges=rim, use_beauty=True, use_dissolve=False, normal=(0, 0, 1))['geom']
made = [g for g in made if isinstance(g, bmesh.types.BMFace)]
for f in made:
    f.normal_update()
    if f.normal.z < 0: f.normal_flip()
    for l in f.loops: l[uv].uv = green
pressed = 0
for v in bm.verts:
    a, s = place(v.co)
    if BOULDER < a <= ANGLES[0] + 0.5 and SIDE[0] < s < 3.5 and 0.2 < v.co.z < SLAB: v.co.z = 0.2; pressed += 1
left = sum(1 for e in rim if e.is_valid and e.is_boundary)
bm.to_mesh(mesh)
bm.free()

mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
mesh.set_sharp_from_angle(angle=math.radians(SHARP))
print('STATION removed', len(kill), 'new ground', len(made), 'edges left open', left, 'pressed', pressed, 'triangles', before, '->', len(mesh.polygons))
obj.name = mesh.name = 'island'
mesh.materials.clear()
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='NONE', export_yup=True, export_apply=True,
                          export_animations=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                          export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
