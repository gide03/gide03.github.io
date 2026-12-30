# Bores the tunnel through the rock of island.glb. In the source the rock is hollow only at the arch where the train goes in; a wall of rock closes the way
# behind it. Everything inside the space that the train needs goes, with straight cuts; the page puts a stone lining over the cuts (src/tunnel.ts).
# The arch is lifted a little too: it was lower than the chimney. Works on the finished island.glb. It stops without writing when the tunnel is open already.
# Run: blender -b --factory-startup -P cut-tunnel.py -- <island.glb> <out.glb>
import bpy, bmesh, sys, math
from mathutils import Vector

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
SHARP = 32                                    # the same as in build-island.py
SCALE = 40.0
# Places are an angle (degrees, counter-clockwise from +x, seen from above) and a distance sideways from the track centre line.
BORE = (118.6, 148.5)                         # the rock is cut between these angles
WIDE, SPRING, LOW = 1.32, 2.15, 0.1           # half the width, the height where the round roof begins, and the floor
ARCH, LIFT = (143.0, 157.0), 0.3              # the arch of the source, and how far its top goes up
COEF = [0.38412, 0.00224, -0.00168, -0.00477, -0.00226, 0.00109, -0.00064, 0.00141, 0.00079, -0.00033, -0.00029, 0.00013, -0.00004]

def track_radius(t):
    return SCALE * (COEF[0] + sum(COEF[2 * k - 1] * math.cos(k * t) + COEF[2 * k] * math.sin(k * t) for k in range(1, len(COEF) // 2 + 1)))
def warp(co):                                 # the track becomes a straight line: (angle in degrees, sideways, height)
    t = math.atan2(co.y, co.x)
    return Vector((math.degrees(t) % 360, math.hypot(co.x, co.y) - track_radius(t), co.z))
def unwarp(co):
    t = math.radians(co.x)
    r = track_radius(t) + co.y
    return Vector((r * math.cos(t), r * math.sin(t), co.z))
def smooth(a, b, x):
    x = min(1, max(0, (x - a) / (b - a)))
    return x * x * (3 - 2 * x)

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

near = {f for f in bm.faces if all(BORE[0] - 14 < w.x < BORE[1] + 14 and abs(w.y) < 6 and -1 < w.z < 9 for w in (warp(v.co) for v in f.verts))}
if not any(BORE[0] + 5 < w.x < BORE[1] - 1 and abs(w.y) < 0.9 and 0.6 < w.z < 2.9 for w in (warp(f.calc_center_median()) for f in near)):
    print('TUNNEL is open already; nothing written')
    sys.exit()
corners = {v for f in near for v in f.verts}
for v in corners:
    w = warp(v.co)
    w.z += LIFT * smooth(1.2, 2.7, w.z) * (1 - smooth(4.0, 7.0, w.z)) * smooth(ARCH[0] - 3, ARCH[0], w.x) * (1 - smooth(ARCH[1] - 3, ARCH[1], w.x)) * (1 - smooth(1.8, 3.4, abs(w.y)))
    v.co = w

# The bore is convex, so each of its sides cuts the faces that are still inside all the others.
sides = [((BORE[0], 0, 0), (-1, 0, 0)), ((BORE[1], 0, 0), (1, 0, 0)), ((0, 0, LOW), (0, 0, -1)), ((0, WIDE, 0), (0, 1, 0)), ((0, -WIDE, 0), (0, -1, 0))]
for i in range(1, 10):
    a = math.pi * i / 10
    n = (0, math.cos(a), math.sin(a))
    sides.append(((0, WIDE * n[1], SPRING + WIDE * n[2]), n))
inside = near
for co, no in sides:
    co, no = Vector(co), Vector(no)
    geom = list(inside) + list({e for f in inside for e in f.edges}) + list({v for f in inside for v in f.verts})
    cut = bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=co, plane_no=no)['geom']
    inside = {f for f in cut if isinstance(f, bmesh.types.BMFace) and (f.calc_center_median() - co).dot(no) < 0}
    corners |= {v for f in cut if isinstance(f, bmesh.types.BMFace) for v in f.verts}
gone = len(inside)
bmesh.ops.delete(bm, geom=list(inside), context='FACES')
for v in corners:
    if v.is_valid: v.co = unwarp(v.co)
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
bm.to_mesh(mesh)
bm.free()

mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
mesh.set_sharp_from_angle(angle=math.radians(SHARP))
print('TUNNEL removed', gone, 'faces; triangles', before, '->', len(mesh.polygons))
obj.name = mesh.name = 'island'
mesh.materials.clear()
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='NONE', export_yup=True, export_apply=True,
                          export_animations=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                          export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
