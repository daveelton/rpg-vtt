import { Color, DataTexture, DoubleSide, FloatType, RGBAFormat, ShaderMaterial, Vector2, type Material } from "three";
import { Beam, Cone, Prism, Sphere, type Piece, type Volume } from "../regions/Volume.ts";

/** How each form is known to the graphics card. */
const FORM = { sphere: 0, arc: 1, flat: 2, ball: 3, prism: 4, beam: 5 };

/**
 * Works out on the graphics card, for each point of a surface, whether it is inside a
 * region and where the region's shell cuts it. So the cut is exact, whatever the surface.
 * The shapes go there as numbers in a picture, as outlines may have any number of sides.
 */
export class VolumeShading {
  static readonly MOST = 16;
  private static readonly WIDTH = 512;
  private static readonly HEIGHT = 32;
  private readonly numbers = new Float32Array(VolumeShading.WIDTH * VolumeShading.HEIGHT * 4);
  private readonly picture = new DataTexture(this.numbers, VolumeShading.WIDTH, VolumeShading.HEIGHT, RGBAFormat, FloatType);
  private readonly uniforms = {
    regionCount: { value: 0 },
    regionNumbers: { value: this.picture },
    /** Where in the picture each region's pieces begin, and how many it has. */
    regionPieces: { value: Array.from({ length: VolumeShading.MOST }, () => new Vector2()) },
    regionColor: { value: Array.from({ length: VolumeShading.MOST }, () => new Color()) },
    /** The number of the token that carries each, or 0. */
    regionCarrier: { value: Array.from({ length: VolumeShading.MOST }, () => 0) },
  };

  private static readonly PLACE = /* glsl */ `
    varying vec3 regionPlace;`;
  /** From the picture's axes, Y up, to the scene's, Z up. */
  private static readonly FIND_PLACE = /* glsl */ `
    vec4 regionWorld = modelMatrix * vec4(position, 1.0);
    regionPlace = vec3(regionWorld.x, -regionWorld.z, regionWorld.y);`;
  /** The same sums as each shape's own outside(). */
  private static readonly OUTSIDE = /* glsl */ `
    varying vec3 regionPlace;
    uniform int regionCount;
    uniform highp sampler2D regionNumbers;
    uniform vec2 regionPieces[${VolumeShading.MOST}];
    uniform vec3 regionColor[${VolumeShading.MOST}];
    vec4 regionNumber(int i) {
      return texelFetch(regionNumbers, ivec2(i % ${VolumeShading.WIDTH}, i / ${VolumeShading.WIDTH}), 0);
    }
    float regionOutline(int start, int count, vec2 place) {
      float far = 1e9;
      int turns = 0;
      for (int i = start; i < start + count; i++) {
        vec4 edge = regionNumber(i);
        vec2 way = edge.zw - edge.xy, to = place - edge.xy;
        vec2 off = to - way * clamp(dot(to, way) / dot(way, way), 0.0, 1.0);
        far = min(far, dot(off, off));
        float left = way.x * to.y - way.y * to.x;
        if (edge.y <= place.y) { if (edge.w > place.y && left > 0.0) turns++; }
        else if (edge.w <= place.y && left < 0.0) turns--;
      }
      return turns != 0 ? -sqrt(far) : sqrt(far);
    }
    float regionPiece(int i, vec3 place) {
      vec4 first = regionNumber(i), second = regionNumber(i + 1), third = regionNumber(i + 2);
      vec3 to = place - first.xyz, way = second.xyz;
      int form = int(first.w + 0.5);
      if (form == ${FORM.sphere}) return length(to) - third.x;
      if (form == ${FORM.prism}) {
        float upright = max(place.z - second.y, second.x - place.z), away = length(place.xy - first.xy) - third.x;
        if (away > 1.0) return max(upright, away); // nowhere near, so don't go round all its sides
        return max(upright, regionOutline(int(second.z + 0.5), int(second.w + 0.5), place.xy));
      }
      float along = dot(to, way);
      if (form == ${FORM.beam}) {
        vec3 side = abs(way.z) > 0.99999 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(way.y, -way.x, 0.0));
        float rise = dot(to, cross(side, way));
        return max(max(max(-along, along - second.w), abs(dot(to, side)) - third.x), max(rise - third.y, -third.z - rise));
      }
      float far = length(to), size = third.x, ball = third.y, angle = second.w;
      float across = sqrt(max(0.0, far * far - along * along)), side = across * cos(angle) - along * sin(angle);
      if (form == ${FORM.arc}) return max(far - size, side);
      if (form == ${FORM.flat}) return max(along - size, side);
      float middle = size - ball;
      return min(length(vec2(along - middle, across)) - ball, max(along - middle * cos(angle) * cos(angle), side));
    }
    float regionOutside(int region, vec3 place) {
      float outside = 1e9;
      int start = int(regionPieces[region].x + 0.5), count = int(regionPieces[region].y + 0.5);
      for (int i = 0; i < count; i++) outside = min(outside, regionPiece(start + i * 3, place));
      return outside;
    }
    /**
     * 1 on the line where the shell cuts the surface, which is never thinner than a couple of pixels.
     * It is measured along the surface, or it would spread where the two are nearly level.
     */
    float regionLine(float outside, float metres) {
      float pixel = max(length(fwidth(regionPlace)), 1e-6);
      float half_ = max(fwidth(outside) * max(1.5, metres / pixel), 1e-6);
      return 1.0 - smoothstep(half_ * 0.6, half_, abs(outside));
    }`;

  constructor() {
    this.picture.needsUpdate = true;
  }

  /** The first MOST of them. */
  set(regions: readonly { volume: Volume; color: string; carrier?: number }[]): void {
    let next = 0;
    const most = this.numbers.length / 4;
    const write = (at: number, ...numbers: number[]) => this.numbers.set(numbers, at * 4);
    const shown = regions.slice(0, VolumeShading.MOST);
    shown.forEach(({ volume: { pieces }, color, carrier = 0 }, i) => {
      const start = next;
      next += pieces.length * 3;
      let count = 0;
      for (const piece of pieces) {
        const at = start + count * 3, edges = piece instanceof Prism ? piece.outline.edges : [];
        if (Math.max(next, at + 3) + edges.length > most) break; // more than there is room for
        write(at, ...VolumeShading.pack(piece, next, edges.length));
        for (const [a, b] of edges) write(next++, a.x, a.y, b.x, b.y);
        count++;
      }
      this.uniforms.regionPieces.value[i].set(start, count);
      this.uniforms.regionColor.value[i].set(color);
      this.uniforms.regionCarrier.value[i] = carrier;
    });
    this.uniforms.regionCount.value = shown.length;
    this.picture.needsUpdate = true;
  }

  /** A piece as three lots of four numbers. edges: where its outline's are, and how many. */
  private static pack(piece: Piece, edgesAt: number, edges: number): number[] {
    const from = piece.from.toArray();
    if (piece instanceof Sphere) return [...from, FORM.sphere, 0, 0, 0, 0, piece.reach, 0, 0, 0];
    if (piece instanceof Cone) return [...from, FORM[piece.end], ...piece.direction.toArray(), piece.angle, piece.length, piece.ball, 0, 0];
    if (piece instanceof Beam) return [...from, FORM.beam, ...piece.direction.toArray(), piece.length, piece.width / 2, piece.height, piece.sunk, 0];
    if (piece instanceof Prism) return [...from, FORM.prism, piece.bottom, piece.top, edgesAt, edges, piece.reach, 0, 0, 0];
    throw new Error("There is no way to shade this shape");
  }

  /**
   * Makes a token's paint show how much of it is inside, with a bright line where the shell cuts it.
   * token: its number. A region that it carries leaves it plain, as it is always in the middle of that.
   */
  mark(paint: Material, token: number): void {
    paint.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms, { regionToken: { value: token } });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>${VolumeShading.PLACE}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>${VolumeShading.FIND_PLACE}`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>${VolumeShading.OUTSIDE}
          uniform float regionCarrier[${VolumeShading.MOST}];
          uniform float regionToken;`)
        .replace("#include <opaque_fragment>", /* glsl */ `#include <opaque_fragment>
          for (int i = 0; i < regionCount; i++) {
            if (abs(regionCarrier[i] - regionToken) < 0.5) continue;
            float outside = regionOutside(i, regionPlace);
            if (outside < 0.0) gl_FragColor.rgb = mix(gl_FragColor.rgb, regionColor[i] * 1.3 + 0.1, 0.65);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 1.0, 0.75), regionLine(outside, 0.035));
          }`);
    };
    paint.customProgramCacheKey = () => "marked by regions";
  }

  /**
   * For sheets over the squares that are crossed: faint all over, stronger inside, with a line
   * along the cut. Those of whole squares are all inside, with no line.
   */
  ground(): ShaderMaterial {
    return new ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, side: DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      vertexShader: /* glsl */ `${VolumeShading.PLACE}
        attribute float region;
        attribute float whole;
        varying float whose, all;
        void main() {
          ${VolumeShading.FIND_PLACE}
          whose = region;
          all = whole;
          gl_Position = projectionMatrix * viewMatrix * regionWorld;
        }`,
      fragmentShader: /* glsl */ `${VolumeShading.OUTSIDE}
        varying float whose, all;
        void main() {
          int i = int(whose + 0.5);
          float outside = regionOutside(i, regionPlace), line = regionLine(outside, 0.05);
          if (all > 0.5) { outside = -1.0; line = 0.0; }
          gl_FragColor = vec4(mix(regionColor[i], vec3(1.0), line * 0.6), max(outside < 0.0 ? 0.6 : 0.38, line));
          #include <colorspace_fragment>
        }`,
    });
  }
}
