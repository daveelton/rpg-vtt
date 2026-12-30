import {
  AmbientLight, Box3, Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3,
  WebGLRenderer, type Object3D,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

/** The 3D picture: camera, light, and what is under the pointer. Knows nothing of the game. */
export class BoardView {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer = new WebGLRenderer({ antialias: true });
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(40, 1, 0.5, 400);
  private readonly orbit: OrbitControls;
  private model?: Object3D;
  private drawPending = false;
  /** Called before each picture with the time in milliseconds. Each stays until it returns false. */
  private readonly animations = new Set<(now: number) => boolean>();

  constructor() {
    this.scene.background = new Color("#dde6e9");
    const sun = new DirectionalLight("#fff6e6", 2);
    sun.position.set(-20, 40, 25);
    this.scene.add(new AmbientLight("#ffffff", 0.7), new HemisphereLight("#ffffff", "#8899a0", 1.2), sun);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.canvas = this.renderer.domElement;
    this.orbit = new OrbitControls(this.camera, this.canvas);
    this.orbit.maxPolarAngle = Math.PI / 2 - 0.02;
    this.orbit.addEventListener("change", () => this.draw());
    addEventListener("resize", () => this.fit());
    this.fit();
  }

  /** Puts a scene on show in place of the last one, with all of it in view. */
  show(model: Object3D): void {
    const extent = new Box3().setFromObject(model);
    const centre = extent.getCenter(new Vector3()).setY(1);
    const size = extent.getSize(new Vector3());
    if (this.model) this.scene.remove(this.model);
    this.model = model;
    this.scene.add(model);
    this.orbit.target.copy(centre);
    this.camera.position.set(22, 32, 34).setLength(1.25 * Math.hypot(size.x, size.z)).add(centre);
    this.orbit.update();
    this.draw();
  }

  /** What is under the pointer, nearest first. */
  under(e: MouseEvent, things: Object3D[]): Object3D | undefined {
    const pointer = new Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    const ray = new Raycaster();
    ray.setFromCamera(pointer, this.camera);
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
      this.renderer.render(this.scene, this.camera);
      if (this.animations.size > 0) this.draw();
    });
  }

  private fit(): void {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
    this.draw();
  }
}
