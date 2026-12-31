import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomConverter } from "../../src/import/RoomConverter.ts";
import { RoomPlacer } from "../../src/import/RoomPlacer.ts";
import { RoomModel, type RoomInfo } from "../../src/room/RoomModel.ts";
import type { MarkerList } from "../../src/scene/Marker.ts";
import { SceneModel, type SceneInfo } from "../../src/scene/SceneModel.ts";

/**
 * A map on disk, on its way into the app or already there: a scene.json, markers.json if
 * it has map tokens, and each room as an export from 3D Builds or as the app's own files.
 * It may also be only some exported rooms, with nothing said about how they meet.
 */
export class MapFolder {
  readonly info: SceneInfo;
  readonly markers?: MarkerList;
  readonly files = new Map<string, { glb: Uint8Array<ArrayBuffer>; info: RoomInfo; leftOut: string[] }>();
  /** Rooms the scene has but whose files aren't there. */
  readonly missing: string[] = [];

  /** paths: one folder, or some exported rooms. */
  constructor(paths: readonly string[]) {
    const [folder] = paths;
    if (paths.length === 1 && existsSync(folder) && statSync(folder).isDirectory()) {
      const scene = join(folder, "scene.json");
      const exported = readdirSync(folder).filter((file) => /\.json(\.gz)?$/.test(file) && !/^(scene|markers)\.json$/.test(file));
      this.info = existsSync(scene) ? MapFolder.json(scene) : MapFolder.sceneOf(exported.map((file) => MapFolder.nameOf(file)), MapFolder.title(basename(resolve(folder))));
      for (const name of Object.keys(this.info.rooms)) this.find(folder, name);
      const markers = join(folder, this.info.markers ?? "markers.json");
      if (existsSync(markers)) this.markers = MapFolder.json(markers);
    } else {
      this.info = MapFolder.sceneOf(paths.map((path) => MapFolder.nameOf(path)));
      for (const path of paths) this.convert(path);
    }
    this.info.joins ??= [];
  }

  private static nameOf(path: string): string {
    return basename(path).replace(/\.json(\.gz)?$/, "");
  }

  private static title(name: string): string {
    return name.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());
  }

  private static sceneOf(names: readonly string[], title = MapFolder.title(names[0])): SceneInfo {
    return { scene: names.length === 1 ? MapFolder.title(names[0]) : title, rooms: Object.fromEntries(names.map((name) => [name, { title: MapFolder.title(name), placement: null }])), joins: [] };
  }

  private static text(path: string): string {
    const raw = readFileSync(path);
    return (path.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8");
  }

  private static json(path: string) {
    try {
      return JSON.parse(MapFolder.text(path));
    } catch (error) {
      throw new Error(`${path} can't be read as JSON: ${(error as Error).message}`);
    }
  }

  private convert(path: string): void {
    const name = MapFolder.nameOf(path);
    try {
      this.files.set(name, RoomConverter.convert(MapFolder.text(path), name));
    } catch (error) {
      throw new Error(`${path}: ${(error as Error).message}`);
    }
  }

  private find(folder: string, name: string): void {
    const exported = [`${name}.json`, `${name}.json.gz`, `built/${name}.json.gz`, `built/${name}.json`].map((file) => join(folder, file)).find((path) => existsSync(path));
    const [glb, details] = [join(folder, "rooms", `${name}.glb`), join(folder, "rooms", `${name}.json`)];
    if (exported) this.convert(exported);
    else if (existsSync(glb) && existsSync(details)) this.files.set(name, { glb: new Uint8Array(readFileSync(glb)), info: MapFolder.json(details), leftOut: [] });
    else this.missing.push(name);
  }

  /** Each room by itself, with its own origin at 0. */
  async rooms(): Promise<Map<string, RoomModel>> {
    const rooms = new Map<string, RoomModel>();
    for (const [name, { glb, info }] of this.files) {
      rooms.set(name, await RoomModel.parse(new GLTFLoader(), info, glb.slice().buffer, new Vector3(), this.info.rooms[name].hide));
    }
    return rooms;
  }

  /** Works out where each room sits that has no place yet. Gives those that can't be told. */
  place(rooms: ReadonlyMap<string, RoomModel>): string[] {
    const placer = new RoomPlacer(this.info, rooms);
    for (const [name, where] of placer.placed) if (this.info.rooms[name]) this.info.rooms[name].placement = where.toArray();
    return placer.unplaced;
  }

  /** The whole map as the app would load it. */
  scene(): Promise<SceneModel> {
    const text = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).buffer as ArrayBuffer;
    return SceneModel.load(new GLTFLoader(), async (path) => {
      if (path === "scene.json") return text(this.info);
      const [, name, kind] = /^rooms\/(.*)\.(glb|json)$/.exec(path)!;
      const file = this.files.get(name)!;
      return kind === "glb" ? file.glb.slice().buffer : text(file.info);
    });
  }

  /** Writes the map as the app reads it. */
  save(folder: string): void {
    const write = (path: string, data: string | Uint8Array) => writeFileSync(join(folder, path), data);
    const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
    mkdirSync(join(folder, "rooms"), { recursive: true });
    for (const [name, { glb, info }] of this.files) {
      write(`rooms/${name}.glb`, glb);
      write(`rooms/${name}.json`, RoomConverter.infoText(info));
    }
    if (this.markers) write("markers.json", json(this.markers));
    write("scene.json", json({ ...this.info, markers: this.markers ? "markers.json" : undefined }));
  }
}
