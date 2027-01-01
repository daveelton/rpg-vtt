import { Vector3 } from "three";
import type { FootPath } from "../room/FootPath.ts";
import { Square, SquareMap } from "./SquareMap.ts";

/** A way between two squares, by their numbers, seen from the first. Then where it bends, as x, y and z in turn. An easy climb has its length after those, so one number too many. */
export type KeptWay = [from: number, to: number, length: number, width: number, climb: number, ...bends: number[]];

/** A SquareMap written down. */
export interface KeptMap {
  squareSize: number;
  /** Centre, spot, shape, and 1 for rough ground. Those in use come first, then those left out. */
  squares: number[][];
  inUse: number;
  ways: KeptWay[];
  /** The squares each one is linked to, in order, as equally good routes are told apart by it. */
  next: number[][];
}

/** The squares of one room, with what they were found from. */
export interface KeptRoom { mark: string; grid: [number, number, number]; isGridMarked: boolean; map: KeptMap }

/**
 * The ways across a join. The numbers are those of the squares in the two rooms. Where there is
 * floor between them, it is a map of its own, with the ways onto it from both sides.
 */
export interface KeptJoin { mark: string; ways: KeptWay[][]; strip?: KeptMap }

/** Gives a file of squares that was kept, by its path in the scene's folder, if there is one. */
export type ReadSquares = (path: string) => Promise<unknown>;

/**
 * Writes squares down and reads them back, as finding them is nearly all the work of opening a
 * map. Each file has a mark of what its squares were found from, and is used only if that is
 * still the same. Each room and each join has its own file, so that a room can be sent to
 * somebody without giving away the others.
 */
export class KeptSquares {
  /** Raise this when squares come out differently from the same room, or the files change. */
  static readonly VERSION = 1;

  static roomPath(room: string): string {
    return `squares/rooms/${room}.json`;
  }

  /** number: the join's place in scene.json. */
  static joinPath(number: number): string {
    return `squares/joins/${number}.json`;
  }

  /** A short text that differs when anything given does. Not a secret, and not proof against someone who means to fool it. */
  static mark(...from: readonly (ArrayBuffer | string)[]): string {
    let a = 0xdeadbeef ^ KeptSquares.VERSION, b = 0x41c6ce57 ^ KeptSquares.VERSION;
    const add = (word: number) => {
      a = Math.imul(a ^ word, 2654435761);
      a ^= a >>> 15;
      b = Math.imul(b ^ word, 1597334677);
      b ^= b >>> 13;
    };
    for (const one of from) {
      const bytes = typeof one === "string" ? new TextEncoder().encode(one) : new Uint8Array(one);
      const words = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), whole = bytes.length - (bytes.length % 4);
      add(bytes.length);
      for (let i = 0; i < whole; i += 4) add(words.getUint32(i, true));
      for (let i = whole; i < bytes.length; i++) add(bytes[i]);
    }
    return [a, b].map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
  }

  static write(map: SquareMap): KeptMap {
    const all = KeptSquares.all(map);
    const number = new Map(all.map((square, i) => [square, i]));
    const kept: KeptMap = { squareSize: map.squareSize, squares: [], inUse: map.squares.length, ways: [], next: [] };
    all.forEach((square, i) => {
      const { centre, spot, shape: s, isRough } = square;
      kept.squares.push([...centre, ...spot, s.minX, s.maxX, s.minY, s.maxY, s.base, s.slopeX, s.slopeY, isRough ? 1 : 0]);
      // Those of another room belong to the join.
      const links = [...square.links].filter(([other]) => number.has(other));
      kept.next.push(links.map(([other]) => number.get(other)!));
      for (const [other, way] of links) if (number.get(other)! > i) kept.ways.push(KeptSquares.writeWay(i, number.get(other)!, way));
    });
    return kept;
  }

  static read(kept: KeptMap): SquareMap {
    const all = kept.squares.map(([cx, cy, cz, sx, sy, sz, minX, maxX, minY, maxY, base, slopeX, slopeY, isRough]) => {
      const square = new Square(new Vector3(cx, cy, cz), new Vector3(sx, sy, sz), { minX, maxX, minY, maxY, base, slopeX, slopeY }, kept.squareSize);
      square.isRough = isRough === 1;
      return square;
    });
    for (const way of kept.ways) KeptSquares.readWay(way, all, all);
    all.forEach((square, i) => square.sortLinks(kept.next[i].map((n) => all[n])));
    return new SquareMap(kept.squareSize, all.slice(0, kept.inUse), all.slice(kept.inUse));
  }

  /** The ways from some squares of one map to some of another. */
  static writeWays(ways: readonly (readonly [Square, Square])[], here: SquareMap, there: SquareMap): KeptWay[] {
    const [from, to] = [here, there].map((map) => new Map(KeptSquares.all(map).map((square, i) => [square, i])));
    return ways.map(([a, b]) => KeptSquares.writeWay(from.get(a)!, to.get(b)!, a.links.get(b)!));
  }

  /** Links the squares as they were. Gives the same pairs that were written. */
  static readWays(ways: readonly KeptWay[], here: SquareMap, there: SquareMap): [Square, Square][] {
    const [from, to] = [KeptSquares.all(here), KeptSquares.all(there)];
    return ways.map((way) => KeptSquares.readWay(way, from, to));
  }

  private static all({ squares, leftOut }: SquareMap): Square[] {
    return [...squares, ...leftOut];
  }

  private static writeWay(from: number, to: number, { length, width, climb, points, easyClimb }: FootPath): KeptWay {
    return [from, to, length, width, climb, ...points.slice(1, -1).flatMap((p) => [...p]), ...(easyClimb ? [easyClimb] : [])];
  }

  private static readWay([from, to, length, width, climb, ...bends]: KeptWay, here: readonly Square[], there: readonly Square[]): [Square, Square] {
    const [a, b] = [here[from], there[to]];
    const points = [a.spot];
    for (let i = 0; i + 2 < bends.length; i += 3) points.push(new Vector3(bends[i], bends[i + 1], bends[i + 2]));
    points.push(b.spot);
    a.linkTo(b, { points, length, width, climb, ...(bends.length % 3 === 1 ? { easyClimb: bends.at(-1)! } : {}) });
    return [a, b];
  }
}
