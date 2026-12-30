import {
  AmbientLight, Box3, CapsuleGeometry, Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh,
  MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { FootPath } from "../room/FootPath.ts";
import { SceneModel } from "../scene/SceneModel.ts";
import { Routes, SquareMap, USUAL_RULES, type CountingRules, type Square } from "../squares/SquareMap.ts";
import { PathView } from "./PathView.ts";
import { SquaresView } from "./SquaresView.ts";

/** One line of maps.json. */
interface MapChoice { title: string; folder: string; rooms?: string[] }

/**
 * Throwaway page that asks: are the right squares found with no hand editing, and
 * do joined rooms play as one map? Click a square to stand a figure on it, and
 * point at another to see the way there.
 */
export class RoomsPrototype {
  private static readonly EASY = "#ffd34d";
  private static readonly HARD = "#ff6a1f";

  private readonly renderer = new WebGLRenderer({ antialias: true });
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(40, 1, 0.5, 400);
  private readonly orbit: OrbitControls;
  private readonly figure = RoomsPrototype.makeFigure();
  private readonly form: HTMLFormElement;
  private readonly status: HTMLOutputElement;
  private place?: SceneModel;
  private view?: SquaresView;
  private selected?: Square;
  private rules: CountingRules = USUAL_RULES;
  /** Ways from the selected square: without challenging moves, and with them. */
  private easy?: Routes;
  private any?: Routes;
  private readonly easyPath = new PathView(RoomsPrototype.EASY, 4, 1);
  private readonly hardPath = new PathView(RoomsPrototype.HARD, 11, 0); // wide enough to show either side of the easy way
  private drawPending = false;

  constructor(form: HTMLFormElement, status: HTMLOutputElement) {
    this.form = form;
    this.status = status;
    this.scene.background = new Color("#dde6e9");
    const sun = new DirectionalLight("#fff6e6", 2);
    sun.position.set(-20, 40, 25);
    this.scene.add(new AmbientLight("#ffffff", 0.7), new HemisphereLight("#ffffff", "#8899a0", 1.2), sun);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    document.body.prepend(this.renderer.domElement);
    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbit.addEventListener("change", () => this.draw());
    addEventListener("resize", () => this.fit());
    this.listenForClicks();
    form.addEventListener("submit", (e) => e.preventDefault());
    this.fit();
  }

  async start(): Promise<void> {
    const maps: MapChoice[] = await (await fetch("/maps.json")).json();
    const choice = this.form.elements.namedItem("map") as HTMLSelectElement;
    choice.append(...maps.map((map) => new Option(map.title)));
    choice.addEventListener("change", () => void this.open(maps[choice.selectedIndex]));
    for (const name of ["whole", "leftOut"]) {
      (this.form.elements.namedItem(name) as HTMLInputElement).addEventListener("change", () => this.redrawSquares());
    }
    const squeeze = this.form.elements.namedItem("squeeze") as HTMLInputElement;
    squeeze.value = String(USUAL_RULES.squeezeBelow);
    const setSqueeze = () => {
      this.rules = { ...USUAL_RULES, squeezeBelow: squeeze.valueAsNumber };
      document.querySelector("#squeeze-width")!.textContent = `${squeeze.valueAsNumber.toFixed(2)} m`;
    };
    setSqueeze();
    squeeze.addEventListener("input", () => { setSqueeze(); this.select(this.selected); });
    await this.open(maps[0]);
  }

  private async open({ folder, rooms }: MapChoice): Promise<void> {
    this.status.textContent = "Loading and finding squares…";
    const choice = this.form.elements.namedItem("map") as HTMLSelectElement;
    choice.disabled = true;
    try {
      const place = await SceneModel.load(new GLTFLoader(), async (path) => {
        const answer = await fetch(`/${folder}/${path}`);
        if (!answer.ok) throw new Error(`couldn't read ${folder}/${path}`);
        return answer.arrayBuffer();
      }, rooms);
      if (this.place) this.scene.remove(this.place.model);
      this.place = place;
      this.lookAt(new Box3().setFromObject(place.model));
      this.view = new SquaresView(place.squares);
      this.selected = undefined;
      place.axes.add(this.view.group, this.figure, this.hardPath.group, this.easyPath.group);
      this.scene.add(place.model);
      this.redrawSquares();
    } catch (error) {
      this.status.textContent = `Something went wrong: ${(error as Error).message}`;
    } finally {
      choice.disabled = false;
    }
  }

  private redrawSquares(): void {
    const isOn = (name: string) => (this.form.elements.namedItem(name) as HTMLInputElement).checked;
    this.view?.rebuild(isOn("whole"), isOn("leftOut"));
    this.select(this.selected);
  }

  private select(square: Square | undefined): void {
    this.selected = square;
    this.easy = square && new Routes(square, this.rules, true);
    this.any = square && new Routes(square, this.rules);
    this.view?.highlight(square, this.rules);
    this.figure.visible = square !== undefined;
    if (square) this.stand(square);
    this.describe();
    this.draw();
  }

  /** Upright on the square, with the base tilted to lie along it. */
  private stand({ spot, shape }: Square): void {
    this.figure.position.set(spot.x, spot.y, shape.base + shape.slopeX * spot.x + shape.slopeY * spot.y + 0.04);
    const uphill = new Vector3(-shape.slopeX, -shape.slopeY, 1).normalize();
    this.figure.getObjectByName("base")!.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), uphill);
  }

  private describe(over?: Square): void {
    const { easy, any } = this;
    const hasShortcut = over && easy && any?.beats(easy, over);
    this.easyPath.show(over && easy ? easy.pathTo(over) : []);
    this.hardPath.show(hasShortcut ? any!.pathTo(over) : []);
    this.draw();

    const map = this.place!.squares;
    if (!this.selected || !easy || !any) {
      const alone = SquareMap.groups(map.squares).slice(1).reduce((sum, group) => sum + group.length, 0);
      this.status.textContent = `${map.squares.length} squares${alone ? `, ${alone} of them cut off from the rest` : ""}. Click one to stand on it. Drag to turn, right-drag to move, scroll to zoom.`;
      return;
    }
    if (!over || over === this.selected) {
      const ways = [...this.selected.links.values()];
      const climbs = ways.filter((way) => way.climb > 0).length;
      const squeezes = ways.filter((way) => way.climb === 0 && Routes.isChallenging(way, this.rules)).length;
      const hard = [climbs && `${climbs} by climbing`, squeezes && `${squeezes} by squeezing`].filter(Boolean).join(" and ");
      this.status.textContent = `${ways.length} squares can be reached in one move${hard && `, ${hard}`}.`;
      return;
    }
    const lines: [string, string][] = [];
    const count = (n: number) => `${n} square${n === 1 ? "" : "s"}`;
    if (easy.distanceTo(over) !== undefined) lines.push([RoomsPrototype.EASY, `${count(easy.distanceTo(over)!)}, easy all the way`]);
    if (hasShortcut) lines.push([RoomsPrototype.HARD, `${count(any.distanceTo(over)!)}, ${any.challengesTo(over).length} challenging: ${RoomsPrototype.name(any.challengesTo(over))}`]);
    if (lines.length === 0) { this.status.textContent = "Cut off from here."; return; }
    this.status.replaceChildren(...lines.map(([color, text]) => {
      const line = document.createElement("div"), key = document.createElement("span");
      key.className = "key";
      key.style.background = color;
      line.append(key, ` ${text}`);
      return line;
    }));
  }

  private static name(challenges: readonly FootPath[]): string {
    return challenges.map((way) => (way.climb > 0 ? `${way.climb.toFixed(1)} m climb` : `${way.width.toFixed(1)} m squeeze`)).join(", ");
  }

  private listenForClicks(): void {
    const canvas = this.renderer.domElement;
    let down = new Vector2();
    canvas.addEventListener("pointerdown", (e) => { down = new Vector2(e.clientX, e.clientY); });
    canvas.addEventListener("pointermove", (e) => {
      if (e.buttons !== 0 || !this.selected) return;
      const over = this.squareUnder(e);
      if (over) this.describe(over); // else in the gap between squares: leave the last path showing
    });
    canvas.addEventListener("pointerleave", () => { if (this.selected) this.describe(); });
    canvas.addEventListener("click", (e) => {
      if (down.distanceTo(new Vector2(e.clientX, e.clientY)) > 4) return; // the end of a drag
      const square = this.squareUnder(e);
      if (square) this.select(square);
    });
  }

  private squareUnder(e: MouseEvent): Square | undefined {
    if (!this.view) return undefined;
    const pointer = new Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    const ray = new Raycaster();
    ray.setFromCamera(pointer, this.camera);
    return ray.intersectObjects(this.view.targets, false)[0]?.object.userData.square;
  }

  private lookAt(extent: Box3): void {
    const centre = extent.getCenter(new Vector3()).setY(1);
    const size = extent.getSize(new Vector3());
    this.orbit.target.copy(centre);
    this.camera.position.set(22, 32, 34).setLength(1.25 * Math.hypot(size.x, size.z)).add(centre);
    this.orbit.maxPolarAngle = Math.PI / 2 - 0.02;
    this.orbit.update();
  }

  private fit(): void {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
    this.draw();
  }

  /** Draws once, on the next frame, and only when something changed. */
  private draw(): void {
    if (this.drawPending) return;
    this.drawPending = true;
    requestAnimationFrame(() => {
      this.drawPending = false;
      this.renderer.render(this.scene, this.camera);
    });
  }

  /** As wide as the counters used in the playtest: 1.1 m, and 1.8 m tall. */
  private static makeFigure(): Group {
    const paint = new MeshStandardMaterial({ color: "#c8322b", roughness: 0.5 });
    const disc = new Mesh(new CylinderGeometry(0.55, 0.55, 0.15, 40), paint);
    disc.position.y = 0.075;
    const base = new Group().add(disc);
    base.name = "base";
    const body = new Mesh(new CapsuleGeometry(0.28, 1.05, 8, 20), paint);
    body.position.z = 0.98;
    body.rotation.x = Math.PI / 2; // three.js shapes stand along Y; rooms stand along Z
    const figure = new Group().add(base, body);
    figure.visible = false;
    return figure;
  }
}
