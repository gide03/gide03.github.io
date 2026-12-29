# Takes the old level crossing out of island.glb (post with a cross, barrier, slab beside the rails): src/crossing.ts builds one that moves.
# The post and the barrier go and the holes are closed; the slab and the ground around it are pressed down, because the new deck lies there.
# Works on the finished island.glb, so it can run before or after cut-station.py and fix-bridge.py. Running it twice does no harm.
# Run: blender -b --factory-startup -P cut-crossing.py -- <island.glb> <out.glb>
import bpy, bmesh, sys, math
from mathutils import Vector

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
SHARP = 32                                    # the same as in build-island.py
SCALE = 40.0
# Places are an angle (degrees, counter-clockwise from +x, seen from above) and a distance sideways from the track centre line.
ANGLES, SIDE = (323.0, 343.0), (1.9, 3.2)     # the post and the barrier stand in here, and nothing else that is higher than GROUND
GROUND = 0.27
POST, STAIN = (339.7, 2.55), 0.8              # the texture has a white stain on the grass around the foot of the post
DECK = (325.4, 339.4)                         # the new deck lies between these angles
LAWN = (343.5, 2.3)                           # a spot of plain grass: closed holes and the stain take its colour
COEF = [0.38412, 0.00224, -0.00168, -0.00477, -0.00226, 0.00109, -0.00064, 0.00141, 0.00079, -0.00033, -0.00029, 0.00013, -0.00004]

def track_radius(t):
    return SCALE * (COEF[0] + sum(COEF[2 * k - 1] * math.cos(k * t) + COEF[2 * k] * math.sin(k * t) for k in range(1, len(COEF) // 2 + 1)))
def place(co):
    t = math.atan2(co.y, co.x)
    return math.degrees(t) % 360, math.hypot(co.x, co.y) - track_radius(t)
def spot(angle, side):
    t = math.radians(angle)
    r = track_radius(t) + side
    return Vector((r * math.cos(t), r * math.sin(t), 0))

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
near = [f for f in bm.faces if (f.calc_center_median() - spot(332, 2)).length < 7]

lawn = min((f for f in near if f.normal.z > 0.9 and all(-0.2 < v.co.z < 0.2 for v in f.verts)), key=lambda f: (f.calc_center_median().to_2d() - spot(*LAWN).to_2d()).length)
green = sum((l[uv].uv for l in lawn.loops), Vector((0, 0))) / 3

def old(f):
    if max(v.co.z for v in f.verts) < GROUND: return False
    a, s = place(f.calc_center_median())
    return ANGLES[0] < a < ANGLES[1] and SIDE[0] < s < SIDE[1]
kill = [f for f in near if old(f)]
open_before = {e for e in bm.edges if e.is_boundary}
bmesh.ops.delete(bm, geom=kill, context='FACES')
rim = [e for e in bm.edges if e.is_boundary and e not in open_before]
for v in {v for e in rim for v in e.verts}: v.co.z = min(v.co.z, 0.12)
made = bmesh.ops.triangle_fill(bm, edges=rim, use_beauty=True, use_dissolve=False, normal=(0, 0, 1))['geom'] if rim else []
made = [g for g in made if isinstance(g, bmesh.types.BMFace)]
for f in made:
    f.normal_update()
    if f.normal.z < 0: f.normal_flip()
foot = spot(*POST).to_2d()
stain = [f for f in bm.faces if f.normal.z > 0.3 and all((v.co.to_2d() - foot).length < STAIN and -0.3 < v.co.z < GROUND for v in f.verts) and place(f.calc_center_median())[1] < 3.15]
for f in {*made, *stain}:
    for l in f.loops: l[uv].uv = green
pressed = 0
for v in bm.verts:
    a, s = place(v.co)
    if DECK[0] < a < DECK[1] and 0.75 < s < 2.25 and -0.3 < v.co.z < GROUND:
        low = min(0.1, 0.22 - 0.45 * (s - 1.45))            # stays under the ramp of the deck
        if v.co.z > low: v.co.z = low; pressed += 1
left = sum(1 for e in rim if e.is_valid and e.is_boundary)
bm.to_mesh(mesh)
bm.free()

mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
mesh.set_sharp_from_angle(angle=math.radians(SHARP))
print('CROSSING removed', len(kill), 'closed with', len(made), 'edges left open', left, 'stain', len(stain), 'pressed', pressed, 'triangles', before, '->', len(mesh.polygons))
obj.name = mesh.name = 'island'
mesh.materials.clear()
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='NONE', export_yup=True, export_apply=True,
                          export_animations=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                          export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
