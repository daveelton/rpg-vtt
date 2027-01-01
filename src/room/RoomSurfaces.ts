import type { Object3D, Mesh } from "three";
import { Matrix4, Vector3 } from "three";
import { Climbables } from "./Climbables.ts";

/** A face crossed by a vertical line: its height, whether it faces up, and whether it is where a wall was cut away. */
interface Crossing { z: number; up: boolean; cut: boolean }

/** A figure's needs, in metres. They decide where it can stand and walk. */
export const FIGURE = {
  headroom: 1.8,
  /** The highest step it takes in its stride. Stair risers are usually under 0.2. */
  step: 0.25,
  /** The highest lip it can climb up or down: head height. */
  climb: 1.8,
  /** The widest slot in the floor it steps over without noticing. */
  stride: 0.4,
  /** Half the width of the gap it needs. */
  halfWidth: 0.25,
};

/**
 * The surfaces of one room, in the scene's axes (metres, Z up), and the
 * questions a figure asks of them: can I stand here, and can I walk from here to there?
 */
export class RoomSurfaces {
  private static readonly BUCKET = 0.25;
  /** Materials a figure pushes through instead of standing on. The model gives each part's material. */
  static readonly FOLIAGE = /\b(fern|foliage|leaf|leaves|grass|reeds?)\b/i;
  /** Parts named so are walls that really go on up to the ceiling. Nobody stands where they were cut. */
  static readonly CUT_AWAY = /cut[-_ ]?away/i;
  private readonly buckets = new Map<number, number[]>();
  /** Nine numbers per triangle. */
  private readonly corners: number[] = [];
  /** The first of the nine numbers of each triangle of a cut-away wall. */
  private readonly cuts = new Set<number>();
  /** Answers already worked out, by x and then y, to the millimetre. */
  private readonly known = new Map<number, Map<number, number[]>>();
  private count = 0;
  private readonly ownClimbables = new Climbables();
  /** How many answers to keep. Work goes from one part of a room to the next, so older ones are hardly asked for again. */
  private static readonly KEEP = 100_000;

  /** Other rooms' surfaces to be taken together with these. */
  private readonly others: readonly RoomSurfaces[];

  constructor(others: readonly RoomSurfaces[] = []) {
    this.others = others;
  }

  /**
   * Reads every solid part under the model's root, except those named (doors, which open).
   * placement: where the room's own origin sits in the scene.
   */
  static fromModel(root: Object3D, except: ReadonlySet<string>, placement: Vector3): RoomSurfaces {
    const surfaces = new RoomSurfaces();
    root.updateWorldMatrix(true, true);
    const toScene = new Matrix4().copy(root.matrixWorld).invert().premultiply(new Matrix4().makeTranslation(placement));
    for (const part of root.children) {
      if (except.has(part.name)) continue;
      const isFoliage = RoomSurfaces.FOLIAGE.test(part.userData.material ?? ""), isCut = RoomSurfaces.CUT_AWAY.test(part.name);
      const isClimbable = Climbables.NAME.test(part.name);
      if (isFoliage && !isClimbable) continue;
      part.traverse((node) => {
        if (!(node as Mesh).isMesh) return;
        for (const triangle of RoomSurfaces.trianglesOf(node as Mesh, toScene)) {
          if (!isFoliage) surfaces.addTriangle(triangle, isCut);
          if (isClimbable) surfaces.ownClimbables.add(triangle, part.name);
        }
      });
    }
    return surfaces;
  }

  /** Nine numbers for each. */
  private static *trianglesOf(mesh: Mesh, toScene: Matrix4): Generator<number[]> {
    const matrix = new Matrix4().multiplyMatrices(toScene, mesh.matrixWorld);
    const position = mesh.geometry.getAttribute("position");
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : position.count;
    const p = new Vector3();
    for (let i = 0; i + 2 < count; i += 3) {
      const triangle: number[] = [];
      for (let k = 0; k < 3; k++) {
        p.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(matrix);
        triangle.push(p.x, p.y, p.z);
      }
      yield triangle;
    }
  }

  /** One number for a bucket, for places within 4 km. Small whole numbers are looked up much faster than others. */
  private static key(a: number, b: number): number {
    return (a + 16384) * 32768 + b + 16384;
  }

  addTriangle(t: number[], isCut = false): void {
    const area = (t[3] - t[0]) * (t[7] - t[1]) - (t[6] - t[0]) * (t[4] - t[1]);
    if (Math.abs(area) < 1e-9) return; // vertical: no surface to stand on, and nothing overhead
    const id = this.corners.length;
    this.corners.push(...t);
    if (isCut) this.cuts.add(id);
    const cell = (v: number) => Math.floor(v / RoomSurfaces.BUCKET);
    for (let x = cell(Math.min(t[0], t[3], t[6])); x <= cell(Math.max(t[0], t[3], t[6])); x++) {
      for (let y = cell(Math.min(t[1], t[4], t[7])); y <= cell(Math.max(t[1], t[4], t[7])); y++) {
        const key = RoomSurfaces.key(x, y);
        const list = this.buckets.get(key);
        if (list) list.push(id);
        else this.buckets.set(key, [id]);
      }
    }
  }

  /** Adds a flat rectangle of floor. */
  addFloor(minX: number, minY: number, maxX: number, maxY: number, z: number): void {
    this.addTriangle([minX, minY, z, maxX, minY, z, maxX, maxY, z]);
    this.addTriangle([minX, minY, z, maxX, maxY, z, minX, maxY, z]);
  }

  /**
   * A corner of the grid drawn on the floor, found from where the sides of its squares
   * fall. Along an axis with no such squares, the corner given is used, and isMarked is false.
   */
  gridCorner(size: number, otherwise: Vector3): { corner: Vector3; isMarked: boolean } {
    const bin = 0.05, bins = Math.round(size / bin), enough = 12;
    const c = this.corners;
    const corner = otherwise.clone();
    let isMarked = true;
    for (const [across, along] of [[0, 1], [1, 0]]) {
      const sides = new Array<number>(bins).fill(0);
      for (let i = 0; i < c.length; i += 9) {
        for (const [a, b] of [[0, 3], [3, 6], [6, 0]]) {
          const length = Math.abs(c[i + a + along] - c[i + b + along]);
          if (Math.abs(c[i + a + across] - c[i + b + across]) > 0.001 || length < size / 2 || length > size * 1.01) continue;
          const v = c[i + a + across];
          sides[Math.round((v - Math.floor(v / size) * size) / bin) % bins]++;
        }
      }
      // Tiles stop a little short of the line between them, on both sides of it.
      const near = sides.map((n, i) => sides[(i + bins - 1) % bins] + n + sides[(i + 1) % bins]);
      const most = Math.max(...near);
      if (most < enough) {
        isMarked = false;
        continue;
      }
      const peak = near.map((n, i) => (n === most ? i : -1)).filter((i) => i >= 0);
      const best = peak.includes(0) && peak.includes(bins - 1) ? 0 : peak[Math.floor(peak.length / 2)];
      // Something else with a side close by can pull this off the line that most of them are on.
      const lean = (sides[(best + 1) % bins] - sides[(best + bins - 1) % bins]) / most;
      const middle = (best + Math.round(lean) + bins) % bins;
      corner.setComponent(across, middle * bin);
    }
    return { corner, isMarked };
  }

  /** The middles of the squares laid on the floor as separate tiles. Squares drawn only as lines aren't found. */
  tiles(size: number): Vector3[] {
    const c = this.corners;
    const found = new Map<string, Vector3>();
    const isSide = (v: number) => Math.abs(v) > size * 0.85 && Math.abs(v) < size * 1.01;
    for (let i = 0; i < c.length; i += 9) {
      const p = [0, 3, 6].map((k) => new Vector3(c[i + k], c[i + k + 1], c[i + k + 2]));
      for (let k = 0; k < 3; k++) {
        // Half a tile: two sides along the axes, meeting at a right angle.
        const [a, b, d] = [p[k], p[(k + 1) % 3], p[(k + 2) % 3]];
        const [u, v] = [b.clone().sub(a), d.clone().sub(a)];
        const flat = Math.max(Math.abs(u.z), Math.abs(v.z)) < 0.001;
        if (!flat || u.x * v.y - v.x * u.y <= 0) continue;
        if (isSide(u.x + u.y) && isSide(v.x + v.y) && Math.min(Math.abs(u.x), Math.abs(u.y)) < 0.001 && Math.min(Math.abs(v.x), Math.abs(v.y)) < 0.001) {
          const middle = b.clone().add(d).multiplyScalar(0.5);
          found.set(middle.toArray().map((n) => n.toFixed(2)).join(), middle);
        }
      }
    }
    return [...found.values()];
  }

  private crossings(x: number, y: number): Crossing[] {
    const c = this.corners;
    const found: Crossing[] = this.others.length > 0 ? this.others.flatMap((other) => other.crossings(x, y)) : [];
    const key = RoomSurfaces.key(Math.floor(x / RoomSurfaces.BUCKET), Math.floor(y / RoomSurfaces.BUCKET));
    for (const i of this.buckets.get(key) ?? []) {
      const ux = c[i + 3] - c[i], uy = c[i + 4] - c[i + 1];
      const vx = c[i + 6] - c[i], vy = c[i + 7] - c[i + 1];
      const px = x - c[i], py = y - c[i + 1];
      const area = ux * vy - vx * uy;
      const u = (px * vy - vx * py) / area;
      const v = (ux * py - px * uy) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      found.push({ z: c[i + 2] + u * (c[i + 5] - c[i + 2]) + v * (c[i + 8] - c[i + 2]), up: area > 0, cut: this.cuts.size > 0 && this.cuts.has(i) });
    }
    return found.sort((a, b) => a.z - b.z);
  }

  /** What is easy to climb. */
  get climbables(): Climbables {
    return this.others.length > 0 ? Climbables.together([this.ownClimbables, ...this.others.map((other) => other.climbables)]) : this.ownClimbables;
  }

  /** Whether a place is inside something solid, or where a wall goes on up from where it was cut away. */
  isSolid(x: number, y: number, z: number): boolean {
    const faces = this.crossings(x, y);
    return !!faces.find((face) => face.z > z)?.up || !!faces.filter((face) => face.z <= z).at(-1)?.cut;
  }

  /** Whether the model says which of its walls are cut away, so that it needn't be guessed. */
  get namesCutAway(): boolean {
    return this.cuts.size > 0;
  }

  /** Whether there is floor at about this height, even with something standing on it. */
  hasFloor(x: number, y: number, z: number): boolean {
    return this.crossings(x, y).some((face) => face.up && Math.abs(face.z - z) < 0.1);
  }

  /** How deep the solid piece is whose top is at this height. */
  solidBelow(x: number, y: number, z: number): number {
    let within = 0; // pieces that the height reached is inside
    for (const face of this.crossings(x, y).filter((f) => f.z < z + 0.01).reverse()) {
      within += face.up ? 1 : -1;
      if (within <= 0) return z - face.z;
    }
    return 0;
  }

  /** Heights at which a figure has something underfoot and room for its head. */
  standingHeights(x: number, y: number): readonly number[] {
    const column = Math.round(x * 1000), row = Math.round(y * 1000);
    let answers = this.known.get(column);
    if (!answers) this.known.set(column, (answers = new Map()));
    let heights = answers.get(row);
    if (!heights) {
      answers.set(row, (heights = this.findStandingHeights(x, y)));
      if (++this.count >= RoomSurfaces.KEEP) this.forget();
    }
    return heights;
  }

  /** How many answers are kept at the moment. */
  get remembered(): number {
    return this.count;
  }

  /** Lets go of the answers worked out so far. They are found again if asked for. */
  forget(): void {
    this.known.clear();
    this.count = 0;
  }

  private findStandingHeights(x: number, y: number): number[] {
    const touching = 0.01;
    const faces = this.crossings(x, y);
    const heights: number[] = [];
    for (const floor of faces) {
      if (!floor.up || floor.cut || floor.z - (heights.at(-1) ?? -Infinity) < touching) continue;
      // Something resting on the floor has its underside level with it. An underside just below
      // is that of the floor itself: a line painted on it, say, or a carpet.
      if (faces.some((f) => !f.up && f.z > floor.z - 0.001 && f.z - floor.z < touching)) continue;
      const above = faces.find((f) => f.z >= floor.z + touching);
      // An upward face next above means this one is buried inside a solid.
      if (above && (above.up || above.z - floor.z < FIGURE.headroom)) continue;
      heights.push(floor.z);
    }
    return heights;
  }

  /** The standing height nearest to z, if one is within reach. */
  private stepFrom(x: number, y: number, z: number, reach = FIGURE.step): number | undefined {
    let best: number | undefined;
    for (const height of this.standingHeights(x, y)) {
      const rise = Math.abs(height - z);
      if (rise <= reach && (best === undefined || rise < Math.abs(best - z))) best = height;
    }
    return best;
  }

  /** Whether there is nothing at all here at a figure's height: a slot in the floor, not a wall. */
  isOpen(x: number, y: number, z: number): boolean {
    const above = this.crossings(x, y).find((face) => face.z > z - FIGURE.step);
    // An upward face next above means this is inside something solid.
    return !above || (!above.up && above.z - z >= FIGURE.headroom);
  }

  /** Walks a straight line on foot. Gives the height reached, or undefined if stopped. */
  walk(from: Vector3, x: number, y: number): number | undefined {
    const pace = 0.05;
    const length = Math.hypot(x - from.x, y - from.y);
    const paces = Math.max(1, Math.ceil(length / pace));
    let { z } = from;
    let slot = 0;
    for (let i = 0; i <= paces; i++) {
      const px = from.x + ((x - from.x) * i) / paces, py = from.y + ((y - from.y) * i) / paces;
      const next = this.stepFrom(px, py, z);
      if (next !== undefined) {
        z = next;
        slot = 0;
      } else {
        slot += length / paces;
        if (slot > FIGURE.stride || i === paces || !this.isOpen(px, py, z)) return undefined;
      }
    }
    return z;
  }

  /**
   * Goes in a straight line, climbing up and down lips on the way. Gives the line
   * followed, with a corner at the top and bottom of each lip, and the highest lip.
   */
  climb(from: Vector3, to: Vector3): { points: Vector3[]; highest: number } | undefined {
    const pace = 0.05;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const paces = Math.ceil(length / pace);
    const sideX = (-(to.y - from.y) / length) * FIGURE.halfWidth;
    const sideY = ((to.x - from.x) / length) * FIGURE.halfWidth;
    const points = [from];
    let highest = 0;
    for (const side of [0, -1, 1]) {
      let { z } = from;
      for (let i = 0; i <= paces; i++) {
        const x = from.x + side * sideX + ((to.x - from.x) * i) / paces;
        const y = from.y + side * sideY + ((to.y - from.y) * i) / paces;
        const next = this.stepFrom(x, y, z, FIGURE.climb);
        if (next === undefined) return undefined;
        const lip = Math.abs(next - z);
        if (lip > FIGURE.step) {
          highest = Math.max(highest, lip);
          if (side === 0) points.push(new Vector3(x, y, z), new Vector3(x, y, next));
        }
        z = next;
      }
      if (Math.abs(z - to.z) > FIGURE.step) return undefined;
    }
    points.push(to);
    return { points, highest };
  }

  /** Whether there is room all round for a figure to stand here. */
  fits(at: Vector3, halfWidth = FIGURE.halfWidth): boolean {
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      if (this.walk(at, at.x + halfWidth * Math.cos(angle), at.y + halfWidth * Math.sin(angle)) === undefined) return false;
    }
    return true;
  }

  /** To the 5 cm grid that clear runs are measured on, so that neighbouring measurements share answers. */
  static snap(v: number): number {
    return Math.round(v * 20) / 20;
  }

  /** How far one can walk in a direction before being stopped, up to a limit. */
  clearRun(from: Vector3, angle: number, limit: number): number {
    const pace = 0.05;
    let { z } = from;
    let slot = 0;
    for (let run = pace; run <= limit; run += pace) {
      const x = RoomSurfaces.snap(from.x + run * Math.cos(angle)), y = RoomSurfaces.snap(from.y + run * Math.sin(angle));
      const next = this.stepFrom(x, y, z);
      if (next !== undefined) {
        z = next;
        slot = 0;
      } else {
        slot += pace;
        if (slot > FIGURE.stride || !this.isOpen(x, y, z)) return run - slot + pace / 2;
      }
    }
    return limit;
  }

  /** Whether a figure of normal width can walk straight between two standing places. */
  canWalk(from: Vector3, to: Vector3): boolean {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const sideX = (-(to.y - from.y) / length) * FIGURE.halfWidth;
    const sideY = ((to.x - from.x) / length) * FIGURE.halfWidth;
    return [0, -1, 1].every((side) => {
      const start = new Vector3(from.x + side * sideX, from.y + side * sideY, from.z);
      const reached = this.walk(start, to.x + side * sideX, to.y + side * sideY);
      return reached !== undefined && Math.abs(reached - to.z) <= FIGURE.step;
    });
  }
}
