import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import "./style.css";

type Tool = "road" | "residential" | "commercial" | "industrial" | "bulldoze";
type Kind = Tool | "home" | "shop" | "factory";
type Cell = { kind: Kind; mesh: THREE.Group };
type SaveData = { version: 1; money: number; population: number; cells: { x: number; z: number; kind: Kind }[] };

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
const costs: Record<Tool, number> = { road: 120, residential: 80, commercial: 100, industrial: 100, bulldoze: 0 };
const tileColors: Record<string, number> = {
  road: 0x454d52, residential: 0x477b5c, commercial: 0x76618d, industrial: 0x9a8050,
  home: 0xd2b58c, shop: 0xb5a2d1, factory: 0xb6a477
};

let selectedTool: Tool = "road";
let money = 25000;
let population = 0;
let paused = false;
let speed = 1;
let simSeconds = 0;
let lastGrowth = 0;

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
    const overlay = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 0.018, 0.78),
      new THREE.MeshBasicMaterial({ color: tileColors[kind], transparent: true, opacity: 0.3 })
    );
    overlay.position.y = 0.095;
    group.add(overlay);
  } else {
    const height = kind === "home" ? 0.58 : kind === "shop" ? 0.9 : 0.74;
    const width = kind === "home" ? 0.56 : 0.68;
    const building = new THREE.Mesh(new THREE.BoxGeometry(width, height, width), material(tileColors[kind]));
    building.position.y = 0.12 + height / 2;
    building.castShadow = true;
    building.receiveShadow = true;
    group.add(building);
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.06, 0.09, width + 0.06),
      material(kind === "home" ? 0x754d3d : kind === "shop" ? 0x55496b : 0x665c4a)
    );
    roof.position.y = 0.12 + height + 0.045;
    roof.castShadow = true;
    group.add(roof);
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

function hasRoadNearby(x: number, z: number) {
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => cells.get(key(x + dx!, z + dz!))?.kind === "road");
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
}

function growCity() {
  const newBuildings: { x: number; z: number; kind: "home" | "shop" | "factory" }[] = [];
  for (const [id, cell] of cells) {
    if (cell.kind !== "residential" && cell.kind !== "commercial" && cell.kind !== "industrial") continue;
    const [x, z] = id.split(",").map(Number);
    if (hasRoadNearby(x!, z!) && Math.random() > 0.45) {
      newBuildings.push({
        x: x!, z: z!,
        kind: cell.kind === "residential" ? "home" : cell.kind === "commercial" ? "shop" : "factory"
      });
    }
  }
  for (const building of newBuildings) {
    const old = cells.get(key(building.x, building.z));
    if (!old || (old.kind !== "residential" && old.kind !== "commercial" && old.kind !== "industrial")) continue;
    putCell(building.x, building.z, building.kind);
    if (building.kind === "home") population += 4;
    money += building.kind === "home" ? 25 : 45;
  }
  updateStats();
  if (newBuildings.length) showToast("Your city is starting to grow!");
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
  const shortcuts: Record<string, Tool> = { "1": "road", "2": "residential", "3": "commercial", "4": "industrial", x: "bulldoze", X: "bulldoze" };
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

function saveCity() {
  const data: SaveData = {
    version: 1, money, population,
    cells: [...cells.entries()].map(([id, cell]) => {
      const [x, z] = id.split(",").map(Number);
      return { x: x!, z: z!, kind: cell.kind };
    })
  };
  localStorage.setItem("cityio-save-v1", JSON.stringify(data));
  showToast("City saved in this browser");
}

function loadCity() {
  const raw = localStorage.getItem("cityio-save-v1");
  if (!raw) return;
  try {
    const data = JSON.parse(raw) as SaveData;
    if (data.version !== 1 || !Array.isArray(data.cells)) return;
    for (const cell of data.cells) putCell(cell.x, cell.z, cell.kind);
    money = data.money;
    population = data.population;
    updateStats();
  } catch {
    showToast("Couldn't load the saved city");
  }
}
document.querySelector("#save-button")!.addEventListener("click", saveCity);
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
