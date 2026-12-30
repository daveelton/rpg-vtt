import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, Group, LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial,
} from "three";
import { Routes, type CountingRules, type Square, type SquareMap } from "../squares/SquareMap.ts";

type Look = "plain" | "selected" | "linked" | "challenging" | "leftOut";

/** Draws a room's squares as sheets lying on its surfaces. */
export class SquaresView {
  readonly group = new Group();
  /**
   * Unseen sheets to point at, with no gaps between neighbours: a gap in a gallery
   * would let the pointer through to the floor below. userData.square is each one's square.
   */
  readonly targets: Mesh[] = [];
  private readonly map: SquareMap;
  private readonly bySquare = new Map<Square, { sheet: Mesh; edge: LineLoop; inner: LineLoop; target: Mesh }>();

  private static readonly FILLS: Record<Look, MeshBasicMaterial> = {
    plain: SquaresView.fill("#ffffff", 0.1),
    selected: SquaresView.fill("#ffb000", 0.75),
    linked: SquaresView.fill("#35d07f", 0.6),
    challenging: SquaresView.fill("#ff6a1f", 0.65),
    leftOut: SquaresView.fill("#e5383b", 0.55),
  };
  private static readonly EDGES: Record<Look, LineBasicMaterial> = {
    plain: new LineBasicMaterial({ color: "#f4f1e6", transparent: true, opacity: 0.75 }),
    selected: new LineBasicMaterial({ color: "#7a4b00" }),
    linked: new LineBasicMaterial({ color: "#0b5c33" }),
    challenging: new LineBasicMaterial({ color: "#7d2a00" }),
    leftOut: new LineBasicMaterial({ color: "#8c1113" }),
  };

  /** Drawn just inside the pale edge, so that squares show on pale stone as well as dark tiles. */
  private static readonly INNER_EDGE = new LineBasicMaterial({ color: "#23424d", transparent: true, opacity: 0.8 });

  private static fill(color: string, opacity: number): MeshBasicMaterial {
    return new MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, side: DoubleSide });
  }

  constructor(map: SquareMap) {
    this.map = map;
  }

  /** whole: draw every square full size, even where it overhangs what is underneath. */
  rebuild(whole: boolean, showLeftOut: boolean): void {
    for (const { sheet, edge, inner, target } of this.bySquare.values()) {
      for (const drawn of [sheet, edge, inner, target]) drawn.geometry.dispose();
    }
    this.group.clear();
    this.bySquare.clear();
    this.targets.length = 0;
    for (const square of this.map.squares) this.draw(square, whole, "plain");
    // Nobody can get to these, but a token can still be put there once they show.
    if (showLeftOut) for (const square of this.map.leftOut) this.draw(square, whole, "leftOut");
  }

  highlight(selected: Square | undefined, rules: CountingRules): void {
    for (const [square, drawn] of this.bySquare) {
      const way = selected?.links.get(square);
      const look: Look = square === selected ? "selected"
        : !way ? (this.map.leftOut.includes(square) ? "leftOut" : "plain") : Routes.isChallenging(way, rules) ? "challenging" : "linked";
      drawn.sheet.material = SquaresView.FILLS[look];
      drawn.edge.material = SquaresView.EDGES[look];
    }
  }

  private draw(square: Square, whole: boolean, look: Look): void {
    const { shape, centre } = square;
    const half = this.map.squareSize / 2, lift = 0.03;
    const [x0, x1, y0, y1] = whole
      ? [centre.x - half, centre.x + half, centre.y - half, centre.y + half]
      : [shape.minX, shape.maxX, shape.minY, shape.maxY];
    const outline = (inset: number) => new Float32BufferAttribute([[x0 + inset, y0 + inset], [x1 - inset, y0 + inset], [x1 - inset, y1 - inset], [x0 + inset, y1 - inset]]
      .flatMap(([x, y]) => [x, y, shape.base + shape.slopeX * x + shape.slopeY * y + lift]), 3);
    const position = outline(0.05);
    const sheetOn = (corners: Float32BufferAttribute) =>
      new Mesh(new BufferGeometry().setAttribute("position", corners).setIndex([0, 1, 2, 0, 2, 3]), SquaresView.FILLS[look]);
    const sheet = sheetOn(position), target = sheetOn(outline(0));
    target.visible = false;
    target.userData.square = square;
    this.targets.push(target);
    const edge = new LineLoop(new BufferGeometry().setAttribute("position", position), SquaresView.EDGES[look]);
    const inner = new LineLoop(new BufferGeometry().setAttribute("position", outline(0.1)), SquaresView.INNER_EDGE);
    this.group.add(sheet, edge, inner, target);
    this.bySquare.set(square, { sheet, edge, inner, target });
  }
}
