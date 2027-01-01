import { Vector3, type Box3 } from "three";
import { Climbables } from "../room/Climbables.ts";
import type { RoomModel } from "../room/RoomModel.ts";
import { FIGURE, RoomSurfaces } from "../room/RoomSurfaces.ts";
import { HighPlaces } from "../squares/HighPlaces.ts";
import { Routes, SquareMap, USUAL_RULES, type Square } from "../squares/SquareMap.ts";
import type { MarkerList } from "../scene/Marker.ts";
import type { Finding } from "./Finding.ts";

/** Looks at one room by itself, with its own origin at 0, and says what would get in the way of play. */
export class RoomChecker {
  private readonly room: RoomModel;
  private readonly findings: Finding[] = [];

  private constructor(room: RoomModel) {
    this.room = room;
  }

  /** tokens: the map tokens suggested for this room. isAlone: whether it is the only room of its map. */
  static check(room: RoomModel, tokens: MarkerList[string] = [], isAlone = true): Finding[] {
    const checker = new RoomChecker(room);
    if (checker.checkSize()) {
      checker.checkLevel();
      checker.checkGrid();
      checker.checkPieces();
      checker.checkStandIns();
      checker.checkSolids();
      checker.checkDoors();
      checker.checkHardWays();
      checker.checkClimbables(isAlone);
      checker.checkLostSquares();
      checker.checkTokens(tokens);
      checker.checkPlants();
      checker.checkTightSquares();
    }
    return checker.findings;
  }

  private fix(text: string): void {
    this.findings.push({ level: "fix", text });
  }

  private ask(text: string): void {
    this.findings.push({ level: "ask", text });
  }

  private fine(text: string): void {
    this.findings.push({ level: "fine", text });
  }

  static at(...values: number[]): string {
    return `(${values.map((v) => +v.toFixed(1) + 0).join(", ")})`;
  }

  /** Where some squares are, as a range or a single place. */
  static around(squares: readonly Square[]): string {
    if (squares.length === 1) return `at ${RoomChecker.at(...squares[0].place)}`;
    const range = (k: number) => {
      const all = squares.map((s) => s.place[k]);
      const [low, high] = [Math.min(...all), Math.max(...all)];
      return high - low < 0.1 ? `${+low.toFixed(1)}` : `${+low.toFixed(1)} to ${+high.toFixed(1)}`;
    };
    return `x ${range(0)}, y ${range(1)}, height ${range(2)}`;
  }

  /** Whether there is anything to play on. If not, nothing else is worth saying. */
  private checkSize(): boolean {
    const { min, max } = this.room.info.bounds;
    const [width, depth] = [max[0] - min[0], max[1] - min[1]];
    if (Math.max(width, depth) < 4 || Math.max(width, depth) > 400) {
      this.fix(`The room measures ${width.toFixed(2)} by ${depth.toFixed(2)} m. Is it full size, and in the right units?`);
      return false;
    }
    if (this.room.squares.squares.length === 0) {
      this.fix(`There is nowhere to stand. A figure needs a flat enough surface facing up, with ${FIGURE.headroom} m of room above it.`);
      return false;
    }
    return true;
  }

  /** The height most of the floor is at. */
  private get mainLevel(): number {
    const count = new Map<string, number>();
    for (const { spot } of this.room.squares.squares) count.set(spot.z.toFixed(1), (count.get(spot.z.toFixed(1)) ?? 0) + 1);
    return Number([...count].sort((a, b) => b[1] - a[1])[0][0]);
  }

  private checkLevel(): void {
    const { squares } = this.room.squares;
    if (squares.some(({ spot }) => Math.abs(spot.z) < 0.3)) return;
    this.fix(`No floor is at height 0. Most of it is at ${this.mainLevel.toFixed(1)}. Put the main floor at 0, even in a room upstairs.`);
  }

  private checkGrid(): void {
    const { room } = this, size = room.info.squareSize;
    const tiles = room.surfaces.tiles(size);
    if (!room.isGridMarked) {
      this.fine(`No complete grid of ${size} m squares was found marked on the floor. The squares start from x ${this.line(0)} and y ${this.line(1)}, and every ${size} m from there.`);
      return;
    }
    // How far each tile is from where the grid would have it, each way.
    const off = (tile: Vector3, k: "x" | "y") => {
      const step = (tile[k] - room.grid[k]) / size - 0.5;
      return (step - Math.round(step)) * size;
    };
    const stray = tiles.filter((tile) => Math.max(Math.abs(off(tile, "x")), Math.abs(off(tile, "y"))) > 0.1);
    if (stray.length < 4) return;
    // Say how far out each group is, as a different grid in one part of the room looks like one mistake.
    const groups = Map.groupBy(stray, (tile) => `${Math.abs(off(tile, "x")).toFixed(1)},${Math.abs(off(tile, "y")).toFixed(1)}`);
    for (const [key, group] of groups) {
      const [dx, dy] = key.split(",").map(Number);
      const range = (k: "x" | "y") => `${k} ${+Math.min(...group.map((t) => t[k])).toFixed(1)} to ${+Math.max(...group.map((t) => t[k])).toFixed(1)}`;
      const out = [dx > 0.05 && `${dx} m in x`, dy > 0.05 && `${dy} m in y`].filter(Boolean).join(" and ");
      const text = `${group.length} of the ${tiles.length} squares marked on the floor are off the room's grid by ${out}: ${range("x")}, ${range("y")}. The grid has a line at x ${this.line(0)} and y ${this.line(1)}.`;
      if (group.length >= 4) this.fix(`${text} A room has one grid, so what is played on won't match what is drawn there.`);
    }
  }

  /** Where the grid line nearest the room's origin is. */
  private line(k: 0 | 1): number {
    const size = this.room.info.squareSize, v = this.room.grid.getComponent(k);
    return +(v - Math.round(v / size) * size).toFixed(2) + 0;
  }

  private checkPieces(): void {
    const [main, ...others] = SquareMap.groups(this.room.squares.squares);
    for (const piece of others) {
      if (piece.length >= 8) {
        this.fix(`Two parts of the room don't connect: ${main.length} squares (${RoomChecker.around(main)}) and ${piece.length} squares (${RoomChecker.around(piece)}). `
          + "If they are meant to be apart, make them two rooms. If not, look for what is in the way.");
      } else {
        this.ask(`${piece.length === 1 ? "A square is" : `${piece.length} squares are`} cut off from the rest: ${RoomChecker.around(piece)}. A token can still be put there.`);
      }
    }
    const unreached = this.room.squares.leftOut;
    if (unreached.length > 0) {
this.fine(`${unreached.length} place${unreached.length > 1 ? "s" : ""} where a figure would fit ${unreached.length > 1 ? "are" : "is"} left out of play, as the top of a wall or out of reach: ${RoomChecker.around(unreached)}.${this.room.surfaces.namesCutAway ? "" : " The tops of walls are guessed from their shape. To say for certain, put \"cutaway\" in the names of the walls that really go up to the ceiling."}`);
    }
  }

  /** Big solid things under the floor, standing in for other rooms. They fill those rooms when all are shown together. */
  private checkStandIns(): void {
    for (const { name, extent } of this.room.parts) {
      const size = extent.getSize(new Vector3());
      if (extent.max.z < this.mainLevel - 0.3 && size.z > 1.5 && size.x * size.y > 20 && this.isBuried(extent)) {
        this.fix(`The part "${name}" is a solid mass ${size.z.toFixed(1)} m deep under the floor. If it stands in for the rooms below, leave it out, or name it under "hide" in the scene.`);
      }
    }
  }

  /** Walls that are only sheets, which figures would walk through. */
  private checkSolids(): void {
    const sheets = this.room.parts.filter(({ name, extent }) => extent.max.z - extent.min.z > 1 && !this.room.isSolid(name));
    if (sheets.length > 0) {
      this.ask(`${sheets.length === 1 ? "This part isn't a closed solid" : "These parts aren't closed solids"}: ${RoomChecker.list(sheets.map(({ name }) => name))}. A wall that is only a sheet stops nobody. Give anything that figures shouldn't walk through a thickness, and close it on every side.`);
    }
  }

  /** Whether next to none of its top can be stood on, so that it isn't ground itself, as the bed of a chasm is. */
  private isBuried({ min, max }: Box3): boolean {
    const across = 20;
    let ground = 0;
    for (let i = 0.5; i < across; i++) for (let j = 0.5; j < across; j++) {
      const heights = this.room.surfaces.standingHeights(min.x + ((max.x - min.x) * i) / across, min.y + ((max.y - min.y) * j) / across);
      if (heights.length > 0 && Math.max(...heights) <= max.z + 0.01) ground++;
    }
    return ground < 0.1 * across ** 2;
  }

  private checkDoors(): void {
    const { room } = this, size = room.info.squareSize;
    for (const { joint, follows } of room.info.doors) {
      if (follows) continue; // seen with the leaf it follows
      const door = room.doorway(joint);
      const [across, through] = door.max.x - door.min.x > door.max.y - door.min.y ? (["x", "y"] as const) : (["y", "x"] as const);
      const middle = door.getCenter(new Vector3());
      const where = `at ${RoomChecker.at(middle.x, middle.y, door.min.z)}`;
      const near = room.squares.squares.filter(({ spot }) => Math.abs(spot.z - door.min.z) < 0.6 && door.distanceToPoint(new Vector3(spot.x, spot.y, door.min.z)) < 1.2 * size);
      if (near.length === 0) {
        this.fix(`The door "${joint}" ${where} has no floor to stand on at either side, at its own height.`);
        continue;
      }
      // The clearest way up to it, trying a little to each side of the leaf.
      const thick = (door.max[through] - door.min[through]) / 2;
      const clear = Math.max(...[-1, 1].flatMap((side) => [0.15, 0.35].map((gap) => {
        let best = 0, run = 0;
        for (let v = door.min[across]; v <= door.max[across]; v += 0.05) {
          const p = { [across]: v, [through]: middle[through] + side * (thick + gap) } as { x: number; y: number };
          const stands = room.surfaces.standingHeights(p.x, p.y).some((z) => Math.abs(z - door.min.z) < 0.3);
          run = stands ? run + 0.05 : 0;
          best = Math.max(best, run);
        }
        return best;
      })));
      const width = door.max[across] - door.min[across];
      if (clear < 2 * FIGURE.halfWidth) {
        this.fix(`The way to the door "${joint}" ${where} is blocked: ${clear.toFixed(1)} m of its ${width.toFixed(1)} m is clear, and a figure needs ${2 * FIGURE.halfWidth} m.`);
      } else if (clear < USUAL_RULES.squeezeBelow) {
        this.fine(`The door "${joint}" ${where} is ${clear.toFixed(1)} m wide, so going through it is a squeeze.`);
      }
    }
    if (room.info.doors.length === 0) {
      this.fine("There are no doors. Where the room meets another, give the middle of the opening instead of a door's name.");
    }
  }

  /** The squares that can be walked between with no climb or squeeze: the largest such part of the room. */
  static onFoot(room: RoomModel): Square[] {
    const inside = new Set(room.squares.squares); // it may be joined to others
    return SquareMap.groups(room.squares.squares, (way, to) => inside.has(to) && !Routes.isChallenging(way, USUAL_RULES))[0] ?? [];
  }

  /** Places that can only be reached by climbing or squeezing. Often meant, but also how steps that are too high show up. */
  private checkHardWays(): void {
    const easy = new Set(RoomChecker.onFoot(this.room));
    const [main] = SquareMap.groups(this.room.squares.squares);
    const left = main.filter((square) => !easy.has(square));
    const tops: string[] = [];
    const places = new HighPlaces(this.room.surfaces, this.room.info.squareSize);
    for (const area of SquareMap.groups(left, (way) => !Routes.isChallenging(way, USUAL_RULES))) {
      const inside = new Set(area);
      const ways = area.flatMap((square) => [...square.links].filter(([other, way]) => !inside.has(other) && Routes.isChallenging(way, USUAL_RULES)));
      if (ways.length === 0) continue;
      const [to, best] = ways.reduce((a, b) => ((a[1].climb || 0.1) <= (b[1].climb || 0.1) ? a : b));
      const where = `${area.length} square${area.length > 1 ? "s" : ""} (${RoomChecker.around(area)})`;
      const from = `from the square at ${RoomChecker.at(...to.place)}`;
      if (best.climb === 0) {
        if (area.length < 3) continue; // behind a counter, say
        this.ask(`${where} can only be reached by a squeeze, ${best.width.toFixed(1)} m wide, ${from}. If anyone should pass easily, leave 0.8 m or more clear.`);
      } else if (places.isTop(area)) {
        if (area.length >= 4) tops.push(`${where}, by ${best.climb.toFixed(1)} m`);
      } else if (area.length >= 3) {
        this.ask(`${where} can only be reached by a climb of ${best.climb.toFixed(1)} m, ${from}. The nearest ground that can be walked to is at ${RoomChecker.at(...this.nearest(easy, area).place)}. If it should be walked to from there, keep each step to 0.2 m or less.`);
      }
    }
    if (tops.length > 0) this.fine(`Figures can climb up onto: ${tops.join("; ")}.`);
  }

  /** The one of some squares that is closest to any of an area. */
  private nearest(squares: ReadonlySet<Square>, area: readonly Square[]): Square {
    const far = (square: Square) => Math.min(...area.map(({ spot }) => spot.distanceTo(square.spot)));
    return [...squares].reduce((best, square) => (far(square) < far(best) ? square : best));
  }

  /** What is said to be easy to climb, and ladders that aren't. */
  private checkClimbables(isAlone: boolean): void {
    const { room } = this, names = room.parts.map(({ name }) => name);
    const ladders = names.filter((name) => /ladder/i.test(name) && !/climbable/i.test(name));
    if (ladders.length > 0) {
      this.ask(`Nobody can go up what is called ${RoomChecker.list(ladders)}, except by single climbs of up to ${FIGURE.climb} m. If it is a ladder to use, put "climbable" in the part's name.`);
    }
    const climbed = RoomChecker.climbed(room);
    const [none, some] = [0, 1].map((used) => [...climbed].filter(([, tops]) => Math.sign(tops.size) === used));
    // In a map of several rooms, they may lead from one to another. SceneChecker looks at that.
    if (isAlone && none.length > 0) this.ask(`${RoomChecker.list(none.map(([name]) => name))}: ${RoomChecker.NOT_CLIMBED}`);
    if (some.length > 0) {
      this.fine(`Easy to climb: ${some.map(([name, tops]) => {
        return `"${name}", up to ${tops.size} square${tops.size > 1 ? "s" : ""} (${RoomChecker.around([...tops])})`;
      }).join("; ")}.`);
    }
  }

  static readonly NOT_CLIMBED = "called climbable, but it isn't a way up from one place to another. It needs a clear place to stand beside its foot, and another beside its top, each within a square of it. If it is only a piece of something that is climbed, that is fine.";

  /** The parts of a room that are called climbable, each with the squares of the room that it leads up to. */
  static climbed(room: RoomModel): Map<string, Set<Square>> {
    const found = new Map(room.parts.filter(({ name }) => Climbables.NAME.test(name)).map(({ name }) => [name, new Set<Square>()]));
    if (found.size === 0) return found;
    const { surfaces, info: { squareSize }, squares: { squares, leftOut } } = room;
    for (const { to, names } of surfaces.climbables.ways([...squares, ...leftOut], surfaces, squareSize)) for (const name of names) found.get(name)?.add(to);
    return found;
  }

  /** Squares of the floor that drop out of play because furniture and the like leave nowhere to stand. */
  private checkLostSquares(): void {
    const { grid, info: { squareSize: size, bounds: { min, max } }, squares: { squares, leftOut }, surfaces } = this.room;
    const cell = (x: number, y: number) => `${Math.floor((x - grid.x) / size)},${Math.floor((y - grid.y) / size)}`;
    const here = Map.groupBy([...squares, ...leftOut], ({ centre }) => cell(centre.x, centre.y));
    const lost: string[] = [], across = 10;
    const first = (v: number, line: number) => line + (Math.floor((v - line) / size) + 0.5) * size;
    for (let x = first(min[0], grid.x); x < max[0]; x += size) for (let y = first(min[1], grid.y); y < max[1]; y += size) {
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].flatMap(([dx, dy]) => here.get(cell(x + dx * size, y + dy * size)) ?? []);
      const levels = [...new Set(near.filter((square) => squares.includes(square)).map(({ spot }) => +spot.z.toFixed(1)))];
      for (const level of levels) {
        if ((here.get(cell(x, y)) ?? []).some(({ spot }) => Math.abs(spot.z - level) < 1.5)) continue;
        let floor = 0, clear = 0;
        for (let i = 0.5; i < across; i++) for (let j = 0.5; j < across; j++) {
          const [px, py] = [x + (i / across - 0.5) * size, y + (j / across - 0.5) * size];
          if (surfaces.hasFloor(px, py, level)) floor++;
          if (surfaces.standingHeights(px, py).some((z) => Math.abs(z - level) < 0.1)) clear++;
        }
        // Squares that a wall or the edge of the room runs through are nobody's mistake.
        if (floor > 0.95 * across ** 2 && clear > 0.25 * across ** 2) {
          lost.push(RoomChecker.at(x, y, level));
          break;
        }
      }
    }
    if (lost.length > 0) this.ask(`${lost.length} square${lost.length > 1 ? "s have" : " has"} floor but nowhere to stand, because of what is on ${lost.length > 1 ? "them" : "it"}: ${RoomChecker.list(lost)}. A figure needs a clear patch about 0.8 m across, with a way to it.`);
  }

  private checkTokens(tokens: MarkerList[string]): void {
    for (const { name, at: [x, y, z], start } of tokens) {
      const what = start ? "The players' starting place" : `The map token "${name}"`;
      const { centre } = this.room.squares.nearest([x, y, z]);
      const aside = Math.max(Math.abs(centre.x - x), Math.abs(centre.y - y)) - this.room.info.squareSize / 2;
      if (aside > 0.1 || Math.abs(centre.z - z) > 0.6) {
        this.ask(`${what} at ${RoomChecker.at(x, y, z)} isn't on ground that anyone can stand on. It would be put at ${RoomChecker.at(...centre.toArray())}.`);
      } else if (!this.room.surfaces.standingHeights(x, y).some((height) => Math.abs(height - z) < 0.6)) {
        this.fine(`${what} at ${RoomChecker.at(x, y, z)} is inside something, so it would stand beside it.`);
      }
    }
  }

  private checkPlants(): void {
    const { parts } = this.room;
    const soft = parts.filter(({ material }) => RoomSurfaces.FOLIAGE.test(material));
    if (soft.length > 0) this.fine(`Figures push through: ${RoomChecker.list(soft.map(({ name }) => name))}.`);
    const solid = parts.filter(({ name, material }) => /fern|bush|shrub|foliage|leaves|grass|reeds|ivy|vine/i.test(name) && !RoomSurfaces.FOLIAGE.test(material));
    if (solid.length > 0) {
      this.fine(`These sound like plants but are made of something solid, so figures walk round them: ${RoomChecker.list(solid.map(({ name, material }) => `${name} (${material || "no material"})`))}.`);
    }
  }

  private static list(names: readonly string[]): string {
    return names.length > 6 ? `${names.slice(0, 6).join(", ")} and ${names.length - 6} more` : names.join(", ");
  }

  private checkTightSquares(): void {
    const { squares } = this.room.squares;
    const aside = squares.filter(({ spot, centre }) => Math.hypot(spot.x - centre.x, spot.y - centre.y) > 0.41);
    if (aside.length > 0) {
      this.fine(`In ${aside.length} of the ${squares.length} squares something is in the middle, so a figure stands to one side: ${RoomChecker.list(aside.map(({ place }) => RoomChecker.at(...place)))}.`);
    }
  }
}
