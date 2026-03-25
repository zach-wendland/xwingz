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

## Architecture

**Monorepo Structure:**
- `apps/web/` - Browser game client (Three.js + Vite), package name: `web`
- `packages/` - Shared libraries with build dependency order:
  - `core` → `data` → `render` → `procgen` → `physics` → `gameplay` → `ui`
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
- `FlightMode` - Space combat (fighters, capital ships)
- `GroundMode` - Infantry/Battlefront-style ground combat
- `MapMode` - Galaxy map and fleet management

**Render Package (`packages/render/`):**
- `ShipModels.ts` - Unified ship mesh system with 12 procedural ship types (X-Wing, TIE Fighter, TIE Interceptor, Y-Wing, A-Wing, Star Destroyer, Nebulon-B, CR90, Transport, Shuttle)
- `AssetLoader.ts` - GLTF/GLB loading with caching, Kenney Space Kit integration
- `PlanetTextures.ts` - Procedural planet texture generator via `getPlanetTexture(style, id, size)` for 9 Star Wars planet styles (desert, ice, jungle, ocean, volcanic, city, gas, barren, mystic)

**Gameplay Package (`packages/gameplay/`):**
- `space/` - Space combat (ships, weapons, AI)
  - `capital-components.ts`, `capital-systems.ts` - Capital ship subsystems (shields, turrets, hangars)
  - `components.ts` - Fighter/bomber ECS components
  - `systems.ts` - Per-frame systems (movement, combat, spawning)
  - `objective-types.ts`, `objective-tracker.ts`, `kill-tracker.ts` - Mission objective system
  - `projectile-pool.ts` - Object pooling for projectile entities (reduces GC pressure)
  - `spatial-index.ts` - Unified spatial hashing for collision/targeting queries
- `ground/` - Infantry combat (Battlefront-style)
  - `components.ts` - Soldier, CharacterController, BlasterWeapon, CommandPost
  - `systems.ts` - Ground movement, capture points, AI state machine
  - `hoth-components.ts` - Hoth-specific: ATATWalker, TurretEmplacement, Snowtrooper
  - `atat-system.ts` - AT-AT walker, targeting, weapon, trip systems
  - `turret-system.ts` - Turret emplacement and AI systems
- `transition/` - Space↔ground seamless transitions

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

**Ground Mode Scenario System (`apps/web/src/modes/ground/`):**
GroundMode mirrors the flight scenario pattern. Each scenario implements `GroundScenarioHandler`:
- `DefaultScenario.ts` - Battlefront-style command post capture
- `HothDefenseScenario.ts` - Two-phase mega mission: outdoor trench defense → interior Echo Base escort to Millennium Falcon

Scenario handlers implement: `enter()`, `tick()`, `updateHud()`, `getMissionMessage()`, `canTransition()`, `exit()`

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

- 2-space indentation
- Prefer `const`, small pure functions, explicit types at module boundaries
- Avoid allocations in per-frame loops (reuse objects/arrays)
- Commit messages: milestone prefix convention (`Step 5.1: ...`, `Phase C: ...`)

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

---

## Current Game Status

Overview of what is playable and what remains incomplete as of March 2025.

### Playable Modes

| Mode | Status | Notes |
|------|--------|-------|
| **MapMode** | Complete | Galaxy map with 10 procedural planets, faction coloring, click-to-select, keyboard shortcuts (1=Yavin, 2/G=Ground, 4=Star Destroyer), launch into scenarios |
| **FlightMode** | 3 of 4 scenarios working | Sandbox, Yavin Defense, Star Destroyer Assault all functional. HothSpeeder handler exists but is **not routed** (see bugs) |
| **GroundMode** | 2 scenarios working | Default (Battlefront-style command post capture) and Hoth Defense (4+1 objective mega-mission) |
| **Upgrades** | Complete | 5 purchasable upgrades (Engine, Maneuver, Shields, Lasers, Hull), max level 10, exponential cost, toggled with 'U' key |
| **Profile** | Complete | localStorage persistence with IndexedDB fallback, saved on page unload |

### Flight Scenarios

| Scenario | Status | Description |
|----------|--------|-------------|
| `sandbox` | Complete | Free roam with random spawns, hyperspace jumping between systems |
| `yavin_defense` | Complete | Defend Yavin 4 temple across 3 enemy waves with ally wingmen, objective tracker |
| `destroy_star_destroyer` | Complete | Multi-phase capital ship assault with wingmen, subsystem targeting, debris field |
| `hoth_speeder` | **Broken** | Handler exists (`HothSpeederScenario.ts`) but `FlightMode.ts` doesn't route to it — falls through to sandbox silently |

### Ground Scenarios

| Scenario | Status | Description |
|----------|--------|-------------|
| `default` | Complete | Indefinite command post capture with AI soldiers, blaster combat, team scoring |
| `hoth_defense` | Complete | Two-phase mega-mission: outdoor trench defense vs snowtroopers/AT-ATs → interior Echo Base escort |

### AI Sophistication

**Space Combat AI:**
- 5-state FSM: Acquire → Pursue → Attack → BreakOff ↔ Evade
- Intercept aiming with lead calculation (`computeInterceptTime`)
- Separation force to reduce clustering (90m radius spatial query)
- Aggression parameter (0..1) modulates behavior
- **Missing:** Formation flying, pathfinding, wingman coordination

**Ground Combat AI:**
- 8-state FSM: Idle, Alert, Strafe, Attack, Evade, Flee, Pursue, Guard
- Health-based fleeing, damage reaction evasion, dodge rolls
- Grenade throwing, stamina management, strafe with deterministic direction
- **Missing:** Cover-seeking, squad tactics, pathfinding (spatial-only targeting)

---

## Known Bugs & Technical Debt

### Bugs

1. **HothSpeeder scenario not routed** — `FlightMode.ts` (lines ~188-195, 269-279, 322-330) only checks for `yavin_defense` and `destroy_star_destroyer`. When `HothDefenseScenario` (ground) transitions to flight with `scenario: "hoth_speeder"`, it silently falls back to sandbox. The handler at `apps/web/src/modes/flight/HothSpeederScenario.ts` is never instantiated.

2. **`Math.random()` violation** — `apps/web/src/modes/flight/HothSpeederScenario.ts:324` uses `Math.random()` for rock rotation. Should use `seededRandom()` per determinism rules.

### Technical Debt

4. **FlightMode refactoring incomplete** — Only 6 of 11 planned module extractions completed. Remaining: EntitySpawner, MissionManager, MeshSyncManager, and others.

5. **Conquest dead code** — `ConquestMode.ts`, `conquest/components.ts`, `conquest/systems.ts`, and `tests/e2e/conquest-mode.spec.ts` remain in the codebase after Conquest Mode removal. Should be fully deleted.

6. **AGENTS.md outdated** — Line 27 says "No automated tests yet" but there are 15 unit test suites (8,000+ lines) and 5 Playwright e2e suites.

7. **Three.js dispose tracking** — `AssetLoader` caches GLTF models but has no automated disposal tracking. Potential memory leaks on long sessions with many mode transitions.

8. **RAF cleanup risk** — `RadioChatterSystem` and `AnnouncementSystem` use `requestAnimationFrame` callbacks that may not be cleaned up on mode exit in all code paths.

---

## Missing Systems for a Playable Game

### Critical (Required for Release)

| System | Status | Impact |
|--------|--------|--------|
| **Audio/Sound** | Not started | No engine sounds, blaster SFX, explosions, music, or voice. Completely absent from all packages. This is the single biggest gap for player immersion. |
| **Main Menu / Game Flow** | Not started | No title screen, settings menu, pause menu, or game-over/victory screen. Game boots directly into MapMode. Players need onboarding. |
| **Pause System** | Not started | No way to pause gameplay. Needed for single-player experience. |
| **Controls Remapping** | Not started | Hardcoded keyboard controls. No gamepad support configuration or rebinding UI. |
| **Tutorial / Onboarding** | Not started | No in-game tutorial. New players have no way to learn controls or objectives. |

### Important (Required for Depth)

| System | Status | Impact |
|--------|--------|--------|
| **Save/Load** | Partial | `ObjectiveTracker` has `serialize()`/`deserialize()` but no general save system. No localStorage/IndexedDB integration for game state. Players can't resume sessions. |
| **Economy System** | Stub only | `packages/procgen/src/galaxy/system.ts:63` — "Simple economy stub: later becomes supply/demand simulation." Affects conquest depth. |
| **More Missions** | Needed | Only 3 flight + 2 ground scenarios. Needs variety: escort, salvage, smuggling, base assault, etc. |
| **Campaign Progression** | Not started | No story arc or progression system connecting missions. Each scenario is standalone. |
| **Ship Selection** | Not started | 12 ship types exist in `ShipModels.ts` but player always flies X-Wing. No ship selection screen or unlocks. |

### Nice to Have

| System | Status | Impact |
|--------|--------|--------|
| **Multiplayer/Networking** | Not started | Single-player only. No socket/WebSocket infrastructure, session management, or replication. |
| **CI/CD Pipeline** | Not started | No GitHub Actions. Manual testing only. Playwright config references `process.env.CI` but no pipeline exists. |
| **Accessibility** | Not started | No `aria-*` attributes, `role=`, `tabindex`, or keyboard-only navigation. Acceptable for a 3D game but limits audience. |
| **README** | Missing | No main `README.md` for the project. |
| **GLTF Ship Assets** | Planned | `ShipModels.ts:71` notes "Future: gltfPath." All ships use procedural geometry fallbacks. Real 3D models would improve visuals significantly. |

---

## Enhancement Priorities

### Priority 1 — Wire Up Existing Code

These are low-effort fixes where the code already exists:

1. **Route HothSpeeder in FlightMode** — Add `hoth_speeder` case to `FlightMode.enter()`, `tick()`, and `exit()` methods. The handler (`HothSpeederScenario.ts`) is fully implemented.
2. **Fix Math.random() in HothSpeederScenario** — Replace with `seededRandom()` at line 324.
3. **Delete Conquest dead code** — Remove `ConquestMode.ts`, `conquest/` package code, and stale `conquest-mode.spec.ts` test.
4. **Update AGENTS.md** — Remove "No automated tests yet" and document the existing test infrastructure.

### Priority 2 — Audio System

Most impactful missing feature. Suggested approach:
- Web Audio API for SFX (blasters, explosions, engine hum, shield hits)
- Background music tracks per mode (map=ambient, flight=action, ground=combat)
- Spatial audio for 3D positioned sounds (Three.js `AudioListener` + `PositionalAudio`)
- Volume controls and mute toggle
- Could live in a new `packages/audio/` package or within `packages/render/`

### Priority 3 — Game Flow & Menus

- Title screen with "New Game" / "Continue" / "Settings"
- Pause menu (ESC key) with resume/settings/quit
- Settings screen: controls display, volume, graphics quality
- Victory/defeat screens with stats summary
- Ship selection screen before flight missions

### Priority 4 — Save System

- Generalize `ObjectiveTracker.serialize()` pattern across all game state
- Save to localStorage/IndexedDB: profile, credits, upgrades, campaign progress, current mission state
- Auto-save on mode transitions
- Load on game boot

### Priority 5 — Content Expansion

- More flight scenarios: escort missions, asteroid field navigation, fleet battles, stealth missions
- More ground scenarios: jungle/desert environments, vehicle assault, base infiltration
- Deeper AI: formation flying (space), cover-seeking (ground), squad commands
- Economy/trade system for map mode depth

### Priority 6 — Polish & Infrastructure

- CI/CD with GitHub Actions (lint, typecheck, unit tests, e2e on PR)
- Complete FlightMode refactoring (remaining 5 of 11 modules)
- Three.js resource disposal audit
- Performance profiling and optimization for mobile/low-end
- README.md with project description, screenshots, setup instructions

---

## Test Coverage

| Area | Unit Tests | E2E Tests | Notes |
|------|-----------|-----------|-------|
| Core (RNG, logger) | Yes | — | Determinism, state serialization, edge cases |
| Space combat | Yes | Yes | Systems, components, capital ships |
| Ground combat | Yes | Yes | Movement, AI, blasters |
| Physics (Rapier) | Yes | — | World creation, character controllers |
| Spatial indexing | Yes | — | Hash grid queries |
| Render (ShipModels) | Yes | — | Mesh creation, types |
| Procgen (seeds) | Yes | — | Seed derivation, determinism |
| Profile persistence | Yes | — | localStorage mock |
| Transitions | Yes | — | Coordinate conversion |
| Map mode | — | — | **No tests** |
| UI (upgrades, HUD) | — | — | **No tests** |
| Audio | — | — | System doesn't exist yet |

**Test infrastructure:**
- Jest 30.2.0 with ESM support (`--experimental-vm-modules`)
- Playwright 1.57.0 with SwiftShader for headless WebGL
- Rapier mocked in unit tests for speed
- 15 unit test suites, 5 e2e suites
- **No CI/CD** — tests run manually only
