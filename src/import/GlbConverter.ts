import { Box3, Matrix4, Vector3 } from "three";
import { Climbables } from "../room/Climbables.ts";
import type { RoomInfo } from "../room/RoomModel.ts";
import type { ConvertedRoom } from "./RoomConverter.ts";

interface GltfNode {
  name?: string; mesh?: number; children?: number[];
  matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[];
  extras?: Record<string, unknown>;
}
interface Primitive { attributes: Record<string, number>; indices?: number; material?: number; mode?: number }
interface Gltf {
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: GltfNode[];
  meshes?: { name?: string; primitives: Primitive[] }[];
  materials?: Record<string, unknown>[];
  accessors?: { count: number; min?: number[]; max?: number[] }[];
  extensionsRequired?: string[];
  [other: string]: unknown;
}

/** One solid of the room, wherever it was in the file: its name, its mesh and where that sits. Z up. */
interface Part { name: string; mesh: number; matrix: Matrix4; material: string; min: Vector3; max: Vector3 }

/**
 * Turns an ordinary GLB, from Blender or anything else, into a room as the app reads it.
 * Every object with a mesh becomes a part, and those named as doors are given hinges or
 * slides. Shapes, colours and pictures are kept as they are. Such files are in metres, Y up.
 */
export class GlbConverter {
  private static readonly SWING = /[ _.-]swing([ _.]?\d+)?$/i;
  private static readonly SLIDE = /[ _.-]slide([ _.]?\d+)?$/i;
  /** Ways of packing a file that the app can't unpack. */
  private static readonly PACKED = /draco|meshopt|basisu/i;

  private readonly gltf: Gltf;
  private readonly binary: Uint8Array;
  private readonly parts: Part[] = [];

  private constructor(gltf: Gltf, binary: Uint8Array) {
    this.gltf = gltf;
    this.binary = binary;
  }

  /** name: what the room is called. */
  static convert(file: Uint8Array, name: string): ConvertedRoom {
    const { gltf, binary } = GlbConverter.unpack(file);
    const packed = gltf.extensionsRequired?.find((extension) => GlbConverter.PACKED.test(extension));
    if (packed) throw new Error(`it is compressed (${packed}). Save it again with compression turned off`);
    return new GlbConverter(gltf, binary).run(name);
  }

  /** The same file without its pictures, which can only be read in a browser. */
  static withoutPictures(file: Uint8Array): Uint8Array<ArrayBuffer> {
    const { gltf, binary } = GlbConverter.unpack(file);
    const strip = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(strip);
      if (!value || typeof value !== "object") return value;
      return Object.fromEntries(Object.entries(value).filter(([key]) => !/texture$/i.test(key)).map(([key, inner]) => [key, strip(inner)]));
    };
    const { textures: _, images: __, samplers: ___, ...rest } = gltf;
    return GlbConverter.pack({ ...rest, materials: strip(gltf.materials) as Gltf["materials"] }, binary);
  }

  private static unpack(file: Uint8Array): { gltf: Gltf; binary: Uint8Array } {
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    if (file.length < 20 || view.getUint32(0, true) !== 0x46546c67) throw new Error("it isn't a GLB file");
    if (view.getUint32(4, true) !== 2) throw new Error("it is an old kind of GLB. Save it as glTF 2.0");
    let gltf: Gltf | undefined, binary = new Uint8Array();
    for (let at = 12; at + 8 <= file.length;) {
      const length = view.getUint32(at, true), kind = view.getUint32(at + 4, true);
      const chunk = file.subarray(at + 8, at + 8 + length);
      if (kind === 0x4e4f534a) gltf = JSON.parse(new TextDecoder().decode(chunk));
      else if (kind === 0x004e4942) binary = new Uint8Array(chunk);
      at += 8 + length;
    }
    if (!gltf) throw new Error("the GLB file is damaged");
    return { gltf, binary };
  }

  private static pack(gltf: Gltf, binary: Uint8Array): Uint8Array<ArrayBuffer> {
    const pad = (data: Uint8Array, filler: number) => {
      const padded = new Uint8Array(Math.ceil(data.length / 4) * 4).fill(filler);
      padded.set(data);
      return padded;
    };
    const chunks: [kind: number, data: Uint8Array][] = [[0x4e4f534a, pad(new TextEncoder().encode(JSON.stringify(gltf)), 0x20)]];
    if (binary.length > 0) chunks.push([0x004e4942, pad(binary, 0)]);
    const out = new Uint8Array(12 + chunks.reduce((sum, [, data]) => sum + 8 + data.length, 0));
    const view = new DataView(out.buffer);
    [0x46546c67, 2, out.length].forEach((v, i) => view.setUint32(4 * i, v, true));
    let at = 12;
    for (const [kind, data] of chunks) {
      view.setUint32(at, data.length, true);
      view.setUint32(at + 4, kind, true);
      out.set(data, at + 8);
      at += 8 + data.length;
    }
    return out;
  }

  private run(name: string): ConvertedRoom {
    const { gltf } = this;
    const zUp = new Matrix4().makeRotationX(Math.PI / 2);
    for (const root of gltf.scenes?.[gltf.scene ?? 0]?.nodes ?? []) this.collect(root, zUp);
    if (this.parts.length === 0) throw new Error("there is nothing solid in it");
    const min = this.parts.reduce((v, part) => v.min(part.min), new Vector3(Infinity, Infinity, Infinity));
    const max = this.parts.reduce((v, part) => v.max(part.max), new Vector3(-Infinity, -Infinity, -Infinity));
    const { animations: _, skins: __, cameras: ___, ...kept } = gltf;
    const nodes: (GltfNode & { rotation?: number[] })[] = [
      { name: "room", rotation: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2], children: this.parts.map((_part, i) => i + 1) },
      ...this.parts.map((part) => ({ name: part.name, matrix: part.matrix.toArray(), mesh: part.mesh, extras: { material: part.material } })),
    ];
    const triangles = this.parts.reduce((sum, part) => sum + this.trianglesIn(part.mesh), 0);
    return {
      glb: GlbConverter.pack({ ...kept, scene: 0, scenes: [{ nodes: [0] }], nodes }, this.binary),
      parts: this.parts.length, triangles, leftOut: [],
      info: { room: name, model: `${name}.glb`, units: "m", up: "z", squareSize: 2, bounds: { min: GlbConverter.neat(min), max: GlbConverter.neat(max) }, doors: this.doors() },
    };
  }

  private static neat(v: Vector3): number[] {
    return v.toArray().map((n) => +n.toFixed(3) + 0);
  }

  /** Finds every object with a mesh, at any depth. */
  private collect(index: number, above: Matrix4, seen = new Set<number>(), climbable = ""): void {
    if (seen.has(index)) return;
    seen.add(index);
    const node = this.gltf.nodes![index];
    const own = node.matrix ? new Matrix4().fromArray(node.matrix) : GlbConverter.placed(node);
    const matrix = above.clone().multiply(own);
    if (node.mesh !== undefined && this.trianglesIn(node.mesh) > 0) this.addPart(node, matrix, climbable);
    const group = Climbables.NAME.test(node.name ?? "") ? node.name : climbable;
    for (const child of node.children ?? []) this.collect(child, matrix, seen, group);
  }

  private static placed({ translation = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1], scale = [1, 1, 1] }: GltfNode): Matrix4 {
    // Written out, as a Matrix4 is all that is needed.
    const turn = new Matrix4().set(
      1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0,
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0,
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0,
      0, 0, 0, 1);
    return new Matrix4().makeTranslation(...(translation as [number, number, number])).multiply(turn).multiply(new Matrix4().makeScale(...(scale as [number, number, number])));
  }

  /** climbable: the name of the group it is in, if that says it is easy to climb. */
  private addPart(node: GltfNode, matrix: Matrix4, climbable: string): void {
    const mesh = this.gltf.meshes![node.mesh!];
    const own = node.name || mesh.name || "part", wanted = climbable && !Climbables.NAME.test(own) ? `${climbable}_${own}` : own;
    let name = wanted;
    for (let n = 2; name === "room" || this.parts.some((part) => part.name === name); n++) name = `${wanted}_${n}`;
    const min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const { attributes } of mesh.primitives) {
      const { min: low, max: high } = this.gltf.accessors![attributes.POSITION];
      if (!low || !high) throw new Error(`the part "${name}" doesn't say how big it is, so the file isn't valid glTF`);
      for (let c = 0; c < 8; c++) {
        const corner = new Vector3(...[0, 1, 2].map((a) => ((c >> a) & 1 ? high[a] : low[a]))).applyMatrix4(matrix);
        min.min(corner);
        max.max(corner);
      }
    }
    this.parts.push({ name, mesh: node.mesh!, matrix, material: this.materialOf(node, mesh.primitives), min, max });
  }

  /** What a part is made of. One made of several things goes by the first that isn't a plant, so that a trunk stays solid. */
  private materialOf({ extras }: GltfNode, primitives: readonly Primitive[]): string {
    if (typeof extras?.material === "string") return extras.material;
    const names = primitives.map(({ material }) => String(this.gltf.materials?.[material ?? -1]?.name ?? "").replace(/[_-]+/g, " "));
    return names.find((name) => !/\b(fern|foliage|leaf|leaves|grass|reeds?)\b/i.test(name)) ?? names[0] ?? "";
  }

  private trianglesIn(mesh: number): number {
    return this.gltf.meshes![mesh].primitives.reduce((sum, { attributes, indices, mode = 4 }) =>
      mode === 4 ? sum + this.gltf.accessors![indices ?? attributes.POSITION].count / 3 : sum, 0);
  }

  private doors(): RoomInfo["doors"] {
    const other = (part: Part, side: "left" | "right") =>
      this.parts.find(({ name }) => name === part.name.replace(side === "left" ? /right(?=[ _.-])/i : /left(?=[ _.-])/i, side) && name !== part.name);
    const centre = this.parts.reduce((all, { min, max }) => all.expandByPoint(min).expandByPoint(max), new Box3()).getCenter(new Vector3());
    return this.parts.filter(({ name }) => GlbConverter.SWING.test(name) || GlbConverter.SLIDE.test(name)).map((part) => {
      const kind = GlbConverter.SWING.test(part.name) ? "swing" : "slide";
      const isRight = /right[ _.-]/i.test(part.name), partner = other(part, isRight ? "left" : "right");
      const size = part.max.clone().sub(part.min), k = size.x >= size.y ? "x" : "y";
      const middle = part.min.clone().add(part.max).multiplyScalar(0.5);
      // Away from the other leaf, if there is one.
      const away = partner && partner.min[k] + partner.max[k] > 2 * middle[k] ? -1 : 1;
      const follows = isRight && partner ? { follows: partner.name, ratio: -1 } : {};
      const hinge = this.hinge(part, k, partner ? away : -1);
      // Into the room it belongs to: a quarter turn takes what is along the wall to one side of it.
      const inward = k === "x" ? (middle.x - hinge.x) * (centre.y - middle.y) : -(middle.y - hinge.y) * (centre.x - middle.x);
      const turn = inward < 0 ? [-90, 0] : [0, 90];
      const limits = "follows" in follows ? null : kind === "swing" ? turn : [0, +size[k].toFixed(3)];
      if (kind === "slide") {
        const way = new Vector3();
        way[k] = isRight && partner ? -away : away; // the ratio turns it round again
        return { joint: part.name, part: part.name, kind, origin: GlbConverter.neat(middle), axis: GlbConverter.neat(way), limits, ...follows };
      }
      return { joint: part.name, part: part.name, kind, origin: GlbConverter.neat(hinge), axis: [0, 0, 1], limits, ...follows };
    });
  }

  /** The part's own origin, if that is at one end of the leaf. If not, the end on the side given. */
  private hinge({ matrix, min, max }: Part, k: "x" | "y", side: number): Vector3 {
    const own = new Vector3().setFromMatrixPosition(matrix), across = k === "x" ? "y" : "x";
    const width = max[k] - min[k];
    const isBeside = own[across] > min[across] - 0.15 && own[across] < max[across] + 0.15;
    const fromEnd = Math.min(Math.abs(own[k] - min[k]), Math.abs(own[k] - max[k]));
    if (isBeside && fromEnd < 0.15 * width) return own.setZ(min.z);
    const at = min.clone().add(max).multiplyScalar(0.5);
    at[k] = side > 0 ? max[k] : min[k];
    return at.setZ(min.z);
  }
}
