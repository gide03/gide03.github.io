// Helpers for meshes: a matt material for things built from simple shapes, and `paint`, which makes one mesh of many.
import { BufferAttribute, BufferGeometry, Matrix3, MeshStandardMaterial, Vector3, type Material, type Matrix4, type Mesh, type MeshStandardMaterialParameters } from 'three';

/** A matt material with flat faces. */
export function flat(colour: number, more: MeshStandardMaterialParameters = {}) {
  return new MeshStandardMaterial({ color: colour, roughness: 1, flatShading: true, ...more });
}

/** A material without pictures or light of its own. Its colour, roughness and metalness can go into the corners of a mesh. */
export const plain = (m: Material | Material[]): m is MeshStandardMaterial => m instanceof MeshStandardMaterial && !m.transparent && !m.map && !m.normalMap && !m.roughnessMap
  && !m.metalnessMap && !m.aoMap && !m.emissiveMap && m.emissive.getHex() === 0;

let corner: MeshStandardMaterial | undefined;
/** Takes its colour, roughness and metalness from the corners (see `paint`), so meshes of different plain materials can be one mesh and look as before. */
export function cornerMaterial() {
  if (corner) return corner;
  corner = new MeshStandardMaterial({ vertexColors: true });
  corner.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 surface;\nvarying vec2 vSurface;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface;');
    shader.fragmentShader = 'varying vec2 vSurface;\n' + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;');
  };
  corner.customProgramCacheKey = () => 'corners';
  return corner;
}

/** A mesh, and the matrix that takes its shape to the frame of the new mesh. */
export interface Piece { mesh: Mesh; matrix: Matrix4 }

/**
 * One shape from many. Each corner carries the colour, the roughness and the metalness of the material it had, for `cornerMaterial`.
 * `kept`: the new mesh keeps the material that all pieces share, so a corner carries only the colour that the model painted on it.
 * Normals and colours are stored in one byte for each number: the shapes are many.
 */
export function paint(pieces: Piece[], kept = false) {
  let corners = 0, indices = 0;
  for (const { mesh } of pieces) {
    const n = mesh.geometry.getAttribute('position').count;
    corners += n; indices += mesh.geometry.index ? mesh.geometry.index.count : n;
  }
  const position = new Float32Array(corners * 3), normal = new Int8Array(corners * 3), colour = new Uint8Array(corners * 3), surface = new Uint8Array(corners * 2), index = new Uint32Array(indices);
  const P = new Vector3(), turn = new Matrix3();
  let a = 0, b = 0;
  for (const { mesh, matrix } of pieces) {
    const at = mesh.geometry.getAttribute('position'), up = mesh.geometry.getAttribute('normal'), order = mesh.geometry.index, m = mesh.material as MeshStandardMaterial;
    const tone = [kept ? 1 : m.color.r, kept ? 1 : m.color.g, kept ? 1 : m.color.b, m.roughness, m.metalness].map(v => Math.min(1, v) * 255);
    const tint = m.vertexColors ? mesh.geometry.getAttribute('color') : undefined;
    turn.getNormalMatrix(matrix);
    for (let k = 0; k < at.count; k++) {
      P.fromBufferAttribute(at, k).applyMatrix4(matrix).toArray(position, (a + k) * 3);
      if (up) { P.fromBufferAttribute(up, k).applyMatrix3(turn).normalize(); normal.set([P.x * 127, P.y * 127, P.z * 127], (a + k) * 3); }
      colour.set(tint ? [tone[0] * tint.getX(k), tone[1] * tint.getY(k), tone[2] * tint.getZ(k)] : [tone[0], tone[1], tone[2]], (a + k) * 3);
      surface.set([tone[3], tone[4]], (a + k) * 2);
    }
    const count = order ? order.count : at.count;
    for (let k = 0; k < count; k++) index[b + k] = a + (order ? order.getX(k) : k);
    a += at.count; b += count;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3, true));
  g.setAttribute('color', new BufferAttribute(colour, 3, true));
  g.setAttribute('surface', new BufferAttribute(surface, 2, true));
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}
