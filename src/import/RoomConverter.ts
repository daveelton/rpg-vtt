import type { RoomInfo } from "../room/RoomModel.ts";

/** The parts of a "built 1" export from 3D Builds that are used here. Lengths are in millimetres, Z up. */
interface BuiltDesign {
  format: string;
  up: string;
  bodies: { id: string; path: string[]; file: string; shape: string; matrix: number[]; color: string; material: string }[];
  shapes: Record<string, { positions: string; normals: string; indices: string; faces: { first: number; count: number; color?: string }[] }>;
  joints: { name: string; slides: boolean; limits: number[] | null; axis: [number[], number[]] }[];
  plan: { linkage: {
    joints: { hinges: { start: number; end: number }; ends: { body: number }[] }[];
    hinges: { follows?: [number, number] }[];
  } };
}

interface Geometry {
  faces: { first: number; count: number; color?: string }[];
  indices: Uint32Array;
  min: number[];
  max: number[];
  attributes: { POSITION: number; NORMAL: number };
}

export interface ConvertedRoom {
  glb: Uint8Array<ArrayBuffer>;
  info: RoomInfo & { model: string; units: "m"; up: "z" };
  parts: number;
  triangles: number;
  /** Counters and trays left out, as tokens belong to the app. */
  leftOut: string[];
}

/**
 * Turns a room exported from 3D Builds into the two files the app reads: a GLB with
 * one named node for each part, and its details. The GLB is in metres. Its root node,
 * "room", turns Z up into glTF's Y up, so everything below keeps the design's axes.
 */
export class RoomConverter {
  private static readonly MM = 0.001;
  private static readonly METAL = /bronze|steel|brass|copper|iron/i;
  private static readonly CLEAR = /glass|acrylic|polycarbonate/i;

  private readonly built: BuiltDesign;
  private readonly chunks: Uint8Array[] = [];
  private byteLength = 0;
  private readonly gltf = {
    asset: { version: "2.0", generator: "rpg-vtt cad-to-glb" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: "room", rotation: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2], children: [] as number[] }] as Record<string, unknown>[],
    meshes: [] as unknown[], materials: [] as unknown[], accessors: [] as unknown[], bufferViews: [] as unknown[], buffers: [] as unknown[],
  };
  private readonly materials = new Map<string, number>();
  private readonly geometries = new Map<string, Geometry>();
  private readonly meshes = new Map<string, number>();

  private constructor(built: BuiltDesign) {
    this.built = built;
  }

  /** name: what the room's files are called. keepTokens: keep counters and trays that are part of the design. */
  static convert(text: string, name: string, keepTokens = false): ConvertedRoom {
    let built: BuiltDesign;
    try {
      built = JSON.parse(text);
    } catch {
      throw new Error("this isn't JSON, so it isn't an exported design");
    }
    if (built?.format !== "built 1" || built.up !== "z") {
      throw new Error(`this isn't a "built 1" export with Z up (format ${built?.format}, up ${built?.up})`);
    }
    return new RoomConverter(built).run(name, keepTokens);
  }

  private run(name: string, keepTokens: boolean): ConvertedRoom {
    const { MM } = RoomConverter;
    const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    const names = new Map<number, string>(), taken = new Set<string>(), leftOut: string[] = [];
    let triangles = 0;
    this.built.bodies.forEach((body, i) => {
      const own = body.id.split("#").pop()!;
      if (!keepTokens && RoomConverter.isToken(body.file)) {
        leftOut.push(own);
        return;
      }
      // Parts of an assembly within the design can share a name. The app needs to tell them apart.
      let part = own;
      for (let n = 2; taken.has(part); n++) part = `${own}_${n}`;
      taken.add(part);
      names.set(i, part);
      const m = body.matrix.map((v, k) => (k >= 12 && k < 15 ? v * MM : v)); // column major
      const file = body.file.replace(/\.part$/, "");
      (this.gltf.nodes[0].children as number[]).push(this.gltf.nodes.length);
      this.gltf.nodes.push({ name: part, matrix: m, mesh: this.mesh(body), extras: { part: file, title: body.path.at(-1), material: body.material } });
      const geometry = this.geometry(body.shape);
      triangles += geometry.indices.length / 3;
      for (let c = 0; c < 8; c++) {
        const p = [0, 1, 2].map((a) => ((c >> a) & 1 ? geometry.max[a] : geometry.min[a]));
        for (let a = 0; a < 3; a++) {
          const w = m[a] * p[0] + m[4 + a] * p[1] + m[8 + a] * p[2] + m[12 + a];
          bounds.min[a] = Math.min(bounds.min[a], w);
          bounds.max[a] = Math.max(bounds.max[a], w);
        }
      }
    });
    const round = (list: number[]) => list.map((v) => +v.toFixed(3));
    return {
      glb: this.pack(), parts: names.size, triangles, leftOut,
      info: {
        room: name, model: `${name}.glb`, units: "m", up: "z", squareSize: 2,
        bounds: { min: round(bounds.min), max: round(bounds.max) }, doors: this.doors(names),
      },
    };
  }

  private static isToken(file: string): boolean {
    return /^(counter_\w+|(\w+_)?tray)\.part$/.test(file);
  }

  /** Every joint that moves a part that was kept. */
  private doors(names: ReadonlyMap<number, string>): RoomInfo["doors"] {
    const { MM } = RoomConverter, { joints, plan: { linkage } } = this.built;
    const doors: RoomInfo["doors"] = [];
    for (const link of linkage.joints) {
      if (link.hinges.end - link.hinges.start !== 1) continue; // fixed, or a sliding counter
      const part = names.get(link.ends[1].body);
      const joint = joints[link.hinges.start];
      if (part === undefined || !joint) continue;
      const { follows } = linkage.hinges[link.hinges.start];
      doors.push({
        joint: joint.name,
        part,
        kind: joint.slides ? "slide" : "swing",
        origin: joint.axis[0].map((v) => +(v * MM).toFixed(4)),
        axis: joint.axis[1],
        limits: joint.limits && joint.limits.map((v) => (joint.slides ? v * MM : v)), // metres or degrees
        ...(follows && { follows: joints[follows[0]].name, ratio: follows[1] }),
      });
    }
    return doors;
  }

  private view(data: Float32Array | Uint32Array, target: number): number {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const pad = (4 - (bytes.length % 4)) % 4;
    this.gltf.bufferViews.push({ buffer: 0, byteOffset: this.byteLength, byteLength: bytes.length, target });
    this.chunks.push(bytes, new Uint8Array(pad));
    this.byteLength += bytes.length + pad;
    return this.gltf.bufferViews.length - 1;
  }

  private static bytes(base64: string): ArrayBuffer {
    const text = atob(base64);
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return bytes.buffer;
  }

  private static linear(hex: string): number[] {
    return [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return +(c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).toFixed(5);
    });
  }

  private material(color: string, stuff: string): number {
    const key = `${stuff} ${color}`;
    let id = this.materials.get(key);
    if (id === undefined) {
      const clear = RoomConverter.CLEAR.test(stuff), metal = RoomConverter.METAL.test(stuff);
      id = this.gltf.materials.length;
      this.gltf.materials.push({
        name: key,
        pbrMetallicRoughness: {
          baseColorFactor: [...RoomConverter.linear(color), clear ? 0.35 : 1],
          metallicFactor: metal ? 0.6 : 0,
          roughnessFactor: clear ? 0.1 : metal ? 0.45 : 0.8,
        },
        ...(clear && { alphaMode: "BLEND", doubleSided: true }),
      });
      this.materials.set(key, id);
    }
    return id;
  }

  private geometry(id: string): Geometry {
    let geometry = this.geometries.get(id);
    if (!geometry) {
      const shape = this.built.shapes[id];
      const positions = new Float32Array(RoomConverter.bytes(shape.positions)).map((v) => v * RoomConverter.MM);
      const normals = new Float32Array(RoomConverter.bytes(shape.normals));
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      positions.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3], v); max[i % 3] = Math.max(max[i % 3], v); });
      const count = positions.length / 3;
      this.gltf.accessors.push({ bufferView: this.view(positions, 34962), componentType: 5126, count, type: "VEC3", min, max });
      this.gltf.accessors.push({ bufferView: this.view(normals, 34962), componentType: 5126, count, type: "VEC3" });
      const last = this.gltf.accessors.length;
      geometry = { faces: shape.faces, indices: new Uint32Array(RoomConverter.bytes(shape.indices)), min, max, attributes: { POSITION: last - 2, NORMAL: last - 1 } };
      this.geometries.set(id, geometry);
    }
    return geometry;
  }

  private mesh(body: BuiltDesign["bodies"][number]): number {
    const key = `${body.shape} ${body.color} ${body.material}`;
    let id = this.meshes.get(key);
    if (id === undefined) {
      const geometry = this.geometry(body.shape);
      const byColor = new Map<string, number[]>(); // one primitive for each colour
      for (const face of geometry.faces) {
        const color = face.color ?? body.color;
        const list = byColor.get(color) ?? [];
        byColor.set(color, list);
        for (let i = face.first * 3; i < (face.first + face.count) * 3; i++) list.push(geometry.indices[i]);
      }
      const primitives = [...byColor].map(([color, list]) => {
        this.gltf.accessors.push({ bufferView: this.view(new Uint32Array(list), 34963), componentType: 5125, count: list.length, type: "SCALAR" });
        return { attributes: geometry.attributes, indices: this.gltf.accessors.length - 1, material: this.material(color, body.material) };
      });
      id = this.gltf.meshes.length;
      this.gltf.meshes.push({ name: body.file.replace(/\.part$/, ""), primitives });
      this.meshes.set(key, id);
    }
    return id;
  }

  private pack(): Uint8Array<ArrayBuffer> {
    this.gltf.buffers.push({ byteLength: this.byteLength });
    const text = new TextEncoder().encode(JSON.stringify(this.gltf));
    const jsonLength = Math.ceil(text.length / 4) * 4;
    const glb = new Uint8Array(12 + 8 + jsonLength + 8 + this.byteLength);
    const words = new DataView(glb.buffer);
    [0x46546c67, 2, glb.length, jsonLength, 0x4e4f534a].forEach((word, i) => words.setUint32(i * 4, word, true));
    glb.fill(0x20, 20, 20 + jsonLength);
    glb.set(text, 20);
    words.setUint32(20 + jsonLength, this.byteLength, true);
    words.setUint32(24 + jsonLength, 0x004e4942, true);
    let at = 28 + jsonLength;
    for (const chunk of this.chunks) {
      glb.set(chunk, at);
      at += chunk.length;
    }
    return glb;
  }

  /** The details as the text of a file, with short lists kept on one line. */
  static infoText(info: ConvertedRoom["info"]): string {
    return `${JSON.stringify(info, null, 2).replace(/\[\s+([^\[\]{}]*?)\s+\]/g, (_, list: string) => `[${list.replace(/\s+/g, " ")}]`)}\n`;
  }
}
