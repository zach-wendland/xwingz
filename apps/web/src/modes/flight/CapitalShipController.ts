/**
 * CapitalShipController - Manages capital ship entities and rendering
 * Handles Star Destroyer spawning, turrets, subsystems, and mesh syncing
 */

import * as THREE from "three";
import { hasComponent } from "bitecs";
import {
  Transform,
  CapitalShipV2,
  Turret,
  Subsystem,
  spawnCapitalShipV2,
  removeCapitalShipV2,
  consumeTurretFireEvents,
  consumeSubsystemDestroyedEvents
} from "@xwingz/gameplay";
import { createProceduralShip, createProceduralProp } from "@xwingz/render";
import { disposeObject } from "../../rendering/MeshManager";
import type { ModeContext } from "../types";
import type { ExplosionManager } from "../../rendering/effects";

// Local copies of const enums
const SubsystemType = {
  Bridge: 0,
  ShieldGen: 1,
  Engines: 2,
  Targeting: 3,
  Power: 4,
  Hangar: 5
} as const;

const TurretType = {
  PointDefense: 0,
  Medium: 1,
  Heavy: 2,
  Ion: 3
} as const;

export class CapitalShipController {
  private capitalShipEids: number[] = [];
  private capitalShipMeshes = new Map<number, THREE.Object3D>();
  private turretMeshes = new Map<number, THREE.Object3D>();
  private subsystemMeshes = new Map<number, THREE.Object3D>();
  private turretProjectileMeshes = new Map<number, THREE.Mesh>();

  // Temp vectors
  private tmpExplosionPos = new THREE.Vector3();

  /**
   * Spawn a Star Destroyer at the given position
   */
  spawnStarDestroyer(
    ctx: ModeContext,
    x: number,
    y: number,
    z: number,
    team: number
  ): { shipEid: number; turretEids: number[]; subsystemEids: number[] } {
    const result = spawnCapitalShipV2(ctx.world, {
      shipClass: 3, // ShipClass.Destroyer
      team,
      x,
      y,
      z
    });

    // Create mesh using centralized ship model system
    const mesh = createProceduralShip({ type: "star_destroyer", scale: 5.0, enableShadows: true });
    mesh.position.set(x, y, z);
    // FIX: Disable frustum culling for capital ships (they're so large they get incorrectly culled)
    mesh.frustumCulled = false;
    mesh.traverse((child) => {
      child.frustumCulled = false;
    });
    ctx.scene.add(mesh);
    this.capitalShipMeshes.set(result.shipEid, mesh);
    this.capitalShipEids.push(result.shipEid);

    // Create turret meshes
    for (const tid of result.turretEids) {
      const turretType = Turret.turretType[tid] ?? 0;
      const turretMesh = this.buildTurretMesh(turretType);
      turretMesh.position.set(
        Transform.x[tid] ?? 0,
        Transform.y[tid] ?? 0,
        Transform.z[tid] ?? 0
      );
      ctx.scene.add(turretMesh);
      this.turretMeshes.set(tid, turretMesh);
    }

    // Create subsystem indicator meshes
    for (const sid of result.subsystemEids) {
      const type = Subsystem.subsystemType[sid] ?? 0;
      const subMesh = this.buildSubsystemMesh(type);
      subMesh.position.set(
        Transform.x[sid] ?? 0,
        Transform.y[sid] ?? 0,
        Transform.z[sid] ?? 0
      );
      ctx.scene.add(subMesh);
      this.subsystemMeshes.set(sid, subMesh);
    }

    return result;
  }

  /**
   * Sync capital ship, turret, and subsystem mesh positions
   */
  sync(ctx: ModeContext, explosions: ExplosionManager | null): void {
    // Sync capital ship hulls
    for (let i = this.capitalShipEids.length - 1; i >= 0; i--) {
      const eid = this.capitalShipEids[i]!;

      // Check if destroyed
      if (!hasComponent(ctx.world, CapitalShipV2, eid)) {
        const mesh = this.capitalShipMeshes.get(eid);
        if (mesh) {
          // Big explosion for capital ship destruction
          explosions?.spawn(
            this.tmpExplosionPos.copy(mesh.position),
            0xff8844,
            2.0,
            30
          );
          ctx.scene.remove(mesh);
          disposeObject(mesh);
          this.capitalShipMeshes.delete(eid);
        }
        this.capitalShipEids.splice(i, 1);
        continue;
      }

      const mesh = this.capitalShipMeshes.get(eid);
      if (mesh) {
        mesh.position.set(
          Transform.x[eid] ?? 0,
          Transform.y[eid] ?? 0,
          Transform.z[eid] ?? 0
        );
        mesh.quaternion.set(
          Transform.qx[eid] ?? 0,
          Transform.qy[eid] ?? 0,
          Transform.qz[eid] ?? 0,
          Transform.qw[eid] ?? 1
        );
      }
    }

    // Sync turrets
    for (const [tid, mesh] of this.turretMeshes) {
      if (!hasComponent(ctx.world, Turret, tid)) {
        ctx.scene.remove(mesh);
        disposeObject(mesh);
        this.turretMeshes.delete(tid);
        continue;
      }

      mesh.position.set(
        Transform.x[tid] ?? 0,
        Transform.y[tid] ?? 0,
        Transform.z[tid] ?? 0
      );
      // Turret rotation (combine parent rotation with local yaw/pitch)
      const yaw = Turret.yaw[tid] ?? 0;
      const pitch = Turret.pitch[tid] ?? 0;
      mesh.rotation.set(pitch, yaw, 0, "YXZ");
    }

    // Sync subsystems
    for (const [sid, mesh] of this.subsystemMeshes) {
      if (!hasComponent(ctx.world, Subsystem, sid)) {
        ctx.scene.remove(mesh);
        disposeObject(mesh);
        this.subsystemMeshes.delete(sid);
        continue;
      }

      mesh.position.set(
        Transform.x[sid] ?? 0,
        Transform.y[sid] ?? 0,
        Transform.z[sid] ?? 0
      );

      // Rotate the indicator ring
      const ring = mesh.children[1];
      if (ring) {
        ring.rotation.z += 0.02;
      }

      // Hide disabled subsystems
      const disabled = Subsystem.disabled[sid] === 1;
      mesh.visible = !disabled;
    }
  }

  /**
   * Sync turret projectile meshes and consume fire/destruction events
   */
  syncTurretProjectiles(explosions: ExplosionManager | null): void {
    // Consume fire events and spawn projectile meshes
    const fireEvents = consumeTurretFireEvents();
    for (const evt of fireEvents) {
      // Muzzle flash effect
      explosions?.spawn(
        this.tmpExplosionPos.set(evt.x, evt.y, evt.z),
        evt.team === 0 ? 0xff6666 : 0x44ff44,
        0.08,
        1.5
      );
    }

    // Consume subsystem destroyed events
    const destroyedEvents = consumeSubsystemDestroyedEvents();
    for (const evt of destroyedEvents) {
      explosions?.spawn(
        this.tmpExplosionPos.set(evt.x, evt.y, evt.z),
        0xff8844,
        0.6,
        8
      );
    }
  }

  /**
   * Clear all capital ship meshes
   */
  clear(ctx: ModeContext): void {
    for (const eid of this.capitalShipEids) {
      removeCapitalShipV2(ctx.world, eid);
    }
    this.capitalShipEids = [];

    for (const mesh of this.capitalShipMeshes.values()) {
      ctx.scene.remove(mesh);
      disposeObject(mesh);
    }
    this.capitalShipMeshes.clear();

    for (const mesh of this.turretMeshes.values()) {
      ctx.scene.remove(mesh);
      disposeObject(mesh);
    }
    this.turretMeshes.clear();

    for (const mesh of this.subsystemMeshes.values()) {
      ctx.scene.remove(mesh);
      disposeObject(mesh);
    }
    this.subsystemMeshes.clear();

    for (const mesh of this.turretProjectileMeshes.values()) {
      ctx.scene.remove(mesh);
      disposeObject(mesh);
    }
    this.turretProjectileMeshes.clear();
  }

  /**
   * Get capital ship entity IDs (for HUD)
   */
  getCapitalShipEids(): number[] {
    return this.capitalShipEids;
  }

  /**
   * Get subsystem meshes (for HUD)
   */
  getSubsystemMeshes(): Map<number, THREE.Object3D> {
    return this.subsystemMeshes;
  }

  /**
   * Build a turret mesh (procedural)
   */
  private buildTurretMesh(turretType: number): THREE.Group {
    // Scale based on turret type
    const scale = turretType === TurretType.Heavy ? 1.5 :
                  turretType === TurretType.Medium ? 1.0 : 0.6;

    // Use double turret for Medium/Heavy, single for PointDefense/Light
    const useDoubleTurret = turretType === TurretType.Medium || turretType === TurretType.Heavy;
    const mesh = createProceduralProp({
      type: useDoubleTurret ? "turret_double" : "turret_single"
    });
    mesh.scale.setScalar(scale);
    return mesh;
  }

  /**
   * Build subsystem indicator mesh (glowing target point)
   */
  private buildSubsystemMesh(type: number): THREE.Group {
    const group = new THREE.Group();

    const colors: Record<number, number> = {
      [SubsystemType.Bridge]: 0xff3344,
      [SubsystemType.ShieldGen]: 0x44aaff,
      [SubsystemType.Engines]: 0xff8833,
      [SubsystemType.Targeting]: 0xffff44,
      [SubsystemType.Power]: 0x44ff44,
      [SubsystemType.Hangar]: 0xaa44ff
    };

    const color = colors[type] ?? 0xffffff;

    // Glowing indicator sphere
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.5, 8, 8),
      new THREE.MeshStandardMaterial({
        color: color,
        emissive: color,
        emissiveIntensity: 1.5,
        transparent: true,
        opacity: 0.7
      })
    );
    group.add(sphere);

    // Rotating ring
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.5, 0.15, 8, 16),
      new THREE.MeshStandardMaterial({
        color: color,
        emissive: color,
        emissiveIntensity: 0.8
      })
    );
    ring.rotation.x = Math.PI / 2;
    group.add(ring);

    return group;
  }
}
