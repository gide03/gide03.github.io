// Small helpers for things built from simple shapes.
import { MeshStandardMaterial, type MeshStandardMaterialParameters } from 'three';

/** A matt material with flat faces. */
export function flat(colour: number, more: MeshStandardMaterialParameters = {}) {
  return new MeshStandardMaterial({ color: colour, roughness: 1, flatShading: true, ...more });
}
