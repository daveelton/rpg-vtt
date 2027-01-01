import { MOUSE, Vector3, type PerspectiveCamera } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Spot } from "./BoardView.ts";

/**
 * Moves the 3D camera with the mouse, by the map itself. three.js's own way is to measure every move by the
 * distance to a point the camera turns about. Zooming in closes on that point and never gets past it, and the nearer it is,
 * the slower everything goes. Here that point is put on what is seen of the map each time the view is taken hold of.
 * The right button drags the ground along with the pointer, so the camera stays at its height.
 */
export class GroundControls extends OrbitControls<PerspectiveCamera> {
  /** Metres from the map that zooming in stops at. */
  private static readonly NEAREST = 2;
  /** How steeply down it has to be to what is dragged, as rise over distance. Level with the eye, a small drag would go a very long way. */
  private static readonly SHALLOWEST = 0.2;
  private readonly rayTo: (spot: Spot) => Vector3;
  private readonly seenAt: (spot: Spot) => Vector3 | undefined;
  /** What was zoomed in on last. The same is used while the wheel keeps turning, as finding it is slow on a large map. */
  private zoomedOn?: { spot: Spot; time: number; place: Vector3 | undefined };
  /** The ground being dragged: how far below the camera it is, and where the pointer met it last, from the camera. */
  private dragged?: { drop: number; at: Vector3 };

  /** rayTo: which way a point in the window looks. seenAt: the place on the map that is seen there, both in three.js's axes. */
  constructor(camera: PerspectiveCamera, canvas: HTMLCanvasElement, rayTo: (spot: Spot) => Vector3, seenAt: (spot: Spot) => Vector3 | undefined) {
    super(camera, null);
    this.rayTo = rayTo;
    this.seenAt = seenAt;
    this.minDistance = GroundControls.NEAREST;
    this.maxDistance = camera.far * 0.75; // or zooming out would lose the map, as nothing further off is drawn
    this.mouseButtons.RIGHT = null;
    // Before OrbitControls hears of them, so that it goes by the right distance.
    canvas.addEventListener("wheel", (e) => this.beforeZoom(e));
    canvas.addEventListener("pointerdown", (e) => this.beforeDrag(e));
    canvas.addEventListener("pointermove", (e) => this.drag(e));
    for (const end of ["pointerup", "pointercancel"] as const) canvas.addEventListener(end, () => { this.dragged = undefined; });
    this.connect(canvas);
  }

  /** Turns about what is in the middle of the window from now on. */
  holdMiddle(): void {
    this.holdAt(GroundControls.middle);
  }

  /** The point in the window that zooming goes towards. */
  private zoomSpot({ clientX, clientY }: Spot): Spot {
    return this.zoomToCursor ? { clientX, clientY } : GroundControls.middle;
  }

  private beforeZoom(e: WheelEvent): void {
    if (!this.enabled) return;
    const spot = this.zoomSpot(e), last = this.zoomedOn, now = performance.now();
    const isSame = last && now - last.time < 400 && Math.hypot(spot.clientX - last.spot.clientX, spot.clientY - last.spot.clientY) < 4;
    const place = isSame ? last.place : this.seenAt(spot);
    this.zoomedOn = { spot: isSame ? last.spot : spot, time: now, place };
    this.hold(this.distanceTo(spot, place));
  }

  private beforeDrag(e: PointerEvent): void {
    if (!this.enabled) return;
    if (e.pointerType === "touch" && !e.isPrimary) this.holdAt(this.zoomSpot(e)); // two fingers, to move and zoom
    else if (e.button === MOUSE.LEFT) this.holdMiddle();
    else if (e.button === MOUSE.MIDDLE) this.holdAt(this.zoomSpot(e)); // to zoom by dragging
    else if (e.button === MOUSE.RIGHT) {
      const distance = this.distanceTo(e, this.seenAt(e));
      const drop = distance * Math.max(-this.rayTo(e).y, GroundControls.SHALLOWEST);
      this.dragged = { drop, at: this.onGround(e, drop) };
      this.dispatchEvent({ type: "start" });
    }
  }

  private drag(e: PointerEvent): void {
    if (!this.dragged) return;
    const { drop, at } = this.dragged, now = this.onGround(e, drop), step = at.clone().sub(now);
    this.dragged.at = now;
    this.object.position.add(step);
    this.target.add(step);
    this.update();
  }

  /** Where a point in the window meets level ground so far below the camera, from the camera and along the ground. */
  private onGround(spot: Spot, drop: number): Vector3 {
    const way = this.rayTo(spot);
    return way.multiplyScalar(drop / Math.max(-way.y, GroundControls.SHALLOWEST)).setY(0);
  }

  /** How far off a place is. On the background it is as far as what is in the middle of the window, but not below the ground. */
  private distanceTo(spot: Spot, place: Vector3 | undefined): number {
    const { position } = this.object;
    if (place) return Math.max(position.distanceTo(place), GroundControls.NEAREST);
    const middle = this.seenAt(GroundControls.middle);
    const ground = position.y / Math.max(-this.rayTo(spot).y, GroundControls.SHALLOWEST);
    return Math.max(Math.min(middle ? position.distanceTo(middle) : Infinity, ground), GroundControls.NEAREST);
  }

  private static get middle(): Spot {
    return { clientX: innerWidth / 2, clientY: innerHeight / 2 };
  }

  private holdAt(spot: Spot): void {
    this.hold(this.distanceTo(spot, this.seenAt(spot)));
  }

  /** Puts the point to turn about and measure by this far in front of the camera. The view itself stays as it is. */
  private hold(distance: number): void {
    this.target.copy(this.object.getWorldDirection(new Vector3())).multiplyScalar(Math.min(distance, this.maxDistance)).add(this.object.position);
  }
}
