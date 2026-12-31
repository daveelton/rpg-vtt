import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, Group, LineBasicMaterial, LineLoop, LineSegments, Mesh, MeshBasicMaterial,
} from "three";
import type { Options } from "../game/Options.ts";
import type { Square, SquareMap } from "../squares/SquareMap.ts";

type Look = "plain" | "selected" | "move" | "run" | "leftOut";

/** Draws a room's squares as sheets lying on its surfaces. */
export class SquaresView {
  readonly group = new Group();
  /**
   * Unseen sheets to point at, with no gaps between neighbours: a gap in a gallery
   * would let the pointer through to the floor below. userData.square is each one's square.
   */
  targets: Mesh[] = [];
  private readonly map: SquareMap;
  /** Hatching on the squares the GM has marked as rough ground. */
  private readonly hatching = new Map<Square, LineSegments>();
  private isShown: (square: Square) => boolean = () => true;
  private readonly bySquare = new Map<Square, { sheet: Mesh; edge: LineLoop; inner: LineLoop; target: Mesh }>();

  private static readonly FILLS: Record<Look, MeshBasicMaterial> = {
    plain: SquaresView.fill("#ffffff", 0.1),
    selected: SquaresView.fill("#ffb000", 0.75),
    move: SquaresView.fill("#35d07f", 0.55),
    run: SquaresView.fill("#4d9dff", 0.5),
    leftOut: SquaresView.fill("#e5383b", 0.55),
  };
  private static readonly EDGES: Record<Look, LineBasicMaterial> = {
    plain: new LineBasicMaterial({ color: "#f4f1e6", transparent: true, opacity: 0.75 }),
    selected: new LineBasicMaterial({ color: "#7a4b00" }),
    move: new LineBasicMaterial({ color: "#0b5c33" }),
    run: new LineBasicMaterial({ color: "#123f78" }),
    leftOut: new LineBasicMaterial({ color: "#8c1113" }),
  };

  /** Drawn just inside the pale edge, so that squares show on pale stone as well as dark tiles. */
  private static readonly INNER_EDGE = new LineBasicMaterial({ color: "#23424d", transparent: true, opacity: 0.8 });

  private static readonly HATCH = new LineBasicMaterial({ color: "#ff6a1f" });

  private static fill(color: string, opacity: number): MeshBasicMaterial {
    return new MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, side: DoubleSide });
  }

  constructor(map: SquareMap) {
    this.map = map;
  }

  /** Draws every square afresh. */
  rebuild(showLeftOut: boolean): void {
    for (const { sheet, edge, inner, target } of this.bySquare.values()) {
      for (const drawn of [sheet, edge, inner, target]) drawn.geometry.dispose();
    }
    this.group.clear();
    for (const hatch of this.hatching.values()) this.group.add(hatch);
    this.bySquare.clear();
    for (const square of this.map.squares) this.draw(square, "plain");
    // Nobody can get to these, but a token can still be put there once they show.
    if (showLeftOut) for (const square of this.map.leftOut) this.draw(square, "leftOut");
  }

  /** Shows only some of the squares. The rest can't be pointed at either. */
  filter(isShown: (square: Square) => boolean): void {
    this.isShown = isShown;
    this.targets = [];
    for (const [square, hatch] of this.hatching) hatch.visible = isShown(square);
    for (const [square, { sheet, edge, inner, target }] of this.bySquare) {
      const shown = isShown(square);
      for (const drawn of [sheet, edge, inner]) drawn.visible = shown;
      if (shown) this.targets.push(target);
    }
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
      this.group.add(hatch);
    }
  }

  /** Shades how far a token can go. Without one, clears the shading. */
  shade(options: Options | undefined): void {
    const leftOut = new Set(this.map.leftOut);
    for (const [square, drawn] of this.bySquare) {
      const range = options?.rangeOf(square) ?? "beyond";
      const look: Look = square === options?.token.square ? "selected"
        : range !== "beyond" ? range : leftOut.has(square) ? "leftOut" : "plain";
      drawn.sheet.material = SquaresView.FILLS[look];
      drawn.edge.material = SquaresView.EDGES[look];
    }
  }

  private draw(square: Square, look: Look): void {
    const { shape } = square;
    const { minX: x0, maxX: x1, minY: y0, maxY: y1 } = shape;
    const lift = 0.03;
    const outline = (inset: number) => new Float32BufferAttribute([[x0 + inset, y0 + inset], [x1 - inset, y0 + inset], [x1 - inset, y1 - inset], [x0 + inset, y1 - inset]]
      .flatMap(([x, y]) => [x, y, shape.base + shape.slopeX * x + shape.slopeY * y + lift]), 3);
    const position = outline(0.05);
    const sheetOn = (corners: Float32BufferAttribute) =>
      new Mesh(new BufferGeometry().setAttribute("position", corners).setIndex([0, 1, 2, 0, 2, 3]), SquaresView.FILLS[look]);
    const sheet = sheetOn(position), target = sheetOn(outline(0));
    target.visible = false;
    target.userData.square = square;
    const edge = new LineLoop(new BufferGeometry().setAttribute("position", position), SquaresView.EDGES[look]);
    const inner = new LineLoop(new BufferGeometry().setAttribute("position", outline(0.1)), SquaresView.INNER_EDGE);
    this.group.add(sheet, edge, inner, target);
    this.bySquare.set(square, { sheet, edge, inner, target });
  }
}
