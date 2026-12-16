# city.io

A city-building simulation project inspired by the depth of Cities: Skylines, with an isometric presentation and a shared game experience for browsers and Windows.

## Vision

Build a living city from an empty map. Plan roads, zone land, provide services, balance the budget, and watch a small settlement grow into a city. The goal is a deep, approachable simulation—not a one-screen idle clicker.

## Platforms

- **Web:** the primary development and testing target.
- **Windows:** a desktop release using the same game code and simulation.
- The simulation must remain independent from the rendering layer so it can be tested and reused on both platforms.

## Design direction

- Isometric camera, with smooth zoom and camera movement. Camera rotation is a design goal, subject to the chosen art and grid system.
- Simulation-led gameplay: roads, zoning, buildings, population, services, utilities, traffic, and city finances.
- A readable interface that works with mouse, keyboard, and touch where practical.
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
- [ ] Establish the game vision, technical architecture, and roadmap.
- [ ] Replace the prototype-only rendering setup with a maintainable project structure.
- [ ] Add a repeatable build and test workflow.

### Phase 1 — First playable city
- [ ] Render a clear isometric map and grid.
- [ ] Add camera pan and zoom.
- [ ] Add road placement and removal.
- [ ] Add residential, commercial, and industrial zoning.
- [ ] Grow simple buildings in connected zones.
- [ ] Add a basic simulation clock, population, income, and expenses.
- [ ] Add pause and simulation speed controls.
- [ ] Save and load a city locally.

### Phase 2 — A functioning town
- [ ] Add electricity and water networks.
- [ ] Add demand, land value, and happiness.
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
- [ ] Windows desktop packaging.
- [ ] Reliable save migration and backups.
- [ ] Performance settings for lower-powered devices.
- [ ] Automated builds and release workflow.

## Current status

The repository currently contains an early single-file WebGL experiment: a 20 × 20 ground grid and a minimal title panel. It is a rendering proof of concept, not yet a playable city simulator. The next implementation step is to establish the project structure and build the first interactive isometric map.

## Scope note

This is an independent project. Cities: Skylines is a source of genre inspiration, not a target for copying its proprietary assets, branding, or code.
