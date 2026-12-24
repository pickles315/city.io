import * as THREE from "three";
import { Capacitor } from "@capacitor/core";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { getGrowthCandidates } from "./simulation";
import "./style.css";

type Tool = "road" | "residential" | "commercial" | "industrial" | "tree" | "park" | "school" | "library" | "bulldoze";
type Kind = Tool | "home" | "shop" | "factory";
type Cell = { kind: Kind; mesh: THREE.Group; level: number };
type SaveData = { version: 1 | 2 | 3 | 4; money: number; population: number; educatedPopulation?: number; childrenPopulation?: number; educatedChildren?: number; educatedAdults?: number; cells: { x: number; z: number; kind: Kind; level?: number }[] };

const isNativeApp = Capacitor.isNativePlatform();
if (isNativeApp) document.body.classList.add("mobile-app");
const desktopMedia = window.matchMedia("(max-width: 900px)");
const applyDesktopGate = () => document.body.classList.toggle("desktop-blocked", !isNativeApp && desktopMedia.matches);
applyDesktopGate();
window.addEventListener("resize", applyDesktopGate);

const root = document.querySelector<HTMLDivElement>("#world")!;
const scene = new THREE.Scene();
scene.background = new THREE.Color("#1b2c31");
scene.fog = new THREE.Fog("#1b2c31", 35, 75);

const camera = new THREE.OrthographicCamera(-16, 16, 12, -12, 0.1, 100);
camera.position.set(24, 28, 24);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setSize(root.clientWidth, root.clientHeight);
root.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xd9edff, 0x344638, 2));
const sunlight = new THREE.DirectionalLight(0xffedcf, 2.2);
sunlight.position.set(-18, 30, 16);
sunlight.castShadow = true;
sunlight.shadow.mapSize.set(2048, 2048);
sunlight.shadow.camera.left = -30;
sunlight.shadow.camera.right = 30;
sunlight.shadow.camera.top = 30;
sunlight.shadow.camera.bottom = -30;
scene.add(sunlight);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40),
  new THREE.MeshStandardMaterial({ color: 0x536f55, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.07;
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.GridHelper(24, 24, 0x91a58b, 0x91a58b);
// Grid lines sit between tile centres, matching the placement coordinates.
grid.position.set(0.5, 0.012, 0.5);
const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
gridMaterials.forEach((material) => { material.transparent = true; material.opacity = 0.22; });
scene.add(grid);

const city = new THREE.Group();
scene.add(city);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableRotate = false;
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = true;
// Native touch gestures are handled below so pinch-to-zoom can never trigger a build.
if (isNativeApp) controls.enabled = false;
controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
controls.minZoom = 0.6;
controls.maxZoom = 2.5;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();
const cells = new Map<string, Cell>();
const mapLimit = 12;
const key = (x: number, z: number) => `${x},${z}`;
const costs: Record<Tool, number> = { road: 120, residential: 80, commercial: 100, industrial: 100, tree: 60, park: 180, school: 650, library: 420, bulldoze: 0 };
const tileColors: Record<string, number> = {
  road: 0x454d52, residential: 0x477b5c, commercial: 0x76618d, industrial: 0x9a8050,
  home: 0xd2b58c, shop: 0xb5a2d1, factory: 0xb6a477, tree: 0x477c54, park: 0x609565, school: 0xd9b85e, library: 0x75a8b5
};

let selectedTool: Tool = "road";
let money = 25000;
let population = 0;
let educatedPopulation = 0;
let childrenPopulation = 0;
let educatedChildren = 0;
let educatedAdults = 0;
const trafficCars: { mesh: THREE.Group; x: number; z: number; fromX: number; fromZ: number; toX: number; toZ: number; progress: number; previous: string | null; routeSeed: number }[] = [];
let paused = false;
let speed = 1;
let simSeconds = 0;
let lastGrowth = 0;
let growthTick = 0;
let economySeconds = 0;

function material(color: number) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
}

function makeTile(kind: Kind, x: number, z: number) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.96), material(tileColors[kind]));
  base.position.y = 0.04;
  base.receiveShadow = true;
  base.castShadow = true;
  group.add(base);

  if (kind === "road") {
    // Every road tile fills the full grid cell so neighbouring tiles meet
    // without the thin grass gaps that made the old roads look disconnected.
    const asphalt = new THREE.Mesh(new THREE.BoxGeometry(1.035, 0.045, 1.035), material(0x30383d));
    asphalt.position.y = 0.095;
    asphalt.receiveShadow = true;
    group.add(asphalt);

    const hasEastWest = cells.get(key(x - 1, z))?.kind === "road" || cells.get(key(x + 1, z))?.kind === "road";
    const hasNorthSouth = cells.get(key(x, z - 1))?.kind === "road" || cells.get(key(x, z + 1))?.kind === "road";
    // Keep a single centre line on straight roads; leave junctions clear.
    if (!(hasEastWest && hasNorthSouth)) {
      const horizontal = hasEastWest && !hasNorthSouth;
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(horizontal ? 1.02 : 0.035, 0.012, horizontal ? 0.035 : 1.02),
        new THREE.MeshBasicMaterial({ color: 0xc7bd91 })
      );
      stripe.position.y = 0.124;
      group.add(stripe);
    }
  } else if (kind === "residential" || kind === "commercial" || kind === "industrial") {
    const overlay = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.018, 0.78), new THREE.MeshBasicMaterial({ color: tileColors[kind], transparent: true, opacity: 0.3 }));
    overlay.position.y = 0.095;
    group.add(overlay);
  } else if (kind === "tree" || kind === "park") {
    const grass = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.035, 0.9), material(kind === "park" ? 0x75a66d : 0x62845d));
    grass.position.y = 0.105;
    group.add(grass);
    const addTree = (tx: number, tz: number, scale = 1) => {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.065 * scale, 0.28 * scale, 6), material(0x79543b));
      trunk.position.set(tx, 0.25 * scale + 0.1, tz);
      trunk.castShadow = true;
      group.add(trunk);
      const crown = new THREE.Mesh(new THREE.ConeGeometry(0.23 * scale, 0.52 * scale, 7), material(0x4c8b59));
      crown.position.set(tx, 0.56 * scale + 0.1, tz);
      crown.castShadow = true;
      group.add(crown);
      const crownTop = new THREE.Mesh(new THREE.ConeGeometry(0.16 * scale, 0.38 * scale, 7), material(0x75a85e));
      crownTop.position.set(tx, 0.82 * scale + 0.1, tz);
      crownTop.castShadow = true;
      group.add(crownTop);
    };
    if (kind === "tree") addTree(0, 0, 1.05);
    else {
      const path = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.82), material(0xc7b99a));
      path.position.set(0, 0.14, 0);
      group.add(path);
      addTree(-0.27, -0.25, 0.65);
      addTree(0.27, 0.25, 0.65);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.055, 0.08), material(0x79563d));
      bench.position.set(0.25, 0.2, -0.22);
      group.add(bench);
    }
  } else if (kind === "school" || kind === "library") {
    const school = kind === "school";
    const wall = material(school ? 0xd8c18a : 0x9bbfc2);
    const roof = material(school ? 0x9b6252 : 0x536f7b);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, school ? 0.62 : 0.78, 0.72), wall);
    body.position.y = school ? 0.49 : 0.57; body.castShadow = true; group.add(body);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.12, 0.8), roof);
    top.position.y = school ? 0.86 : 1.0; top.castShadow = true; group.add(top);
    for (let i = 0; i < 3; i++) {
      const window = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.18, 0.025), material(0x9ed5df));
      window.position.set((i - 1) * 0.23, 0.53, -0.375); group.add(window);
    }
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.27, 0.035), material(0x594a3e));
    door.position.set(0, 0.29, -0.38); group.add(door);
    if (school) {
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.03), material(0xf3e7c5));
      sign.position.set(0, 0.77, -0.39); group.add(sign);
    } else {
      const sideWing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.48, 0.28), material(0x789ba1));
      sideWing.position.set(0.42, 0.4, 0.12); group.add(sideWing);
    }
  } else {
    // Procedural low-poly building families. Each tile gets a stable style
    // variation so a neighbourhood does not look like repeated cubes.
    const variation = Math.abs((x * 73856093) ^ (z * 19349663)) % 4;
    const wallColors: Record<"home" | "shop" | "factory", number[]> = {
      home: [0xd7c19b, 0xc5b8a0, 0xe0c6a7, 0xbac7b4],
      shop: [0xc9b4a0, 0xa9bdba, 0xd1c19b, 0xb9a9c8],
      factory: [0xaeb4b0, 0xb8aa91, 0x9daeb1, 0xc1b7a5]
    };
    const buildingKind = kind as "home" | "shop" | "factory";
    const wallColor = wallColors[buildingKind][variation]!;
    const walls = material(wallColor);
    const roofColor = kind === "home" ? [0x854f42, 0x5c6870, 0x9a674a, 0x596b55][variation]! :
      kind === "shop" ? [0x536b78, 0x76634f, 0x596d61, 0x6a587b][variation]! : 0x626b6c;
    const roofMat = material(roofColor);
    const glass = new THREE.MeshStandardMaterial({ color: 0x9ed0d5, emissive: 0x263f45, roughness: 0.28, metalness: 0.08 });
    const trim = material(kind === "home" ? 0xf0dfc1 : 0x46565a);
    const foundation = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.09, 0.82), material(0x77796d));
    foundation.position.y = 0.14;
    foundation.receiveShadow = true;
    group.add(foundation);

    const height = kind === "home" ? 0.58 + (variation % 2) * 0.12 :
      kind === "shop" ? 0.78 + (variation === 2 ? 0.18 : 0) : 0.58;
    const width = kind === "home" ? 0.55 + (variation % 2) * 0.08 : kind === "shop" ? 0.7 : 0.78;
    const depth = kind === "factory" ? 0.72 : kind === "shop" ? 0.62 : width;
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), walls);
    body.position.y = 0.185 + height / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Front and side windows are recessed-looking, with trim and sills.
    const floors = kind === "home" ? 1 + (variation % 2) : kind === "shop" ? Math.max(1, Math.floor(height / 0.27)) : 1;
    for (let floor = 0; floor < floors; floor++) {
      const y = 0.28 + floor * 0.25;
      const count = kind === "factory" ? 3 : 2;
      for (let col = 0; col < count; col++) {
        const wx = (col - (count - 1) / 2) * (width * 0.31);
        const win = new THREE.Mesh(new THREE.BoxGeometry(kind === "shop" && floor === 0 ? 0.2 : 0.105, kind === "shop" && floor === 0 ? 0.22 : 0.12, 0.018), glass);
        win.position.set(wx, y, -depth / 2 - 0.012);
        group.add(win);
        const sill = new THREE.Mesh(new THREE.BoxGeometry(kind === "shop" && floor === 0 ? 0.22 : 0.12, 0.025, 0.035), trim);
        sill.position.set(wx, y - 0.075, -depth / 2 - 0.018);
        group.add(sill);
      }
    }

    if (kind === "home") {
      // Gabled roof, chimney, front door and a tiny porch.
      const roof = new THREE.Mesh(new THREE.ConeGeometry(width * 0.78, 0.38, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 0.185 + height + 0.16;
      roof.castShadow = true;
      group.add(roof);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.23, 0.035), material(0x684a37));
      door.position.set(0, 0.30, -depth / 2 - 0.02);
      group.add(door);
      const porch = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.045, 0.2), material(0xb5a58a));
      porch.position.set(0, 0.19, -0.39);
      group.add(porch);
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.3, 0.11), material(0x8b7566));
      chimney.position.set(width * 0.28, 0.185 + height + 0.2, depth * 0.16);
      chimney.castShadow = true;
      group.add(chimney);
    } else if (kind === "shop") {
      // Flat parapet, colourful awning and a broad street-facing shopfront.
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.13, depth + 0.06), roofMat);
      parapet.position.y = 0.185 + height + 0.065;
      parapet.castShadow = true;
      group.add(parapet);
      const awning = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.07, 0.16), material([0xd77d63,0x78a9a0,0xd4b45f,0x9b83b7][variation]!));
      awning.position.set(0, 0.48, -depth / 2 - 0.07);
      group.add(awning);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.09, 0.025), material(0xf0e4c7));
      sign.position.set(0, 0.185 + height - 0.08, -depth / 2 - 0.025);
      group.add(sign);
    } else {
      // Long industrial shed with roof ridges, skylights and loading doors.
      const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.1, depth + 0.08), roofMat);
      roof.position.y = 0.185 + height + 0.05;
      roof.castShadow = true;
      group.add(roof);
      for (let ridge = 0; ridge < 3; ridge++) {
        const skylight = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, depth * 0.65), material(0x8fb5b5));
        skylight.position.set((ridge - 1) * 0.22, 0.185 + height + 0.11, 0);
        group.add(skylight);
      }
      const loadingDoor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.035), material(0x596568));
      loadingDoor.position.set(0.22, 0.34, -depth / 2 - 0.025);
      group.add(loadingDoor);
      const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.48, 7), material(0x77736a));
      chimney.position.set(width * 0.3, 0.185 + height + 0.28, depth * 0.18);
      chimney.castShadow = true;
      group.add(chimney);
    }
  }
  return group;
}

function addLevelBadge(mesh: THREE.Group, level: number) {
  if (level <= 1) return;
  const tint = level === 2 ? 0x8cc8b0 : 0xe0c36e;
  for (let i = 0; i < level - 1; i++) {
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), material(tint));
    marker.position.set(0.29 + i * 0.15, 0.95 + i * 0.06, 0.28);
    marker.castShadow = true;
    mesh.add(marker);
  }
}

function putCell(x: number, z: number, kind: Kind, level = 1) {
  const id = key(x, z);
  const old = cells.get(id);
  if (old) city.remove(old.mesh);
  const mesh = makeTile(kind, x, z);
  addLevelBadge(mesh, level);
  city.add(mesh);
  cells.set(id, { kind, mesh, level });
  if (kind === "road") refreshAdjacentRoads(x, z);
}

function refreshAdjacentRoads(x: number, z: number) {
  for (const [nx, nz] of [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]]) {
    const neighbour = cells.get(key(nx!, nz!));
    if (!neighbour || neighbour.kind !== "road") continue;
    city.remove(neighbour.mesh);
    const refreshed = makeTile("road", nx!, nz!);
    city.add(refreshed);
    cells.set(key(nx!, nz!), { kind: "road", mesh: refreshed });
  }
}

function removeCell(x: number, z: number) {
  const id = key(x, z);
  const cell = cells.get(id);
  if (!cell) return;
  city.remove(cell.mesh);
  cells.delete(id);
  if (cell.kind === "road") refreshAdjacentRoads(x, z);
}

function roadNeighbors(x: number, z: number) {
  return [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]
    .filter(([nx, nz]) => cells.get(key(nx!, nz!))?.kind === "road")
    .map(([nx, nz]) => ({ x: nx!, z: nz! }));
}

function chooseNextRoad(x: number, z: number, previous: string | null, seed: number) {
  const neighbors = roadNeighbors(x, z);
  const forward = neighbors.filter(next => key(next.x, next.z) !== previous);
  const options = forward.length ? forward : neighbors;
  if (!options.length) return null;
  return options[Math.abs(seed) % options.length]!;
}

function createCarMesh(seed: number) {
  const car = new THREE.Group();
  const paint = material([0xd77d63, 0x7db7c0, 0xd7bd68, 0x9b8ac5, 0xe0e6e2][seed % 5]!);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.13, 0.19), paint);
  body.position.y = 0.16; body.castShadow = true; car.add(body);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.15), material(0x9bbbc3));
  cabin.position.set(-0.015, 0.26, 0); cabin.castShadow = true; car.add(cabin);
  for (const wx of [-0.1, 0.1]) for (const wz of [-0.085, 0.085]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.025, 6), material(0x283034));
    wheel.rotation.x = Math.PI / 2; wheel.position.set(wx, 0.12, wz); car.add(wheel);
  }
  return car;
}

function syncTrafficCars() {
  const roads = [...cells.entries()].filter(([, cell]) => cell.kind === "road").map(([id]) => id);
  const connectedRoads = roads.filter(id => {
    const [x, z] = id.split(",").map(Number);
    return roadNeighbors(x!, z!).length > 0;
  });
  const desired = population >= 4 && connectedRoads.length >= 3 ? Math.min(10, Math.floor(population / 6), Math.floor(connectedRoads.length / 3)) : 0;
  while (trafficCars.length > desired) scene.remove(trafficCars.pop()!.mesh);
  while (trafficCars.length < desired) {
    const seed = trafficCars.length * 17 + growthTick * 3 + roads.length;
    const origin = connectedRoads[Math.abs(seed) % connectedRoads.length]!;
    const [x, z] = origin.split(",").map(Number);
    const next = chooseNextRoad(x!, z!, null, seed + 1);
    if (!next) break;
    const mesh = createCarMesh(seed);
    mesh.position.set(x!, 0, z!); scene.add(mesh);
    trafficCars.push({ mesh, x: x!, z: z!, fromX: x!, fromZ: z!, toX: next.x, toZ: next.z, progress: 0, previous: null, routeSeed: seed });
  }
}

function animateTraffic(delta: number) {
  for (const car of trafficCars) {
    car.progress += delta * speed * 0.72;
    while (car.progress >= 1) {
      car.progress -= 1;
      car.previous = key(car.fromX, car.fromZ);
      car.x = car.toX; car.z = car.toZ;
      car.fromX = car.x; car.fromZ = car.z;
      car.routeSeed += 1;
      const next = chooseNextRoad(car.x, car.z, car.previous, car.routeSeed);
      if (next) { car.toX = next.x; car.toZ = next.z; }
      else { car.toX = car.fromX; car.toZ = car.fromZ; car.progress = 0; }
    }
    const px = car.fromX + (car.toX - car.fromX) * car.progress;
    const pz = car.fromZ + (car.toZ - car.fromZ) * car.progress;
    car.mesh.position.set(px, 0, pz);
    car.mesh.rotation.y = Math.atan2(car.toX - car.fromX, car.toZ - car.fromZ);
  }
}

function updateStats() {
  document.querySelector("#money")!.textContent = "$" + money.toLocaleString("en-US");
  document.querySelector("#population")!.textContent = population.toLocaleString("en-US");
  document.querySelector("#happiness")!.textContent = population ? "78%" : "—";
  const education = document.querySelector("#education");
  const adults = Math.max(0, population - childrenPopulation);
  if (education) education.textContent = population ? `Kids ${educatedChildren}/${childrenPopulation} · Adults ${educatedAdults}/${adults}` : "—";
}

let toastTimer = 0;
function showToast(message: string) {
  const element = document.querySelector<HTMLDivElement>("#toast")!;
  element.textContent = message;
  element.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => element.classList.remove("show"), 1800);
}

function placeTile(x: number, z: number) {
  if (Math.abs(x) > mapLimit || Math.abs(z) > mapLimit) return;
  const existing = cells.get(key(x, z));
  if (selectedTool === "bulldoze") {
    if (!existing) return;
    if (existing.kind === "home") {
      population = Math.max(0, population - 4);
      childrenPopulation = Math.max(0, childrenPopulation - 1);
      educatedChildren = Math.min(educatedChildren, childrenPopulation);
      educatedAdults = Math.min(educatedAdults, Math.max(0, population - childrenPopulation));
      educatedPopulation = educatedChildren + educatedAdults;
    }
    removeCell(x, z);
    syncTrafficCars();
    updateStats();
    persistCity();
    showToast("Tile cleared");
    return;
  }
  if (existing) {
    showToast("That tile is already occupied");
    return;
  }
  if (selectedTool === "school" && population < 4) { showToast("A school needs at least 4 residents"); return; }
  if (selectedTool === "library" && population < 8) { showToast("A library needs at least 8 residents"); return; }
  const cost = costs[selectedTool];
  if (money < cost) {
    showToast("Not enough money");
    return;
  }
  money -= cost;
  putCell(x, z, selectedTool);
  syncTrafficCars();
  updateStats();
  persistCity();
}

function runEconomy() {
  const counts = { home: 0, shop: 0, factory: 0, road: 0, tree: 0, park: 0 };
  for (const cell of cells.values()) {
    if (cell.kind in counts) counts[cell.kind as keyof typeof counts] += 1;
  }
  const workplaceIncome = population > 0 ? counts.shop * 18 + counts.factory * 12 : 0;
  const levelIncome = [...cells.values()].reduce((sum, cell) => sum + (cell.level - 1) * (cell.kind === "home" ? 5 : cell.kind === "shop" ? 16 : cell.kind === "factory" ? 12 : 0), 0);
  const skilledIncome = Math.floor(educatedPopulation * 2);
  const income = population + counts.home * 4 + workplaceIncome + skilledIncome + levelIncome;
  const schoolCount = [...cells.values()].filter(cell => cell.kind === "school").length;
  const libraryCount = [...cells.values()].filter(cell => cell.kind === "library").length;
  const newChildEducation = Math.min(childrenPopulation - educatedChildren, schoolCount * 2);
  const adultPopulation = Math.max(0, population - childrenPopulation);
  const newAdultEducation = Math.min(adultPopulation - educatedAdults, libraryCount);
  if (newChildEducation > 0) educatedChildren += newChildEducation;
  if (newAdultEducation > 0) educatedAdults += newAdultEducation;
  educatedPopulation = educatedChildren + educatedAdults;
  const educationRatio = population > 0 ? educatedPopulation / population : 0;
  let upgraded = 0;
  for (const cell of cells.values()) {
    if (cell.level >= 3) continue;
    const canUpgradeHome = cell.kind === "home" && schoolCount > 0 && childrenPopulation > 0 && educatedChildren / childrenPopulation >= 0.45;
    const canUpgradeWorkplace = (cell.kind === "shop" || cell.kind === "factory") && libraryCount > 0 && educationRatio >= 0.35;
    if (canUpgradeHome || canUpgradeWorkplace) {
      cell.level += 1;
      addLevelBadge(cell.mesh, cell.level);
      upgraded += 1;
    }
  }
  const upkeep = counts.road + counts.tree + counts.park * 2 + schoolCount * 8 + libraryCount * 5;
  const net = income - upkeep;
  money = Math.max(0, money + net);
  updateStats();
  syncTrafficCars();
  persistCity();
  if (upgraded > 0) showToast(`${upgraded} building${upgraded === 1 ? "" : "s"} upgraded`);
  else if (net !== 0) showToast(net > 0 ? `City income +${net.toLocaleString("en-US")}` : `City upkeep -${Math.abs(net).toLocaleString("en-US")}`);
}

function growCity() {
  growthTick += 1;
  const simulationCells = new Map(
    [...cells.entries()].map(([id, cell]) => [id, { kind: cell.kind }] as const)
  );
  const newBuildings = getGrowthCandidates(simulationCells, growthTick, population);
  for (const building of newBuildings) {
    const old = cells.get(key(building.x, building.z));
    if (!old || (old.kind !== "residential" && old.kind !== "commercial" && old.kind !== "industrial")) continue;
    putCell(building.x, building.z, building.kind);
    if (building.kind === "home") { population += 4; childrenPopulation += 1; }
    money += building.kind === "home" ? 25 : 45;
  }
  updateStats();
  syncTrafficCars();
  if (newBuildings.length) {
    persistCity();
    showToast("Your city is starting to grow!");
  }
}

function pointerToTile(event: PointerEvent) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  if (!raycaster.ray.intersectPlane(groundPlane, hit)) return null;
  return { x: Math.floor(hit.x + 0.5), z: Math.floor(hit.z + 0.5) };
}

let painting = false;
let paintPointerId: number | null = null;
let lastPaintedTile = "";
const activeTouches = new Map<number, { x: number; y: number }>();
let pinchDistance = 0;
let touchStart: { x: number; y: number; tile: { x: number; z: number } | null } | null = null;
let touchMoved = false;
let touchPinching = false;
const distanceBetweenTouches = () => {
  const points = [...activeTouches.values()];
  return points.length < 2 ? 0 : Math.hypot(points[0]!.x - points[1]!.x, points[0]!.y - points[1]!.y);
};
renderer.domElement.addEventListener("pointermove", (event) => {
  if (event.pointerType === "touch" && activeTouches.has(event.pointerId)) {
    activeTouches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (activeTouches.size >= 2) {
      const nextDistance = distanceBetweenTouches();
      if (pinchDistance > 0 && nextDistance > 0) zoom(nextDistance / pinchDistance);
      pinchDistance = nextDistance;
      touchPinching = true;
      painting = false;
      touchStart = null;
      event.preventDefault();
      return;
    }
    if (touchStart && !touchMoved && Math.hypot(event.clientX - touchStart.x, event.clientY - touchStart.y) > 8) {
      touchMoved = true;
      painting = true;
      const startTile = touchStart.tile;
      if (startTile) {
        lastPaintedTile = key(startTile.x, startTile.z);
        placeTile(startTile.x, startTile.z);
      }
    }
  }
  const tile = pointerToTile(event);
  document.querySelector("#coords")!.textContent = tile ? `${tile.x}, ${tile.z}` : "—";
  if (event.pointerType === "touch" && activeTouches.size >= 2) return;
  if (painting && paintPointerId === event.pointerId && tile && (event.pointerType === "touch" || (event.buttons & 1) === 1)) {
    const id = key(tile.x, tile.z);
    if (id !== lastPaintedTile) {
      lastPaintedTile = id;
      placeTile(tile.x, tile.z);
    }
  }
});
renderer.domElement.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !event.isPrimary && event.pointerType !== "touch") return;
  renderer.domElement.setPointerCapture(event.pointerId);
  if (event.pointerType === "touch") {
    activeTouches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (activeTouches.size >= 2) {
      touchPinching = true;
      pinchDistance = distanceBetweenTouches();
      touchStart = null;
      painting = false;
      paintPointerId = null;
      event.preventDefault();
      return;
    }
    touchStart = { x: event.clientX, y: event.clientY, tile: pointerToTile(event) };
    touchMoved = false;
    touchPinching = false;
    paintPointerId = event.pointerId;
    lastPaintedTile = "";
    return;
  }
  painting = true;
  paintPointerId = event.pointerId;
  lastPaintedTile = "";
  const tile = pointerToTile(event);
  if (tile) {
    lastPaintedTile = key(tile.x, tile.z);
    placeTile(tile.x, tile.z);
  }
});
const stopPainting = (event: PointerEvent) => {
  if (event.pointerType === "touch") {
    const wasPinching = touchPinching || activeTouches.size > 1;
    activeTouches.delete(event.pointerId);
    if (activeTouches.size < 2) pinchDistance = 0;
    if (activeTouches.size === 0) {
      if (!wasPinching && !touchMoved && touchStart?.tile) placeTile(touchStart.tile.x, touchStart.tile.z);
      touchStart = null;
      touchMoved = false;
      touchPinching = false;
      painting = false;
      paintPointerId = null;
      lastPaintedTile = "";
    }
    return;
  }
  if (paintPointerId !== event.pointerId) return;
  painting = false;
  paintPointerId = null;
  lastPaintedTile = "";
};
renderer.domElement.addEventListener("pointerup", stopPainting);
renderer.domElement.addEventListener("pointercancel", stopPainting);
renderer.domElement.addEventListener("lostpointercapture", stopPainting);
renderer.domElement.addEventListener("contextmenu", (event) => event.preventDefault());

document.querySelectorAll<HTMLButtonElement>(".tool").forEach((button) => {
  button.addEventListener("click", () => {
    selectedTool = button.dataset.tool as Tool;
    document.querySelectorAll(".tool").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
  });
});

window.addEventListener("keydown", (event) => {
  const shortcuts: Record<string, Tool> = { "1": "road", "2": "residential", "3": "commercial", "4": "industrial", "5": "tree", "6": "park", "7": "school", "8": "library", x: "bulldoze", X: "bulldoze" };
  const tool = shortcuts[event.key];
  if (tool) document.querySelector<HTMLButtonElement>(`[data-tool="${tool}"]`)?.click();
  if (event.code === "Space") {
    event.preventDefault();
    togglePause();
  }
});

function togglePause() {
  paused = !paused;
  document.querySelector("#pause-button")!.textContent = paused ? "▶" : "Ⅱ";
  showToast(paused ? "Simulation paused" : "Simulation resumed");
}
document.querySelector("#pause-button")!.addEventListener("click", togglePause);
document.querySelector("#speed-button")!.addEventListener("click", () => {
  speed = speed === 1 ? 2 : speed === 2 ? 4 : 1;
  document.querySelector("#speed-button")!.textContent = speed + "×";
});

function zoom(factor: number) {
  camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, 0.6, 2.5);
  camera.updateProjectionMatrix();
}
document.querySelector("#zoom-in")!.addEventListener("click", () => zoom(1.18));
document.querySelector("#zoom-out")!.addEventListener("click", () => zoom(0.85));
document.querySelectorAll<HTMLButtonElement>("[data-pan]").forEach((button) => {
  button.addEventListener("click", () => {
    const [dx, dz] = button.dataset.pan!.split(",").map(Number);
    const step = 1.6;
    camera.position.x += dx! * step;
    camera.position.z += dz! * step;
    controls.target.x += dx! * step;
    controls.target.z += dz! * step;
    controls.update();
  });
});

document.querySelector("#reset-camera")!.addEventListener("click", () => {
  camera.position.set(24, 28, 24);
  controls.target.set(0, 0, 0);
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  controls.update();
});
renderer.domElement.addEventListener("wheel", (event) => {
  event.preventDefault();
  zoom(event.deltaY > 0 ? 0.92 : 1.08);
}, { passive: false });

function persistCity() {
  const data: SaveData = {
    version: 4, money, population, educatedPopulation, childrenPopulation, educatedChildren, educatedAdults,
    cells: [...cells.entries()].map(([id, cell]) => {
      const [x, z] = id.split(",").map(Number);
      return { x: x!, z: z!, kind: cell.kind, level: cell.level };
    })
  };
  // Keep the original key so existing browser saves are upgraded in place.
  localStorage.setItem("cityio-save-v1", JSON.stringify(data));
}

function saveCity() {
  persistCity();
  showToast("City saved on this device");
}

function clearCityState() {
  city.clear();
  cells.clear();
  money = 25000;
  population = 0;
  educatedPopulation = 0;
  childrenPopulation = 0;
  educatedChildren = 0;
  educatedAdults = 0;
  trafficCars.forEach(car => scene.remove(car.mesh));
  trafficCars.length = 0;
  growthTick = 0;
  simSeconds = 0;
  lastGrowth = 0;
  economySeconds = 0;
  updateStats();
}
function applySaveData(data: SaveData) {
  clearCityState();
  for (const cell of data.cells) {
    if (Number.isInteger(cell.x) && Number.isInteger(cell.z) && Math.abs(cell.x) <= mapLimit && Math.abs(cell.z) <= mapLimit) {
      putCell(cell.x, cell.z, cell.kind, Math.max(1, Math.min(3, Number(cell.level) || 1)));
    }
  }
  money = Number.isFinite(data.money) ? data.money : 25000;
  population = Number.isFinite(data.population) ? data.population : 0;
  childrenPopulation = Math.max(0, Math.min(population, Number.isFinite(data.childrenPopulation) ? data.childrenPopulation! : Math.floor(population * 0.25)));
  educatedChildren = Math.max(0, Math.min(childrenPopulation, Number.isFinite(data.educatedChildren) ? data.educatedChildren! : Math.floor((data.educatedPopulation ?? 0) * 0.25)));
  educatedAdults = Math.max(0, Math.min(population - childrenPopulation, Number.isFinite(data.educatedAdults) ? data.educatedAdults! : (data.educatedPopulation ?? 0) - educatedChildren));
  educatedPopulation = educatedChildren + educatedAdults;
  updateStats();
  syncTrafficCars();
  persistCity();
}
function readSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as SaveData;
    if ((data.version !== 1 && data.version !== 2 && data.version !== 3 && data.version !== 4) || !Array.isArray(data.cells)) return null;
    return data;
  } catch { return null; }
}
function loadCity() {
  const data = readSave(localStorage.getItem("cityio-save-v1"));
  if (!data) return;
  applySaveData(data);
}
function newCity() {
  if (!window.confirm("Start a new city? Your current city will be saved as the previous city so you can restore it later.")) return;
  const current = localStorage.getItem("cityio-save-v1");
  if (current) localStorage.setItem("cityio-previous-city-v1", current);
  clearCityState();
  persistCity();
  showToast("New city created");
}
function loadPreviousCity() {
  const previous = readSave(localStorage.getItem("cityio-previous-city-v1"));
  if (!previous) { showToast("No previous city is saved yet"); return; }
  const current = localStorage.getItem("cityio-save-v1");
  if (current) localStorage.setItem("cityio-previous-city-v1", current);
  applySaveData(previous);
  showToast("Previous city loaded");
}
document.querySelector("#save-button")!.addEventListener("click", saveCity);
document.querySelector("#new-city-button")!.addEventListener("click", newCity);
document.querySelector("#load-button")!.addEventListener("click", loadPreviousCity);
window.addEventListener("pagehide", persistCity);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") persistCity();
});
loadCity();
updateStats();

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  if (!paused) {
    simSeconds += delta * speed;
    if (simSeconds - economySeconds >= 10) { economySeconds = simSeconds; runEconomy(); }
    if (simSeconds - lastGrowth >= 9) {
      lastGrowth = simSeconds;
      growCity();
    }
  }
  animateTraffic(delta);
  controls.update();
  renderer.render(scene, camera);
}
animate();

const resizeObserver = new ResizeObserver(() => {
  const width = root.clientWidth;
  const height = Math.max(root.clientHeight, 1);
  const viewHeight = 24;
  const aspect = width / height;
  camera.left = -viewHeight * aspect / 2;
  camera.right = viewHeight * aspect / 2;
  camera.top = viewHeight / 2;
  camera.bottom = -viewHeight / 2;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
});
resizeObserver.observe(root);
showToast("Welcome to your new city");
