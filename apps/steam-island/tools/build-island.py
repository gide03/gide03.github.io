# Makes public/models/island.glb from the floating island model (one FBX mesh of 4.9 million triangles with a train fused into it).
#  1. Cuts the train out. Everything above the track bed, along the part of the track where the train stands, goes; the hole is closed.
#     The page lays its own ballast, sleepers and rails over the whole loop, which also covers the cut.
#     The model's own rails and sleepers are pressed flat everywhere else.
#     Opens the rock where the track comes out of the tunnel.
#  2. Removes the scraps the cut leaves in the air (smoke).
#  3. Reduces the mesh to TRIANGLES triangles and gives it hard edges.
#  4. Scales it by SCALE, with y = 0 at the track bed, and writes a Draco-compressed GLB without pictures.
# The track centre line (COEF) was measured once: the rails stand out of a height map of the top, and a Fourier series was fitted through the middle of them.
# Run: blender -b --factory-startup -P build-island.py -- <island.fbx> <out.glb>
import bpy, sys, math, time
import numpy as np

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
SCALE, TRIANGLES, SHARP = 40.0, 300_000, 32
BED = 0.437                                  # height of the track bed in the source
MOUTH = (121.5, 131.5)                       # where the track comes out of the rock
TRAIN = (295.5, 27.5)                        # the train stands between these angles (degrees, counter-clockwise from +x, through 0)
# Distance of the track centre line from the middle of the island: a Fourier series in the angle.
COEF = [0.38412, 0.00224, -0.00168, -0.00477, -0.00226, 0.00109, -0.00064, 0.00141, 0.00079, -0.00033, -0.00029, 0.00013, -0.00004]

def track_radius(t):
    return COEF[0] + sum(COEF[2 * k - 1] * np.cos(k * t) + COEF[2 * k] * np.sin(k * t) for k in range(1, len(COEF) // 2 + 1))

def pieces(mesh):
    """For every vertex, the number of the loose piece it belongs to."""
    n = len(mesh.vertices)
    e = np.empty(len(mesh.edges) * 2, dtype=np.int64)
    mesh.edges.foreach_get('vertices', e)
    e = e.reshape(-1, 2)
    lab = np.arange(n, dtype=np.int64)
    while True:
        low = np.minimum(lab[e[:, 0]], lab[e[:, 1]])
        new = lab.copy()
        np.minimum.at(new, e[:, 0], low)
        np.minimum.at(new, e[:, 1], low)
        for _ in range(4): new = new[new]
        if np.array_equal(new, lab): return np.unique(lab, return_inverse=True, return_counts=True)[1:]
        lab = new

def delete_faces(obj, kill):
    mesh = obj.data
    mesh.vertices.foreach_set('select', np.zeros(len(mesh.vertices), bool))
    mesh.edges.foreach_set('select', np.zeros(len(mesh.edges), bool))
    mesh.polygons.foreach_set('select', kill)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_mode(type='FACE')
    bpy.ops.mesh.delete(type='FACE')
    bpy.ops.object.mode_set(mode='OBJECT')

t0 = time.time()
log = lambda *a: print('ISLAND', round(time.time() - t0), 's:', *a, flush=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src)
obj = next(o for o in bpy.data.objects if o.type == 'MESH')
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
mesh = obj.data
log('read', len(mesh.polygons), 'triangles')

# 1. the train
c = np.empty(len(mesh.polygons) * 3, dtype=np.float32)
mesh.polygons.foreach_get('center', c)
c = c.reshape(-1, 3)
angle = np.degrees(np.arctan2(c[:, 1], c[:, 0])) % 360
side = np.abs(np.hypot(c[:, 0], c[:, 1]) - track_radius(np.radians(angle)))
up = c[:, 2] - BED
kill = ((angle > TRAIN[0]) | (angle < TRAIN[1])) & (((side < 0.0215) & (up > 0.004)) | ((side < 0.029) & (up > 0.0105)))
delete_faces(obj, kill)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_mode(type='VERT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.fill_holes(sides=0)
bpy.ops.object.mode_set(mode='OBJECT')
log('cut the train:', int(kill.sum()), 'triangles')

# The mouth of the tunnel: the rock slopes down over the track here and would stand in the train. This hole stays open; the page puts a stone portal in it.
c = np.empty(len(mesh.polygons) * 3, dtype=np.float32)
mesh.polygons.foreach_get('center', c)
c = c.reshape(-1, 3)
angle = np.degrees(np.arctan2(c[:, 1], c[:, 0])) % 360
side = np.abs(np.hypot(c[:, 0], c[:, 1]) - track_radius(np.radians(angle)))
mouth = (angle > MOUTH[0]) & (angle < MOUTH[1]) & (side < 0.029) & (c[:, 2] > BED + 0.003) & (c[:, 2] < BED + 0.09)
delete_faces(obj, mouth)
log('opened the tunnel mouth:', int(mouth.sum()), 'triangles')

# The rails and sleepers of the model are pressed flat into the bed, all round the loop: the page draws sharper ones.
v = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
mesh.vertices.foreach_get('co', v)
v = v.reshape(-1, 3)
va = np.arctan2(v[:, 1], v[:, 0])
flat = (np.abs(np.hypot(v[:, 0], v[:, 1]) - track_radius(va)) < 0.0225) & (v[:, 2] > BED + 0.001) & (v[:, 2] < BED + 0.0125)
v[flat, 2] = BED + 0.001
mesh.vertices.foreach_set('co', v.ravel())
mesh.update()
log('pressed', int(flat.sum()), 'rail and sleeper corners flat')

# 2. scraps: small pieces that hang over the cut. The four floating rocks are small pieces too, but they are elsewhere.
piece, size = pieces(mesh)
v = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
mesh.vertices.foreach_get('co', v)
v = v.reshape(-1, 3)
va = np.degrees(np.arctan2(v[:, 1], v[:, 0])) % 360
over = ((va > TRAIN[0] - 3) | (va < TRAIN[1] + 3)) & (np.abs(np.hypot(v[:, 0], v[:, 1]) - track_radius(np.radians(va))) < 0.08) & (v[:, 2] > BED)
scrap = np.zeros(len(size), bool)
scrap[np.unique(piece[over])] = True
scrap &= size < size.max() // 2
loops = np.empty(len(mesh.loops), dtype=np.int64)
mesh.loops.foreach_get('vertex_index', loops)
starts = np.empty(len(mesh.polygons), dtype=np.int64)
mesh.polygons.foreach_get('loop_start', starts)
gone = scrap[piece[loops[starts]]]
if gone.any(): delete_faces(obj, gone)
log('pieces:', len(size), 'scraps removed:', int(scrap.sum()), 'with', int(gone.sum()), 'triangles')

# 3. fewer triangles, hard edges
mod = obj.modifiers.new('reduce', 'DECIMATE')
mod.ratio = TRIANGLES / len(mesh.polygons)
bpy.ops.object.modifier_apply(modifier=mod.name)
mesh = obj.data
if 'custom_normal' in mesh.attributes: mesh.attributes.remove(mesh.attributes['custom_normal'])
mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
mesh.set_sharp_from_angle(angle=math.radians(SHARP))
log('reduced to', len(mesh.polygons), 'triangles')

# 4. size, and out
v = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
mesh.vertices.foreach_get('co', v)
v = v.reshape(-1, 3)
v[:, 2] -= BED
mesh.vertices.foreach_set('co', (v * SCALE).ravel())
mesh.update()
obj.name = mesh.name = 'island'
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='NONE', export_yup=True, export_apply=True,
                          export_animations=False, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                          export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
log('wrote', out)
