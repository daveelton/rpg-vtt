import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial,
} from "three";
import type { Options } from "../game/Options.ts";
import type { Square, SquareMap } from "../squares/SquareMap.ts";

type Look = "plain" | "selected" | "move" | "run" | "leftOut";
/** Red, green, blue and how solid, each from 0 to 1. */
type Paint = [r: number, g: number, b: number, a: number];

/** Draws a room's squares as sheets lying on its surfaces. */
export class SquaresView {
  readonly group = new Group();
  /** All of it that can be seen. */
  private readonly drawn = new Group();
  /**
   * Unseen sheets to point at, with no gaps between neighbours: a gap in a gallery
   * would let the pointer through to the floor below. userData.square is each one's square.
   */
  targets: Mesh[] = [];
  private readonly map: SquareMap;
  /** Hatching on the squares the GM has marked as rough ground. */
  private readonly hatching = new Map<Square, LineSegments>();
  private isShown: (square: Square) => boolean = () => true;
  /** at: its place among those drawn together. */
  private readonly bySquare = new Map<Square, { at: number; target: Mesh }>();

  private static readonly FILLS: Record<Look, Paint> = {
    plain: SquaresView.paint("#ffffff", 0.1),
    selected: SquaresView.paint("#ffb000", 0.75),
    move: SquaresView.paint("#35d07f", 0.55),
    run: SquaresView.paint("#4d9dff", 0.5),
    leftOut: SquaresView.paint("#e5383b", 0.55),
  };
  private static readonly EDGES: Record<Look, Paint> = {
    plain: SquaresView.paint("#f4f1e6", 0.75),
    selected: SquaresView.paint("#7a4b00"),
    move: SquaresView.paint("#0b5c33"),
    run: SquaresView.paint("#123f78"),
    leftOut: SquaresView.paint("#8c1113"),
  };

  /** Drawn just inside the pale edge, so that squares show on pale stone as well as dark tiles. */
  private static readonly INNER_EDGE = new LineBasicMaterial({ color: "#23424d", transparent: true, opacity: 0.8 });

  /** All the squares' sheets are drawn as one thing, and so are their edges. One for each square was slow on large maps. */
  private readonly sheets = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide }));
  private readonly edges = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ vertexColors: true, transparent: true }));
  private readonly inners = new LineSegments(new BufferGeometry(), SquaresView.INNER_EDGE);

  private static readonly HATCH = new LineBasicMaterial({ color: "#ff6a1f" });

  private static paint(color: string, opacity = 1): Paint {
    return [...new Color(color).toArray(), opacity] as Paint;
  }

  constructor(map: SquareMap) {
    this.map = map;
  }

  /** Whether the squares are drawn. They can be pointed at either way. */
  set isDrawn(on: boolean) {
    this.drawn.visible = on;
  }

  /** Draws every square afresh. */
  rebuild(showLeftOut: boolean): void {
    for (const { target } of this.bySquare.values()) target.geometry.dispose();
    this.bySquare.clear();
    this.group.clear();
    this.group.add(this.drawn);
    // Nobody can get to those left out, but a token can still be put there once they show.
    const all = [...this.map.squares, ...(showLeftOut ? this.map.leftOut : [])];
    all.forEach((square, at) => {
      const shape = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(SquaresView.corners(square, 0), 3)).setIndex([0, 1, 2, 0, 2, 3]);
      const target = new Mesh(shape, this.sheets.material);
      target.visible = false;
      target.userData.square = square;
      this.group.add(target);
      this.bySquare.set(square, { at, target });
    });
    const outlines = (inset: number) => new Float32BufferAttribute(all.flatMap((square) => SquaresView.corners(square, inset)), 3);
    const outer = outlines(0.05);
    for (const [drawn, position] of [[this.sheets, outer], [this.edges, outer], [this.inners, outlines(0.1)]] as const) {
      drawn.geometry.dispose();
      drawn.geometry = new BufferGeometry().setAttribute("position", position);
      if (drawn !== this.inners) drawn.geometry.setAttribute("color", new Float32BufferAttribute(new Float32Array(all.length * 16), 4));
      this.drawn.add(drawn);
    }
    this.shade(undefined);
    this.filter(this.isShown);
  }

  /** Shows only some of the squares. The rest can't be pointed at either. */
  filter(isShown: (square: Square) => boolean): void {
    this.isShown = isShown;
    this.targets = [];
    for (const [square, hatch] of this.hatching) hatch.visible = isShown(square);
    const faces: number[] = [], lines: number[] = [];
    for (const [square, { at, target }] of this.bySquare) {
      if (!isShown(square)) continue;
      this.targets.push(target);
      const first = at * 4;
      faces.push(...[0, 1, 2, 0, 2, 3].map((corner) => first + corner));
      lines.push(...[0, 1, 1, 2, 2, 3, 3, 0].map((corner) => first + corner));
    }
    this.sheets.geometry.setIndex(faces);
    this.edges.geometry.setIndex(lines);
    this.inners.geometry.setIndex(lines);
  }

  /** Hatches the squares marked as rough ground. */
  hatch(squares: ReadonlySet<Square>): void {
    for (const [square, hatch] of this.hatching) {
      if (squares.has(square)) continue;
      hatch.removeFromParent();
      hatch.geometry.dispose();
      this.hatching.delete(square);
    }
    for (const square of squares) {
      if (this.hatching.has(square)) continue;
      const { minX, maxX, minY, maxY, base, slopeX, slopeY } = square.shape;
      const [width, depth] = [maxX - minX - 0.2, maxY - minY - 0.2];
      const at = (u: number, v: number) => {
        const x = minX + 0.1 + u * width, y = minY + 0.1 + v * depth;
        return [x, y, base + slopeX * x + slopeY * y + 0.05];
      };
      const lines: number[] = [];
      for (let k = 1; k < 16; k++) {
        const t = k / 8; // diagonals, by where they cross two sides of the square
        lines.push(...(t <= 1 ? [...at(0, t), ...at(t, 0)] : [...at(t - 1, 1), ...at(1, t - 1)]));
      }
      const hatch = new LineSegments(new BufferGeometry().setAttribute("position", new Float32BufferAttribute(lines, 3)), SquaresView.HATCH);
      hatch.visible = this.isShown(square);
      this.hatching.set(square, hatch);
      this.drawn.add(hatch);
    }
  }

  /** Shades how far a token can go. Without one, clears the shading. */
  shade(options: Options | undefined): void {
    const leftOut = new Set(this.map.leftOut);
    const fills = this.sheets.geometry.getAttribute("color"), edges = this.edges.geometry.getAttribute("color");
    for (const [square, { at }] of this.bySquare) {
      const range = options?.rangeOf(square) ?? "beyond";
      const look: Look = options && square === options.token.square ? "selected"
        : range !== "beyond" ? range : leftOut.has(square) ? "leftOut" : "plain";
      for (let corner = at * 4; corner < at * 4 + 4; corner++) {
        fills.setXYZW(corner, ...SquaresView.FILLS[look]);
        edges.setXYZW(corner, ...SquaresView.EDGES[look]);
      }
    }
    fills.needsUpdate = edges.needsUpdate = true;
  }

  /** The corners of a square's sheet, as x, y and z in turn. */
  private static corners({ shape }: Square, inset: number): number[] {
    const { minX: x0, maxX: x1, minY: y0, maxY: y1 } = shape, lift = 0.03;
    return [[x0 + inset, y0 + inset], [x1 - inset, y0 + inset], [x1 - inset, y1 - inset], [x0 + inset, y1 - inset]]
      .flatMap(([x, y]) => [x, y, shape.base + shape.slopeX * x + shape.slopeY * y + lift]);
  }
}
