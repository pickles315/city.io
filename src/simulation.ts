export type SimulationKind =
  | "road"
  | "residential"
  | "commercial"
  | "industrial"
  | "tree"
  | "park"
  | "bulldoze"
  | "home"
  | "shop"
  | "factory";

export type SimulationCell = { kind: SimulationKind };
export type GrowthBuilding = {
  x: number;
  z: number;
  kind: "home" | "shop" | "factory";
};

const cellKey = (x: number, z: number) => `${x},${z}`;

export function hasAdjacentRoad(
  cells: ReadonlyMap<string, SimulationCell>,
  x: number,
  z: number
): boolean {
  return (
    cells.get(cellKey(x + 1, z))?.kind === "road" ||
    cells.get(cellKey(x - 1, z))?.kind === "road" ||
    cells.get(cellKey(x, z + 1))?.kind === "road" ||
    cells.get(cellKey(x, z - 1))?.kind === "road"
  );
}

/**
 * Returns the zones that should develop on this simulation tick.
 * The coordinate hash makes growth repeatable: the same city and tick
 * always produce the same result, without relying on Math.random().
 */
export function getGrowthCandidates(
  cells: ReadonlyMap<string, SimulationCell>,
  tick: number,
  population = 0
): GrowthBuilding[] {
  const candidates: GrowthBuilding[] = [];

  for (const [id, cell] of cells) {
    if (
      cell.kind !== "residential" &&
      cell.kind !== "commercial" &&
      cell.kind !== "industrial"
    ) {
      continue;
    }

    const [x, z] = id.split(",").map(Number);
    if (!Number.isInteger(x) || !Number.isInteger(z)) continue;
    if (!hasAdjacentRoad(cells, x, z)) continue;
    // A town must have residents before workplaces can develop. Industry
    // unlocks first; shops need a larger local customer base.
    if (cell.kind === "industrial" && population < 4) continue;
    if (cell.kind === "commercial" && population < 8) continue;

    const coordinateHash = Math.abs((x * 73856093) ^ (z * 19349663));
    if ((coordinateHash + Math.max(0, Math.floor(tick))) % 4 !== 0) continue;

    candidates.push({
      x,
      z,
      kind:
        cell.kind === "residential"
          ? "home"
          : cell.kind === "commercial"
            ? "shop"
            : "factory",
    });
  }

  return candidates;
}
