import { Vector2, Vector3 } from "three";
import type { CountingRules, Place, Square, SquareMap } from "../squares/SquareMap.ts";
import { Anchor, type Snap } from "./Anchor.ts";
import { Outline } from "./Outline.ts";
import { RuleSet, type Measure, type RegionKind, type RuleSetName, type Sizes, type Template } from "./RuleSet.ts";
import { Beam, Cone, Prism, Sphere, SUNK, Volume, type Piece } from "./Volume.ts";

/** Where a region is. Which of these matter depends on its kind. */
export interface Whereabouts {
  /** Under the middle of a round shape or a cube, or where a cone or a line starts. */
  anchor?: Anchor;
  /** The place on the ground that a cone or a line points at. */
  aim?: Vector3;
  /** The points that a wall goes through. */
  path: readonly Vector3[];
  isClosed: boolean;
  squares: ReadonlySet<Square>;
}

/** A region written down, with no links to anything else. Which places it has depends on its kind. */
export interface RegionCopy {
  id: number;
  kind: RegionKind;
  rules: RuleSetName;
  name: string;
  color: string;
  sizes: Sizes;
  isRing: boolean;
  hidden?: boolean;
  /** The number of the token that owns it. The GM's, if it has none. */
  owner?: number;
  isCarried?: boolean;
  lastMove?: number;
  /** The square it is held at, and where in it. */
  anchor?: { square: Place; x: number; y: number };
  aim?: Place;
  path: Place[];
  isClosed: boolean;
  squares: Place[];
}

/**
 * A template laid on the board, such as a blast, a breath of fire or a wall. All but
 * spheres, cones and lines are an outline on the floor with a height.
 */
export class Region {
  /** The same in every window and every save of a game. */
  readonly id: number;
  readonly kind: RegionKind;
  /** The rules it was made for. It keeps to them if the setting is changed later. */
  readonly rules: RuleSet;
  readonly template: Template;
  sizes: Sizes;
  name: string;
  color: string;
  /** Of a wall: a circle about its anchor, and not along a path. */
  isRing = false;
  /** Kept from the players, wherever it is. */
  hidden = false;
  /** The number of the token that owns it. The GM's, if it has none. */
  owner?: number;
  /** Whether it goes where its owner goes. */
  isCarried = false;
  /** How far it went the last time it was moved by itself, in squares. */
  lastMove?: number;
  where: Whereabouts = { path: [], isClosed: false, squares: new Set() };
  private readonly squareSize: number;

  private static readonly MEASURES: Record<RegionKind, readonly Measure[]> = {
    sphere: ["radius", "lift"], cone: ["length", "width", "lift"], cube: ["side", "turn", "lift"], cylinder: ["radius", "up", "down"],
    line: ["length", "width", "up", "lift"], wall: ["radius", "width", "up", "down"], painted: ["up", "down"],
  };

  constructor(kind: RegionKind, rules: RuleSet, name: string, color: string, squareSize: number, id = 0) {
    this.id = id;
    this.kind = kind;
    this.rules = rules;
    this.template = rules.templates[kind];
    this.sizes = { ...this.template.sizes };
    this.name = name;
    this.color = color;
    this.squareSize = squareSize;
  }

  /** Another just like it, to be changed without changing this one. */
  clone(): Region {
    const { kind, rules, name, color, squareSize, id, sizes, isRing, hidden, owner, isCarried, lastMove, where } = this;
    return Object.assign(new Region(kind, rules, name, color, squareSize, id), { sizes: { ...sizes }, isRing, hidden, owner, isCarried, lastMove, where });
  }

  copy(): RegionCopy {
    const { id, kind, rules, name, color, sizes, isRing, hidden, owner, isCarried, lastMove, where: { anchor, aim, path, isClosed, squares } } = this;
    return {
      id, kind, rules: rules.name, name, color, sizes: { ...sizes }, isRing, hidden, owner, isCarried, lastMove,
      anchor: anchor && { square: anchor.square.place, x: anchor.foot.x, y: anchor.foot.y },
      aim: aim?.toArray(), path: path.map((point) => point.toArray()), isClosed, squares: [...squares].map((square) => square.place),
    };
  }

  static from({ id, kind, rules, name, color, sizes, isRing, hidden = false, owner, isCarried = false, lastMove, anchor, aim, path, isClosed, squares }: RegionCopy, map: SquareMap): Region {
    return Object.assign(new Region(kind, RuleSet.named(rules), name, color, map.squareSize, id), {
      sizes: { ...sizes }, isRing, hidden, owner, isCarried, lastMove,
      where: {
        anchor: anchor && Anchor.at(map.nearest(anchor.square), anchor.x, anchor.y), aim: aim && new Vector3(...aim),
        path: path.map((point) => new Vector3(...point)), isClosed, squares: new Set(squares.map((place) => map.nearest(place))),
      },
    });
  }

  /** Whether something read from a file is a region written down. */
  static isCopy(it: unknown): it is RegionCopy {
    const copy = it as RegionCopy | null, isPlace = (p: unknown) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
    return Number.isInteger(copy?.id) && Object.hasOwn(Region.MEASURES, copy!.kind) && typeof copy!.name === "string" && typeof copy!.color === "string"
      && typeof copy!.sizes === "object" && copy!.sizes !== null && Object.values(copy!.sizes).every(Number.isFinite)
      && (copy!.anchor === undefined || (isPlace(copy!.anchor?.square) && Number.isFinite(copy!.anchor.x) && Number.isFinite(copy!.anchor.y)))
      && (copy!.owner === undefined || Number.isInteger(copy!.owner))
      && (copy!.lastMove === undefined || Number.isFinite(copy!.lastMove))
      && (copy!.aim === undefined || isPlace(copy!.aim))
      && [copy!.path, copy!.squares].every((places) => Array.isArray(places) && places.every(isPlace));
  }

  /** What can be set, in the order to show it. */
  get measures(): readonly Measure[] {
    return Region.MEASURES[this.kind].filter((measure) => this.kind !== "wall" || measure !== "radius" || this.isRing);
  }

  /** In squares, or degrees. */
  sizeOf(measure: Measure): number {
    return this.sizes[measure] ?? (measure === "width" && this.kind === "cone" ? this.sizeOf("length") : 0);
  }

  private metres(measure: Measure): number {
    return this.sizeOf(measure) * this.squareSize;
  }

  /** How it is put on the board. spot: at one place. aim: at a place, and then pointed. path: from point to point. paint: square by square. */
  get placing(): "spot" | "aim" | "path" | "paint" {
    if (this.kind === "cone" || this.kind === "line") return "aim";
    if (this.kind === "wall" && !this.isRing) return "path";
    return this.kind === "painted" ? "paint" : "spot";
  }

  /** Where it can be held. A cube goes where it fits the squares, unless it is turned or a part of a square wide. */
  get snap(): Snap {
    const side = this.sizeOf("side");
    if (this.kind !== "cube" || this.sizeOf("turn") !== 0 || !Number.isInteger(side)) return "either";
    return side % 2 === 1 ? "middle" : "corner";
  }

  /** Takes it to the nearest place where it can be held. What it points at, or passes through, goes with it. */
  moveTo(square: Square, place: Vector3): void {
    const { anchor, aim, path } = this.where, from = anchor?.foot ?? path[0];
    const to = Anchor.nearest(square, place, this.squareSize, this.snap);
    const moved = (point: Vector3) => (from ? point.clone().add(to.foot).sub(from) : point);
    this.where = { ...this.where, anchor: this.placing === "path" ? undefined : to, aim: aim && moved(aim), path: path.map(moved) };
  }

  /**
   * How far it is from where another is held, in squares: straight across, whatever is in the way or
   * however high it is, with diagonals counted as a token's are. To half a square, as it may be held at a corner.
   */
  distanceFrom(other: Region, { everySecondDiagonalIsTwo }: CountingRules): number {
    const [to, from] = [this, other].map(({ where: { anchor, path } }) => anchor?.foot ?? path[0]);
    if (!to || !from) return 0;
    const [short, long] = [to.x - from.x, to.y - from.y].map((v) => Math.round((Math.abs(v) / this.squareSize) * 2) / 2).sort((a, b) => a - b);
    return long + (everySecondDiagonalIsTwo ? Math.floor(short / 2) : 0);
  }

  /** Points a cone or a line at a place. One that is nearly straight along the squares, or across them corner to corner, is made so. */
  pointAt(place: Vector3): void {
    const foot = this.where.anchor?.foot;
    if (!foot || Math.hypot(place.x - foot.x, place.y - foot.y) < this.squareSize / 4) return; // too near to say which way
    const to = place.clone().sub(foot), turn = Math.atan2(to.y, to.x), eighth = Math.PI / 4, nearest = Math.round(turn / eighth) * eighth;
    if (Math.abs(turn - nearest) < (3 * Math.PI) / 180) to.applyAxisAngle(new Vector3(0, 0, 1), nearest - turn);
    this.where = { ...this.where, aim: to.add(foot) };
  }

  /** The number of the token that carries it, if one does. It is held to the middle of that token's square. */
  get carrier(): number | undefined {
    return this.isCarried ? this.owner : undefined;
  }

  /** Whether a token can carry it: only a shape that is all round one place. */
  get isCarriable(): boolean {
    return this.placing === "spot";
  }

  /** Takes it to the middle of a square, or to the place in it given, as a token that carries it stands or passes there. */
  carryTo(square: Square, { x, y } = square.centre): void {
    this.where = { ...this.where, anchor: Anchor.at(square, x, y) };
  }

  /** After a change of size, moves it if it has stopped fitting the squares where it is. */
  refit(): void {
    const { anchor } = this.where;
    if (anchor && this.carrier === undefined) this.moveTo(anchor.square, anchor.foot);
  }

  /** Of a wall, in squares: how long it is, how high from bottom to top, and the area of one side of it. */
  get face(): { long: number; high: number; area: number } | undefined {
    if (this.kind !== "wall") return undefined;
    const long = this.isRing ? 2 * Math.PI * this.sizeOf("radius") : this.pathLength, high = this.sizeOf("up") + this.sizeOf("down");
    return { long, high, area: long * high };
  }

  /** Of a wall that follows a path, in squares. */
  private get pathLength(): number {
    const { path, isClosed } = this.where, points = isClosed ? [...path, path[0]] : path;
    return points.slice(1).reduce((sum, point, i) => sum + point.distanceTo(points[i]), 0) / this.squareSize;
  }

  /** Places on the ground to mark, and the point above each that the shape is held by. */
  get pins(): { foot: Vector3; at: Vector3 }[] {
    const { anchor, path } = this.where;
    if (this.placing === "path") return path.map((foot) => ({ foot, at: foot }));
    return anchor ? [{ foot: anchor.foot, at: anchor.foot.clone().setZ(anchor.foot.z + this.metres("lift")) }] : [];
  }

  /** Nothing until it has been put somewhere. */
  get volume(): Volume | undefined {
    const pieces = this.pieces();
    return pieces.length > 0 ? new Volume(pieces) : undefined;
  }

  /** Those of some squares that it crosses. A square painted always counts. */
  reachedOf(squares: readonly Square[]): Square[] {
    const { volume, where } = this;
    return squares.filter((square) => where.squares.has(square) || volume?.crosses(square));
  }

  /** Whether every place that it is held by is within a square and a half of one of these. */
  isNear(squares: readonly Square[]): boolean {
    return this.pins.every(({ foot }) => squares.some((square) => this.isWithin(foot, square, 1.5)));
  }

  private isWithin(foot: Vector3, { centre: { x, y, z } }: Square, squares: number): boolean {
    const far = squares * this.squareSize + 0.01;
    return Math.abs(foot.x - x) <= far && Math.abs(foot.y - y) <= far && Math.abs(foot.z - z) <= 1;
  }

  /**
   * Whether every place that it is held by is on one of the squares seen, or at a corner of one. Where
   * there is no square, it goes by the one beside it, seen or not, or it might show through a wall.
   */
  private isHeldOn(seen: ReadonlySet<Square>, map: SquareMap): boolean {
    if (this.kind === "painted") return [...this.where.squares].every((square) => seen.has(square));
    const all = [...map.squares, ...map.leftOut];
    return this.pins.every(({ foot }) => {
      const on = all.filter((square) => this.isWithin(foot, square, 0.5));
      return on.length > 0 ? on.some((square) => seen.has(square)) : seen.has(this.where.anchor?.square ?? map.nearest(foot.toArray()));
    });
  }

  /**
   * What is seen of it by someone who can see only these squares: all of it, if it is held there.
   * If not, a flat patch on those that it reaches, with nothing in it to say where it comes from.
   */
  seenOn(squares: readonly Square[], map: SquareMap): Region | undefined {
    if (this.isHeldOn(new Set(squares), map)) return this;
    const reached = this.reachedOf(squares);
    if (reached.length === 0) return undefined;
    const part = new Region("painted", this.rules, "", this.color, this.squareSize, this.id);
    part.sizes = this.kind === "painted" ? { ...this.sizes } : { up: 0.05 };
    part.where = { path: [], isClosed: false, squares: new Set(reached) };
    return part;
  }

  private pieces(): Piece[] {
    const { anchor, path, isClosed } = this.where;
    if (this.kind === "painted") return this.painted();
    if (this.placing === "path") {
      if (path.length < 2) return [];
      const flat = path.map(({ x, y }) => new Vector2(x, y)), heights = path.map(({ z }) => z);
      return [this.standing(Outline.path(flat, this.metres("width"), isClosed), Math.min(...heights), Math.max(...heights))];
    }
    if (!anchor) return [];
    const { foot } = anchor, middle = new Vector2(foot.x, foot.y), from = foot.clone().setZ(foot.z + this.metres("lift"));
    switch (this.kind) {
      case "sphere": return [new Sphere(from, this.metres("radius"))];
      case "cone": return [new Cone(from, this.direction(foot), this.metres("length"), this.metres("width"), this.template.end ?? "arc")];
      case "line": return [new Beam(from, this.direction(foot), this.metres("length"), this.metres("width"), this.metres("up"))];
      case "cylinder": return [this.standing(Outline.circle(middle, this.metres("radius")), foot.z, foot.z)];
      case "wall": return [this.standing(Outline.ring(middle, this.metres("radius"), this.metres("width")), foot.z, foot.z)];
      case "cube": {
        const side = this.metres("side");
        return [new Prism(Outline.square(middle, side, (this.sizeOf("turn") * Math.PI) / 180), from.z - SUNK, from.z + side - SUNK)];
      }
    }
  }

  /** Level with the ground it points along, and up or down to another storey. */
  private direction(foot: Vector3): Vector3 {
    const way = this.where.aim?.clone().sub(foot);
    return way && way.length() > 0.2 ? way : new Vector3(0, 1, 0);
  }

  /** Goes up and down from the ground, whose lowest and highest places are given. */
  private standing(outline: Outline, lowest: number, highest: number): Prism {
    return new Prism(outline, lowest - this.metres("down") - SUNK, highest + this.metres("up"));
  }

  /** Each square goes up and down from its own ground. Those at one height make one piece. */
  private painted(): Piece[] {
    const half = this.squareSize / 2;
    return [...Map.groupBy(this.where.squares, ({ shape: { base, slopeX, slopeY }, centre: { x, y } }) =>
      `${(base + slopeX * x + slopeY * y).toFixed(2)} ${slopeX.toFixed(2)} ${slopeY.toFixed(2)}`).values()].map((level) => {
      const { shape: { slopeX, slopeY, base }, centre: { x, y } } = level[0];
      const ground = base + slopeX * x + slopeY * y, fall = (Math.abs(slopeX) + Math.abs(slopeY)) * half;
      const outline = Outline.cells(level.map(({ centre }) => ({ minX: centre.x - half, maxX: centre.x + half, minY: centre.y - half, maxY: centre.y + half })));
      return this.standing(outline, ground - fall, ground + fall);
    });
  }
}
