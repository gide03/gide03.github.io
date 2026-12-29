# Splits the steam train model (one FBX mesh with four vehicles side by side) into one GLB per vehicle.
# Each vehicle is centred on the track, stands on y=0 and faces +Z in glTF, at 10 times the source size.
# Wheels, and the rods between the driving wheels, become objects of their own (wheel_N, rod_N) with the origin at their centre,
# so that the page can turn them.
# The source shades every edge round, which makes the bodies look soft. Here an edge sharper than SHARP degrees becomes a hard edge.
# The GLB files carry no pictures: the four vehicles share one colour map and one normal map (see textures.py).
# Run: blender -b --factory-startup -P split-train.py -- <train.fbx> <out dir>
import bpy, bmesh, sys, os, math
from mathutils import Matrix, Vector

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
SCALE = 10.0
SHARP, SHARP_WHEEL = 38, 55   # a wheel is an 8-sided disc: its rim stays round, its faces stay flat

def vehicle_of(c):   # by where the face is: the vehicles stand well apart in the source
    if c.y > 0.45: return 'locomotive'
    if c.y < -0.05: return 'coach'
    return 'boxcar' if c.x < -0.1 else 'tender'

FRONT = {'locomotive': math.pi / 2, 'coach': -math.pi / 2, 'boxcar': -math.pi / 2, 'tender': -math.pi / 2}   # turn about Z that brings the front to -Y

def moving_parts(bm, with_rods):
    """Wheels and rods: (kind, boxes) of each, a box being (lowest corner, highest corner). A part is a piece of mesh that touches no other piece."""
    welded = bm.copy()
    bmesh.ops.remove_doubles(welded, verts=welded.verts, dist=1e-4)
    seen, parts, small = set(), [], []
    for start in welded.verts:
        if start.index in seen: continue
        seen.add(start.index)
        stack, piece = [start], []
        while stack:
            a = stack.pop()
            piece.append(a.co)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b.index not in seen:
                    seen.add(b.index)
                    stack.append(b)
        lo = Vector([min(c[i] for c in piece) for i in range(3)])
        hi = Vector([max(c[i] for c in piece) for i in range(3)])
        wide, long, tall = hi - lo
        if wide < 0.14 and tall > 0.3 and abs(tall - long) < 0.07 and lo.z < 0.1: parts.append(('wheel', [(lo, hi)]))   # thin, round, on the rail
        elif with_rods and wide < 0.08 and long > 1.5 and tall < 0.2 and hi.z < 0.6: parts.append(('rod', [(lo, hi)]))
        elif max(wide, long, tall) < 0.25: small.append((lo, hi))
    for kind, boxes in parts:   # a small block on a rod goes with the rod
        if kind != 'rod': continue
        lo, hi = boxes[0]
        for slo, shi in small:
            c = (slo + shi) / 2
            if lo.x - 0.05 < c.x < hi.x + 0.05 and lo.y < c.y < hi.y and lo.z - 0.05 < c.z < hi.z + 0.05: boxes.append((slo, shi))
    welded.free()
    return parts

def crisp(mesh, degrees):
    """Hard edges where two faces meet at more than `degrees`, round shading elsewhere."""
    if 'custom_normal' in mesh.attributes: mesh.attributes.remove(mesh.attributes['custom_normal'])
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    mesh.set_sharp_from_angle(angle=math.radians(degrees))
    mesh.update()

def inside(f, boxes):
    return any(all(lo[i] - 1e-3 <= v.co[i] <= hi[i] + 1e-3 for v in f.verts for i in range(3)) for lo, hi in boxes)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src)
base = next(o for o in bpy.data.objects if o.type == 'MESH')
bpy.context.view_layer.objects.active = base
base.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
os.makedirs(out, exist_ok=True)

for name, turn in FRONT.items():
    o = base.copy()
    o.data = base.data.copy()
    o.name = o.data.name = name
    bpy.context.scene.collection.objects.link(o)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if vehicle_of(f.calc_center_median()) != name], context='FACES')
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(turn, 3, 'Z'))
    lo = Vector([min(v.co[i] for v in bm.verts) for i in range(3)])
    hi = Vector([max(v.co[i] for v in bm.verts) for i in range(3)])
    off = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    for v in bm.verts: v.co = (v.co - off) * SCALE
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)   # the source is cut along its texture seams; joined, the shading runs across them
    if name == 'locomotive':   # in the source the chimney cap floats above the chimney: put it down
        for v in bm.verts:
            if v.co.z > 2.65: v.co.z -= 0.14
    size = (hi - lo) * SCALE
    size.z = max(v.co.z for v in bm.verts)
    low = [abs(v.co.x) for v in bm.verts if v.co.z < 0.05]                 # where the wheels touch the rail
    top = [v.co for v in bm.verts if v.co.z > size.z - 0.1]
    print('VEHICLE %s: %d triangles, width %.2f length %.2f height %.2f, wheels touch at |x| %.2f to %.2f, top at x %.2f forward %.2f'
          % (name, len(bm.faces), size.x, size.y, size.z, min(low), max(low), sum(c.x for c in top) / len(top), -sum(c.y for c in top) / len(top)))
    parts = moving_parts(bm, name == 'locomotive')
    made = []
    for k, (kind, boxes) in enumerate(parts):
        piece = bm.copy()
        bmesh.ops.delete(piece, geom=[f for f in piece.faces if not inside(f, boxes)], context='FACES')
        centre = (boxes[0][0] + boxes[0][1]) / 2
        for v in piece.verts: v.co -= centre
        mesh = bpy.data.meshes.new('%s_%s_%d' % (name, kind, k))
        piece.to_mesh(mesh)
        piece.free()
        crisp(mesh, SHARP_WHEEL if kind == 'wheel' else SHARP)
        for m in o.data.materials: mesh.materials.append(m)
        part = bpy.data.objects.new('%s_%d' % (kind, k), mesh)
        bpy.context.scene.collection.objects.link(part)
        part.parent = o
        part.location = centre
        made.append(part)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if any(inside(f, boxes) for _, boxes in parts)], context='FACES')
    print('  %d wheels, %d rods' % (sum(k == 'wheel' for k, _ in parts), sum(k == 'rod' for k, _ in parts)))
    bm.to_mesh(o.data)
    bm.free()
    crisp(o.data, SHARP)
    bpy.ops.object.select_all(action='DESELECT')
    for part in made: part.select_set(True)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, name + '.glb'), export_format='GLB', use_selection=True,
                              export_image_format='NONE', export_yup=True, export_apply=True, export_animations=False)
