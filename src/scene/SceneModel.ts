import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3, type Object3D } from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomModel } from "../room/RoomModel.ts";
import { RoomSurfaces } from "../room/RoomSurfaces.ts";
import { SquareFinder } from "../squares/SquareFinder.ts";
import type { Marker, MarkerList } from "./Marker.ts";
import { SquareMap } from "../squares/SquareMap.ts";

/** A door in a room: the room's name, then the door's. A room by itself is met wherever the other door leads. */
type DoorName = [room: string, joint?: string];

/** What a scene's scene.json says: which rooms there are, where they sit, and which doors meet. */
export interface SceneInfo {
  scene: string;
  /**
   * placement: metres, Z up. null until it has been worked out; such rooms are not shown.
   * hide: parts to leave out, such as a stair that two rooms both have.
   */
  rooms: Record<string, { title: string; placement: [number, number, number] | null; hide?: string[] }>;
  /** gapSquares: squares of floor missing between the two doors. */
  joins: { from: DoorName; to: DoorName; gapSquares?: number }[];
  /** A file of suggestions for tokens, if there is one. Only the GM's window reads it. */
  markers?: string;
}

/** Gives the contents of a file in the scene's folder. */
export type ReadFile = (path: string) => Promise<ArrayBuffer>;

/** Several rooms shown together, with their squares joined into one map at the doors. */
export class SceneModel {
  /** Everything to draw, Y up. */
  readonly model = new Group();
  /** Things added to this use the scene's axes: metres, Z up. */
  readonly axes = new Group();
  readonly squares: SquareMap;
  /** The rooms and the floors between them, without anything added to the axes. */
  readonly solids: { model: Object3D; rooms: readonly string[] }[] = [];
  /** The rooms' names, as files and joins know them, and the titles people read. */
  readonly titles: ReadonlyMap<string, string>;
  readonly markersFile?: string;
  private readonly rooms: ReadonlyMap<string, RoomModel>;

  private constructor(info: SceneInfo, rooms: ReadonlyMap<string, RoomModel>) {
    this.rooms = rooms;
    this.markersFile = info.markers;
    this.axes.rotation.x = -Math.PI / 2;
    this.titles = new Map([...rooms.keys()].map((name) => [name, info.rooms[name].title]));
    this.model.add(this.axes);
    for (const [name, room] of rooms) {
      this.solids.push({ model: room.model, rooms: [name] });
      this.model.add(room.model);
      SceneModel.assign(room.squares, [name]);
    }
    const strips = info.joins
      .filter((join) => rooms.has(join.from[0]) && rooms.has(join.to[0]))
      .map((join) => this.join(join));
    this.squares = SquareMap.together([...[...rooms.values()].map((room) => room.squares), ...strips.filter((s) => s !== undefined)]);
  }

  /**
   * only: the rooms wanted. Leave it out for every room that has been placed.
   * onRoom: called before each room, and waited for, as finding its squares holds everything else up.
   */
  static async load(
    loader: GLTFLoader, read: ReadFile, only?: readonly string[], onRoom?: (title: string, done: number, all: number) => Promise<void>,
  ): Promise<SceneModel> {
    const json = async (path: string) => JSON.parse(new TextDecoder().decode(await read(path)));
    const info: SceneInfo = await json("scene.json");
    const rooms = new Map<string, RoomModel>();
    const wanted = Object.entries(info.rooms).filter(([name, { placement }]) => placement && (!only || only.includes(name)));
    for (const [name, { title, placement, hide }] of wanted) {
      await onRoom?.(title, rooms.size, wanted.length);
      const [about, glb] = await Promise.all([json(`rooms/${name}.json`), read(`rooms/${name}.glb`)]);
      rooms.set(name, await RoomModel.parse(loader, about, glb, new Vector3(...placement!), hide));
    }
    if (rooms.size === 0) throw new Error(`${info.scene}: none of its rooms has been placed`);
    return new SceneModel(info, rooms);
  }

  /** Finds the square that each marker stands on. Those in rooms that aren't loaded are left out. */
  placeMarkers(list: MarkerList): Marker[] {
    return Object.entries(list).flatMap(([name, markers]) => {
      const room = this.rooms.get(name);
      if (!room) return [];
      return markers.map(({ name: title, at }) => {
        const [x, y, z] = new Vector3(...at).add(room.placement).toArray();
        return { name: title, square: room.squares.nearest([x, y, z]) };
      });
    });
  }

  /** Opens the doors between two rooms and links the squares either side. Gives the squares of any floor added between them. */
  private join({ from, to, gapSquares = 0 }: SceneInfo["joins"][number]): SquareMap | undefined {
    const [here, there] = [this.rooms.get(from[0])!, this.rooms.get(to[0])!];
    const doors = [from[1] && here.doorway(from[1]), to[1] && there.doorway(to[1])];
    const exit = doors[0] || doors[1], entry = doors[1] || doors[0];
    if (!exit || !entry) throw new Error(`${from[0]} and ${to[0]} are joined without a door`);
    if (from[1]) here.openDoor(from[1]);
    if (to[1]) there.openDoor(to[1]);
    const size = here.squares.squareSize;
    if (gapSquares === 0) {
      const near = (map: SquareMap, door: Box3) => map.squares.filter((s) => door.distanceToPoint(s.centre) < 1.5 * size);
      new SquareFinder(new RoomSurfaces([here.surfaces, there.surfaces]), size, here.grid)
        .linkAcross(near(here.squares, exit), near(there.squares, entry));
      return undefined;
    }
    const strip = SceneModel.stripBetween(exit, entry, gapSquares * size, size, here.grid);
    const surfaces = new RoomSurfaces([here.surfaces, there.surfaces]);
    surfaces.addFloor(strip.min.x, strip.min.y, strip.max.x, strip.max.y, strip.max.z);
    const finder = new SquareFinder(surfaces, size, here.grid);
    const squares = finder.find(strip, []);
    finder.linkAcross(here.squares.squares, squares.squares);
    finder.linkAcross(squares.squares, there.squares.squares);
    this.drawStrip(strip, [from[0], to[0]]);
    SceneModel.assign(squares, [from[0], to[0]]);
    return squares;
  }

  /** The missing floor: from the edge of one room's grid, straight on to the other door, and wide enough for every square in the doorway. */
  private static stripBetween(exit: Box3, entry: Box3, length: number, size: number, origin: Vector3): Box3 {
    const a = exit.getCenter(new Vector3()), b = entry.getCenter(new Vector3());
    const [along, across] = Math.abs(b.x - a.x) > Math.abs(b.y - a.y) ? (["x", "y"] as const) : (["y", "x"] as const);
    const edge = origin[along] + Math.round((a[along] - origin[along]) / size) * size;
    const far = edge + Math.sign(b[along] - a[along]) * length;
    const onGrid = (v: number, round: (v: number) => number) => origin[across] + round((v - origin[across]) / size) * size;
    const strip = new Box3();
    strip.min[along] = Math.min(edge, far);
    strip.max[along] = Math.max(edge, far);
    strip.min[across] = onGrid(exit.min[across], Math.floor);
    strip.max[across] = onGrid(exit.max[across], Math.ceil);
    strip.max.z = Math.round(exit.min.z * 10) / 10; // doors hang a hair above the floor
    strip.min.z = strip.max.z - 0.5;
    return strip;
  }

  private static assign(map: SquareMap, rooms: readonly string[]): void {
    for (const square of [...map.squares, ...map.leftOut]) square.rooms = rooms;
  }

  private drawStrip(strip: Box3, rooms: readonly string[]): void {
    const size = strip.getSize(new Vector3());
    const floor = new Mesh(new BoxGeometry(size.x, size.y, size.z), new MeshStandardMaterial({ color: "#8d8778", roughness: 0.9 }));
    strip.getCenter(floor.position);
    this.axes.add(floor);
    this.solids.push({ model: floor, rooms });
  }
}
