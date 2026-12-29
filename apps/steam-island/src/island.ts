// The island (tools/build-island.py) and its big tree (tools/cut-tree.py): two models that share a colour map and a normal map.
import { DoubleSide, Mesh, MeshStandardMaterial, Raycaster, SRGBColorSpace, TextureLoader, Vector2, Vector3, type BufferGeometry, type Group, type Texture } from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { track } from './progress';

// Places on the island, as angles of the model (degrees, counter-clockwise from +x, seen from above).
export const TUNNEL = { from: 123.5, to: 151 };   // the track is under rock between these; the rock is hollow only from 137 on
export const RADIUS = 20;                         // the island reaches this far from its centre
export const TOP = 20.5;                          // and this far above and below the track bed
export const BOTTOM = -17.5;
const TREE = new Vector3(0.1, 0, 0.7);            // where the tree stands: the middle of its trunk

/** A phone gets the colour maps at half the size: a large one takes 85 MB of its graphics memory. */
export const smallScreen = () => window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700;

export interface IslandAssets { model: Group; tree: Group; colour: Texture; normal: Texture }

export async function loadIsland(): Promise<IslandAssets> {
  const draco = new DRACOLoader().setDecoderPath('draco/'), gltf = new GLTFLoader().setDRACOLoader(draco), pictures = new TextureLoader();
  const [colour, normal, file, tree] = await Promise.all([
    smallScreen() ? track('island-color', 560, () => pictures.loadAsync('models/island-color-2k.webp')) : track('island-color', 1310, () => pictures.loadAsync('models/island-color.webp')),
    track('island-normal', 100, () => pictures.loadAsync('models/island-normal.webp')),
    track('island', 1110, arrived => gltf.loadAsync('models/island.glb', arrived)), track('tree', 260, arrived => gltf.loadAsync('models/tree.glb', arrived))
  ]);
  draco.dispose();
  for (const t of [colour, normal]) { t.flipY = false; t.anisotropy = smallScreen() ? 4 : 16; }   // glTF texture coordinates start at the top
  colour.colorSpace = SRGBColorSpace;
  return { model: file.scene, tree: tree.scene, colour, normal };
}

function onlyMesh(model: Group, file: string) {
  let found: Mesh | undefined;
  model.traverse(o => { if (o instanceof Mesh) found = o; });
  if (!found) throw new Error(`${file} has no mesh`);
  return found;
}

export class Island {
  readonly mesh: Mesh;
  readonly tree: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly ray = new Raycaster();

  constructor(assets: IslandAssets) {
    this.mesh = onlyMesh(assets.model, 'island.glb');
    this.tree = onlyMesh(assets.tree, 'tree.glb') as Mesh<BufferGeometry, MeshStandardMaterial>;
    this.tree.position.copy(TREE);
    // The model has no tangents, so the green channel of the normal map is turned, as GLTFLoader does.
    const material = new MeshStandardMaterial({ map: assets.colour, normalMap: assets.normal, normalScale: new Vector2(1, -1), roughness: 0.9, metalness: 0 });
    this.mesh.material = material;
    this.tree.material = material.clone();
    this.tree.material.side = DoubleSide;             // the bark has folds at the foot of the trunk where one looks at its back
    for (const m of [this.mesh, this.tree]) {
      m.castShadow = m.receiveShadow = true;
    }
    this.mesh.updateMatrixWorld(true);
  }

  /** Height of the highest surface of the island at (x, z) below `from`; the tree does not count. Slow (it tries every triangle): for setting things up, not for every frame. */
  height(x: number, z: number, from = TOP + 1) {
    this.ray.set(new Vector3(x, from, z), new Vector3(0, -1, 0));
    const hit = this.ray.intersectObject(this.mesh, false)[0];
    return hit ? hit.point.y : 0;
  }
}
