// The island: one model with all that stands on it (public/models/island.glb, made by tools/pack-island.py). The model is in metres and 0.4 m wide.
// Here it is made SCALE times larger. What moves is taken out of it, each part as an object of its own (`take`); all the rest becomes one mesh (`join`).
import {
  InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3,
  type AnimationClip, type BufferGeometry, type Group, type Material, type Object3D
} from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { cornerMaterial, paint, plain, type Piece } from './parts';
import { track } from './progress';

export const SCALE = 100;          // page units for one metre of the model
export const RADIUS = 20;          // the island reaches this far from its centre
export const TOP = 12;             // and this far above and below the ground
export const BOTTOM = -13.5;

/** A phone draws fewer pixels and has fewer lamps, birds and fireflies. */
export const smallScreen = () => window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700;

export interface IslandFile { scene: Group; clips: AnimationClip[] }

export async function loadIsland(): Promise<IslandFile> {
  const draco = new DRACOLoader().setDecoderPath('draco/');
  const file = await track('island', 610, arrived => new GLTFLoader().setDRACOLoader(draco).loadAsync('models/island.glb', arrived));
  draco.dispose();
  return { scene: file.scene, clips: file.animations };
}

/** A mesh that is one part of a node with several materials, not a node of its own. Nodes keep their name from the file in `userData.name`: the loader can change `name`. */
const partOf = (o: Object3D): o is Mesh => o instanceof Mesh && o.userData.name === undefined;

export class Island {
  /** Materials that shine, by name: lamps, windows, screens. */
  readonly glow = new Map<string, MeshStandardMaterial>();
  /** Where the lamps are (the material `lamp_glow`); known after `join`. The stations add theirs. */
  readonly lamps: Vector3[] = [];
  readonly clips: AnimationClip[];
  private readonly root: Group;
  private readonly nodes = new Map<string, Object3D>();
  private readonly large = new Map<BufferGeometry, BufferGeometry>();
  private readonly cleared: ((x: number, z: number) => boolean)[] = [];

  constructor(file: IslandFile) {
    this.root = file.scene;
    this.clips = file.clips;
    this.root.scale.setScalar(SCALE);
    this.root.updateMatrixWorld(true);
    this.root.traverse(o => {
      const name: unknown = o.userData.name;
      if (typeof name === 'string' && !this.nodes.has(name)) this.nodes.set(name, o);
      if (o instanceof Mesh && o.material instanceof MeshStandardMaterial && o.material.emissive.getHex()) this.glow.set(o.material.name, o.material);
    });
  }

  /** The node with this name in the file. */
  node(name: string) {
    const found = this.nodes.get(name);
    if (!found) throw new Error(`The island has no ${name}`);
    return found;
  }

  /** Where a node is. Ask before the node, or what it is part of, is taken out. */
  at(name: string, out = new Vector3()) {
    return out.setFromMatrixPosition(this.node(name).matrixWorld);
  }

  /** The corners of a node's own meshes, or only of those with the material `material`. Ask before the node is taken out. */
  corners(name: string, material?: string) {
    const all: Vector3[] = [], node = this.node(name);
    for (const m of node instanceof Mesh ? [node] : node.children.filter(partOf)) {
      if (material && (m.material as Material).name !== material) continue;
      const at = m.geometry.getAttribute('position');
      for (let i = 0; i < at.count; i++) all.push(new Vector3().fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld));
    }
    return all;
  }

  /**
   * Takes a node with all below it out of the island, to move it. It comes back at its place, in page units and without a scale of its own.
   * Its parts of plain materials become one mesh for each node.
   */
  take(name: string) {
    const top = this.node(name), place = new Vector3(), turn = new Quaternion(), size = new Vector3();
    top.matrixWorld.decompose(place, turn, size);
    top.removeFromParent();
    const larger = new Matrix4().makeScale(SCALE, SCALE, SCALE);
    const grow = (o: Object3D) => {
      if (o !== top) o.position.multiplyScalar(SCALE);
      const own = o instanceof Mesh ? [o as Mesh] : o.children.filter(partOf), simple = own.filter(m => plain(m.material));
      if (own.some(m => m instanceof InstancedMesh)) throw new Error(`${name} has copies; only single things can be taken out`);
      for (const m of own) {
        m.castShadow = m.receiveShadow = true;
        if (simple.length > 1 && simple.includes(m)) { m.removeFromParent(); continue; }
        let g = this.large.get(m.geometry);
        if (!g) this.large.set(m.geometry, g = m.geometry.clone().scale(SCALE, SCALE, SCALE));
        m.geometry = g;
      }
      if (simple.length > 1) {
        const one = new Mesh(paint(simple.map(mesh => ({ mesh, matrix: larger }))), cornerMaterial());
        one.castShadow = one.receiveShadow = true;
        o.add(one);
      }
      for (const child of [...o.children]) if (child.userData.name !== undefined) grow(child);
    };
    grow(top);
    top.position.copy(place);
    top.quaternion.copy(turn);
    top.scale.setScalar(1);
    return top;
  }

  /** Puts a second one of a node into the island. `move` takes the first one, in the frame and the units of the page, to where the second stands. */
  copy(name: string, move: Matrix4) {
    const first = this.node(name), second = first.clone();
    this.root.add(second);
    new Matrix4().copy(this.root.matrixWorld).invert().multiply(move).multiply(first.matrixWorld).decompose(second.position, second.quaternion, second.scale);
    second.updateMatrixWorld(true);
    return second;
  }

  /** Takes a node with all below it out of the island for good. */
  drop(name: string) {
    this.node(name).removeFromParent();
  }

  /** The plants and stones that the model scatters do not grow where `inside` says so: something else stands there. */
  clear(inside: (x: number, z: number) => boolean) {
    this.cleared.push(inside);
  }

  /** Makes one mesh of all that was not taken out, and one for each material that shines, and puts them into `group`. */
  join(group: Group) {
    const simple: Piece[] = [], shining = new Map<Material, Piece[]>(), copy = new Matrix4();
    this.root.traverse(o => {
      if (!(o instanceof Mesh)) return;
      const m = o.material as Material;
      let list = simple;
      if (!plain(m)) { list = shining.get(m) ?? []; shining.set(m, list); }
      if (!(o instanceof InstancedMesh)) { list.push({ mesh: o, matrix: o.matrixWorld }); return; }
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, copy);
        const matrix = new Matrix4().multiplyMatrices(o.matrixWorld, copy), x = matrix.elements[12], z = matrix.elements[14];
        if (!this.cleared.some(inside => inside(x, z))) list.push({ mesh: o, matrix });
      }
    });
    const ground = new Mesh(paint(simple), cornerMaterial());
    ground.name = 'island';
    ground.castShadow = ground.receiveShadow = true;
    group.add(ground);
    for (const [material, pieces] of shining) {
      const mesh = new Mesh(paint(pieces, true), material);
      mesh.name = material.name;
      group.add(mesh);
      if (material.name !== 'lamp_glow') continue;
      for (const { mesh: lamp, matrix } of pieces) {
        lamp.geometry.computeBoundingBox();
        this.lamps.push(lamp.geometry.boundingBox!.getCenter(new Vector3()).applyMatrix4(matrix));
      }
    }
  }
}
