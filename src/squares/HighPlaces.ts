import { FIGURE, type RoomSurfaces } from "../room/RoomSurfaces.ts";
import type { Square } from "./SquareMap.ts";

/** Tells what an area of joined squares stands on: ground, something in the room, or the top of a wall. */
export class HighPlaces {
  private readonly surfaces: RoomSurfaces;
  private readonly size: number;

  constructor(surfaces: RoomSurfaces, squareSize: number) {
    this.surfaces = surfaces;
    this.size = squareSize;
  }

  /** Whether more of what is round it is lower than higher, as for the top of a table or a wall. */
  isTop(area: readonly Square[]): boolean {
    const { higher, drops, open } = this.round(area);
    return drops.length + open > higher;
  }

  /**
   * Whether it looks like the top of a wall, which in a real place would go on up to the roof:
   * one solid piece, too high to climb to from the ground beside it. A gallery has air under
   * it, and crates are low enough to climb, one at a time.
   */
  isWallTop(area: readonly Square[]): boolean {
    if (!this.isTop(area)) return false;
    const { drops } = this.round(area);
    const middle = drops.sort((a, b) => a - b)[Math.floor(drops.length / 2)];
    if (middle === undefined || middle < FIGURE.climb) return false;
    const solid = area.filter(({ spot }) => this.surfaces.solidBelow(spot.x, spot.y, spot.z) >= FIGURE.climb);
    return solid.length > area.length / 2;
  }

  /** What lies beside an area. drops: how far down to each lower place. open: places with nothing there at all. */
  private round(area: readonly Square[]): { higher: number; drops: number[]; open: number } {
    const key = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`;
    const inside = new Set(area.map(({ centre }) => key(centre.x, centre.y)));
    const found = { higher: 0, drops: [] as number[], open: 0 };
    for (const { centre, spot } of area) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [x, y] = [centre.x + dx * this.size, centre.y + dy * this.size];
      if (inside.has(key(x, y))) continue;
      const heights = this.surfaces.standingHeights(x, y);
      if (heights.length === 0) found.open++;
      else if (Math.max(...heights) > spot.z + FIGURE.step) found.higher++;
      else if (Math.max(...heights) < spot.z - FIGURE.step) found.drops.push(spot.z - Math.max(...heights));
    }
    return found;
  }
}
