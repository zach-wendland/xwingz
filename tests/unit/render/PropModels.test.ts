/**
 * Unit tests for PropModels.ts
 *
 * Tests the procedural environmental prop system including:
 * - Mesh generation for all prop types
 * - Seeded shape determinism and variation
 * - Color override isolation (no cross-instance material bleed)
 * - Shadow flags and geometry cache behavior
 *
 * @jest-environment jsdom
 */

import * as THREE from 'three';
import {
  createProceduralProp,
  clearPropModelCache,
  PropModelType,
} from '../../../packages/render/src/PropModels';

const ALL_PROP_TYPES: PropModelType[] = [
  'turret_single',
  'turret_double',
  'rock',
  'rock_large_a',
  'rock_large_b',
  'rock_crystals',
  'meteor',
  'meteor_detailed',
  'meteor_half',
  'generator',
  'satellite_dish',
  'barrels',
];

function countMeshes(group: THREE.Group): number {
  let count = 0;
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) count++;
  });
  return count;
}

function firstPositions(group: THREE.Group): Float32Array {
  let positions: Float32Array | null = null;
  group.traverse((child) => {
    if (!positions && child instanceof THREE.Mesh) {
      positions = new Float32Array(
        (child.geometry.getAttribute('position') as THREE.BufferAttribute).array
      );
    }
  });
  return positions!;
}

afterEach(() => {
  clearPropModelCache();
});

describe('PropModels', () => {
  describe('createProceduralProp', () => {
    it.each(ALL_PROP_TYPES)('should build a non-empty group for %s', (type) => {
      const prop = createProceduralProp({ type });
      expect(prop).toBeInstanceOf(THREE.Group);
      expect(countMeshes(prop)).toBeGreaterThan(0);
      expect(prop.userData.propType).toBe(type);
    });

    it('should produce identical geometry for the same seed', () => {
      const a = createProceduralProp({ type: 'rock', seed: 42 });
      const b = createProceduralProp({ type: 'rock', seed: 42 });
      expect(firstPositions(a)).toEqual(firstPositions(b));
    });

    it('should produce different rock shapes for different seeds', () => {
      const a = createProceduralProp({ type: 'rock', seed: 1 });
      const b = createProceduralProp({ type: 'rock', seed: 2 });
      expect(firstPositions(a)).not.toEqual(firstPositions(b));
    });

    it('should apply color overrides to base materials', () => {
      const prop = createProceduralProp({ type: 'meteor', color: 0x3a3a3a });
      let matched = false;
      prop.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          const mat = child.material as THREE.MeshStandardMaterial;
          if (mat.color.getHex() === 0x3a3a3a) matched = true;
        }
      });
      expect(matched).toBe(true);
    });

    it('should not bleed color overrides across instances (fresh materials)', () => {
      const tinted = createProceduralProp({ type: 'rock', seed: 5, color: 0xff0000 });
      const plain = createProceduralProp({ type: 'rock', seed: 5 });

      const tintedMat = (tinted.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
      const plainMat = (plain.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;

      expect(tintedMat).not.toBe(plainMat);
      expect(tintedMat.color.getHex()).toBe(0xff0000);
      expect(plainMat.color.getHex()).not.toBe(0xff0000);
    });

    it('should keep emissive accents when a color override is applied', () => {
      const prop = createProceduralProp({ type: 'rock_crystals', color: 0x111111 });
      let emissiveIntact = false;
      prop.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          const mat = child.material as THREE.MeshStandardMaterial;
          if (mat.userData.colorLocked === true && mat.color.getHex() === 0x66ffcc) {
            emissiveIntact = true;
          }
        }
      });
      expect(emissiveIntact).toBe(true);
    });

    it('should enable shadows by default and disable them on request', () => {
      const shadowed = createProceduralProp({ type: 'turret_single' });
      const unshadowed = createProceduralProp({ type: 'turret_single', enableShadows: false });

      const shadowedMesh = shadowed.children[0] as THREE.Mesh;
      const unshadowedMesh = unshadowed.children[0] as THREE.Mesh;
      expect(shadowedMesh.castShadow).toBe(true);
      expect(unshadowedMesh.castShadow).toBe(false);
    });

    it('should give turret_double more barrels than turret_single', () => {
      const single = createProceduralProp({ type: 'turret_single' });
      const double = createProceduralProp({ type: 'turret_double' });
      expect(countMeshes(double)).toBe(countMeshes(single) + 1);
    });
  });

  describe('geometry cache', () => {
    it('should reuse geometry across instances of the same (type, seed)', () => {
      const a = createProceduralProp({ type: 'meteor', seed: 7 });
      const b = createProceduralProp({ type: 'meteor', seed: 7 });
      expect((a.children[0] as THREE.Mesh).geometry).toBe((b.children[0] as THREE.Mesh).geometry);
    });

    it('should rebuild geometry after clearPropModelCache', () => {
      const a = createProceduralProp({ type: 'meteor', seed: 7 });
      clearPropModelCache();
      const b = createProceduralProp({ type: 'meteor', seed: 7 });
      expect((a.children[0] as THREE.Mesh).geometry).not.toBe(
        (b.children[0] as THREE.Mesh).geometry
      );
    });
  });
});
