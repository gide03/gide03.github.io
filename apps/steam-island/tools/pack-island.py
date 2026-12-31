"""Makes the island that the page loads from the island as it was drawn (railway_island.glb, in metres, 0.4 m wide).

    python tools/pack-island.py <railway_island.glb> <island-slim.glb>
    npx @gltf-transform/cli@4 draco <island-slim.glb> public/models/island.glb

The page drives the train itself (src/track.ts, src/train.ts) and flies its own birds (src/birds.ts), so this script
- writes the centre line of the track into the file: the way of the locomotive in the animation `train_lap`, as `extras.track` of the node `train`
  ([x, z, x, z, ...] in metres, in the direction of travel, beginning where the locomotive is at second 0), and the seconds of one lap as `extras.lap`.
  A station names its stop in seconds of that lap (`extras.train_lap_stop`);
- takes out the animations `train_lap` and `birds_fly` and the six birds, and all data that only they used.
Everything else stays as it is. It needs only the Python standard library.
"""
import json, struct, sys

DROP_CLIPS = ('train_lap', 'birds_fly')
DROP_NODES = ('birds',)


def read(path):
    data = open(path, 'rb').read()
    magic, version, _ = struct.unpack('<4sII', data[:12])
    if magic != b'glTF' or version != 2: raise SystemExit(f'{path} is not a GLB of version 2')
    n = struct.unpack('<I', data[12:16])[0]
    return json.loads(data[20:20 + n]), data[20 + n + 8:]


def floats(doc, blob, index):
    """An accessor of 32-bit floats as a list of tuples."""
    a = doc['accessors'][index]; view = doc['bufferViews'][a['bufferView']]
    width = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
    if a['componentType'] != 5126 or view.get('byteStride', width * 4) != width * 4: raise SystemExit('the animation is not stored as plain floats')
    start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
    flat = struct.unpack_from(f'<{a["count"] * width}f', blob, start)
    return [flat[i:i + width] for i in range(0, len(flat), width)]


def main(source, target):
    doc, blob = read(source)
    nodes = doc['nodes']
    name = lambda i: nodes[i].get('name')

    # The way of the locomotive.
    lap = next(a for a in doc['animations'] if a['name'] == 'train_lap')
    channel = next(c for c in lap['channels'] if name(c['target']['node']) == 'locomotive' and c['target']['path'] == 'translation')
    sampler = lap['samplers'][channel['sampler']]
    times, way = floats(doc, blob, sampler['input']), floats(doc, blob, sampler['output'])
    if max(abs(a - b) for a, b in zip(way[0], way[-1])) > 1e-5: raise SystemExit('the lap does not end where it begins')
    steps = [((b[0] - a[0]) ** 2 + (b[2] - a[2]) ** 2) ** 0.5 / (u[0] - t[0]) for a, b, t, u in zip(way, way[1:], times, times[1:])]
    if max(steps) > 1.05 * min(steps): raise SystemExit('the locomotive does not keep one speed, so a stop in seconds is not a place on the track')
    train = next(n for n in nodes if n.get('name') == 'train')
    train.setdefault('extras', {}).update(track=[round(v, 5) for p in way[:-1] for v in (p[0], p[2])], lap=round(times[-1][0] - times[0][0], 3))

    # What goes: the nodes with all below them, and the animations.
    gone = set()
    def drop(i):
        gone.add(i)
        for c in nodes[i].get('children', []): drop(c)
    for i in range(len(nodes)):
        if name(i) in DROP_NODES: drop(i)
    doc['animations'] = [a for a in doc['animations'] if a['name'] not in DROP_CLIPS]
    for a in doc['animations']:
        if any(c['target']['node'] in gone for c in a['channels']): raise SystemExit(f'{a["name"]} moves a node that is taken out')

    # New numbers for what stays: nodes, meshes, materials, accessors, buffer views.
    node_at = {old: new for new, old in enumerate(i for i in range(len(nodes)) if i not in gone)}
    kept = [nodes[old] for old in node_at]
    for n in kept:
        if 'children' in n:
            n['children'] = [node_at[c] for c in n['children'] if c in node_at]
            if not n['children']: del n['children']
    for s in doc['scenes']: s['nodes'] = [node_at[i] for i in s['nodes'] if i in node_at]
    for a in doc['animations']:
        for c in a['channels']: c['target']['node'] = node_at[c['target']['node']]
    doc['nodes'] = kept

    def renumber(key, users):
        """Keeps the entries of doc[key] that `users` name, in their old order. `users` are (holder, field) pairs."""
        used = sorted({holder[field] for holder, field in users})
        at = {old: new for new, old in enumerate(used)}
        for holder, field in users: holder[field] = at[holder[field]]
        doc[key] = [doc[key][old] for old in used]

    renumber('meshes', [(n, 'mesh') for n in kept if 'mesh' in n])
    primitives = [p for m in doc['meshes'] for p in m['primitives']]
    renumber('materials', [(p, 'material') for p in primitives if 'material' in p])
    uses = [(p, 'indices') for p in primitives if 'indices' in p] + [(p['attributes'], k) for p in primitives for k in p['attributes']]
    uses += [(s, k) for a in doc['animations'] for s in a['samplers'] for k in ('input', 'output')]
    uses += [(e['attributes'], k) for n in kept for e in [n.get('extensions', {}).get('EXT_mesh_gpu_instancing')] if e for k in e['attributes']]
    if any('targets' in p for p in primitives) or doc.get('skins') or doc.get('textures'): raise SystemExit('morph targets, skins and textures are not handled')
    renumber('accessors', uses)
    renumber('bufferViews', [(a, 'bufferView') for a in doc['accessors'] if 'bufferView' in a])

    out = bytearray()
    for view in doc['bufferViews']:
        if view.get('buffer', 0) != 0: raise SystemExit('more than one buffer')
        start = view.get('byteOffset', 0)
        out += b'\0' * (-len(out) % 4)
        view['byteOffset'] = len(out)
        out += blob[start:start + view['byteLength']]
    out += b'\0' * (-len(out) % 4)
    doc['buffers'] = [{'byteLength': len(out)}]
    if not doc['animations']: del doc['animations']

    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(target, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(out)))
        f.write(struct.pack('<I4s', len(text), b'JSON') + text)
        f.write(struct.pack('<I4s', len(out), b'BIN\0') + out)
    print(f'{len(gone)} nodes and {len(DROP_CLIPS)} animations taken out; the track has {len(way) - 1} points; {28 + len(text) + len(out)} bytes')


if __name__ == '__main__':
    if len(sys.argv) != 3: raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2])
