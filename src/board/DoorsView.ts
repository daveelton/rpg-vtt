import { Box3, BoxGeometry, EdgesGeometry, Group, Mesh, Vector3, type Object3D } from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import type { Door } from "../game/Door.ts";
import type { Game } from "../game/Game.ts";
import type { DoorModel } from "../scene/DoorModel.ts";
import type { BoardView } from "./BoardView.ts";

/** Swings the doors to match the game, and lets them be pointed at. */
export class DoorsView {
  readonly group = new Group();
  private readonly game: Game;
  private readonly board: BoardView;
  private readonly doors: { model: DoorModel; /** Unseen, and easier to hit than a thin leaf. */ target: Mesh; edge: LineSegments2; /** The leaves as on a floor plan, for a view from above, where the wall over a door hides it. */ plan: LineSegments2; amount: number; goal: number }[] = [];
  private isShown: (door: Door, height: number) => boolean = () => true;

  private readonly line = new LineMaterial({ color: "#ffb000", linewidth: 3, depthTest: false, transparent: true });
  private readonly planLine = new LineMaterial({ color: "#1b9bc4", linewidth: 5, depthTest: false, transparent: true });
  private fromAbove = false;
  private static readonly SWING_MS = 450;

  constructor(game: Game, models: readonly DoorModel[], board: BoardView) {
    this.game = game;
    this.board = board;
    const resize = () => { for (const { resolution } of [this.line, this.planLine]) resolution.set(innerWidth, innerHeight); };
    addEventListener("resize", resize);
    resize();
    for (const model of models) {
      const space = DoorsView.around(model.doorway), size = space.getSize(new Vector3());
      const box = new BoxGeometry(size.x, size.y, size.z);
      const target = new Mesh(box), edge = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new EdgesGeometry(box)), this.line);
      space.getCenter(target.position);
      edge.position.copy(target.position);
      edge.renderOrder = 5;
      target.visible = edge.visible = false;
      target.userData.door = model.door;
      const plan = new LineSegments2(new LineSegmentsGeometry(), this.planLine);
      plan.renderOrder = 4;
      plan.frustumCulled = false;
      this.group.add(target, edge, plan);
      this.doors.push({ model, target, edge, plan, amount: 0, goal: 0 });
    }
    board.watchZoom((_scale, fromAbove) => { this.fromAbove = fromAbove; this.showPlans(); });
    game.watch(({ kind }) => { if (kind === "doors") this.follow(true); });
    this.follow(false);
  }

  /** A little more than the doorway itself, and no taller than a door, however low or tall it is drawn. */
  private static around({ min, max }: Box3): Box3 {
    const [across, through] = max.x - min.x > max.y - min.y ? (["x", "y"] as const) : (["y", "x"] as const);
    const space = new Box3(min.clone(), max.clone());
    const middle = (min[through] + max[through]) / 2;
    space.min[through] = Math.min(min[through], middle - 0.25);
    space.max[through] = Math.max(max[through], middle + 0.25);
    space.min[across] -= 0.05;
    space.max[across] += 0.05;
    return space;
  }

  /** What to point at. */
  get targets(): Object3D[] {
    return this.doors.filter(({ model: { door }, target }) => this.isShown(door, target.position.z)).map(({ target }) => target);
  }

  /** Lets only some of the doors be pointed at, or be seen from above. height: where the middle of the door is. */
  filter(isShown: (door: Door, height: number) => boolean): void {
    this.isShown = isShown;
    this.showPlans();
  }

  private showPlans(): void {
    for (const { model: { door }, target, plan } of this.doors) plan.visible = this.fromAbove && this.isShown(door, target.position.z);
  }

  private place({ model, plan }: DoorsView["doors"][number], amount: number): void {
    model.swing(amount);
    plan.geometry.setPositions(model.lines.flatMap(([a, b]) => [...a.toArray(), ...b.toArray()]));
  }

  /** Outlines the door being pointed at. */
  point(door: Door | undefined): void {
    for (const { model, edge } of this.doors) edge.visible = model.door === door;
    this.board.draw();
  }

  /** Brings every door to where the game has it, swinging or at once. */
  private follow(smoothly: boolean): void {
    for (const each of this.doors) {
      const goal = this.game.isOpen(each.model.door) ? 1 : 0;
      if (!smoothly) {
        each.amount = each.goal = goal;
        this.place(each, goal);
      } else if (goal !== each.goal) {
        each.goal = goal;
        let last: number | undefined;
        this.board.animate((now) => {
          if (each.goal !== goal) return false; // it has been turned back
          const step = (now - (last ?? now)) / DoorsView.SWING_MS;
          last = now;
          each.amount = goal > each.amount ? Math.min(goal, each.amount + step) : Math.max(goal, each.amount - step);
          this.place(each, each.amount * each.amount * (3 - 2 * each.amount));
          return each.amount !== goal;
        });
      }
    }
    this.board.draw();
  }
}
