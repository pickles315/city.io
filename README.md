# city.io

A city-building simulation project inspired by the depth of Cities: Skylines, with an isometric presentation and a shared game experience for browsers and Windows.

## Vision

Build a living city from an empty map. Plan roads, zone land, provide services, balance the budget, and watch a small settlement grow into a city. The goal is a deep, approachable simulation—not a one-screen idle clicker.

## Platforms

- **Web:** the primary development and testing target.
- **Windows:** a desktop release using the same game code and simulation.
- The simulation will be kept independent from rendering as the project grows, so it can be reused and tested on both platforms.

## Design direction

- **Visual style: stylized 3D (D).** A miniature, colorful, polished city with readable shapes, varied architecture, and a little personality—between realistic and cartoonish.
- Isometric camera with zoom and map movement.
- Simulation-led gameplay: roads, zoning, buildings, population, services, utilities, traffic, and city finances.
- A readable interface designed for desktop first, with touch support improved as the game develops.
- Start with a focused playable city; expand systems in layers rather than attempting a full-scale city simulator immediately.

## Development principles

1. Make a small playable feature complete before adding more systems.
2. Keep simulation rules separate from graphics and interface code.
3. Save data in a versioned format so future updates can migrate old cities.
4. Test simulation rules without requiring WebGL.
5. Keep browser and Windows builds on the same game code.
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
- [ ] Improve placement feedback and add automated simulation tests.

### Phase 2 — A functioning town
- [ ] Separate simulation logic from the Three.js rendering layer.
- [ ] Add electricity and water networks.
- [ ] Add demand, land value, happiness, and recurring income/expenses.
- [ ] Add service buildings such as schools, clinics, and fire stations.
- [ ] Add a budget panel and useful city statistics.
- [ ] Add basic traffic and road connectivity.

### Phase 3 — A living city
- [ ] Improve traffic simulation and pathfinding.
- [ ] Add public transport and pedestrians.
- [ ] Add terrain, trees, parks, and environmental systems.
- [ ] Add richer building variety and upgrades.
- [ ] Add milestones, unlocks, and city challenges.

### Phase 4 — Release targets
- [ ] Responsive browser experience.
- [ ] Windows desktop packaging using the same game code.
- [ ] Reliable save migration and backups.
- [ ] Performance settings for lower-powered devices.
- [ ] Automated browser and Windows release workflow.

## Current status

**Early playable prototype (0.3.0).** The game now has a Three.js isometric map, road and zone placement, varied low-poly buildings with facade details, placeable trees and pocket parks, deterministic road-connected building growth rules in a separate simulation module, a starter treasury and population counter, pause/speed controls, and local browser saving. It is a foundation for testing the core loop, not yet a full city simulation. The GitHub Actions production build has passed for the previous milestone; the latest simulation update is awaiting its build check. The prototype is still an early foundation and needs gameplay testing and simulation improvements.

## Run locally

Install Node.js 22 or newer, then run:

```bash
npm install
npm run dev
```

Create a production build with:

```bash
npm run build
```

## Scope note

This is an independent project. Cities: Skylines is a source of genre inspiration, not a target for copying its proprietary assets, branding, or code.
