import {
  BufferGeometry, DepthTexture, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, RedFormat, Scene, ShaderMaterial, UnsignedIntType, Vector2, Vector3, WebGLRenderTarget,
  type Object3D, type OrthographicCamera, type Plane, type WebGLRenderer,
} from "three";
import { RoomSurfaces } from "../room/RoomSurfaces.ts";
import type { SquareMap } from "../squares/SquareMap.ts";

/**
 * Marks where the ground changes height, for the view from above. Looking straight down, a flight of stairs
 * is a row of level tops that all catch the same light, and no lamp can tell them apart. So this finds how
 * high each point of the picture is, and where that jumps it draws the upper edge light and a shade beside
 * it on the lower side. Furniture, rocks and walls are drawn fainter than ground that is walked on, or
 * the stairs would be lost among them.
 */
export class LedgesView {
  /** Covers the whole picture. Put it in the scene, and show it only from above. */
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** The parts of rooms that could be ground, and the rest of them. Tokens and lines are in neither. */
  private static readonly FOOTING = 1;
  private static readonly OTHER = 2;
  /** Without the rest, so that a strip along a step or a stone at its edge doesn't get in the way of marking the step. */
  private readonly heights = LedgesView.target();
  private readonly allHeights = LedgesView.target();
  private readonly blank = new MeshBasicMaterial({ colorWrite: false, side: DoubleSide });
  /** Where the ground is that is walked on: the squares, each laid against the heights to see what is really at its level. */
  private readonly ground = new WebGLRenderTarget(1, 1, { format: RedFormat, depthBuffer: false });
  private readonly levels = new Mesh(new BufferGeometry(), new ShaderMaterial({
    uniforms: { depths: { value: this.heights.depthTexture }, size: { value: new Vector2() }, depth: { value: 1 } },
    side: DoubleSide, depthTest: false, depthWrite: false,
    vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform highp sampler2D depths;
      uniform vec2 size;
      uniform float depth;
      const float NEAR = 0.2; // metres: a step's top is this far at most from the slope its square lies on
      void main() {
        if (abs(texture2D(depths, gl_FragCoord.xy / size).r - gl_FragCoord.z) * depth > NEAR) discard;
        gl_FragColor = vec4(1.0);
      }`,
  }));
  private readonly levelsOnly = new Scene();
  /** What the heights were last found for. */
  private known = "";

  constructor() {
    const corners = new BufferGeometry().setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.mesh = new Mesh(corners, new ShaderMaterial({
      uniforms: { depths: { value: this.heights.depthTexture }, allDepths: { value: this.allHeights.depthTexture }, ground: { value: this.ground.texture }, size: { value: new Vector2() }, depth: { value: 1 }, pixel: { value: 1 }, dots: { value: 1 } },
      transparent: true, depthWrite: false,
      vertexShader: "void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: LedgesView.SHADER,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 0.5; // over the squares and their colours, and under regions, ways and names
    this.mesh.visible = false;
    this.levels.frustumCulled = false;
    this.levelsOnly.add(this.levels);
  }

  private static target(): WebGLRenderTarget {
    return new WebGLRenderTarget(1, 1, { depthTexture: new DepthTexture(1, 1, UnsignedIntType) });
  }

  /** Takes up another map's squares. Uneven ones are left out, as they are mostly the tops of boulders. */
  follow({ squares, squareSize }: SquareMap): void {
    const places = squares.filter(({ isRough }) => !isRough).flatMap(({ centre, shape }) => {
      // Further than the square itself, as ground goes on past the last whole square. A stair doesn't go on as far.
      const reach = squareSize * (Math.hypot(shape.slopeX, shape.slopeY) < 0.1 ? 1.5 : 0.75);
      const at = (x: number, y: number) => [x, shape.base + shape.slopeX * x + shape.slopeY * y, -y];
      const [x0, x1, y0, y1] = [centre.x - reach, centre.x + reach, centre.y - reach, centre.y + reach];
      return [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y0), at(x1, y1), at(x0, y1)].flat();
    });
    this.levels.geometry.dispose();
    this.levels.geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(places, 3));
    this.known = "";
  }

  /**
   * Sorts the parts of a room into those that could be ground and the rest, which have nowhere to put a foot,
   * such as bones and loose stones. Leaves are in neither, or every plant would be a scribble.
   */
  static include(room: Object3D): void {
    room.updateWorldMatrix(true, true);
    const look = (part: Object3D) => {
      if (RoomSurfaces.FOLIAGE.test(part.userData.material ?? "")) return;
      if ((part as Mesh).isMesh) part.layers.enable(LedgesView.hasFooting(part as Mesh) ? LedgesView.FOOTING : LedgesView.OTHER);
      part.children.forEach(look);
    };
    look(room);
  }

  /** Whether half a square metre of it lies about level within any one square metre, as a doorstep does and a boulder seldom does. */
  private static hasFooting({ geometry: { index, attributes: { position } }, matrixWorld }: Mesh): boolean {
    const level = new Map<string, number>(), [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    const read = (corner: Vector3, i: number) => corner.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrixWorld);
    for (let i = 0; i < (index ?? position).count; i += 3) {
      read(a, i); read(b, i + 1); read(c, i + 2);
      const at = `${Math.floor((a.x + b.x + c.x) / 3)} ${Math.floor((a.z + b.z + c.z) / 3)}`;
      const up = b.sub(a).cross(c.sub(a)), twice = up.length();
      if (up.y < 0.9 * twice) continue;
      const area = (level.get(at) ?? 0) + twice / 2;
      if (area > 0.5) return true;
      level.set(at, area);
    }
    return false;
  }

  /** Finds the heights again if anything has changed since. shown: says which rooms are on show. */
  measure(renderer: WebGLRenderer, scene: Scene, camera: OrthographicCamera, cut: Plane, shown: string): void {
    const size = renderer.getDrawingBufferSize(this.mesh.material.uniforms.size.value);
    camera.updateMatrixWorld();
    const now = [...size, ...camera.matrixWorld.elements, ...camera.projectionMatrix.elements, cut.constant, shown].join();
    if (now === this.known) return;
    this.known = now;
    for (const target of [this.heights, this.allHeights, this.ground]) target.setSize(size.x, size.y);
    this.levels.material.uniforms.size.value.copy(size);
    this.levels.material.uniforms.depth.value = camera.far - camera.near;
    this.mesh.material.uniforms.depth.value = camera.far - camera.near;
    this.mesh.material.uniforms.pixel.value = (camera.top - camera.bottom) / camera.zoom / size.y;
    this.mesh.material.uniforms.dots.value = renderer.getPixelRatio();
    this.blank.clippingPlanes = Number.isFinite(cut.constant) ? [cut] : null;
    const layers = camera.layers.mask;
    scene.overrideMaterial = this.blank;
    camera.layers.set(LedgesView.FOOTING);
    renderer.setRenderTarget(this.heights);
    renderer.render(scene, camera);
    camera.layers.enable(LedgesView.OTHER);
    renderer.setRenderTarget(this.allHeights);
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    camera.layers.mask = layers;
    renderer.setRenderTarget(this.ground);
    renderer.render(this.levelsOnly, camera);
    renderer.setRenderTarget(null);
  }

  /** pixel: metres to one. dots: pixels to what the browser calls one, which is two on a sharp screen. depth: metres from the nearest that can be seen to the furthest. */
  private static readonly SHADER = `
    uniform highp sampler2D depths, allDepths;
    uniform sampler2D ground;
    uniform vec2 size;
    uniform float depth, pixel, dots;

    const float LEAST = 0.08;   // metres: less is only uneven ground
    const float SHADE = 0.14;   // metres from an edge that the shade reaches
    const float FAINT = 0.6;    // how strong the edges of furniture, rocks and walls are beside those of the ground
    const int MOST = 12;        // pixels, when looking closely

    float at(highp sampler2D heights, vec2 aside) { return texture2D(heights, (gl_FragCoord.xy + aside) / size).r; }

    bool isGround(vec2 aside) { return texture2D(ground, (gl_FragCoord.xy + aside) / size).r > 0.5; }

    /** How light and how dark an edge makes this point. */
    vec2 edge(highp sampler2D heights, bool onlyGround) {
      float here = at(heights, vec2(0.0));
      if (here >= 1.0) return vec2(0.0);            // nothing there
      float jump = max(LEAST, 1.5 * pixel) / depth; // a slope climbs less than this from one pixel to the next
      float reach = clamp(SHADE / pixel, 1.5 * dots, min(7.0 * dots, float(MOST)));
      float dark = 0.0, light = 0.0;
      for (int side = 0; side < 4; side++) {
        vec2 way = side == 0 ? vec2(1, 0) : side == 1 ? vec2(-1, 0) : side == 2 ? vec2(0, 1) : vec2(0, -1);
        float last = here, behind = at(heights, -way);
        if (behind >= 1.0) behind = here;
        for (int i = 1; i <= MOST; i++) {
          if (float(i) > reach + 0.5) break;
          float next = at(heights, way * float(i));
          float drop = next - last;
          if (abs(drop) > jump) {
            // A steep bank is one jump after another. It is an edge only where the ground on this side is much flatter.
            bool isEdge = next < 1.0 && abs(last - behind) < 0.4 * abs(drop);
            if (isEdge && drop < 0.0 && (!onlyGround || isGround(way * float(i)))) dark = max(dark, 1.0 - float(i - 1) / reach);
            if (isEdge && drop > 0.0 && float(i) < dots + 0.5 && (!onlyGround || isGround(vec2(0.0)))) light = 1.0;
            break;
          }
          behind = last;
          last = next;
        }
      }
      return vec2(light, dark);
    }

    void main() {
      const float CLEAR = 0.1; // metres: just clear of the squares' own lines, so that only tokens and the like hide an edge
      float here = at(depths, vec2(0.0)), top = at(allDepths, vec2(0.0)), strength = 1.0;
      vec2 found = (here - top) * depth > CLEAR ? vec2(0.0) : edge(depths, true); // none where something lies over the ground
      if (found == vec2(0.0)) {
        found = edge(allDepths, false);
        here = top;
        strength = FAINT;
      }
      if (found == vec2(0.0)) discard;
      // Fainter from far off, or a hall full of tables would be nothing but lines.
      gl_FragColor = found.x > 0.0 ? vec4(1.0, 1.0, 1.0, 0.48 * min(1.0, 0.035 / (pixel * dots))) : vec4(0.02, 0.05, 0.07, 0.55 * found.y * min(1.0, 0.05 / (pixel * dots)));
      gl_FragColor.a *= strength;
      gl_FragDepth = here - CLEAR / depth;
    }`;
}
