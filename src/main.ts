import * as THREE from "three";
import { Capacitor } from "@capacitor/core";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { getGrowthCandidates } from "./simulation";
import "./style.css";

type Tool = "road" | "residential" | "commercial" | "industrial" | "tree" | "park" | "bulldoze";
type Kind = Tool | "home" | "shop" | "factory";
type Cell = { kind: Kind; mesh: THREE.Group };
type SaveData = { version: 1 | 2; money: number; population: number; cells: { x: number; z: number; kind: Kind }[] };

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
grid.position.y = 0.012;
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
const costs: Record<Tool, number> = { road: 120, residential: 80, commercial: 100, industrial: 100, tree: 60, park: 180, bulldoze: 0 };
const tileColors: Record<string, number> = {
  road: 0x454d52, residential: 0x477b5c, commercial: 0x76618d, industrial: 0x9a8050,
  home: 0xd2b58c, shop: 0xb5a2d1, factory: 0xb6a477, tree: 0x477c54, park: 0x609565
};

let selectedTool: Tool = "road";
let money = 25000;
let population = 0;
let paused = false;
let speed = 1;
let simSeconds = 0;
let lastGrowth = 0;
let growthTick = 0;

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
    const asphalt = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.035, 0.88), material(0x30383d));
    asphalt.position.y = 0.095;
    group.add(asphalt);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.012, 0.52), new THREE.MeshBasicMaterial({ color: 0xc7bd91 }));
    stripe.position.y = 0.118;
    group.add(stripe);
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
  } else {
    const variation = Math.abs((x * 73856093) ^ (z * 19349663)) % 4;
    const height = (kind === "home" ? 0.52 : kind === "shop" ? 0.72 : 0.68) + variation * 0.09;
    const width = kind === "home" ? 0.48 + (variation % 2) * 0.08 : 0.62;
    const depth = kind === "factory" ? 0.62 : width;
    const building = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material(tileColors[kind]));
    building.position.y = 0.12 + height / 2;
    building.castShadow = true;
    building.receiveShadow = true;
    group.add(building);
    const roofColor = kind === "home" ? 0x754d3d : kind === "shop" ? 0x55496b : 0x665c4a;
    if (kind === "home" && variation % 2 === 0) {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(width * 0.78, 0.34, 4), material(roofColor));
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 0.12 + height + 0.13;
      roof.castShadow = true;
      group.add(roof);
    } else {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 0.07, 0.08, depth + 0.07), material(roofColor));
      roof.position.y = 0.12 + height + 0.04;
      roof.castShadow = true;
      group.add(roof);
    }
    const windowMaterial = new THREE.MeshStandardMaterial({ color: 0xb9d9d9, emissive: 0x263f45, roughness: 0.35 });
    const floors = Math.max(1, Math.floor(height / 0.22));
    for (let floor = 0; floor < floors; floor++) {
      for (let column = 0; column < 2; column++) {
        const windowMesh = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.095, 0.018), windowMaterial);
        windowMesh.position.set((column - 0.5) * width * 0.48, 0.2 + floor * 0.2, -depth / 2 - 0.011);
        group.add(windowMesh);
      }
    }
    if (kind === "home") {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.19, 0.025), material(0x594333));
      door.position.set(0, 0.215, -depth / 2 - 0.015);
      group.add(door);
    }
    if (kind === "factory") {
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.32, 0.13), material(0x77736a));
      chimney.position.set(width * 0.28, 0.12 + height + 0.19, depth * 0.2);
      group.add(chimney);
    }
  }
  return group;
}

function putCell(x: number, z: number, kind: Kind) {
  const id = key(x, z);
  const old = cells.get(id);
  if (old) city.remove(old.mesh);
  const mesh = makeTile(kind, x, z);
  city.add(mesh);
  cells.set(id, { kind, mesh });
}

function removeCell(x: number, z: number) {
  const id = key(x, z);
  const cell = cells.get(id);
  if (!cell) return;
  city.remove(cell.mesh);
  cells.delete(id);
}

function updateStats() {
  document.querySelector("#money")!.textContent = "$" + money.toLocaleString("en-US");
  document.querySelector("#population")!.textContent = population.toLocaleString("en-US");
  document.querySelector("#happiness")!.textContent = population ? "78%" : "—";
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
    if (existing.kind === "home") population = Math.max(0, population - 4);
    removeCell(x, z);
    updateStats();
    persistCity();
    showToast("Tile cleared");
    return;
  }
  if (existing) {
    showToast("That tile is already occupied");
    return;
  }
  const cost = costs[selectedTool];
  if (money < cost) {
    showToast("Not enough money");
    return;
  }
  money -= cost;
  putCell(x, z, selectedTool);
  updateStats();
  persistCity();
}

function growCity() {
  growthTick += 1;
  const simulationCells = new Map(
    [...cells.entries()].map(([id, cell]) => [id, { kind: cell.kind }] as const)
  );
  const newBuildings = getGrowthCandidates(simulationCells, growthTick);
  for (const building of newBuildings) {
    const old = cells.get(key(building.x, building.z));
    if (!old || (old.kind !== "residential" && old.kind !== "commercial" && old.kind !== "industrial")) continue;
    putCell(building.x, building.z, building.kind);
    if (building.kind === "home") population += 4;
    money += building.kind === "home" ? 25 : 45;
  }
  updateStats();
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

renderer.domElement.addEventListener("pointermove", (event) => {
  const tile = pointerToTile(event);
  document.querySelector("#coords")!.textContent = tile ? `${tile.x}, ${tile.z}` : "—";
});
renderer.domElement.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  const tile = pointerToTile(event);
  if (tile) placeTile(tile.x, tile.z);
});
renderer.domElement.addEventListener("contextmenu", (event) => event.preventDefault());

document.querySelectorAll<HTMLButtonElement>(".tool").forEach((button) => {
  button.addEventListener("click", () => {
    selectedTool = button.dataset.tool as Tool;
    document.querySelectorAll(".tool").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
  });
});

window.addEventListener("keydown", (event) => {
  const shortcuts: Record<string, Tool> = { "1": "road", "2": "residential", "3": "commercial", "4": "industrial", "5": "tree", "6": "park", x: "bulldoze", X: "bulldoze" };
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
    version: 2, money, population,
    cells: [...cells.entries()].map(([id, cell]) => {
      const [x, z] = id.split(",").map(Number);
      return { x: x!, z: z!, kind: cell.kind };
    })
  };
  // Keep the original key so existing browser saves are upgraded in place.
  localStorage.setItem("cityio-save-v1", JSON.stringify(data));
}

function saveCity() {
  persistCity();
  showToast("City saved on this device");
}

function loadCity() {
  const raw = localStorage.getItem("cityio-save-v1");
  if (!raw) return;
  try {
    const data = JSON.parse(raw) as SaveData;
    if ((data.version !== 1 && data.version !== 2) || !Array.isArray(data.cells)) return;
    for (const cell of data.cells) putCell(cell.x, cell.z, cell.kind);
    money = data.money;
    population = data.population;
    updateStats();
    if (data.version === 1) persistCity();
  } catch {
    showToast("Couldn't load the saved city");
  }
}
document.querySelector("#save-button")!.addEventListener("click", saveCity);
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
    if (simSeconds - lastGrowth >= 9) {
      lastGrowth = simSeconds;
      growCity();
    }
  }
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
