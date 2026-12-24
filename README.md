# city.io

A PC-first city-building simulation with an isometric browser edition and a separate Android APK built from the same game code.

## Vision

Build a living city from an empty map. Plan roads, zone land, provide services, balance the budget, and watch a small settlement grow into a city. The goal is a deep, approachable simulation—not a one-screen idle clicker.

## Platforms

- **PC website:** the browser game is designed for desktop and laptop screens only. Mobile browsers show a PC-only notice.
- **Android:** a separate APK uses the same simulation and city data format, with touch-friendly build tools and on-screen map movement.
- PC browser saves and Android app saves are stored locally on their respective devices; they do not automatically sync between devices.

## Design direction

- **Visual style: stylized 3D (D).** A miniature, colorful, polished city with readable shapes, varied architecture, and a little personality—between realistic and cartoonish.
- Isometric camera with zoom and map movement.
- Simulation-led gameplay: roads, zoning, buildings, population, services, utilities, traffic, and city finances.
- A desktop-first interface for the PC website, plus a separate touch-first layout inside the Android app.
- Start with a focused playable city; expand systems in layers rather than attempting a full-scale city simulator immediately.

## Development principles

1. Make a small playable feature complete before adding more systems.
2. Keep simulation rules separate from graphics and interface code.
3. Save data in a versioned format so future updates can migrate old cities.
4. Test simulation rules without requiring WebGL.
5. Keep the PC website and Android APK on the same game code.
6. Update this roadmap whenever project scope or implementation changes.

## Roadmap

### Phase 0 — Project foundation
- [x] Recover and inspect the original WebGL prototype.
- [x] Establish the game vision and roadmap.
- [x] Move to a Vite, TypeScript, and Three.js project structure.
- [x] Add a GitHub Actions build check; the first build passed.

### Phase 1 — First playable city
- [x] Render an isometric map and grid.
- [x] Add camera pan and zoom.
- [x] Add road placement and removal (bulldoze).
- [x] Add residential, commercial, and industrial zoning.
- [x] Grow simple buildings in zones connected to roads.
- [x] Add an initial population and treasury loop.
- [x] Add pause and simulation speed controls.
- [x] Add local browser save and load.
- [x] Verify the first automated production build.
- [x] Add varied low-poly building silhouettes, roofs, windows, doors, and factory details.
- [x] Add placeable trees and pocket parks.
- [x] Move road-connected zone growth into a deterministic, graphics-independent simulation module.
- [x] Make road surfaces meet cleanly and remove gaps between connected tiles.
- [x] Support click-and-drag placement and bulldozing across tiles.
- [x] Replace basic block buildings with varied low-poly houses, shops, and industrial buildings.
- [x] Add recurring city income and upkeep so developed cities earn money over time.
- [x] Add New City and Load Previous City controls with a one-city backup.
- [x] Separate Android pinch-to-zoom from touch placement to prevent accidental builds.
- [ ] Improve placement feedback and add automated simulation tests.

### Phase 2 — A functioning town
- [ ] Separate simulation logic from the Three.js rendering layer.
- [ ] Add electricity and water networks.
- [ ] Add demand, land value, happiness, and recurring income/expenses.
- [x] Add placeable schools and libraries with gradual education progress.
- [x] Track educated and uneducated residents and show education statistics.
- [x] Track child and adult residents separately; schools educate children and libraries educate adults over time.
- [ ] Add job matching and workplace demand.
- [ ] Add service buildings such as schools, libraries, clinics, and fire stations.
- [x] Add automatic building levels up to 3, gated by school and library education progress.
- [ ] Expand upgrades to consider service coverage and land value.
- [ ] Add a budget panel and useful city statistics.
- [x] Add visible cars that move along connected road tiles.
- [ ] Add congestion-aware road traffic and pathfinding.

### Phase 3 — A living city
- [x] Add visible cars that travel along connected roads, with car count tied to population and road availability.
- [ ] Improve traffic simulation and pathfinding.
- [ ] Add public transport and pedestrians.
- [ ] Add terrain, trees, parks, and environmental systems.
- [ ] Add richer building variety and upgrades.
- [ ] Add milestones, unlocks, and city challenges.

### Phase 4 — Release targets
- [x] Restrict the browser edition to PC-sized screens.
- [x] Add an Android app shell with a separate touch-first interface.
- [x] Autosave city changes and migrate the existing save format.
- [ ] Add a stable private Android signing key so APK updates can be installed over previous releases without losing app data.
- [ ] Add cloud saves for syncing cities between PC and Android.
- [x] Automated PC web and Android APK release workflow.

## Current status

**Early playable prototype (0.7.0).** The game now has a Three.js isometric map with the grid aligned to tile placement, road and zone placement, more detailed low-poly houses, shops, and industrial buildings with distinct rooflines, windows, awnings, porches, skylights, and loading doors, placeable trees and pocket parks, deterministic road-connected building growth rules in a separate simulation module, a starter treasury and population counter, pause/speed controls, and local browser saving with automatic saves after city changes, population-gated commercial and industrial growth, recurring city income and upkeep, a new-city action with a previous-city restore slot, dedicated Android pinch-to-zoom handling, and a first education layer with placeable schools and libraries, distinct child/adult cohorts, schools gradually educating children, libraries educating adults, visible education stats, education-related upkeep and income, automatic level 1–3 building upgrades based on education thresholds, and cars that move along connected road tiles with population-responsive vehicle counts. Save version 4 preserves cohort data and building levels while older versions migrate forward. The browser build is PC-only, while the Android APK has a dedicated touch layout and on-screen map movement. It is a foundation for testing the core loop, not yet a full city simulation. The next major simulation layer will add job matching, workplace demand, service coverage and land-value-based upgrades, plus congestion-aware traffic/pathfinding. The PC website and Android APK are configured to build together in GitHub Actions and publish to the rolling `latest` prerelease. The prototype is still an early foundation and needs gameplay testing and simulation improvements.

## Run locally

Install Node.js 22 or newer, then run:

```bash
npm install
npm run dev
```

Create a production web build with:

```bash
npm run build
```

The Android project is generated by Capacitor in CI. To create it locally, run `npx cap add android`, then `npx cap sync android` and build it from Android Studio.

## Scope note

This is an independent project. Cities: Skylines is a source of genre inspiration, not a target for copying its proprietary assets, branding, or code.
