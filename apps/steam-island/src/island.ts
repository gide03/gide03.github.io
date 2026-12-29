// The island: one model (tools/build-island.py) with a colour map and a normal map.
import { Mesh, MeshStandardMaterial, Raycaster, SRGBColorSpace, TextureLoader, Vector2, Vector3, type Group, type Texture } from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Places on the island, as angles of the model (degrees, counter-clockwise from +x, seen from above).
export const TUNNEL = { from: 123.5, to: 151 };   // the track is under rock between these; the rock is hollow only from 137 on
export const RADIUS = 20;                         // the island reaches this far from its centre
export const TOP = 20.5;                          // and this far above and below the track bed
export const BOTTOM = -17.5;

/** A phone gets the colour maps at half the size: a large one takes 85 MB of its graphics memory. */
export const smallScreen = () => window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700;

export interface IslandAssets { model: Group; colour: Texture; normal: Texture }

export async function loadIsland(): Promise<IslandAssets> {
  const draco = new DRACOLoader().setDecoderPath('draco/'), gltf = new GLTFLoader().setDRACOLoader(draco), pictures = new TextureLoader();
  const [colour, normal, file] = await Promise.all([
    pictures.loadAsync(smallScreen() ? 'models/island-color-2k.webp' : 'models/island-color.webp'), pictures.loadAsync('models/island-normal.webp'),
    gltf.loadAsync('models/island.glb')
  ]);
  draco.dispose();
  for (const t of [colour, normal]) { t.flipY = false; t.anisotropy = 16; }   // glTF texture coordinates start at the top
  colour.colorSpace = SRGBColorSpace;
  return { model: file.scene, colour, normal };
}

export class Island {
  readonly mesh: Mesh;
  private readonly ray = new Raycaster();

  constructor(assets: IslandAssets) {
    let found: Mesh | undefined;
    assets.model.traverse(o => { if (o instanceof Mesh) found = o; });
    if (!found) throw new Error('island.glb has no mesh');
    this.mesh = found;
    // The model has no tangents, so the green channel of the normal map is turned, as GLTFLoader does.
    this.mesh.material = new MeshStandardMaterial({ map: assets.colour, normalMap: assets.normal, normalScale: new Vector2(1, -1), roughness: 0.9, metalness: 0 });
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.updateMatrixWorld(true);
  }

  /** Height of the highest surface at (x, z) below `from`. Slow (it tries every triangle): for setting things up, not for every frame. */
  height(x: number, z: number, from = TOP + 1) {
    this.ray.set(new Vector3(x, from, z), new Vector3(0, -1, 0));
    const hit = this.ray.intersectObject(this.mesh, false)[0];
    return hit ? hit.point.y : 0;
  }
}
