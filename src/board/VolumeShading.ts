import { Color, DoubleSide, ShaderMaterial, Vector2, Vector4, type Material } from "three";
import type { Packed, Volume } from "../regions/Volume.ts";

/**
 * Works out on the graphics card, for each point of a surface, whether it is inside a
 * region and where the region's shell cuts it. So the cut is exact, whatever the surface.
 */
export class VolumeShading {
  static readonly MOST = 8;
  private readonly uniforms = {
    regionCount: { value: 0 },
    /** The centre or tip, and the size. */
    regionFrom: { value: Array.from({ length: VolumeShading.MOST }, () => new Vector4()) },
    /** The way it points, and a cone's angle. */
    regionWay: { value: Array.from({ length: VolumeShading.MOST }, () => new Vector4()) },
    /** Which form it is, by its place in FORMS, and the radius of a cone's ball. */
    regionForm: { value: Array.from({ length: VolumeShading.MOST }, () => new Vector2()) },
    regionColor: { value: Array.from({ length: VolumeShading.MOST }, () => new Color()) },
  };

  private static readonly FORMS: readonly Packed["form"][] = ["sphere", "cone", "flatCone", "ballCone", "cube"];

  private static readonly PLACE = /* glsl */ `
    varying vec3 regionPlace;`;
  /** From the picture's axes, Y up, to the scene's, Z up. */
  private static readonly FIND_PLACE = /* glsl */ `
    vec4 regionWorld = modelMatrix * vec4(position, 1.0);
    regionPlace = vec3(regionWorld.x, -regionWorld.z, regionWorld.y);`;
  private static readonly OUTSIDE = /* glsl */ `
    varying vec3 regionPlace;
    uniform int regionCount;
    uniform vec4 regionFrom[${VolumeShading.MOST}];
    uniform vec4 regionWay[${VolumeShading.MOST}];
    uniform vec2 regionForm[${VolumeShading.MOST}];
    uniform vec3 regionColor[${VolumeShading.MOST}];
    /** The same sums as each shape's own outside(). */
    float regionOutside(int i, vec3 place) {
      vec3 to = place - regionFrom[i].xyz, way = regionWay[i].xyz;
      float far = length(to), size = regionFrom[i].w, angle = regionWay[i].w, ball = regionForm[i].y;
      int form = int(regionForm[i].x + 0.5);
      if (form == 0) return far - size;
      if (form == 4) {
        vec2 turned = vec2(way.x * to.x + way.y * to.y, way.x * to.y - way.y * to.x);
        return max(max(abs(turned.x), abs(turned.y)), abs(to.z)) - size;
      }
      float along = dot(to, way), across = sqrt(max(0.0, far * far - along * along));
      float side = across * cos(angle) - along * sin(angle);
      if (form == 1) return max(far - size, side);
      if (form == 2) return max(along - size, side);
      float middle = size - ball;
      return min(length(vec2(along - middle, across)) - ball, max(along - middle * cos(angle) * cos(angle), side));
    }
    /** 1 on the line where the shell cuts the surface, which is never thinner than a couple of pixels. */
    float regionLine(float outside, float metres) {
      float half_ = max(metres, fwidth(outside) * 1.5);
      return 1.0 - smoothstep(half_ * 0.6, half_, abs(outside));
    }`;

  set(regions: readonly { volume: Volume; color: string }[]): void {
    this.uniforms.regionCount.value = Math.min(regions.length, VolumeShading.MOST);
    regions.slice(0, VolumeShading.MOST).forEach(({ volume, color }, i) => {
      const { from: { x, y, z }, packed: { form, size, way, angle, ball } } = volume;
      this.uniforms.regionFrom.value[i].set(x, y, z, size);
      this.uniforms.regionWay.value[i].set(way.x, way.y, way.z, angle);
      this.uniforms.regionForm.value[i].set(VolumeShading.FORMS.indexOf(form), ball);
      this.uniforms.regionColor.value[i].set(color);
    });
  }

  /** Makes a token's paint show how much of it is inside, with a bright line where the shell cuts it. */
  mark(paint: Material): void {
    paint.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>${VolumeShading.PLACE}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>${VolumeShading.FIND_PLACE}`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>${VolumeShading.OUTSIDE}`)
        .replace("#include <opaque_fragment>", /* glsl */ `#include <opaque_fragment>
          for (int i = 0; i < regionCount; i++) {
            float outside = regionOutside(i, regionPlace);
            if (outside < 0.0) gl_FragColor.rgb = mix(gl_FragColor.rgb, regionColor[i] * 1.3 + 0.1, 0.65);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 1.0, 0.75), regionLine(outside, 0.035));
          }`);
    };
    paint.customProgramCacheKey = () => "marked by regions";
  }

  /** For sheets over the squares that are crossed: faint all over, stronger inside, with a line along the cut. */
  ground(): ShaderMaterial {
    return new ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, side: DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      vertexShader: /* glsl */ `${VolumeShading.PLACE}
        attribute float region;
        varying float whose;
        void main() {
          ${VolumeShading.FIND_PLACE}
          whose = region;
          gl_Position = projectionMatrix * viewMatrix * regionWorld;
        }`,
      fragmentShader: /* glsl */ `${VolumeShading.OUTSIDE}
        varying float whose;
        void main() {
          int i = int(whose + 0.5);
          float outside = regionOutside(i, regionPlace), line = regionLine(outside, 0.05);
          gl_FragColor = vec4(mix(regionColor[i], vec3(1.0), line * 0.6), max(outside < 0.0 ? 0.6 : 0.38, line));
          #include <colorspace_fragment>
        }`,
    });
  }
}
