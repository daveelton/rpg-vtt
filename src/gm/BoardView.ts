import {
  AmbientLight, Box3, Color, DirectionalLight, DoubleSide, HemisphereLight, MOUSE, OrthographicCamera, PerspectiveCamera, Plane,
  Raycaster, Scene, Vector2, Vector3, WebGLRenderer, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type Side,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { SceneModel } from "../scene/SceneModel.ts";

/** The 3D picture: cameras, light, and what is under the pointer. Knows nothing of the game. */
export class BoardView {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer = new WebGLRenderer({ antialias: true });
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(40, 1, 0.5, 400);
  private readonly orbit: OrbitControls;
  /** Looks straight down, with no perspective, so the board reads as a flat map. */
  private readonly topCamera = new OrthographicCamera(-1, 1, 1, -1, 1, 400);
  private readonly topOrbit: OrbitControls;
  private fromAbove = false;
  private place?: SceneModel;
  /** Hides whatever part of the rooms is above it. */
  private readonly cut = new Plane(new Vector3(0, -1, 0), Infinity);
  private readonly sides = new Map<Material, Side>();
  private readonly colors = new Map<MeshStandardMaterial, Color>();
  private drawPending = false;
  /** Called before each picture with the time in milliseconds. Each stays until it returns false. */
  private readonly animations = new Set<(now: number) => boolean>();
  /** Told when things of a fixed size on screen need resizing. */
  onZoom?: (labelScale: number, fromAbove: boolean) => void;

  constructor() {
    this.scene.background = new Color("#dde6e9");
    const sun = new DirectionalLight("#fff6e6", 2);
    sun.position.set(-20, 40, 25);
    this.scene.add(new AmbientLight("#ffffff", 0.7), new HemisphereLight("#ffffff", "#8899a0", 1.2), sun);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.localClippingEnabled = true;
    this.canvas = this.renderer.domElement;
    this.orbit = new OrbitControls(this.camera, this.canvas);
    this.orbit.maxPolarAngle = Math.PI / 2 - 0.02;
    this.topCamera.up.set(0, 0, -1); // the back of the rooms at the top of the screen
    this.topOrbit = new OrbitControls(this.topCamera, this.canvas);
    this.topOrbit.enableRotate = false;
    this.topOrbit.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
    this.topOrbit.enabled = false;
    for (const orbit of [this.orbit, this.topOrbit]) orbit.addEventListener("change", () => { this.tellZoom(); this.draw(); });
    addEventListener("resize", () => this.fit());
    this.fit();
  }

  /** Puts a scene on show in place of the last one, with all of it in view. */
  show(place: SceneModel): void {
    const extent = new Box3().setFromObject(place.model);
    const centre = extent.getCenter(new Vector3()).setY(1);
    const size = extent.getSize(new Vector3());
    if (this.place) this.scene.remove(this.place.model);
    this.place = place;
    this.sides.clear();
    this.colors.clear();
    this.scene.add(place.model);
    this.orbit.target.copy(centre);
    this.camera.position.set(22, 32, 34).setLength(1.25 * Math.hypot(size.x, size.z)).add(centre);
    this.orbit.update();
    if (this.fromAbove) {
      this.lookDownAt(centre);
      this.topCamera.zoom = Math.min(innerHeight / size.z, innerWidth / size.x) * 0.85;
      this.topCamera.updateProjectionMatrix();
    }
    this.cutAbove(this.cut.constant);
  }

  /** Switches between looking straight down and the 3D view, keeping the same part of the board in the middle. */
  lookFromAbove(on: boolean): void {
    if (on === this.fromAbove) return;
    this.fromAbove = on;
    this.orbit.enabled = !on;
    this.topOrbit.enabled = on;
    if (on) {
      this.lookDownAt(this.orbit.target);
      const seen = 2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.position.distanceTo(this.orbit.target);
      this.topCamera.zoom = innerHeight / seen;
      this.topCamera.updateProjectionMatrix();
    } else {
      const shift = this.topOrbit.target.clone().sub(this.orbit.target).setY(0);
      this.orbit.target.add(shift);
      this.camera.position.add(shift);
      this.orbit.update();
    }
    this.tellZoom();
    this.draw();
  }

  private lookDownAt({ x, z }: Vector3): void {
    this.topOrbit.target.set(x, 0, z);
    this.topCamera.position.set(x, 200, z);
    this.topOrbit.update();
  }

  /** Cuts away the rooms above a height in metres. Infinity shows everything. */
  cutAbove(height: number): void {
    this.cut.constant = height;
    const cutting = Number.isFinite(height);
    for (const { model } of this.place?.solids ?? []) {
      BoardView.eachMaterial(model, (material) => {
        if (!this.sides.has(material)) this.sides.set(material, material.side);
        material.clippingPlanes = cutting ? [this.cut] : null;
        // A wall cut through is hollow: show its inside faces, or it can be seen straight through.
        material.side = cutting ? DoubleSide : this.sides.get(material)!;
        material.needsUpdate = true;
      });
    }
    this.draw();
  }

  /** Decides how each room is drawn, given the rooms a part belongs to: as it is, darkened, or not at all. */
  lightRooms(lookOf: (rooms: readonly string[]) => "plain" | "dark" | "gone"): void {
    for (const { model, rooms } of this.place?.solids ?? []) {
      const look = lookOf(rooms);
      model.visible = look !== "gone";
      BoardView.eachMaterial(model, (material) => {
        const { color } = material as MeshStandardMaterial;
        if (!this.colors.has(material as MeshStandardMaterial)) this.colors.set(material as MeshStandardMaterial, color.clone());
        color.copy(this.colors.get(material as MeshStandardMaterial)!).multiplyScalar(look === "dark" ? 0.4 : 1);
      });
    }
    this.draw();
  }

  private static eachMaterial(model: Object3D, change: (material: Material) => void): void {
    model.traverse((node) => {
      if ((node as Mesh).isMesh) for (const material of [(node as Mesh).material].flat()) change(material);
    });
  }

  /** What is under the pointer, nearest first. */
  under(e: MouseEvent, things: Object3D[]): Object3D | undefined {
    const pointer = new Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    const ray = new Raycaster();
    ray.setFromCamera(pointer, this.fromAbove ? this.topCamera : this.camera);
    return ray.intersectObjects(things, true)[0]?.object;
  }

  animate(step: (now: number) => boolean): void {
    this.animations.add(step);
    this.draw();
  }

  /** Draws once, on the next frame. Nothing is drawn while nothing changes. */
  draw(): void {
    if (this.drawPending) return;
    this.drawPending = true;
    requestAnimationFrame((now) => {
      this.drawPending = false;
      for (const step of this.animations) if (!step(now)) this.animations.delete(step);
      this.renderer.render(this.scene, this.fromAbove ? this.topCamera : this.camera);
      if (this.animations.size > 0) this.draw();
    });
  }

  /** Labels keep their size by themselves in the 3D view. From above, they have to be scaled as the view zooms. */
  private tellZoom(): void {
    const seen = innerHeight / this.topCamera.zoom;
    this.onZoom?.(this.fromAbove ? seen / (2 * Math.tan((this.camera.fov * Math.PI) / 360)) : 1, this.fromAbove);
  }

  private fit(): void {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    // One unit to a pixel, so that zoom is pixels to the metre.
    Object.assign(this.topCamera, { left: -innerWidth / 2, right: innerWidth / 2, top: innerHeight / 2, bottom: -innerHeight / 2 });
    this.topCamera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
    this.tellZoom();
    this.draw();
  }
}
