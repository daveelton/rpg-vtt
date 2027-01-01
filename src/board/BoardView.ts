import {
  AmbientLight, Box3, Color, DirectionalLight, DoubleSide, HemisphereLight, MOUSE, OrthographicCamera, PerspectiveCamera, Plane,
  Raycaster, Scene, TOUCH, Vector2, Vector3, WebGLRenderer, type Intersection, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type Side, type Texture,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { SceneModel } from "../scene/SceneModel.ts";
import type { ZoomsTo } from "../settings/Settings.ts";
import { GhostsView } from "./GhostsView.ts";
import { GroundControls } from "./GroundControls.ts";
import { LedgesView } from "./LedgesView.ts";

/** A point in the window, such as where the pointer is. */
export type Spot = Pick<MouseEvent, "clientX" | "clientY">;

/** Where a board is being looked at from, so that another window can look the same way. */
export interface BoardPose {
  fromAbove: boolean;
  /** The 3D camera, and the point it looks at. */
  position: number[];
  target: number[];
  /** From above: the middle of the view, and how many metres it is from top to bottom. */
  middle: [x: number, z: number];
  metres: number;
  /** The window's width over its height. */
  aspect: number;
  /** The height above which the rooms are cut away, if they are. */
  cut: number | null;
}

/** The 3D picture: cameras, light, and what is under the pointer. Knows nothing of the game. */
export class BoardView {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer = new WebGLRenderer({ antialias: true });
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(40, 1, 0.5, 400);
  private readonly orbit: GroundControls;
  /** Looks straight down, with no perspective, so the board reads as a flat map. */
  private readonly topCamera = new OrthographicCamera(-1, 1, 1, -1, 1, 400);
  private readonly topOrbit: OrbitControls;
  private readonly ledges = new LedgesView();
  private readonly ghosts = new GhostsView();
  /** Whether the pointer is on a room that is on show. */
  isPointedAt = false;
  private pointerWatcher?: { squares: () => Object3D[]; tell: () => void };
  private roomWatcher?: (rooms: readonly string[]) => void;
  private roomsPointedAt: readonly string[] = [];
  private pointer?: Spot;
  private roomSearch?: ReturnType<typeof setTimeout>;
  private fromAbove = false;
  private place?: SceneModel;
  /** Hides whatever part of the rooms is above it. */
  private readonly cut = new Plane(new Vector3(0, -1, 0), Infinity);
  private readonly sides = new Map<Material, Side>();
  private readonly colors = new Map<MeshStandardMaterial, Color>();
  private drawPending = false;
  /** Called before each picture with the time in milliseconds. Each stays until it returns false. */
  private readonly animations = new Set<(now: number) => boolean>();
  private readonly zoomWatchers: ((labelScale: number, fromAbove: boolean) => void)[] = [];
  private readonly poseWatchers: ((pose: BoardPose) => void)[] = [];
  private poseChanged = false;
  /** The pose being moved towards, after being snapped to another window's. */
  private goal?: BoardPose;

  constructor() {
    this.scene.background = new Color("#dde6e9");
    const sun = new DirectionalLight("#fff6e6", 2);
    sun.position.set(-20, 40, 25);
    this.scene.add(new AmbientLight("#ffffff", 0.7), new HemisphereLight("#ffffff", "#8899a0", 1.2), sun, this.ledges.mesh, this.ghosts.group);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.localClippingEnabled = true;
    this.canvas = this.renderer.domElement;
    this.orbit = new GroundControls(this.camera, this.canvas, (spot) => this.rayTo(spot).ray.direction.clone(), (spot) => this.seenAt(spot));
    this.orbit.maxPolarAngle = Math.PI / 2 - 0.02;
    this.topCamera.up.set(0, 0, -1); // the back of the rooms at the top of the screen
    this.topOrbit = new OrbitControls(this.topCamera, this.canvas);
    this.topOrbit.enableRotate = false;
    this.topOrbit.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
    this.topOrbit.enabled = false;
    for (const orbit of [this.orbit, this.topOrbit]) {
      orbit.addEventListener("change", () => { this.tellZoom(); this.tellPose(); });
      orbit.addEventListener("start", () => { this.goal = undefined; }); // whoever takes the mouse has the camera
    }
    // While the view is being dragged, it stays as it was when the button went down.
    this.canvas.addEventListener("pointermove", (e) => { if (e.buttons === 0) this.follow(e); });
    this.canvas.addEventListener("pointerdown", (e) => this.follow(e));
    this.canvas.addEventListener("pointerleave", () => this.follow(undefined));
    addEventListener("resize", () => this.fit());
    this.fit();
  }

  /**
   * Tells when the pointer comes onto a room, and when it leaves for the background or for something over the board.
   * squares: what can be pointed at on the floor. They are tried first, as trying all of every room is slow on a large map.
   */
  watchPointer(squares: () => Object3D[], tell: () => void): void {
    this.pointerWatcher = { squares, tell };
  }

  /** Tells which rooms the pointer is on: none, one, or both for something that joins two, such as a door. */
  watchRooms(tell: (rooms: readonly string[]) => void): void {
    this.roomWatcher = tell;
  }

  /** Not at every move of the pointer, as looking through all of every room is slow on a large map. */
  private findRooms(): void {
    if (!this.roomWatcher) return;
    this.roomSearch ??= setTimeout(() => {
      this.roomSearch = undefined;
      const rooms = this.pointer ? this.roomsAt(this.pointer) : [];
      if (rooms.join() === this.roomsPointedAt.join()) return;
      this.roomsPointedAt = rooms;
      this.roomWatcher!(rooms);
    }, 80);
  }

  private follow(pointer: Spot | undefined): void {
    this.pointer = pointer && { clientX: pointer.clientX, clientY: pointer.clientY };
    this.findRooms();
    const { pointerWatcher: watcher } = this;
    if (!watcher) return;
    const isOn = !!pointer && !!this.place && (!!this.hit(pointer, watcher.squares()) || !!this.roomAt(pointer));
    if (isOn === this.isPointedAt) return;
    this.isPointedAt = isOn;
    watcher.tell();
  }

  /** Puts a scene on show in place of the last one, with all of it in view. Call it before adding views of the scene. */
  show(place: SceneModel): void {
    this.zoomWatchers.length = 0; // they belonged to the last scene
    if (this.place) this.clear(this.place);
    this.place = place;
    this.sides.clear();
    this.colors.clear();
    this.scene.add(place.model);
    for (const { model } of place.solids) LedgesView.include(model);
    this.ledges.follow(place.squares);
    this.frame(() => true);
    this.cutAbove(this.cut.constant);
  }

  /** Takes a scene off the board, and its shapes and pictures off the graphics card. */
  private clear({ model }: SceneModel): void {
    this.scene.remove(model);
    this.ghosts.clear();
    model.traverse((node) => {
      const { geometry, material } = node as Mesh;
      geometry?.dispose();
      for (const one of material ? [material].flat() : []) {
        for (const value of Object.values(one)) if (value?.isTexture) (value as Texture).dispose();
        one.dispose();
      }
    });
  }

  /** Looks at some of the rooms, with all of them in view, getting there smoothly or at once. */
  frame(isWanted: (rooms: readonly string[]) => boolean, smoothly = false): void {
    const before = this.pose;
    this.place?.model.updateMatrixWorld(true); // nothing may have been drawn yet
    const extent = new Box3();
    for (const { model, rooms } of this.place?.solids ?? []) if (isWanted(rooms)) extent.expandByObject(model);
    if (extent.isEmpty()) return;
    const centre = extent.getCenter(new Vector3()).setY(1);
    const size = extent.getSize(new Vector3());
    this.goal = undefined;
    this.orbit.target.copy(centre);
    this.standBack(extent, centre);
    this.orbit.update();
    if (this.fromAbove) {
      this.lookDownAt(centre);
      this.topCamera.zoom = Math.min(innerHeight / size.z, innerWidth / size.x) * 0.85;
      this.topCamera.updateProjectionMatrix();
    }
    if (smoothly) {
      const there = this.pose;
      this.lookAs(before, false); // nothing is drawn until the glide begins
      this.lookAs(there, true);
    }
    this.tellZoom();
    this.tellPose();
  }

  /** Puts the 3D camera at its usual slant, just far enough off for all of an extent to be in view. */
  private standBack({ min, max }: Box3, centre: Vector3): void {
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z));
    const slant = new Vector3(22, 32, 34).normalize();
    for (let distance = min.distanceTo(max) / 2; distance < this.camera.far; distance *= 1.05) {
      this.camera.position.copy(slant).multiplyScalar(distance).add(centre);
      this.camera.lookAt(centre);
      this.camera.updateMatrixWorld();
      const seen = corners.map((corner) => corner.clone().project(this.camera));
      if (seen.every(({ x, y, z }) => Math.abs(x) < 0.95 && Math.abs(y) < 0.95 && z < 1)) return;
    }
  }

  /** Tells when things of a fixed size on screen need resizing, and by how much. */
  watchZoom(watcher: (labelScale: number, fromAbove: boolean) => void): void {
    this.zoomWatchers.push(watcher);
    this.tellZoom();
  }

  /** Tells where the board is being looked at from, once for each picture in which that changes. */
  watchPose(watcher: (pose: BoardPose) => void): void {
    this.poseWatchers.push(watcher);
  }

  get pose(): BoardPose {
    const { x, z } = this.topOrbit.target;
    return {
      fromAbove: this.fromAbove, position: this.camera.position.toArray(), target: this.orbit.target.toArray(),
      middle: [x, z], metres: innerHeight / this.topCamera.zoom, aspect: innerWidth / innerHeight,
      cut: Number.isFinite(this.cut.constant) ? this.cut.constant : null,
    };
  }

  /** Looks from the same place as another window, getting there smoothly or at once. */
  lookAs(pose: BoardPose, smoothly: boolean): void {
    const jumps = !smoothly || pose.fromAbove !== this.fromAbove;
    this.fromAbove = pose.fromAbove;
    this.orbit.enabled = !pose.fromAbove;
    this.topOrbit.enabled = pose.fromAbove;
    const cut = pose.cut ?? Infinity;
    if (cut !== this.cut.constant) this.cutAbove(cut);
    const wasMoving = this.goal !== undefined;
    this.goal = pose;
    if (jumps) {
      this.approach(1);
      this.goal = undefined;
    } else if (!wasMoving) {
      let last: number | undefined;
      this.animate((now) => {
        if (!this.goal) return false;
        const near = this.approach(1 - Math.exp(-(now - (last ?? now - 16)) / 140));
        last = now;
        if (near) this.goal = undefined;
        return !near;
      });
    }
    this.tellZoom();
    this.tellPose();
  }

  /** Goes part of the way to the goal. Gives true once it is there. */
  private approach(part: number): boolean {
    const { position, target, middle, metres, aspect } = this.goal!;
    // A narrower window stands further back, so that nothing at the sides is lost.
    const room = Math.max(1, aspect / (innerWidth / innerHeight));
    const lookAt = new Vector3(...target);
    const standAt = new Vector3(...position).sub(lookAt).multiplyScalar(room).add(lookAt);
    this.camera.position.lerp(standAt, part);
    this.orbit.target.lerp(lookAt, part);
    this.camera.lookAt(this.orbit.target);
    const above = this.topOrbit.target.lerp(new Vector3(middle[0], 0, middle[1]), part);
    this.topCamera.position.set(above.x, 200, above.z);
    this.topCamera.lookAt(above);
    const zoom = innerHeight / (metres * room);
    this.topCamera.zoom += (zoom - this.topCamera.zoom) * part;
    this.topCamera.updateProjectionMatrix();
    this.tellZoom();
    return this.camera.position.distanceTo(standAt) < 0.01 && this.orbit.target.distanceTo(lookAt) < 0.01
      && Math.abs(zoom - this.topCamera.zoom) < 0.01 * zoom && Math.hypot(above.x - middle[0], above.z - middle[1]) < 0.01;
  }

  private tellPose(): void {
    this.poseChanged = true;
    this.draw();
  }

  /** Switches between looking straight down and the 3D view, keeping the same part of the board in the middle. */
  lookFromAbove(on: boolean): void {
    if (on === this.fromAbove) return;
    this.fromAbove = on;
    this.orbit.enabled = !on;
    this.topOrbit.enabled = on;
    if (on) {
      this.orbit.holdMiddle();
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
    this.tellPose();
  }

  private lookDownAt({ x, z }: Vector3): void {
    this.topOrbit.target.set(x, 0, z);
    this.topCamera.position.set(x, 200, z);
    this.topOrbit.update();
  }

  set zoomsTo(to: ZoomsTo) {
    this.orbit.zoomToCursor = this.topOrbit.zoomToCursor = to === "pointer";
  }

  /** Leaves dragging with the left button, or one finger, to something else. The view can still be moved with the right one, or two. */
  leaveDrag(isLeft: boolean): void {
    this.orbit.mouseButtons.LEFT = isLeft ? null : MOUSE.ROTATE;
    this.orbit.touches.ONE = isLeft ? null : TOUCH.ROTATE;
    this.topOrbit.mouseButtons.LEFT = isLeft ? null : MOUSE.PAN;
    this.topOrbit.touches.ONE = isLeft ? null : TOUCH.ROTATE;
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
    this.tellPose();
  }

  /** Decides how each room is drawn, given the rooms a part belongs to: as it is, darkened, see-through, or not at all. */
  lightRooms(lookOf: (rooms: readonly string[]) => "plain" | "dark" | "ghost" | "gone"): void {
    const ghosts: Object3D[] = [];
    for (const { model, rooms } of this.place?.solids ?? []) {
      const look = lookOf(rooms);
      model.visible = look === "plain" || look === "dark";
      if (look === "ghost") ghosts.push(model);
      BoardView.eachMaterial(model, (material) => {
        const { color } = material as MeshStandardMaterial;
        if (!this.colors.has(material as MeshStandardMaterial)) this.colors.set(material as MeshStandardMaterial, color.clone());
        color.copy(this.colors.get(material as MeshStandardMaterial)!).multiplyScalar(look === "dark" ? 0.4 : 1);
      });
    }
    this.ghosts.show(ghosts, this.cut);
    this.draw();
  }

  private static eachMaterial(model: Object3D, change: (material: Material) => void): void {
    model.traverse((node) => {
      if ((node as Mesh).isMesh) for (const material of [(node as Mesh).material].flat()) change(material);
    });
  }

  /** What is under the pointer, nearest first. */
  under(e: MouseEvent, things: Object3D[]): Object3D | undefined {
    return this.allUnder(e, things)[0];
  }

  /** Everything under the pointer, nearest first. */
  allUnder(e: MouseEvent, things: Object3D[]): Object3D[] {
    return this.rayTo(e).intersectObjects(things, true).map(({ object }) => object);
  }

  /** The same, with the point that is hit, in the scene's axes. */
  hit(e: Spot, things: Object3D[]): { object: Object3D; place: Vector3 } | undefined {
    const hit = this.rayTo(e).intersectObjects(things, true)[0];
    return hit && { object: hit.object, place: this.place!.axes.worldToLocal(hit.point) };
  }

  /** The part of a room under the pointer, leaving out what is hidden or cut away, in the scene's axes. */
  roomAt(e: Spot): Vector3 | undefined {
    const point = this.seenAt(e);
    return point && this.place!.axes.worldToLocal(point);
  }

  /** The same, in three.js's axes. */
  private seenAt(e: Spot): Vector3 | undefined {
    return this.seen(e)?.point;
  }

  /** The rooms that what is under the pointer belongs to. */
  private roomsAt(e: Spot): readonly string[] {
    for (let part = this.seen(e)?.object ?? null; part; part = part.parent) {
      const solid = this.place!.solids.find(({ model }) => model === part);
      if (solid) return solid.rooms;
    }
    return [];
  }

  private seen(e: Spot): Intersection | undefined {
    return this.rayTo(e).intersectObjects(this.roomsShown, true).find(({ point }) => point.y < this.cut.constant);
  }

  /** Where the pointer meets a height, in the scene's axes. */
  onLevel(e: Spot, z: number): Vector3 | undefined {
    const height = this.place!.axes.localToWorld(new Vector3(0, 0, z)).y;
    const point = this.rayTo(e).ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -height), new Vector3());
    return point ? this.place!.axes.worldToLocal(point) : undefined;
  }

  private get roomsShown(): Object3D[] {
    return (this.place?.solids ?? []).map(({ model }) => model).filter(({ visible }) => visible);
  }

  /** What is under the pointer, but only if no part of a room is in front of it, leaving aside the wall it is set in. */
  inSight(e: MouseEvent, things: Object3D[]): Object3D | undefined {
    const ray = this.rayTo(e), hit = ray.intersectObjects(things, true)[0];
    if (!hit) return undefined;
    ray.far = hit.distance;
    const wall = new Box3().setFromObject(hit.object).expandByVector(new Vector3(0.1, Infinity, 0.1));
    const isHidden = ray.intersectObjects(this.roomsShown, true).some(({ point }) => point.y < this.cut.constant && !wall.containsPoint(point));
    return isHidden ? undefined : hit.object;
  }

  private rayTo(e: Spot): Raycaster {
    const pointer = new Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    const ray = new Raycaster(), camera = this.fromAbove ? this.topCamera : this.camera;
    camera.updateMatrixWorld(); // it may have moved since the last picture
    ray.setFromCamera(pointer, camera);
    return ray;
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
      this.ledges.mesh.visible = this.fromAbove;
      if (this.fromAbove) this.ledges.measure(this.renderer, this.scene, this.topCamera, this.cut, this.roomsShown.map(({ id }) => id).join());
      this.renderer.render(this.scene, this.fromAbove ? this.topCamera : this.camera);
      if (this.poseChanged) {
        this.poseChanged = false;
        for (const watcher of this.poseWatchers) watcher(this.pose);
      }
      if (this.animations.size > 0) this.draw();
    });
  }

  /** Labels keep their size by themselves in the 3D view. From above, they have to be scaled as the view zooms. */
  private tellZoom(): void {
    const seen = innerHeight / this.topCamera.zoom;
    const scale = this.fromAbove ? seen / (2 * Math.tan((this.camera.fov * Math.PI) / 360)) : 1;
    for (const watcher of this.zoomWatchers) watcher(scale, this.fromAbove);
  }

  private fit(): void {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    // One unit to a pixel, so that zoom is pixels to the metre.
    Object.assign(this.topCamera, { left: -innerWidth / 2, right: innerWidth / 2, top: innerHeight / 2, bottom: -innerHeight / 2 });
    this.topCamera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
    this.tellZoom();
    this.tellPose();
  }
}
