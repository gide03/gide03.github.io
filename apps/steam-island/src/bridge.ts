// The wooden truss bridge over the pond (tools/build-bridge.py). The model is in the frame of the island, so it needs no placing.
// tools/cut-bridge.py takes the old one out of the island model.
import { Mesh, MeshStandardMaterial, type Group } from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { track } from './progress';

export async function loadBridge(): Promise<Group> {
  const draco = new DRACOLoader().setDecoderPath('draco/');
  const { scene } = await track('bridge', 350, arrived => new GLTFLoader().setDRACOLoader(draco).loadAsync('models/bridge.glb', arrived));
  draco.dispose();
  return scene;
}

export function addBridge(group: Group, bridge: Group) {
  bridge.name = 'bridge';
  bridge.traverse(o => {
    if (!(o instanceof Mesh)) return;
    o.castShadow = o.receiveShadow = true;
    // The grain is fine and mostly seen at a flat angle: without this it blurs.
    if (o.material instanceof MeshStandardMaterial) for (const t of [o.material.map, o.material.normalMap]) if (t) t.anisotropy = 16;
  });
  group.add(bridge);
}
