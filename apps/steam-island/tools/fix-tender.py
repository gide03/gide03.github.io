# Closes the holes of the tender. In the source some plates of its frame and floor look inwards, so the page does not draw them, and the coal box
# has no wall at one end: the coal floats over an empty floor.
# Hullyeah joins and turns the faces of the body (fix-tender.hull). It cannot tell the outside of a plate without thickness, so every face
# that can still be seen from behind gets a second face there. Then the coal box gets its wall. The wheels are not touched.
# Works on the tender.glb that split-train.py writes, once: it stops when the wall is there already.
# Run: blender -b --factory-startup -P fix-tender.py -- <tender.glb> <out.glb> <hullyeah.mjs>
import bpy, bmesh, sys, os, math, subprocess, tempfile
from mathutils import Vector
from mathutils.bvhtree import BVHTree

src, out, hullyeah = sys.argv[sys.argv.index('--') + 1:][:3]
SHARP = 38                                        # the same as in split-train.py
WALL_Y, WALL_X, WALL_Z = (0.77, 0.83), 0.60, (0.44, 1.235)   # the new wall: along the track, half its width, from the floor into the coal
RAYS = 96
HERE = os.path.dirname(os.path.abspath(__file__))

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects['tender']
if 'wall' in body.data: sys.exit('The tender has its wall already.')

with tempfile.TemporaryDirectory() as tmp:
    a, b = os.path.join(tmp, 'tender.glb'), os.path.join(tmp, 'fixed.glb')
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.ops.export_scene.gltf(filepath=a, export_format='GLB', use_selection=True, export_image_format='NONE', export_yup=True)
    subprocess.run(['node', hullyeah, 'eval', '--load', a, '--out', b, os.path.join(HERE, 'fix-tender.hull')], check=True)
    known = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=b)
    fixed = next(o for o in bpy.data.objects if o not in known and o.type == 'MESH')
bpy.context.view_layer.update()
bm = bmesh.new()
bm.from_mesh(fixed.data)
bm.transform(body.matrix_world.inverted() @ fixed.matrix_world)
bpy.data.objects.remove(fixed)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
bm.faces.ensure_lookup_table()
uv = bm.loops.layers.uv.active

# The new wall takes the picture of the closed end wall: the same place across and up gives the same place in the picture.
end = max((f for f in bm.faces if f.normal.y < -0.95 and f.calc_center_median().z > 0.6), key=lambda f: f.calc_area())
p, q, r = [(l.vert.co.x, l.vert.co.z, l[uv].uv.copy()) for l in end.loops][:3]
det = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])
def picture(x, z):
    k, m = ((x - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (z - p[1])) / det, ((q[0] - p[0]) * (z - p[1]) - (x - p[0]) * (q[1] - p[1])) / det
    return p[2] + (q[2] - p[2]) * k + (r[2] - p[2]) * m
lo_z, hi_z = min(l.vert.co.z for l in end.loops), max(l.vert.co.z for l in end.loops)
half = max(abs(l.vert.co.x) for l in end.loops)
def box(x0, x1, y0, y1, z0, z1):
    made = bmesh.ops.create_cube(bm, size=1)['verts']
    for v in made: v.co = Vector((x0 + (v.co.x + 0.5) * (x1 - x0), y0 + (v.co.y + 0.5) * (y1 - y0), z0 + (v.co.z + 0.5) * (z1 - z0)))
    for f in {f for v in made for f in v.link_faces}:
        for l in f.loops:
            c = l.vert.co
            up = (c.z - WALL_Z[0]) / (WALL_Z[1] - WALL_Z[0])
            l[uv].uv = picture(max(-0.94, min(0.94, c.x / WALL_X)) * half, lo_z + (hi_z - lo_z) * (0.06 + 0.88 * max(0, min(1, up))) + (c.y - y0) * 0.4)

box(-WALL_X, WALL_X, *WALL_Y, *WALL_Z)
for z in (0.62, 0.90): box(-WALL_X, WALL_X, WALL_Y[1] - 0.005, WALL_Y[1] + 0.022, z, z + 0.05)       # two bands and an edge on top
box(-WALL_X, WALL_X, WALL_Y[0] - 0.01, WALL_Y[1] + 0.03, WALL_Z[1] - 0.045, WALL_Z[1] + 0.012)
bm.normal_update()

# Faces that can be seen from behind.
tree = BVHTree.FromBMesh(bm)
def seen(point, side):
    """The share of the sky that a point sees on the side it looks at."""
    free = 0
    for i in range(RAYS):
        z, turn = 1 - 2 * (i + 0.5) / RAYS, i * 2.39996
        ray = Vector((math.sqrt(1 - z * z) * math.cos(turn), math.sqrt(1 - z * z) * math.sin(turn), z))
        if ray.dot(side) < 0: ray.negate()
        if tree.ray_cast(point + side * 0.002, ray)[0] is None: free += 1
    return free / RAYS
turned = doubled = 0
for f in list(bm.faces):
    f.normal_update()
    points = [f.calc_center_median().lerp(v.co, 0.5) for v in f.verts] + [f.calc_center_median()]
    behind = max(seen(c, -f.normal) for c in points)
    if behind < 0.03: continue
    if max(seen(c, f.normal) for c in points) < 0.03: f.normal_flip(); turned += 1; continue
    twin = bm.faces.new([bm.verts.new(v.co) for v in reversed(f.verts)])
    for new, l in zip(twin.loops, reversed(f.loops)): new[uv].uv = l[uv].uv
    twin.material_index = f.material_index
    doubled += 1

bm.normal_update()
mesh = body.data
bm.to_mesh(mesh)
bm.free()
if 'custom_normal' in mesh.attributes: mesh.attributes.remove(mesh.attributes['custom_normal'])
mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
mesh.set_sharp_from_angle(angle=math.radians(SHARP))
mesh['wall'] = 1
print('TENDER turned', turned, 'doubled', doubled, 'triangles', sum(len(f.vertices) - 2 for f in mesh.polygons))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='NONE', export_yup=True, export_apply=True,
                          export_animations=False, export_extras=True)
