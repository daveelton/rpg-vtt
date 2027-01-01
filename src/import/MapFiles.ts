import { Vector3 } from "three";
import { gunzipSync, strFromU8, strToU8, unzipSync, zipSync } from "three/addons/libs/fflate.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomModel, type RoomInfo } from "../room/RoomModel.ts";
import type { MarkerList } from "../scene/Marker.ts";
import { SceneModel, type SceneInfo } from "../scene/SceneModel.ts";
import { KeptSquares, type KeptRoom } from "../squares/KeptSquares.ts";
import { GlbConverter } from "./GlbConverter.ts";
import { RoomConverter } from "./RoomConverter.ts";
import { RoomPlacer } from "./RoomPlacer.ts";

/** The files of a map, by name. A folder's files have the folder in front, as in "rooms/hall.glb". */
export type FileSet = ReadonlyMap<string, Uint8Array>;

/**
 * A map on its way into the app: the files its maker handed over, read and converted. There
 * is a scene.json if the map has several rooms, a markers.json if it has map tokens, and a
 * file for each room: a GLB, or an export from 3D Builds. Only the rooms are a must.
 */
export class MapFiles {
  readonly info: SceneInfo;
  readonly markers?: MarkerList;
  readonly rooms = new Map<string, { glb: Uint8Array<ArrayBuffer>; info: RoomInfo; leftOut: string[] }>();
  /** The squares found in each room by itself. They will do for the whole map where a room is at its own origin. */
  private readonly found = new Map<string, KeptRoom>();
  /** Rooms the scene has but whose files aren't there. */
  readonly missing: string[] = [];

  private static readonly GIGABYTE = 2 ** 30;
  /** Kinds of 3D file that people are likely to try. */
  private static readonly OTHER_MODELS = /\.(gltf|obj|fbx|stl|blend|dae|3mf|usdz?|step|skp|ply)$/i;

  /** title: what to call the map if it doesn't say. */
  constructor(files: FileSet, title: string) {
    const own = MapFiles.tidied(files);
    const scene = own.get("scene.json");
    this.info = scene ? MapFiles.json("scene.json", scene) : { scene: "", rooms: {}, joins: [] };
    this.info.rooms ??= {};
    this.info.joins ??= [];
    this.readRooms(own);
    const names = Object.keys(this.info.rooms);
    if (this.rooms.size === 0) {
      const other = [...own.keys()].find((path) => MapFiles.OTHER_MODELS.test(path));
      throw new Error(other ? `"${other}" isn't a kind of file the app can read. Save the room as a single .glb file` : "there are no rooms in it: no .glb files, and no exports from 3D Builds");
    }
    for (const [name, room] of Object.entries(this.info.rooms)) {
      room.title ??= MapFiles.title(name);
      room.placement ??= null;
    }
    this.info.scene ||= names.length === 1 ? this.info.rooms[names[0]].title : title;
    const markers = own.get(this.info.markers ?? "markers.json");
    if (markers) this.markers = MapFiles.json("markers.json", markers);
  }

  /** A map as one file: a zip of the files above, or a single room. */
  static fromFile(name: string, data: Uint8Array): MapFiles {
    const bare = name.replace(/^.*[/\\]/, "");
    if (data[0] !== 0x50 || data[1] !== 0x4b) return new MapFiles(new Map([[bare, data]]), MapFiles.title(bare));
    let size = 0;
    const files = unzipSync(data, { filter: ({ originalSize }) => (size += originalSize) < MapFiles.GIGABYTE });
    if (size >= MapFiles.GIGABYTE) throw new Error("it is over a gigabyte when unpacked");
    return new MapFiles(new Map(Object.entries(files)), MapFiles.title(bare));
  }

  /** The words of a file's name, without its ending. */
  static title(file: string): string {
    return file.replace(/\.(zip|glb|json|json\.gz)$/i, "").replace(/[-_]+/g, " ").trim().replace(/^./, (c) => c.toUpperCase());
  }

  /** What to call the folder that this map is kept in. */
  get folderName(): string {
    return this.info.scene.normalize("NFD").replace(/[\u0300-\u036f']/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "map";
  }

  /** Without what computers add by themselves, and without a folder that everything is in. */
  private static tidied(files: FileSet): Map<string, Uint8Array> {
    const wanted = [...files].map(([path, data]) => [path.replaceAll("\\", "/"), data] as const)
      .filter(([path]) => !path.endsWith("/") && !/(^|\/)(__MACOSX\/|\.|Thumbs\.db$|desktop\.ini$)/i.test(path));
    let outer = wanted[0]?.[0].match(/^.*\//)?.[0] ?? "";
    while (outer && !wanted.every(([path]) => path.startsWith(outer))) outer = outer.replace(/[^/]*\/$/, "");
    // A map with nothing but its rooms folder.
    if (/(^|\/)(rooms|built)\/$/.test(outer)) outer = outer.replace(/[^/]*\/$/, "");
    return new Map(wanted.map(([path, data]) => [path.slice(outer.length), data]));
  }

  private static json(path: string, data: Uint8Array) {
    try {
      return JSON.parse(strFromU8(data).replace(/^\uFEFF/, ""));
    } catch (error) {
      throw new Error(`${path} can't be read as JSON: ${(error as Error).message}`);
    }
  }

  private readRooms(files: Map<string, Uint8Array>): void {
    const isAsked = Object.keys(this.info.rooms).length > 0;
    const found = new Map<string, string[]>();
    for (const path of files.keys()) {
      const [, name] = /^(?:(?:rooms|built)\/)?([^/]+?)\.(?:glb|json|json\.gz)$/i.exec(path) ?? [];
      if (name && !/^(scene|markers)$/i.test(name) && path !== this.info.markers) found.set(name, [...(found.get(name) ?? []), path]);
    }
    for (const name of isAsked ? Object.keys(this.info.rooms) : found.keys()) {
      const paths = found.get(name) ?? [];
      const room = this.readRoom(name, paths, files, isAsked);
      if (room) {
        this.rooms.set(name, room);
        this.info.rooms[name] ??= { title: MapFiles.title(name), placement: null };
      } else if (isAsked) this.missing.push(name);
    }
  }

  private readRoom(name: string, paths: readonly string[], files: FileSet, isAsked: boolean) {
    const glb = paths.find((path) => /\.glb$/i.test(path));
    try {
      for (const path of paths.filter((p) => p !== glb)) {
        const data = files.get(path)!;
        const text = strFromU8(path.endsWith(".gz") ? gunzipSync(data) : data);
        if (/^\s*\{\s*"format"\s*:\s*"built/.test(text)) return RoomConverter.convert(text, name);
        const details = MapFiles.json(path, strToU8(text));
        // The app's own files, already converted.
        if (glb && Array.isArray(details.doors) && details.bounds) return { glb: new Uint8Array(files.get(glb)!), info: details as RoomInfo, leftOut: [] };
        if (!glb && isAsked) RoomConverter.convert(text, name); // to say what is wrong with it
      }
      return glb ? GlbConverter.convert(files.get(glb)!, name) : undefined;
    } catch (error) {
      throw new Error(`${paths.join(" or ")}: ${(error as Error).message}`);
    }
  }

  /** Each room by itself, with its own origin at 0. */
  async models(onRoom?: (title: string) => Promise<void>): Promise<Map<string, RoomModel>> {
    const models = new Map<string, RoomModel>();
    for (const [name, { glb, info }] of this.rooms) {
      await onRoom?.(this.info.rooms[name].title);
      const room = await RoomModel.parse(new GLTFLoader(), info, MapFiles.loadable(glb), new Vector3(), this.info.rooms[name].hide);
      models.set(name, room);
      this.found.set(KeptSquares.roomPath(name), room.keep());
    }
    return models;
  }

  /** Works out where each room sits that has no place yet. Gives those that can't be told. */
  place(models: ReadonlyMap<string, RoomModel>): string[] {
    const placer = new RoomPlacer(this.info, models);
    for (const [name, where] of placer.placed) if (this.info.rooms[name]) this.info.rooms[name].placement = where.toArray();
    return placer.unplaced;
  }

  /** The whole map as the app would load it. */
  scene(): Promise<SceneModel> {
    return SceneModel.load(new GLTFLoader(), async (path) => {
      if (path === "scene.json") return strToU8(JSON.stringify(this.info)).buffer as ArrayBuffer;
      const [, name, kind] = /^rooms\/(.*)\.(glb|json)$/.exec(path)!;
      const room = this.rooms.get(name)!;
      return kind === "glb" ? MapFiles.loadable(room.glb) : strToU8(JSON.stringify(room.info)).buffer as ArrayBuffer;
    }, undefined, undefined, async (path) => this.found.get(path));
  }

  /** Pictures need a browser to read them, and don't matter to the squares. */
  private static loadable(glb: Uint8Array<ArrayBuffer>): ArrayBuffer {
    return (typeof document === "undefined" ? GlbConverter.withoutPictures(glb) : glb.slice()).buffer;
  }

  /** The files that the app reads the map from. */
  converted(): FileSet {
    const json = (value: unknown) => strToU8(`${JSON.stringify(value, null, 2)}\n`);
    const files = new Map<string, Uint8Array>();
    for (const [name, { glb, info }] of this.rooms) {
      files.set(`rooms/${name}.glb`, glb);
      files.set(`rooms/${name}.json`, strToU8(RoomConverter.infoText(info)));
    }
    if (this.markers) files.set("markers.json", json(this.markers));
    files.set("scene.json", json({ ...this.info, markers: this.markers ? "markers.json" : undefined }));
    return files;
  }

  static zip(files: FileSet): Uint8Array<ArrayBuffer> {
    return new Uint8Array(zipSync(Object.fromEntries(files), { level: 6 }));
  }
}
