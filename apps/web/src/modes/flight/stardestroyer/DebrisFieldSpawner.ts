/**
 * DebrisFieldSpawner - Debris field generation for Star Destroyer mission
 *
 * Handles:
 * - Backdrop asteroids (behind Star Destroyer)
 * - Flanking debris (defines combat arena)
 * - Close debris (near destroyer)
 *
 * All debris is procedurally generated (see @xwingz/render PropModels).
 */

import * as THREE from "three";
import { createRng, deriveSeed } from "@xwingz/procgen";
import { createProceduralProp, type PropModelType } from "@xwingz/render";
import { disposeObject } from "../../../rendering/MeshManager";

// Cold, shadowed debris tint
const DEBRIS_GRAY = 0x3a3a3a;

interface DebrisPlacement {
  prop: PropModelType;
  x: number;
  y: number;
  z: number;
  scale: number;
}

/**
 * Spawn the debris field around the Star Destroyer
 */
export function spawnDebrisField(scene: THREE.Scene, seed: bigint): THREE.Object3D[] {
  const rng = createRng(deriveSeed(seed, "sd_debris"));
  const debris: THREE.Object3D[] = [];
  const propSeed = Number(seed % 1000n);

  // DISTANT BACKDROP (z = -2000 to -4000, behind the Star Destroyer)
  // Silhouettes the destroyer, establishes scale
  const backdropDebris: DebrisPlacement[] = [
    { prop: "meteor_detailed", x: -1800, y: 400, z: -2800, scale: 12 },
    { prop: "meteor_detailed", x: 2200, y: -300, z: -3200, scale: 10 },
    { prop: "rock_large_a", x: 800, y: 600, z: -2500, scale: 14 },
    { prop: "rock_large_b", x: -1200, y: -500, z: -3500, scale: 11 },
    { prop: "meteor_detailed", x: 0, y: 800, z: -4000, scale: 15 },
    { prop: "rock_large_a", x: -2500, y: 200, z: -3000, scale: 13 },
    { prop: "meteor_detailed", x: 1500, y: -600, z: -2600, scale: 9 },
    { prop: "rock_large_b", x: -800, y: 700, z: -3800, scale: 12 }
  ];

  // FLANKING DEBRIS (combat periphery on either side)
  // Defines combat arena boundaries
  const leftFlankDebris: DebrisPlacement[] = [
    { prop: "meteor", x: -2000, y: 100, z: 1500, scale: 5 },
    { prop: "meteor_half", x: -1800, y: -200, z: 800, scale: 4 },
    { prop: "rock", x: -2200, y: 300, z: 2200, scale: 3.5 },
    { prop: "meteor", x: -1600, y: -100, z: -500, scale: 4.5 },
    { prop: "rock", x: -2400, y: 200, z: 500, scale: 3 }
  ];

  const rightFlankDebris: DebrisPlacement[] = [
    { prop: "meteor", x: 1900, y: -150, z: 1200, scale: 5 },
    { prop: "meteor_half", x: 2100, y: 250, z: 2500, scale: 4 },
    { prop: "rock", x: 1700, y: 0, z: 600, scale: 3.5 },
    { prop: "meteor", x: 2300, y: -50, z: -200, scale: 4 },
    { prop: "rock", x: 1500, y: 350, z: 3000, scale: 3 }
  ];

  // CLOSE DEBRIS (near Star Destroyer - recent battle damage)
  const closeDebris: DebrisPlacement[] = [
    { prop: "meteor_half", x: 300, y: 80, z: -400, scale: 2 },
    { prop: "meteor_half", x: -250, y: -60, z: -200, scale: 1.5 },
    { prop: "rock", x: 150, y: 120, z: -600, scale: 1.8 },
    { prop: "meteor_half", x: -400, y: 40, z: -100, scale: 1.2 }
  ];

  const allDebris = [...backdropDebris, ...leftFlankDebris, ...rightFlankDebris, ...closeDebris];

  // Spawn all debris
  for (let i = 0; i < allDebris.length; i++) {
    const d = allDebris[i];
    const mesh = createProceduralProp({
      type: d.prop,
      seed: propSeed + i,
      color: DEBRIS_GRAY
    });
    mesh.position.set(d.x, d.y, d.z);
    mesh.scale.setScalar(d.scale);
    // Random rotation for variety
    mesh.rotation.set(
      rng.range(0, Math.PI * 2),
      rng.range(0, Math.PI * 2),
      rng.range(0, Math.PI * 2)
    );
    scene.add(mesh);
    debris.push(mesh);
  }

  return debris;
}

/**
 * Clear all debris from the scene
 */
export function clearDebrisField(scene: THREE.Scene, debris: THREE.Object3D[]): void {
  for (const d of debris) {
    scene.remove(d);
    disposeObject(d);
  }
}
