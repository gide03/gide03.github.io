# Takes the wooden bridge out of island.glb: bridge.glb (build-bridge.py) stands there now.
# Bridge and ground are one mesh. What is higher than the ground is bridge; the height of the ground there was measured under the bridge (GROUND) and
# is read beside it. The holes are closed, and each new face, and each low stump that still has the colour of the timber, takes the colour of the
# nearest ground. The colours are read from island-color.webp.
# Run it after fix-bridge.py, which shapes the ground at both ends. It stops when the bridge is gone already.
# Run: blender -b --factory-startup -P cut-bridge.py -- <island.glb> <island-color.webp> <out.glb>
import bpy, bmesh, sys, math, os
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

src, picture, out = sys.argv[sys.argv.index('--') + 1:][:3]
SHARP = 32                                    # the same as in build-island.py
MIDDLE, ALONG = np.array([7.35, 9.15]), np.array([0.8904, -0.4552])    # the same as in fix-bridge.py
ACROSS = np.array([-ALONG[1], ALONG[0]])
REACH, HALF = (-4.24, 4.08), 1.88             # the bridge, along and across
GROUND = ((-4.25, .42), (-4.1, .32), (-4, .16), (-3.5, -.14), (-3, -.66), (-2.4, -1.25), (-2, -1.42), (1, -1.42), (1.7, -1.1), (2, -.6), (2.5, -.1), (3, .10), (3.5, .11), (3.9, .21), (4.1, .33))
ABOVE = 0.09
TIMBER = 0.43                                 # the brightness below which a face near the ground is old timber (the bank at the far end is lighter; the other one is as dark itself)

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
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
uv = bm.loops.layers.uv.active
tree = BVHTree.FromBMesh(bm)
def place(co):
    d = np.array([co.x, co.y]) - MIDDLE
    return d @ ALONG, d @ ACROSS
def drop(u, s, z=3.0):
    p = MIDDLE + ALONG * u + ACROSS * s
    return tree.ray_cast(Vector((*p, z)), Vector((0, 0, -1)))[0].z
if drop(0, -1.3) < 1.5: sys.exit('BRIDGE is gone already, nothing written')
steps = np.linspace(REACH[0] - 0.1, REACH[1] + 0.1, 60)
beside = [[drop(u, side * 2.1) for u in steps] for side in (-1, 1)]
def ground(u, s):
    k = (s + 2.1) / 4.2
    return max(np.interp(u, steps, beside[0]) * (1 - k) + np.interp(u, steps, beside[1]) * k, np.interp(u, *zip(*GROUND)))

image = bpy.data.images.load(os.path.abspath(picture))
wide, high = image.size
pixels = np.empty(wide * high * 4, np.float32)
image.pixels.foreach_get(pixels)
pixels = pixels.reshape(high, wide, 4)
def middle(f): return sum((l[uv].uv for l in f.loops), Vector((0, 0))) / len(f.loops)
def shade(f):
    m = middle(f)
    return pixels[int(m.y * high) % high, int(m.x * wide) % wide, :3]
def timber(f):
    r, g, b = shade(f)
    return r > g * 1.22 and r > b and (r + g + b) / 3 < TIMBER
near = [f for f in bm.faces if REACH[0] - 2 < place(f.calc_center_median())[0] < REACH[1] + 2 and abs(place(f.calc_center_median())[1]) < HALF + 1.5]
def old(f):
    c = f.calc_center_median()
    u, s = place(c)
    return REACH[0] < u < REACH[1] and abs(s) < HALF and max(v.co.z for v in f.verts) > ground(u, s) + ABOVE and c.z < 3
kill = [f for f in near if old(f)]
gone = set(kill)
near = [f for f in near if f not in gone]
earth = [f for f in near if f.normal.z > 0.25 and f.calc_area() > 0.002 and not timber(f) and min(shade(f)) < 0.6]      # not the white of the rails
seeds = [(f.calc_center_median().copy(), middle(f)) for f in earth]
colour = KDTree(len(seeds))
for i, (c, _) in enumerate(seeds): colour.insert(c, i)
colour.balance()
def paint(faces):
    for f in faces:
        c = f.calc_center_median()
        for l in f.loops: l[uv].uv = seeds[colour.find(c)[1]][1]
def under(f):
    u, s = place(f.calc_center_median())
    return 0.5 < u < REACH[1] + 0.2 and abs(s) < 1.6
stumps = [f for f in near if under(f) and timber(f)]
paint(stumps)
open_before = {e for e in bm.edges if e.is_boundary}
bmesh.ops.delete(bm, geom=kill, context='FACES')
rim = [e for e in bm.edges if e.is_boundary and e not in open_before]
for v in {v for e in rim for v in e.verts}:            # stumps of walls that stick out of the ground
    u, s = place(v.co)
    v.co.z = min(v.co.z, ground(u, s) + 0.03)
made = [g for g in bmesh.ops.triangle_fill(bm, edges=rim, use_beauty=True, use_dissolve=False, normal=(0, 0, 1))['geom'] if isinstance(g, bmesh.types.BMFace)]
for f in made:
    f.normal_update()
    if f.normal.z < 0: f.normal_flip()
paint(made)
left = sum(1 for e in rim if e.is_valid and e.is_boundary)
bm.to_mesh(mesh)
bm.free()
mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
mesh.set_sharp_from_angle(angle=math.radians(SHARP))
print('BRIDGE removed', len(kill), 'new ground', len(made), 'coloured', len(stumps), 'edges left open', left, 'triangles', before, '->', len(mesh.polygons))
obj.name = mesh.name = 'island'
mesh.materials.clear()
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='NONE', export_yup=True, export_apply=True,
                          export_animations=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                          export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
