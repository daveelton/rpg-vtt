import {
  BoxGeometry, BufferGeometry, Color, DoubleSide, EdgesGeometry, Float32BufferAttribute, LatheGeometry, LineBasicMaterial, LineSegments, Matrix4,
  Mesh, ShaderMaterial, SphereGeometry, Vector3, type Object3D,
} from "three";
import { Beam, Cone, Prism, Sphere, type Piece } from "../regions/Volume.ts";

/** Draws the outside of a region's shape as coloured glass, with a line along its sharp edges. */
export class VolumeShell {
  /** strength: how solid it looks, from 0 to 1. line: how strong the lines along its edges are. */
  static draw(piece: Piece, color: string, strength: number, line = 0.9): Object3D[] {
    const { surface, edges } = VolumeShell.shapeOf(piece);
    const parts = [
      new Mesh(surface, VolumeShell.glass(color, strength)),
      new LineSegments(edges, new LineBasicMaterial({ color, transparent: true, opacity: line, depthWrite: false })),
    ];
    for (const part of parts) part.renderOrder = 2;
    return parts;
  }

  private static shapeOf(piece: Piece): { surface: BufferGeometry; edges: BufferGeometry } {
    if (piece instanceof Prism) return VolumeShell.prism(piece);
    const surface = VolumeShell.solid(piece);
    return { surface, edges: new EdgesGeometry(surface, 40) };
  }

  private static solid(piece: Piece): BufferGeometry {
    const { x, y, z } = piece.from;
    if (piece instanceof Sphere) return new SphereGeometry(piece.reach, 64, 40).translate(x, y, z);
    if (piece instanceof Cone) {
      const side = new Vector3(piece.direction.y, -piece.direction.x, 0);
      if (side.length() < 1e-6) side.set(1, 0, 0);
      side.normalize();
      return new LatheGeometry(piece.profile, 64)
        .applyMatrix4(new Matrix4().makeBasis(side, piece.direction, side.clone().cross(piece.direction))).translate(x, y, z);
    }
    if (piece instanceof Beam) {
      const { direction, side, up, length, width, height, sunk } = piece;
      return new BoxGeometry(width, length, height + sunk).translate(0, length / 2, (height - sunk) / 2)
        .applyMatrix4(new Matrix4().makeBasis(side, direction, up)).translate(x, y, z);
    }
    throw new Error("There is no way to draw this shape");
  }

  private static prism({ outline, bottom, top }: Prism): { surface: BufferGeometry; edges: BufferGeometry } {
    const places: number[] = [], facing: number[] = [], lines: number[] = [];
    for (const height of [bottom, top]) {
      for (const { x, y } of outline.triangles) {
        places.push(x, y, height);
        facing.push(0, 0, height === top ? 1 : -1);
      }
    }
    for (const [a, b] of outline.edges) {
      const out = new Vector3(b.y - a.y, a.x - b.x, 0).normalize();
      places.push(a.x, a.y, bottom, b.x, b.y, bottom, b.x, b.y, top, a.x, a.y, bottom, b.x, b.y, top, a.x, a.y, top);
      for (let i = 0; i < 6; i++) facing.push(out.x, out.y, out.z);
      for (const height of [bottom, top]) lines.push(a.x, a.y, height, b.x, b.y, height);
    }
    for (const { x, y } of outline.corners) lines.push(x, y, bottom, x, y, top);
    return {
      surface: new BufferGeometry().setAttribute("position", new Float32BufferAttribute(places, 3)).setAttribute("normal", new Float32BufferAttribute(facing, 3)),
      edges: new BufferGeometry().setAttribute("position", new Float32BufferAttribute(lines, 3)),
    };
  }

  /** Clearer towards the middle than at the rim, so that it looks round and can be seen through. */
  private static glass(color: string, strength: number): ShaderMaterial {
    return new ShaderMaterial({
      uniforms: { color: { value: new Color(color) }, strength: { value: strength } },
      transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: /* glsl */ `
        varying vec3 facing, toEye;
        void main() {
          vec4 seen = modelViewMatrix * vec4(position, 1.0);
          facing = normalMatrix * normal;
          toEye = isOrthographic ? vec3(0.0, 0.0, 1.0) : -seen.xyz;
          gl_Position = projectionMatrix * seen;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 color;
        uniform float strength;
        varying vec3 facing, toEye;
        void main() {
          float rim = 1.0 - abs(dot(normalize(facing), normalize(toEye)));
          gl_FragColor = vec4(color, strength * (0.45 + 1.8 * rim * rim * rim));
          #include <colorspace_fragment>
        }`,
    });
  }
}
