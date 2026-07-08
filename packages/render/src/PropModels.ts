/**
 * PropModels - Procedural environmental prop mesh system
 *
 * Companion to ShipModels: turrets, rocks/meteors, and base infrastructure
 * props are generated entirely in code (no runtime asset loading).
 *
 * Geometry is cached per (type, seed); materials are always built fresh so
 * callers can safely recolor one prop instance without affecting others.
 *
 * Usage:
 *   const rock = createProceduralProp({ type: "rock", seed: 3 });
 *   scene.add(rock);
 */

import * as THREE from "three";
import { SeededRNG } from "@xwingz/core";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export type PropModelType =
  | "turret_single"
  | "turret_double"
  | "rock"
  | "rock_large_a"
  | "rock_large_b"
  | "rock_crystals"
  | "meteor"
  | "meteor_detailed"
  | "meteor_half"
  | "generator"
  | "satellite_dish"
  | "barrels";

export interface PropModelConfig {
  type: PropModelType;
  /** Deterministic shape variation for rocks/meteors/barrels */
  seed?: number;
  /** Override the base (non-emissive) material color */
  color?: number;
  enableShadows?: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// Geometry cache (materials are never cached — see module doc)
// ─────────────────────────────────────────────────────────────────────────────

const geometryCache = new Map<string, THREE.BufferGeometry>();

function cachedGeometry(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let geo = geometryCache.get(key);
  if (!geo) {
    geo = make();
    geometryCache.set(key, geo);
  }
  return geo;
}

export function clearPropModelCache(): void {
  for (const geo of geometryCache.values()) geo.dispose();
  geometryCache.clear();
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

export function createProceduralProp(config: PropModelConfig): THREE.Group {
  const seed = config.seed ?? 0;
  let group: THREE.Group;

  switch (config.type) {
    case "turret_single":
      group = buildTurret(1);
      break;
    case "turret_double":
      group = buildTurret(2);
      break;
    case "rock":
      group = buildRock(seed, 1, 1, 1);
      break;
    case "rock_large_a":
      group = buildRock(seed, 1.4, 0.8, 1.1);
      break;
    case "rock_large_b":
      group = buildRock(seed, 1.0, 0.7, 1.5);
      break;
    case "rock_crystals":
      group = buildRockCrystals(seed);
      break;
    case "meteor":
      group = buildMeteor(seed, 1);
      break;
    case "meteor_detailed":
      group = buildMeteor(seed, 2);
      break;
    case "meteor_half":
      group = buildMeteorHalf(seed);
      break;
    case "generator":
      group = buildGenerator();
      break;
    case "satellite_dish":
      group = buildSatelliteDish();
      break;
    case "barrels":
      group = buildBarrels(seed);
      break;
  }

  if (config.color !== undefined) {
    const override = new THREE.Color(config.color);
    group.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material) {
        const mat = child.material as THREE.MeshStandardMaterial;
        if (mat.color && mat.userData.colorLocked !== true) {
          mat.color.copy(override);
        }
      }
    });
  }

  if (config.enableShadows !== false) {
    group.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  group.userData.propType = config.type;
  return group;
}

// ─────────────────────────────────────────────────────────────────────────────
// Materials
// ─────────────────────────────────────────────────────────────────────────────

function stoneMaterial(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.95,
    metalness: 0.05,
    flatShading: true
  });
}

/** Emissive/accent materials keep their color when config.color overrides the base */
function lockColor<T extends THREE.Material>(mat: T): T {
  mat.userData.colorLocked = true;
  return mat;
}

// ─────────────────────────────────────────────────────────────────────────────
// Seeded vertex displacement
//
// PolyhedronGeometry (icosahedron) is non-indexed: shared corners are
// duplicated per face. Displacement is therefore derived from the vertex
// *position* (hashed with the seed), so duplicated vertices move identically
// and faces never tear.
// ─────────────────────────────────────────────────────────────────────────────

const tmpVec = new THREE.Vector3();

// Irrational-ish constant keeping different seeds well-separated in the hash
const SEED_SPREAD = 43.1237;

function positionHash(x: number, y: number, z: number, seed: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed * SEED_SPREAD) * 43758.5453;
  return s - Math.floor(s);
}

function displaceRadially(geo: THREE.BufferGeometry, seed: number, amount: number): void {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    tmpVec.fromBufferAttribute(pos, i);
    const n = tmpVec.clone().normalize();
    const k = positionHash(n.x, n.y, n.z, seed);
    const r = 1 + (k * 2 - 1) * amount;
    pos.setXYZ(i, tmpVec.x * r, tmpVec.y * r, tmpVec.z * r);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

/** Dent the surface inward around a few seeded crater directions */
function addCraters(geo: THREE.BufferGeometry, seed: number, count: number): void {
  const rng = new SeededRNG(seed + 1000);
  const craters: THREE.Vector3[] = [];
  for (let c = 0; c < count; c++) {
    craters.push(
      new THREE.Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize()
    );
  }

  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    tmpVec.fromBufferAttribute(pos, i);
    const n = tmpVec.clone().normalize();
    let scale = 1;
    for (const crater of craters) {
      const dot = n.dot(crater);
      if (dot > 0.85) {
        scale *= 1 - 0.35 * ((dot - 0.85) / 0.15);
      }
    }
    pos.setXYZ(i, tmpVec.x * scale, tmpVec.y * scale, tmpVec.z * scale);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

// ─────────────────────────────────────────────────────────────────────────────
// Rocks & Meteors
//
// Nominal size: ~4 unit radius (8 units across) at scale 1, origin-centered.
// Yavin placement lifts rocks by `scale * 4`, which puts the base of a
// 4-unit-radius rock right at terrain height.
// ─────────────────────────────────────────────────────────────────────────────

function buildRock(seed: number, sx: number, sy: number, sz: number): THREE.Group {
  const group = new THREE.Group();
  const geo = cachedGeometry(`rock_${seed}_${sx}_${sy}_${sz}`, () => {
    const g = new THREE.IcosahedronGeometry(4, 1);
    displaceRadially(g, seed, 0.25);
    g.scale(sx, sy, sz);
    g.computeVertexNormals();
    return g;
  });
  group.add(new THREE.Mesh(geo, stoneMaterial(0x77705f)));
  return group;
}

function buildRockCrystals(seed: number): THREE.Group {
  const group = buildRock(seed, 1, 1, 1);
  const rng = new SeededRNG(seed + 77);

  const shardGeo = cachedGeometry("crystal_shard", () => {
    const g = new THREE.OctahedronGeometry(1.1, 0);
    g.scale(1, 2.2, 1);
    return g;
  });

  const shardCount = rng.int(3, 5);
  for (let i = 0; i < shardCount; i++) {
    const shardMat = lockColor(
      new THREE.MeshStandardMaterial({
        color: 0x66ffcc,
        emissive: 0x66ffcc,
        emissiveIntensity: 0.6,
        roughness: 0.2,
        flatShading: true
      })
    );
    const shard = new THREE.Mesh(shardGeo, shardMat);
    const angle = rng.range(0, Math.PI * 2);
    const r = rng.range(1.0, 2.8);
    shard.position.set(Math.cos(angle) * r, rng.range(1.5, 3.2), Math.sin(angle) * r);
    shard.rotation.set(rng.range(-0.4, 0.4), rng.range(0, Math.PI * 2), rng.range(-0.4, 0.4));
    shard.scale.setScalar(rng.range(0.6, 1.3));
    group.add(shard);
  }
  return group;
}

function buildMeteor(seed: number, detail: number): THREE.Group {
  const group = new THREE.Group();
  const geo = cachedGeometry(`meteor_${seed}_${detail}`, () => {
    const g = new THREE.IcosahedronGeometry(4, detail);
    displaceRadially(g, seed, 0.2);
    addCraters(g, seed, detail >= 2 ? 6 : 3);
    return g;
  });
  group.add(new THREE.Mesh(geo, stoneMaterial(0x555555)));
  return group;
}

function buildMeteorHalf(seed: number): THREE.Group {
  const group = new THREE.Group();

  const domeGeo = cachedGeometry(`meteor_half_dome_${seed}`, () => {
    const g = new THREE.SphereGeometry(4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    displaceRadially(g, seed, 0.12);
    return g;
  });
  group.add(new THREE.Mesh(domeGeo, stoneMaterial(0x555555)));

  // Sheared interior face
  const capGeo = cachedGeometry("meteor_half_cap", () => new THREE.CircleGeometry(4, 24));
  const cap = new THREE.Mesh(capGeo, stoneMaterial(0x332f2a));
  cap.rotation.x = Math.PI / 2;
  group.add(cap);

  return group;
}

// ─────────────────────────────────────────────────────────────────────────────
// Turrets
//
// Canonical version of the procedural turret previously duplicated in
// FlightShared and CapitalShipController. Same footprint and origin (center
// of the base ring at y=0); callers apply per-turret-type scale.
// ─────────────────────────────────────────────────────────────────────────────

function buildTurret(barrelCount: 1 | 2): THREE.Group {
  const group = new THREE.Group();

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x4a4f5c,
    metalness: 0.4,
    roughness: 0.6
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0x2a2d36,
    metalness: 0.5,
    roughness: 0.5
  });

  const base = new THREE.Mesh(
    cachedGeometry("turret_base", () => new THREE.CylinderGeometry(1.5, 2, 1, 8)),
    baseMat
  );
  group.add(base);

  const head = new THREE.Mesh(
    cachedGeometry("turret_head", () => new THREE.BoxGeometry(1.6, 0.9, 1.6)),
    baseMat
  );
  head.position.y = 0.85;
  group.add(head);

  const barrelGeo = cachedGeometry("turret_barrel", () => new THREE.CylinderGeometry(0.2, 0.2, 4, 6));
  for (let i = 0; i < barrelCount; i++) {
    const barrel = new THREE.Mesh(barrelGeo, barrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set((i - (barrelCount - 1) / 2) * 0.8, 0.85, -2);
    group.add(barrel);
  }

  const sensorMat = lockColor(
    new THREE.MeshStandardMaterial({
      color: 0xff3333,
      emissive: 0xff3333,
      emissiveIntensity: 1.5
    })
  );
  const sensor = new THREE.Mesh(
    cachedGeometry("turret_sensor", () => new THREE.SphereGeometry(0.18, 8, 8)),
    sensorMat
  );
  sensor.position.set(0, 1.45, 0.5);
  group.add(sensor);

  return group;
}

// ─────────────────────────────────────────────────────────────────────────────
// Base infrastructure props (origin at base, sit directly on the ground)
// ─────────────────────────────────────────────────────────────────────────────

function buildGenerator(): THREE.Group {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x666677,
    metalness: 0.4,
    roughness: 0.6
  });
  const coilMat = new THREE.MeshStandardMaterial({
    color: 0x3a3f4c,
    metalness: 0.5,
    roughness: 0.5
  });

  const core = new THREE.Mesh(
    cachedGeometry("generator_core", () => new THREE.CylinderGeometry(1.2, 1.4, 2.6, 10)),
    bodyMat
  );
  core.position.y = 1.3;
  group.add(core);

  const coilGeo = cachedGeometry("generator_coil", () => new THREE.TorusGeometry(1.45, 0.15, 8, 16));
  for (const y of [0.8, 1.8]) {
    const coil = new THREE.Mesh(coilGeo, coilMat);
    coil.rotation.x = Math.PI / 2;
    coil.position.y = y;
    group.add(coil);
  }

  // Energy core — TIE-blue per Imperial tech canon
  const energyMat = lockColor(
    new THREE.MeshStandardMaterial({
      color: 0x4488ff,
      emissive: 0x4488ff,
      emissiveIntensity: 2.0
    })
  );
  const orb = new THREE.Mesh(
    cachedGeometry("generator_orb", () => new THREE.SphereGeometry(0.55, 10, 10)),
    energyMat
  );
  orb.position.y = 2.9;
  group.add(orb);

  const pipeGeo = cachedGeometry("generator_pipe", () => new THREE.CylinderGeometry(0.16, 0.16, 1.4, 6));
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2;
    const pipe = new THREE.Mesh(pipeGeo, coilMat);
    pipe.position.set(Math.cos(angle) * 1.5, 0.7, Math.sin(angle) * 1.5);
    group.add(pipe);
  }

  return group;
}

function buildSatelliteDish(): THREE.Group {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x8890a0,
    metalness: 0.35,
    roughness: 0.55
  });
  const dishMat = new THREE.MeshStandardMaterial({
    color: 0x8890a0,
    metalness: 0.35,
    roughness: 0.55,
    side: THREE.DoubleSide
  });

  const pedestal = new THREE.Mesh(
    cachedGeometry("dish_pedestal", () => new THREE.BoxGeometry(1.2, 0.6, 1.2)),
    bodyMat
  );
  pedestal.position.y = 0.3;
  group.add(pedestal);

  const column = new THREE.Mesh(
    cachedGeometry("dish_column", () => new THREE.CylinderGeometry(0.25, 0.35, 1.6, 8)),
    bodyMat
  );
  column.position.y = 1.4;
  group.add(column);

  const dishGeo = cachedGeometry("dish_bowl", () => {
    const points: THREE.Vector2[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      points.push(new THREE.Vector2(t * 2.4, t * t * 0.9));
    }
    return new THREE.LatheGeometry(points, 16);
  });
  const dish = new THREE.Mesh(dishGeo, dishMat);
  dish.position.y = 2.3;
  dish.rotation.x = -0.5;
  group.add(dish);

  const arm = new THREE.Mesh(
    cachedGeometry("dish_arm", () => new THREE.CylinderGeometry(0.06, 0.06, 1.6, 6)),
    bodyMat
  );
  arm.position.set(0, 3.1, 0.45);
  arm.rotation.x = -0.5;
  group.add(arm);

  const receiverMat = lockColor(
    new THREE.MeshStandardMaterial({
      color: 0xff3333,
      emissive: 0xff3333,
      emissiveIntensity: 1.2
    })
  );
  const receiver = new THREE.Mesh(
    cachedGeometry("dish_receiver", () => new THREE.SphereGeometry(0.15, 8, 8)),
    receiverMat
  );
  receiver.position.set(0, 3.8, 0.85);
  group.add(receiver);

  return group;
}

function buildBarrels(seed: number): THREE.Group {
  const group = new THREE.Group();
  const rng = new SeededRNG(seed + 31);

  const drumGeo = cachedGeometry("barrel_drum", () => new THREE.CylinderGeometry(0.5, 0.5, 1.2, 10));
  const rimGeo = cachedGeometry("barrel_rim", () => new THREE.TorusGeometry(0.51, 0.05, 6, 12));

  const count = rng.int(3, 4);
  for (let i = 0; i < count; i++) {
    const drumMat = new THREE.MeshStandardMaterial({
      color: 0x8890a0,
      metalness: 0.4,
      roughness: 0.55
    });
    // Rebel supply markings
    const bandMat = lockColor(
      new THREE.MeshStandardMaterial({
        color: 0xff6644,
        metalness: 0.3,
        roughness: 0.6
      })
    );

    const angle = rng.range(0, Math.PI * 2);
    const r = i === 0 ? 0 : rng.range(0.9, 1.3);
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const height = rng.range(0.9, 1.1);

    const drum = new THREE.Mesh(drumGeo, drumMat);
    drum.position.set(x, 0.6 * height, z);
    drum.scale.y = height;
    drum.rotation.y = rng.range(0, Math.PI * 2);
    group.add(drum);

    const band = new THREE.Mesh(rimGeo, bandMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(x, 0.85 * height, z);
    group.add(band);
  }

  return group;
}
