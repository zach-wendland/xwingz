# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Build & Development Commands

```bash
npm install              # Install workspace dependencies
npm run dev              # Run web client (Vite dev server)
npm run build            # Build all packages + apps (parallel via Turborepo)
npm run build:packages   # Build only packages
npm run build:apps       # Build only apps and tools
npm run typecheck        # TypeScript project references check

# Testing
npm run test             # Run all Jest tests
npm run test:unit        # Run unit tests only
npm run test:watch       # Run tests in watch mode
npm run e2e              # Run Playwright e2e tests

# Linting and Formatting
npm run lint             # Run Biome linter on all workspaces
npm run format           # Format all files with Biome

# Single test file
node --experimental-vm-modules node_modules/jest/bin/jest.js tests/unit/ground/systems.test.ts

# Turborepo-specific commands
npx turbo run build --filter=packages/core  # Build only core + dependents
npx turbo run build --force                 # Force rebuild ignoring cache
rm -rf .turbo                               # Clear Turborepo cache
```

**Build System Notes:**
- Uses Turborepo for parallel builds with automatic dependency ordering
- Build outputs cached in `.turbo/` directory (40-50% faster incremental builds)
- TypeScript 5.9.3 hoisted to root level for consistency
- Turbo pipeline: `build` depends on `^build`; `test`/`typecheck` depend on `build`; `dev` is persistent and uncached

## Architecture

**Monorepo Structure:**
- `apps/web/` - Browser game client (Three.js + Vite), package name: `web`
- `packages/` - Shared libraries with build dependency order:
  - `core` → `data` → (`physics`, `procgen`) → `render` → `gameplay` → `ui`
- `tools/seed-inspector/` - Procgen debugging tool
- `tests/unit/` - Jest unit tests
- `tests/e2e/` - Playwright e2e tests (SwiftShader for headless WebGL)

**Turborepo Filter Syntax:**
- Use package names, not paths: `--filter=web` (not `--filter=apps/web`)
- Path filters require `./` prefix: `--filter=./packages/*`

**Core Technologies:**
- **bitecs** - Entity Component System (ECS) for game state
- **Three.js** - 3D rendering
- **Rapier.js** - Physics (via WASM, needs `vite-plugin-wasm`)
- TypeScript ESM throughout (`"type": "module"`)

**Game Modes (`apps/web/src/modes/`):**
- `ConquestMode.ts` - Real-time galactic conquest with strategic layer
- `FlightMode.ts` - Space combat (fighters, capital ships)
- `GroundMode.ts` - Infantry/Battlefront-style ground combat
- `MapMode.ts` - Galaxy map and fleet management
- `types.ts` - `ModeContext`: shared context passed to all modes (scene, camera, renderer, overlay DOM)

**Render Package (`packages/render/`):**
- `ShipModels.ts` - Unified ship mesh system with 12 procedural ship types (X-Wing, TIE Fighter, TIE Interceptor, Y-Wing, A-Wing, Star Destroyer, Nebulon-B, CR90, Transport, Shuttle)
- `AssetLoader.ts` - GLTF/GLB loading with caching, Kenney Space Kit integration
- `PlanetTextures.ts` - Procedural planet texture generator via `getPlanetTexture(style, id, size)` for 9 Star Wars planet styles (desert, ice, jungle, ocean, volcanic, city, gas, barren, mystic)

**Gameplay Package (`packages/gameplay/`):**
- `space/` - Space combat (ships, weapons, AI)
  - `capital-components.ts`, `capital-systems.ts` - Capital ship subsystems (shields, turrets, hangars)
  - `components.ts` - Fighter/bomber ECS components
  - `systems.ts` - Per-frame systems (movement, combat, spawning)
  - `input.ts` - Space flight input handler
  - `objective-types.ts`, `objective-tracker.ts`, `kill-tracker.ts` - Mission objective system
  - `projectile-pool.ts` - Object pooling for projectile entities (reduces GC pressure)
  - `spatial-index.ts` - Unified spatial hashing for collision/targeting queries
  - `coruscant-runtime.ts` - Battle of Coruscant mission state machine (see section below)
  - `coruscant-systems.ts` - Coruscant-specific ECS systems and components
- `ground/` - Infantry combat (Battlefront-style)
  - `components.ts` - Soldier, CharacterController, BlasterWeapon, CommandPost
  - `systems.ts` - Ground movement, capture points, AI state machine
  - `input.ts` - Third-person infantry input handler (see section below)
  - `hoth-components.ts` - Hoth-specific: ATATWalker, TurretEmplacement, Snowtrooper
  - `atat-system.ts` - AT-AT walker, targeting, weapon, trip systems
  - `turret-system.ts` - Turret emplacement and AI systems
- `conquest/` - Galactic conquest campaign
  - `components.ts` - ConquestPlanet, ConquestFleet, GroundForce, BattlePending
  - `systems.ts` - Fleet movement, resource generation, battle resolution
- `transition/` - Space↔ground seamless transitions
  - `coordinates.ts` - Coordinate conversion utilities

**Key Patterns:**
- Components are defined with `defineComponent()` from bitecs using typed arrays
- Systems iterate over entities via `defineQuery()` and run each frame
- Input handlers return state objects that sync to ECS components
- Domain tags (`InSpaceDomain`, `InGroundDomain`) control which systems affect entities
- `Persistent` component marks entities that survive mode transitions

**Flight Mode Scenario System (`apps/web/src/modes/flight/`):**
FlightMode uses a modular scenario handler pattern. Each scenario implements `FlightScenarioHandler`:
- `SandboxScenario.ts` - Free roam with random spawns
- `YavinDefenseScenario.ts` - Planetary defense with terrain, fog, environmental props
- `StarDestroyerScenario.ts` - Capital ship assault with wingmen, phase progression, debris field
- `HothSpeederScenario.ts` - T-47 snowspeeder tow cable mini-game (circles AT-AT legs)

Scenario handlers implement: `enter()`, `tick()`, `handleHyperspace()`, `updateHud()`, `getMissionMessage()`, `canLand()`, `exit()`

Supporting modules:
- `FlightScenarioTypes.ts` - Shared types (`FlightContext`, `FlightHudElements`, mission state types)
- `FlightShared.ts` - Shared utilities (camera, targeting, weapons)
- `SceneBuilder.ts` - Starfield, planetary terrain generation
- `CameraController.ts` - Third-person chase camera
- `CapitalShipController.ts` - Capital ship mesh/entity management
- `HUDController.ts` - HUD element creation and bracket positioning
- `E2EHelpers.ts` - Test hooks exposed on `window.__xwingz` and `window.__xwingzTest`
- `ObjectiveHud.ts` - DOM-based objective progress display
- `AnnouncementSystem.ts` - Objective completion overlay announcements
- `RadioChatterSystem.ts` - Text-based radio dialogue display

Scenario subdirectories with helper modules:
- `stardestroyer/` - `StarDestroyerObjectives.ts`, `StarDestroyerAllyManager.ts`, `TIEInterceptorSpawner.ts`, `DebrisFieldSpawner.ts`
- `yavin/` - `YavinTerrainBuilder.ts`, `YavinAllyManager.ts`, `YavinEnvironmentalProps.ts`, `YavinWaveSpawner.ts`, `YavinObjectives.ts`

**Ground Mode Scenario System (`apps/web/src/modes/ground/`):**
GroundMode mirrors the flight scenario pattern. Each scenario implements `GroundScenarioHandler`:
- `DefaultScenario.ts` - Battlefront-style command post capture
- `HothDefenseScenario.ts` - Two-phase mega mission: outdoor trench defense → interior Echo Base escort to Millennium Falcon

Scenario handlers implement: `enter()`, `tick()`, `updateHud()`, `getMissionMessage()`, `canTransition()`, `exit()`

Supporting module:
- `GroundScenarioTypes.ts` - Shared types for ground scenarios

**Conquest Mode (`apps/web/src/modes/conquest/`):**
- `ConquestBattleIndicators.ts` - Visual indicators for in-progress battles on the galaxy map
- `ConquestConstants.ts` - Game balance constants (credit generation, research costs)
- `ConquestFleetRenderer.ts` - Fleet visualization on the galaxy map
- `ConquestPlanetVisuals.ts` - Planet icons and faction color coding
- `ConquestHud.ts` - Conquest mode HUD with resources and fleet status
- `ConquestSceneBuilder.ts` - Galaxy map scene setup

**Conquest Galaxy Simulation (`apps/web/src/conquest/`):**
- `GalaxySimulation.ts` - Turn-based galaxy state (planets owned, fleet positions, research, battles)
- `FactionAI.ts` - AI decision-making for Empire vs. Rebels (fleet movements, planet capture, economic simulation)

**Rendering Systems (`apps/web/src/rendering/`):**
- `effects.ts` - Glow textures, bolt materials for laser projectiles (friendly=orange, enemy=red, ally=green), explosion particles, shield hit sparks
- `MeshManager.ts` - Dynamic mesh lifecycle (create, update, destroy)
- `shared/EnhancedLighting.ts` - Advanced lighting setup (HDR, bloom, shadows)
- `shared/EnhancedStarfield.ts` - Procedural starfield with parallax layers
- `shared/NebulaBackdrop.ts` - Nebula skybox shader effects

**State Management (`apps/web/src/state/`):**
- `GameState.ts` - Central state type holding mode, player profile, world reference, and flight/ground/conquest sub-states
- `ProfileManager.ts` - Player profile persistence (credits, upgrades, mission tier, achievements)
- `UpgradeManager.ts` - Ship upgrade system (hull, engines, weapons)

**UI (`apps/web/src/ui/`):**
- `UpgradesOverlay.ts` - Upgrade shop UI for outfitting ships between missions

**Procgen Package (`packages/procgen/`):**
- `galaxy/` - `cache.ts`, `sector.ts`, `system.ts`, `types.ts` - Procedural galaxy, sector, and system generation
- `missions/` - `coruscant_battle.ts` - Coruscant mission definition types and generation
- `encounter.ts` - Random encounter generation
- `missions.ts` - Mission definitions
- `seed.ts` - Seed derivation utilities

**Physics Package (`packages/physics/`):**
- `SpatialHash.ts` - Spatial hash data structure for broad-phase collision
- `rapier-world.ts` - Rapier.js world lifecycle helpers

**Core Package (`packages/core/`):**
- `rng.ts` - `SeededRNG`, `seededRandom`, `seededRange`, `setGlobalSeed`
- `math.ts` - Math utilities
- `time.ts` - Time/delta utilities
- `logger.ts` - Conditional logger (`createLogger`, `LogLevel`, `setLogLevel`)
- `game.ts` - Game loop utilities

**E2E Testing (`tests/e2e/`):**
Tests use Playwright with SwiftShader for headless WebGL. The `?e2e=1` URL param enables test helpers:
```typescript
// Read game state
window.__xwingz?.mode           // "map" | "flight"
window.__xwingz?.scenario       // "sandbox" | "yavin_defense" | "destroy_star_destroyer"
window.__xwingz?.capitalShipCount
window.__xwingz?.targetCount
window.__xwingz?.enterFlight(system, scenario)

// Test actions
window.__xwingzTest?.killAllEnemies()
window.__xwingzTest?.destroyStarDestroyer()
```

E2E test files:
- `capital-ships.spec.ts` - Capital ship damage and weak points
- `conquest-mode.spec.ts` - Conquest game flow
- `fixed-planets.spec.ts` - Procgen determinism
- `ground-combat.spec.ts` - Ground mode infantry combat
- `yavin-mission.spec.ts` - Yavin defense scenario

**Unit Tests (`tests/unit/`):**
- `conquest/systems.test.ts` - Conquest fleet movement and planet capture
- `core/rng.test.ts` - Seeded RNG determinism
- `ground/components.test.ts` - Ground mode component initialization
- `ground/input.test.ts` - Ground input state transitions
- `ground/systems.test.ts` - Movement and capture point mechanics
- `physics/SpatialHash.test.ts` - Spatial hash query correctness
- `physics/physics-integration.test.ts` - Rapier.js integration
- `physics/rapier-world.test.ts` - Physics world lifecycle
- `procgen/seed.test.ts` - Seed derivation and reproducibility
- `render/ShipModels.test.ts` - Ship model generation
- `space/capital-systems.test.ts` - Capital ship weak points
- `space/spatial-index.test.ts` - Combat spatial index queries
- `space/systems.test.ts` - Fighter AI and combat
- `state/ProfileManager.test.ts` - Profile persistence
- `transition/coordinates.test.ts` - Space↔ground coordinate conversion

## Mission Objective System

The gameplay package provides a generic, reusable objective tracking system used by flight and ground scenarios.

**Core Types (`@xwingz/gameplay`):**
```typescript
import {
  ObjectiveTracker,
  KillTracker,
  ObjectiveDefinition,
  ObjectiveContext,
  ObjectiveStatus,
  TriggerType,
  ProgressIndicatorType,
  createDefaultObjectiveContext,
  missionStartTrigger,
  objectiveCompleteTrigger,
  killCountTrigger
} from "@xwingz/gameplay";
```

**ObjectiveTracker Usage:**
```typescript
const tracker = new ObjectiveTracker(objectiveDefinitions);
tracker.initialize();  // Not start()

// Per-frame update - returns events
const events = tracker.tick(dt, objectiveContext);  // Returns ObjectiveEvent[]

// Query state
tracker.getActiveObjective();
tracker.getObjectivesByStatus(ObjectiveStatus.COMPLETED);  // Not getCompletedObjectives()
tracker.getOptionalObjectives();
```

**KillTracker Usage:**
```typescript
const killTracker = new KillTracker(shieldThreshold);
killTracker.recordKill("tie_fighter", wave);
killTracker.getTrackingData();  // Returns full KillTrackingData object
killTracker.getStreak();  // Not getCurrentStreak()
```

**HUD Systems (`apps/web/src/modes/flight/`):**
```typescript
import { ObjectiveHud } from "./ObjectiveHud";
import { AnnouncementSystem, newObjectiveAnnouncement } from "./AnnouncementSystem";
import { RadioChatterSystem, RadioSpeaker } from "./RadioChatterSystem";

// Create with container (use ctx.overlay, NOT ctx.container)
const hud = new ObjectiveHud(ctx.overlay);
const announcements = new AnnouncementSystem(ctx.overlay);
const radio = new RadioChatterSystem(ctx.overlay);

// Per-frame updates
hud.update(tracker, dt);
announcements.tick(dt);  // Not update()
radio.tick(dt);  // Not update()

// Queue messages
announcements.announce(newObjectiveAnnouncement("New Objective", "Subtitle"));
radio.say("Message text", RadioSpeaker.COMMAND);  // Not queue()

// Cleanup
hud.dispose();
announcements.dispose();
radio.dispose();
```

**TriggerType Options:**
- `MISSION_START`, `OBJECTIVE_COMPLETE` - Sequencing triggers
- `KILL_COUNT`, `KILL_ALL`, `KILL_STREAK` - Kill-based triggers
- `SUBSYSTEMS_DESTROYED`, `ENTITY_DESTROYED`, `ENTITY_HEALTH_BELOW` - Target state triggers
- `REACH_LOCATION`, `INTERACT`, `ESCORT_ALIVE` - Location/escort triggers
- `COMPOUND` - AND logic for multiple conditions

## Battle of Coruscant Mission System

The Coruscant mission is a multi-phase, dialogue-driven space battle implemented in `packages/gameplay/src/space/coruscant-*.ts`.

**Runtime (`coruscant-runtime.ts`):**
```typescript
import {
  createCoruscantRuntime,
  initializeCoruscantMission,
  updateCoruscantMission,
  getCoruscantHUDState
} from "@xwingz/gameplay";

// Initialize
const state = createCoruscantRuntime(seed, difficulty);
initializeCoruscantMission(world, state, playerEid);

// Per-frame
const result = updateCoruscantMission(world, state, dt, playerEid, barrelRollInput);
// result: { phaseTransition?, dialogueEvents, complete, victory }

// HUD projection
const hudState = getCoruscantHUDState(world, state);
// hudState: { phaseName, enemyCount, capitalShipHealth, buzzDroidsAttached, ... }
```

**Mission Phases:**
`briefing` → `launch` → `capital_assault` → `cruiser_defense` → `buzzdroid_emergency` → `invisible_hand_assault` → `victory` | `defeat`

**Coruscant-Specific ECS Components (`coruscant-systems.ts`):**
- `CapitalShip` - Capital ship with type (`venator`, `providence`, `munificent`, `invisible_hand`), team, objective flag, weak point count
- `WeakPoint` - Targetable damage zones with type (`shield_gen`, `bridge`, `hangar`, `turbolaser`), critical flag
- `BuzzDroidSwarm` - AI swarm that attaches to the player dealing DOT; detached via barrel roll
- `BuzzDroidVictim` - Marks player as infested; tracks damage and barrel-roll cooldown
- `DroidBrain` - Extended AI for Separatist fighters (`vulture_droid`, `tri_fighter`, `hyena_bomber`)
- `BoardingCraft` - Republic craft that docks with a capital ship as an escort objective
- `CloneWingman` - Republic ally with callsign and formation control
- `Turbolaser` - Capital ship anti-fighter weapon with range, cooldown, and targeting

**Coruscant Spawn Helpers:**
```typescript
spawnSeparatistFighter(world, archetype, position, team)   // vulture/tri/hyena
spawnBuzzDroidSwarm(world, targetEid, damageMult)
spawnCapitalShip(world, type, team, position, weakPoints)
spawnBoardingCraft(world, dockTarget, health)
```

**Fighter Archetypes (from `procgen/missions/coruscant_battle.ts`):**
- Republic: `eta2_jedi_interceptor` (player), `arc170`, `v19_torrent`, `vwing`
- Separatist: `vulture_droid`, `tri_fighter`, `hyena_bomber`, `droid_gunship`

**Dialogue System:**
- Time-triggered, phase-start-triggered, and event-triggered dialogue lines
- Priority queue: `critical` > `high` > `normal` > `ambient`
- Each line carries: speaker, callsign, text, priority, duration

## Ground Input Handler

Third-person infantry input for `GroundMode` (`packages/gameplay/src/ground/input.ts`):

```typescript
import { createGroundInput, GroundInputState } from "@xwingz/gameplay";

const input = createGroundInput(canvasElement);
// Per-frame
input.update();
const state: GroundInputState = input.state;

// Pointer lock for mouse look
input.requestPointerLock();
input.exitPointerLock();
input.isLocked();  // bool

// Cleanup
input.dispose();
```

**`GroundInputState` Fields:**
- `moveX`, `moveZ` — WASD/arrow strafing and forward/back (`-1..1`)
- `jump` — Space bar (one-shot per press)
- `sprint` — Shift held
- `crouch` — Ctrl held
- `interact` — E key (one-shot, enter/exit vehicles)
- `firePrimary` — Left mouse or Space
- `aimYaw`, `aimPitch` — Accumulated mouse look in radians; pitch clamped to ±80°
- `toggleMap` — M key (one-shot, exit to map)
- `dodge` — Alt key (one-shot, dodge roll)
- `throwGrenade` — G key (one-shot)
- `launch` — L key (one-shot, return to space)

Mouse sensitivity constant: `0.002`.

## Deterministic RNG

All gameplay code uses seeded RNG for determinism and reproducibility:

```typescript
import { SeededRNG, seededRandom, seededRange, setGlobalSeed } from '@xwingz/core';

// Global RNG (shared state)
setGlobalSeed(42);                    // Set global seed
const value = seededRandom();         // 0-1 range
const range = seededRange(10, 100);   // Custom range

// Per-instance RNG (isolated state)
const rng = new SeededRNG(entityId);  // Use entity ID as seed
rng.next();                           // 0-1 range
rng.range(min, max);                  // Float in range
rng.int(min, max);                    // Integer in range (inclusive)
```

**Rules:**
- **NEVER** use `Math.random()` in gameplay code
- Use entity IDs as seeds for per-entity variation
- Visual-only effects (starfields, particles) can use fixed seeds
- Procgen uses the seed system from `@xwingz/procgen`

## Logging

Use the conditional logger instead of raw `console.*` calls:

```typescript
import { createLogger, LogLevel, setLogLevel } from '@xwingz/core';

const log = createLogger("ModuleName");
log.debug("Verbose details");  // Only in DEBUG mode
log.info("General info");      // DEBUG or INFO mode
log.warn("Warnings");          // DEBUG, INFO, or WARN mode (default)
log.error("Errors");           // Always shown (except NONE)

// Control log level globally
setLogLevel(LogLevel.DEBUG);   // Enable all logs
```

**Rules:**
- **NEVER** use raw `console.log/warn/error` in gameplay or render code
- Use tagged loggers (`createLogger("Tag")`) for module-specific output
- Default level is WARN in production, DEBUG in development

## Object Pooling

Projectile entities use object pooling to reduce GC pressure:

```typescript
import { acquireProjectile, releaseProjectile, isPooled, initProjectilePool } from '@xwingz/gameplay';

// On game init
initProjectilePool(world);  // Pre-allocates 64 entities

// Spawn projectile (reuses pooled entity or creates new)
const eid = acquireProjectile(world, 0);  // 0=laser, 1=torpedo

// Return to pool instead of removeEntity()
releaseProjectile(world, eid, 0);

// Check if entity is pooled (inactive)
if (isPooled(world, eid)) { /* skip processing */ }
```

**Pool Behavior:**
- Pre-allocates 64 laser projectiles at init
- Max pool size: 512 entities per type
- Pooled entities have `Pooled` component and are moved off-screen
- `getProjectiles()` automatically filters out pooled entities

## Spatial Indexing

Space combat uses a unified spatial index for collision and targeting:

```typescript
import { rebuildSpaceCombatIndex, spaceCombatIndex } from '@xwingz/gameplay';

// Call once per frame before queries
rebuildSpaceCombatIndex(world);

// Query nearby entities
const nearby = spaceCombatIndex.queryCombatants(x, y, z, radius);
const enemies = spaceCombatIndex.queryEnemies(world, x, y, z, radius, myTeam);
const aiOnly = spaceCombatIndex.queryAIEntities(x, y, z, radius);
```

## Coding Conventions

- 2-space indentation (enforced by Biome)
- Single quotes, no semicolons, ES5 trailing commas (Biome formatter)
- Line width: 100 characters
- Prefer `const`, small pure functions, explicit types at module boundaries
- Avoid allocations in per-frame loops (reuse objects/arrays)
- Commit messages: milestone prefix convention (`Step 5.1: ...`, `Phase C: ...`)
- PRs should cover: what changed, how to run (`npm run dev`), controls impacted, screenshots/video for UX changes
- Keep PRs focused: one feature or fix per PR; avoid drive-by refactors

## Tooling Config

**Biome (`biome.json`):** Recommended rules, 2-space/100-char formatting, single quotes, no semicolons.

**Jest (`jest.config.js`):**
- ESM preset via `ts-jest/presets/default-esm`
- Path aliases for `@xwingz/*` packages; `@xwingz/physics` is mocked in tests
- 30s test timeout; `node_modules` patterns for Rapier3d excluded from transform ignores

**Playwright (`playwright.config.ts`):**
- SwiftShader for headless WebGL in CI (`--use-angle=swiftshader`)
- 60s test timeout, 15s expect timeout, fully parallel
- Dev server auto-started on `http://127.0.0.1:4173`
- Video and trace recorded on failure

## Star Wars Visual Canon

When creating ship visuals:
- TIE engine glow: blue (`0x4488ff`), NOT green - TIE ions glow blue in films
- Empire faction UI colors: Imperial blue/gray (`0x4488ff`), NOT green - green is for lasers only
- Rebel faction: orange/red tones (`0xff6644`)
- Neutral/contested: gray (`0x888888`)

Hoth color palette:
- Snow: `0xf0f4ff`
- Ice caves: `0xaaccff`
- Rebel orange flight suits: `0xff6644`
- Imperial gray: `0x666677`
- AT-AT armor: `0x888899`
