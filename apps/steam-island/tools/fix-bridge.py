# Joins the wooden bridge of island.glb to the land. In the source the bridge floats: its deck ends hang 0.3 to 0.9 above the ground.
#  1. Lowers the deck and the trusses by DROP, and shortens the posts. Their feet stay on the bottom of the pond.
#  2. Brings the ground at both ends to the height of the deck, sloping away from it. The track is not touched.
# The bridge and the ground are one mesh, so the parts are told apart by place. Positions are measured along (u) and across (s) the bridge.
# Works on the finished island.glb, so it can run before or after cut-station.py. Run it again after build-island.py.
# Run: blender -b --factory-startup -P fix-bridge.py -- <island.glb> <out.glb>
import bpy, bmesh, sys, math
import numpy as np
from mathutils import Vector

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
SHARP = 32                                    # the same as in build-island.py
MIDDLE, ALONG = np.array([7.35, 9.15]), np.array([0.8904, -0.4552])
ACROSS = np.array([-ALONG[1], ALONG[0]])
DROP = 0.72
DECK = 0.80                                   # everything of the bridge above this is deck, truss or the top of a post cap; the land is lower
CAP, FOOT = 0.60, -1.15                       # a post is shortened between these heights
POSTS = ((-1.97, -1.18), (0.93, 1.78))        # where the posts stand along the bridge
ENDS = (-4.12, 3.95)                          # the ends of the deck
LAND, UNDER = 0.42, 0.12                      # height of the ground just outside the deck, and below its ends
TRACK = (13.1, 14.1)                          # distance from the island centre: the ground change fades out between these

smooth = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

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
def place(co):
    d = np.array([co.x, co.y]) - MIDDLE
    return d @ ALONG, d @ ACROSS
def ground(f):
    c = f.calc_center_median()
    u, s = place(c)
    return 2.4 < abs(u) < 6.5 and abs(s) < 3 and max(v.co.z for v in f.verts) < DECK and math.hypot(c.x, c.y) < 14.6
# The ground has large triangles: cut it along lines across and along the bridge, so that it can bend there.
for direction, cuts in ((ALONG, (-5.6, -5.1, -4.6, ENDS[0] - 0.12, ENDS[0] + 0.12, -3.6, 3.3, ENDS[1] - 0.12, ENDS[1] + 0.12, 4.5, 5.0, 5.5)),
                        (ACROSS, (-2.4, -1.8, -1.2, -0.6, 0, 0.6, 1.2, 1.8, 2.4))):
    for c in cuts:
        faces = [f for f in bm.faces if ground(f)]
        geom = list({e for f in faces for e in f.edges}) + list({v for f in faces for v in f.verts}) + faces
        p = MIDDLE + direction * c
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-3, plane_co=Vector((*p, 0)), plane_no=Vector((*direction, 0)))
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
bm.to_mesh(mesh)
bm.free()

v = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
mesh.vertices.foreach_get('co', v)
v = v.reshape(-1, 3).astype(float)
d = v[:, :2] - MIDDLE
u, s, z, r = d @ ALONG, d @ ACROSS, v[:, 2].copy(), np.hypot(v[:, 0], v[:, 1])

# 1. the bridge
inside = (np.abs(u) < 4.4) & (np.abs(s) < 1.85) & (z < 4)
deck = inside & (z > DECK)
if z[inside].max() < 2.7: sys.exit('BRIDGE is joined already, nothing written')    # the top of the trusses is at 3.0 before, 2.3 after
post = inside & ~deck & (z > FOOT) & np.logical_or.reduce([(u > a) & (u < b) for a, b in POSTS])
v[deck, 2] -= DROP
v[post, 2] -= DROP * np.clip((z[post] - FOOT) / (CAP - FOOT), 0, 1)

# 2. the ground
land = ~deck & ~post & (np.abs(u) < 6.5) & (np.abs(s) < 3) & (z < DECK) & (z > -1.3)
end = np.where(u < 0, -u + ENDS[0], u - ENDS[1])             # distance outside the end of the deck
goal = UNDER + (LAND - UNDER) * smooth(end, -0.12, 0.12)
bank = np.where(u < 0, smooth(end, -0.55, -0.15), smooth(end, -1.0, -0.2))
weight = bank * (1 - smooth(end, 0.25, 1.9)) * (1 - smooth(np.abs(s), 1.4, 2.7)) * (1 - smooth(r, *TRACK))
v[land, 2] += (weight * (goal - z))[land]
mesh.vertices.foreach_set('co', v.astype(np.float32).ravel())
mesh.update()

mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
mesh.set_sharp_from_angle(angle=math.radians(SHARP))
print('BRIDGE deck corners', int(deck.sum()), 'post corners', int(post.sum()), 'ground corners', int((land & (weight > 0)).sum()), 'triangles', before, '->', len(mesh.polygons))
obj.name = mesh.name = 'island'
mesh.materials.clear()
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='NONE', export_yup=True, export_apply=True,
                          export_animations=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                          export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
