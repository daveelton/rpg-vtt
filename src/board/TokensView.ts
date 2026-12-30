import {
  CanvasTexture, CapsuleGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Sprite, SpriteMaterial, SRGBColorSpace,
  Vector3, type Object3D,
} from "three";
import type { Game } from "../game/Game.ts";
import type { Token } from "../game/Token.ts";
import type { Square } from "../squares/SquareMap.ts";
import type { BoardView } from "./BoardView.ts";
import { WalkLine } from "./WalkLine.ts";

/** Draws the tokens where the game says they are, and glides them when they move. */
export class TokensView {
  readonly group = new Group();
  private readonly game: Game;
  private readonly board: BoardView;
  private readonly figures = new Map<Token, Group>();
  private labelScale = 1;
  private fromAbove = false;
  private isShown: (token: Token) => boolean = () => true;
  /** The glide each token is on, so that a newer one takes over from it. */
  private readonly gliding = new Map<Token, WalkLine>();

  /** Told when a token has finished gliding. */
  onStill?: (token: Token) => void;
  private readonly labelHeight: number;

  /** labelHeight: of the names, as a share of the window's height, near enough. */
  constructor(game: Game, board: BoardView, labelHeight = 0.015) {
    this.game = game;
    this.board = board;
    this.labelHeight = labelHeight;
    board.onZoom = (scale, fromAbove) => { this.labelScale = scale; this.fromAbove = fromAbove; this.sizeLabels(); };
    game.watch((change) => {
      if (change.kind === "added") this.add(change.token);
      if (change.kind === "removed") this.drop(change.token);
      if (change.kind === "edited") { this.drop(change.token); this.add(change.token); }
      if (change.kind === "moved") this.glide(change.token, change.path);
    });
  }

  /** The figures to point at, without their names. */
  get bodies(): Object3D[] {
    return this.shown.flatMap((figure) => figure.children.filter((part) => !(part as Sprite).isSprite));
  }

  /** The names, which hang over other things and so shouldn't take clicks meant for them. */
  get labels(): Object3D[] {
    return this.shown.flatMap((figure) => figure.children.filter((part) => (part as Sprite).isSprite));
  }

  private get shown(): Object3D[] {
    return this.group.children.filter((figure) => figure.visible);
  }

  /** Shows only some of the tokens. The rest can't be pointed at either. */
  filter(isShown: (token: Token) => boolean): void {
    this.isShown = isShown;
    for (const [token, figure] of this.figures) figure.visible = isShown(token);
    this.board.draw();
  }

  /** Fades the tokens that the players can't see. */
  fade(isFaded: (token: Token) => boolean): void {
    for (const [token, figure] of this.figures) {
      const faded = isFaded(token);
      figure.traverse((part) => {
        for (const material of [(part as Mesh).material ?? []].flat()) {
          material.opacity = faded ? 0.4 : 1;
          if ((part as Mesh).isMesh && material.transparent !== faded) {
            material.transparent = faded;
            material.needsUpdate = true;
          }
        }
      });
    }
  }

  private sizeLabels(): void {
    for (const figure of this.figures.values()) {
      for (const part of figure.children) {
        if (!(part as Sprite).isSprite) continue;
        part.scale.copy(part.userData.size).multiplyScalar(this.labelScale);
        // From above, its height over the figure doesn't show, so it is moved up the screen instead.
        (part as Sprite).center.y = this.fromAbove ? -0.65 / part.scale.y : 0;
      }
    }
  }

  static tokenOf(thing: Object3D): Token | undefined {
    for (let at: Object3D | null = thing; at; at = at.parent) if (at.userData.token) return at.userData.token;
    return undefined;
  }

  private add(token: Token): void {
    const figure = TokensView.makeFigure(token, this.labelHeight);
    this.figures.set(token, figure);
    figure.visible = this.isShown(token);
    this.group.add(figure);
    this.sizeLabels();
    this.settle();
  }

  private drop(token: Token): void {
    const figure = this.figures.get(token)!;
    figure.removeFromParent();
    figure.traverse((part) => {
      if ((part as Mesh).isMesh) (part as Mesh).geometry.dispose();
      for (const material of [(part as Mesh).material ?? []].flat()) {
        (material as SpriteMaterial).map?.dispose();
        material.dispose();
      }
    });
    this.figures.delete(token);
    this.gliding.delete(token);
    this.settle();
  }

  private glide(token: Token, path: readonly Square[]): void {
    const line = new WalkLine(path, 0.04);
    const figure = this.figures.get(token)!;
    // Brisk over long distances, so nobody waits for a token to cross the room.
    const time = Math.min(1600, 250 + line.length * 70);
    let start: number | undefined;
    this.gliding.set(token, line);
    this.settle(); // whoever is left behind can spread out
    figure.scale.setScalar(1);
    this.board.animate((now) => {
      if (this.gliding.get(token) !== line) return false;
      start ??= now;
      const t = Math.min(1, (now - start) / time);
      const eased = t * t * (3 - 2 * t);
      const { at, square } = line.at(eased * line.length);
      TokensView.stand(figure, square, at);
      if (t < 1) return true;
      this.gliding.delete(token);
      this.settle();
      this.onStill?.(token);
      return false;
    });
  }

  /** Puts every token that isn't gliding in its place, side by side where a square is shared. */
  private settle(): void {
    for (const [token, figure] of this.figures) {
      if (this.gliding.has(token)) continue;
      const { square } = token;
      const sharing = this.game.tokensOn(square).filter((other) => !this.gliding.has(other));
      const angle = (2 * Math.PI * sharing.indexOf(token)) / sharing.length;
      const apart = sharing.length > 1 ? 0.45 : 0;
      const x = square.spot.x + apart * Math.cos(angle), y = square.spot.y + apart * Math.sin(angle);
      figure.scale.setScalar(sharing.length > 1 ? 0.75 : 1);
      TokensView.stand(figure, square, new Vector3(x, y, WalkLine.heightOn(square, x, y) + 0.04));
    }
    this.board.draw();
  }

  /** Upright, with the base tilted to lie along the square. */
  private static stand(figure: Group, { shape }: Square, at: Vector3): void {
    figure.position.copy(at);
    const uphill = new Vector3(-shape.slopeX, -shape.slopeY, 1).normalize();
    figure.getObjectByName("base")!.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), uphill);
  }

  /** As wide as the counters used in the playtest: 1.1 m, and 1.8 m tall. */
  private static makeFigure(token: Token, labelHeight: number): Group {
    const paint = new MeshStandardMaterial({ color: token.details.color, roughness: 0.5 });
    const disc = new Mesh(new CylinderGeometry(0.55, 0.55, 0.15, 40), paint);
    disc.position.y = 0.075;
    const base = new Group().add(disc);
    base.name = "base";
    const body = new Mesh(new CapsuleGeometry(0.28, 1.05, 8, 20), paint);
    body.position.z = 0.98;
    body.rotation.x = Math.PI / 2; // three.js shapes stand along Y; the scene's up is Z
    const label = TokensView.makeLabel(token.details.name, labelHeight);
    label.position.z = 2;
    const figure = new Group().add(base, body, label);
    figure.userData.token = token;
    return figure;
  }

  /** The height is the same on screen however far off the token is. */
  private static makeLabel(name: string, height: number): Sprite {
    const canvas = document.createElement("canvas");
    const pen = canvas.getContext("2d")!;
    const font = "600 44px system-ui, sans-serif";
    pen.font = font;
    canvas.width = Math.ceil(pen.measureText(name).width) + 36;
    canvas.height = 64;
    pen.font = font; // resizing a canvas resets it
    pen.fillStyle = "#1d2b33e0";
    pen.beginPath();
    pen.roundRect(0, 0, canvas.width, canvas.height, 18);
    pen.fill();
    pen.fillStyle = "#ffffff";
    pen.textBaseline = "middle";
    pen.fillText(name, 18, 34);
    const picture = new CanvasTexture(canvas);
    picture.colorSpace = SRGBColorSpace;
    const label = new Sprite(new SpriteMaterial({ map: picture, depthTest: false, sizeAttenuation: false }));
    label.scale.set((height * canvas.width) / canvas.height, height, 1);
    label.userData.size = label.scale.clone();
    label.center.set(0.5, 0);
    label.renderOrder = 20;
    return label;
  }
}
