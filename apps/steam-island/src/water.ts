// The water of the pond under the wooden bridge: one sheet of flat triangles that move a little. The banks of the island model cut its edge,
// so the sheet only has to be larger than the pond. Its colour follows the depth: deep in the middle, light in the shallows, foam at the banks.
import { BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial, Raycaster, Vector3, type Group } from 'three';
import type { Island } from './island';
import { rng } from './noise';

const LEVEL = -0.86;                                   // the bottom of the pond is at -1.42, the lowest bank at about -0.5
const AREA = { x0: -4, x1: 11.6, z0: -14.4, z1: 1 };   // the pond, with a margin
const CELL = 0.62;
const WAVE = 0.045;
const DEEP = new Color(0x1f7f9c), SHALLOW = new Color(0x62c4c3), FOAM = new Color(0xeafaf4);

/** The height of the ground near the pond. Only the triangles there are tried, which is much faster than Island.height. */
function groundOf(island: Island) {
  const from = island.mesh.geometry, position = from.getAttribute('position'), index = from.getIndex(), near: number[] = [], P = new Vector3();
  const count = index ? index.count : position.count, inside = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    P.fromBufferAttribute(position, i).applyMatrix4(island.mesh.matrixWorld);
    if (P.x > AREA.x0 - 1 && P.x < AREA.x1 + 1 && P.z > AREA.z0 - 1 && P.z < AREA.z1 + 1 && P.y > -3) inside[i] = 1;
  }
  for (let i = 0; i < count; i += 3) {
    const t = [i, i + 1, i + 2].map(k => index ? index.getX(k) : k);
    if (t.some(k => inside[k])) near.push(...t);
  }
  const part = new BufferGeometry();
  part.setAttribute('position', position);
  part.setIndex(near);
  const mesh = new Mesh(part, island.mesh.material), ray = new Raycaster(), down = new Vector3(0, -1, 0);
  mesh.matrixWorld.copy(island.mesh.matrixWorld);
  return (x: number, z: number) => {
    ray.set(P.set(x, 3, z), down);
    return ray.intersectObject(mesh, false)[0]?.point.y ?? 0;
  };
}

export function buildWater(group: Group, island: Island) {
  const ground = groundOf(island), random = rng(5), nx = Math.round((AREA.x1 - AREA.x0) / CELL), nz = Math.round((AREA.z1 - AREA.z0) / CELL);
  const spots: [number, number][] = [], depth: number[] = [], points: number[] = [], colours: number[] = [], c = new Color();
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    // Uneven places, so the triangles do not form rows.
    const x = AREA.x0 + (i + (random() - 0.5) * 0.65) * CELL, z = AREA.z0 + (j + (random() - 0.5) * 0.65) * CELL;
    spots.push([x, z]);
    depth.push(LEVEL - ground(x, z));
  }
  // Each triangle has corners and a colour of its own.
  const add = (...t: number[]) => {
    if (t.every(k => depth[k] < -0.05)) return;           // under the ground
    const d = t.reduce((sum, k) => sum + Math.min(0.56, depth[k]), 0) / 3;
    if (d < 0.08) c.copy(FOAM);
    else c.lerpColors(SHALLOW, DEEP, Math.min(1, (d - 0.08) / 0.44));
    c.offsetHSL(0, 0, (random() - 0.5) * 0.07);
    for (const k of t) { points.push(spots[k][0], LEVEL, spots[k][1]); colours.push(c.r, c.g, c.b); }
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1, e = d + 1;
    if (random() < 0.5) { add(a, d, b); add(b, d, e); } else { add(a, d, e); add(a, e, b); }
  }
  const sheet = new BufferGeometry(), place = new BufferAttribute(new Float32Array(points), 3);
  sheet.setAttribute('position', place);
  sheet.setAttribute('color', new BufferAttribute(new Float32Array(colours), 3));
  const water = new Mesh(sheet, new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.22, metalness: 0.05, transparent: true, opacity: 0.86 }));
  water.name = 'water';
  water.receiveShadow = true;
  group.add(water);

  return {
    update(time: number) {
      for (let i = 0; i < place.count; i++) {
        const x = points[i * 3], z = points[i * 3 + 2];
        place.setY(i, LEVEL + WAVE * (Math.sin(x * 1.3 + time * 1.1) + Math.sin(z * 1.7 - time * 0.9 + x * 0.6)));
      }
      place.needsUpdate = true;
    }
  };
}
