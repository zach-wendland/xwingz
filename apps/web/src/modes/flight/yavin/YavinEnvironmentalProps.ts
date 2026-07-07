/**
 * YavinEnvironmentalProps - Environmental prop spawning for Yavin 4
 *
 * Handles:
 * - Rock formations (outer ring, mid ring, inner ring)
 * - Defensive turrets on temple steps
 * - Generator props and barrels
 * - Communication dish on temple roof
 *
 * All props are procedurally generated (see @xwingz/render PropModels).
 */

import * as THREE from "three";
import { createProceduralProp, type PropModelType } from "@xwingz/render";
import { getTerrainHeight } from "./YavinTerrainBuilder";
import type { TerrainParams } from "../FlightScenarioTypes";

// Darkened stone tint matching the jungle aesthetic
const JUNGLE_STONE = 0x595447;

/**
 * Spawn environmental props (rocks, turrets, generators) around the temple
 */
export function spawnEnvironmentalProps(
  scene: THREE.Scene,
  seed: bigint,
  terrainParams: TerrainParams
): THREE.Object3D[] {
  const props: THREE.Object3D[] = [];
  const propSeed = Number(seed % 1000n);

  // OUTER RING - Obstacle field (z = -1200 to -1600)
  // Forces TIEs to break formation
  const outerRocks: RockPlacement[] = [
    { prop: "rock_large_a", x: -600, z: -1400, scale: 3.2, rotY: 0.4 },
    { prop: "rock_large_b", x: -350, z: -1550, scale: 2.8, rotY: 1.2 },
    { prop: "meteor", x: -700, z: -1200, scale: 2.5, rotY: 2.1 },
    { prop: "rock_large_a", x: 550, z: -1350, scale: 3.5, rotY: 4.8 },
    { prop: "rock_large_b", x: 400, z: -1500, scale: 2.6, rotY: 3.3 },
    { prop: "meteor", x: 700, z: -1250, scale: 2.8, rotY: 0.9 },
    { prop: "rock_large_a", x: 0, z: -1600, scale: 3.0, rotY: 1.5 },
    { prop: "rock_large_b", x: -200, z: -1350, scale: 2.4, rotY: 5.5 }
  ];

  // MID RING - Engagement zone (z = -400 to -800)
  // Provides cover for dogfighting
  const midRocks: RockPlacement[] = [
    { prop: "rock_large_a", x: -500, z: -600, scale: 2.2, rotY: 1.8 },
    { prop: "rock_large_a", x: 520, z: -550, scale: 2.4, rotY: 5.2 },
    { prop: "rock_crystals", x: -380, z: -700, scale: 1.8, rotY: 0.7 },
    { prop: "rock", x: 450, z: -750, scale: 2.0, rotY: 2.3 },
    { prop: "rock_crystals", x: 380, z: -680, scale: 1.6, rotY: 4.1 }
  ];

  // INNER RING - Temple flanks (z = 100 to 300)
  // Frames the temple
  const innerRocks: RockPlacement[] = [
    { prop: "rock", x: -200, z: 120, scale: 1.5, rotY: 2.9 },
    { prop: "rock", x: 190, z: 100, scale: 1.4, rotY: 4.1 },
    { prop: "rock", x: -240, z: -80, scale: 1.2, rotY: 1.1 },
    { prop: "rock", x: 230, z: -60, scale: 1.3, rotY: 3.7 }
  ];

  // Spawn all rocks
  const rocks = [...outerRocks, ...midRocks, ...innerRocks];
  for (let i = 0; i < rocks.length; i++) {
    const rock = rocks[i];
    const mesh = createProceduralProp({
      type: rock.prop,
      seed: propSeed + i,
      color: JUNGLE_STONE
    });
    const y = getTerrainHeight(rock.x, rock.z, terrainParams) + rock.scale * 4;
    mesh.position.set(rock.x, y, rock.z);
    mesh.rotation.y = rock.rotY;
    mesh.scale.setScalar(rock.scale);
    scene.add(mesh);
    props.push(mesh);
  }

  // DEFENSIVE TURRETS - On temple steps
  const turretPositions = [
    { prop: "turret_double" as PropModelType, x: -110, y: 49 + 15, z: 105, scale: 1.3 },
    { prop: "turret_double" as PropModelType, x: 110, y: 49 + 15, z: 105, scale: 1.3 },
    { prop: "turret_single" as PropModelType, x: -70, y: 1.5, z: 340, scale: 1.0 },
    { prop: "turret_single" as PropModelType, x: 70, y: 1.5, z: 340, scale: 1.0 }
  ];

  for (const turret of turretPositions) {
    const mesh = createProceduralProp({ type: turret.prop });
    const baseY = getTerrainHeight(turret.x, turret.z, terrainParams);
    mesh.position.set(turret.x, baseY + turret.y, turret.z);
    mesh.scale.setScalar(turret.scale);
    mesh.rotation.y = Math.PI; // Face outward
    scene.add(mesh);
    props.push(mesh);
  }

  // GENERATOR PROPS - Power infrastructure
  const generatorPositions = [
    { prop: "generator" as PropModelType, x: -50, z: 200, scale: 0.8 },
    { prop: "generator" as PropModelType, x: 50, z: 200, scale: 0.8 },
    { prop: "barrels" as PropModelType, x: -30, z: 180, scale: 0.6 },
    { prop: "barrels" as PropModelType, x: 35, z: 185, scale: 0.6 }
  ];

  for (let i = 0; i < generatorPositions.length; i++) {
    const gen = generatorPositions[i];
    const mesh = createProceduralProp({ type: gen.prop, seed: propSeed + i });
    const y = getTerrainHeight(gen.x, gen.z, terrainParams) + 1.5;
    mesh.position.set(gen.x, y, gen.z);
    mesh.scale.setScalar(gen.scale);
    scene.add(mesh);
    props.push(mesh);
  }

  // COMM DISH - On temple roof
  const dish = createProceduralProp({ type: "satellite_dish" });
  const templeTopY = getTerrainHeight(0, 0, terrainParams) + 34 + 30 + 28 + 12;
  dish.position.set(40, templeTopY + 15, -30);
  dish.scale.setScalar(0.8);
  dish.rotation.x = -0.26; // Tilt toward sky
  scene.add(dish);
  props.push(dish);

  return props;
}

interface RockPlacement {
  prop: PropModelType;
  x: number;
  z: number;
  scale: number;
  rotY: number;
}
