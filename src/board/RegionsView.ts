import {
  BoxGeometry, BufferGeometry, Color, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, LatheGeometry, Line, LineBasicMaterial, LineLoop,
  LineSegments, Mesh, MeshBasicMaterial, ShaderMaterial, SphereGeometry, Vector3, type Object3D,
} from "three";
import type { Region } from "../regions/Region.ts";
import { Cone, Cube, type Volume } from "../regions/Volume.ts";
import type { Square } from "../squares/SquareMap.ts";
import { VolumeShading } from "./VolumeShading.ts";

/** Draws regions as see-through shells, the squares they cross, and a pin down to each one's anchor. */
export class RegionsView {
  readonly group = new Group();
  readonly shading = new VolumeShading();
  /** How solid the shells look, from 0 to 1. */
  strength = 0.25;
  private readonly ground = new Mesh(new BufferGeometry(), this.shading.ground());
  private readonly shells = new Group();

  constructor() {
    this.ground.frustumCulled = false;
    this.group.add(this.ground, this.shells);
  }

  /** squares: those in view. */
  show(regions: readonly Region[], squares: readonly Square[]): void {
    RegionsView.empty(this.shells);
    const placed = regions.flatMap((region) => {
      const { volume, foot, color } = region;
      return volume && foot ? [{ volume, foot, color }] : [];
    });
    this.shading.set(placed);
    for (const { volume, foot, color } of placed) this.shells.add(...this.shell(volume, color), ...RegionsView.pin(volume.from, foot, color));
    const corners: number[] = [], whose: number[] = [];
    placed.slice(0, VolumeShading.MOST).forEach(({ volume }, i) => {
      for (const square of squares) {
        if (!volume.crosses(square)) continue;
        const { minX, maxX, minY, maxY, base, slopeX, slopeY } = square.shape;
        for (const [x, y] of [[minX, minY], [maxX, minY], [maxX, maxY], [minX, minY], [maxX, maxY], [minX, maxY]]) {
          corners.push(x, y, base + slopeX * x + slopeY * y + 0.045);
          whose.push(i);
        }
      }
    });
    this.ground.geometry.dispose();
    this.ground.geometry = new BufferGeometry()
      .setAttribute("position", new Float32BufferAttribute(corners, 3)).setAttribute("region", new Float32BufferAttribute(whose, 1));
  }

  /** The see-through surface, and a line along any sharp edges. */
  private shell(volume: Volume, color: string): Object3D[] {
    const shape = volume instanceof Cone ? new LatheGeometry(volume.profile, 64)
      : volume instanceof Cube ? new BoxGeometry(volume.side, volume.side, volume.side)
      : new SphereGeometry(volume.reach, 64, 40);
    // Clearer towards the middle than at the rim, so that it looks round and can be seen through.
    const glass = new ShaderMaterial({
      uniforms: { color: { value: new Color(color) }, strength: { value: this.strength } },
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
    const parts = [
      new Mesh<BufferGeometry, ShaderMaterial | LineBasicMaterial>(shape, glass),
      new LineSegments(new EdgesGeometry(shape, 40), new LineBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false })),
    ];
    for (const part of parts) {
      part.position.copy(volume.from);
      if (volume instanceof Cone) part.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), volume.direction);
      if (volume instanceof Cube) part.rotation.z = volume.turn;
      part.renderOrder = 2;
    }
    return parts;
  }

  /** Seen through everything, as it says where the region is held. */
  private static pin(from: Vector3, foot: Vector3, color: string): Object3D[] {
    const ink = new LineBasicMaterial({ color: "#1d2b33", depthTest: false, transparent: true });
    const ring = Array.from({ length: 32 }, (_, i) => (i / 32) * 2 * Math.PI)
      .map((turn) => new Vector3(foot.x + 0.8 * Math.cos(turn), foot.y + 0.8 * Math.sin(turn), foot.z + 0.06));
    const dot = new Mesh(new SphereGeometry(0.14, 16, 12), new MeshBasicMaterial({ color, depthTest: false, transparent: true }));
    dot.position.copy(from);
    const parts = [
      new Line(new BufferGeometry().setFromPoints([foot, from]), ink), new LineLoop(new BufferGeometry().setFromPoints(ring), ink.clone()), dot,
    ];
    for (const part of parts) part.renderOrder = 3;
    return parts;
  }

  private static empty(group: Group): void {
    for (const part of group.children as Mesh[]) {
      part.geometry.dispose();
      (part.material as MeshBasicMaterial).dispose();
    }
    group.clear();
  }
}
