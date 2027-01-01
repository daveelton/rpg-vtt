import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3, type Object3D } from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomModel } from "../room/RoomModel.ts";
import { RoomSurfaces } from "../room/RoomSurfaces.ts";
import { SquareFinder } from "../squares/SquareFinder.ts";
import { DoorModel } from "./DoorModel.ts";
import type { Marker, MarkerList } from "./Marker.ts";
import { SquareMap, type Place } from "../squares/SquareMap.ts";

/**
 * One side of where two rooms meet: a room's name, then a door's, or the middle of an
 * opening that has no door, in the room's own axes. A room by itself is met wherever
 * the other side leads.
 */
export type JoinEnd = [room: string, at?: string | Place];

/** How a join turned out. links: ways found across it. Where floor was added, the fewer of the two sides. */
export interface JoinResult {
  from: JoinEnd;
  to: JoinEnd;
  exit: Box3;
  entry: Box3;
  links: number;
}

/** What a scene's scene.json says: which rooms there are, where they sit, and which doors meet. */
export interface SceneInfo {
  scene: string;
  /**
   * placement: metres, Z up. null until it has been worked out; such rooms are not shown.
   * hide: parts to leave out, such as a stair that two rooms both have.
   */
  rooms: Record<string, { title: string; placement: [number, number, number] | null; hide?: string[] }>;
  /** gapSquares: squares of floor missing between the two sides. */
  joins: { from: JoinEnd; to: JoinEnd; gapSquares?: number }[];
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
  readonly joins: JoinResult[] = [];
  readonly doors: readonly DoorModel[];
  readonly rooms: ReadonlyMap<string, RoomModel>;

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
    for (const { surfaces } of rooms.values()) surfaces.forget();
    this.doors = this.findDoors(info);
    for (const { door, models } of this.doors) for (const model of models) {
      this.solids.push({ model, rooms: door.rooms });
      this.model.add(model);
    }
  }

  /** Every door of every room, with those made on both sides of one doorway taken as one. */
  private findDoors(info: SceneInfo): DoorModel[] {
    type Made = { name: string; room: RoomModel; joint: string };
    const all: Made[] = [...this.rooms].flatMap(([name, room]) => room.info.doors.filter(({ follows }) => !follows).map(({ joint }) => ({ name, room, joint })));
    const groups = new Map(all.map((one) => [one, { made: [one], rooms: new Set([one.name]) }]));
    for (const { from, to, exit, entry } of this.joins) {
      const { gapSquares = 0 } = info.joins.find((join) => join.from === from)!;
      const here = all.filter(({ name, joint }) => name === from[0] && (joint === from[1] || (gapSquares === 0 && this.isIn(name, joint, exit, entry))));
      const there = all.filter(({ name, joint }) => name === to[0] && (joint === to[1] || (gapSquares === 0 && this.isIn(name, joint, exit, entry))));
      for (const one of [...here, ...there]) groups.get(one)!.rooms.add(from[0]).add(to[0]);
      if (gapSquares > 0) continue; // with floor between them, they are two doors
      const [first, ...others] = [...here, ...there].map((one) => groups.get(one)!);
      for (const other of others) {
        if (other === first) continue;
        first.made.push(...other.made);
        for (const one of other.made) groups.set(one, first);
      }
    }
    return [...new Set(groups.values())].map(({ made, rooms }) => new DoorModel(made, [...rooms], this.squares.squares, this.squares.squareSize));
  }

  /** Whether a room's door is the one, or one of two, at a doorway where rooms meet. */
  private isIn(name: string, joint: string, exit: Box3, entry: Box3): boolean {
    const door = this.rooms.get(name)!.doorway(joint), middle = door.getCenter(new Vector3());
    return [exit, entry].some((way) => Math.abs(way.min.z - door.min.z) < 0.6 && way.clone().expandByVector(new Vector3(0.4, 0.4, 10)).containsPoint(middle));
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

  /** Links the squares either side. Gives the squares of any floor added between them. */
  private join({ from, to, gapSquares = 0 }: SceneInfo["joins"][number]): SquareMap | undefined {
    const [here, there] = [this.rooms.get(from[0])!, this.rooms.get(to[0])!];
    const ends = [SceneModel.opening(here, from[1]), SceneModel.opening(there, to[1])];
    const exit = ends[0] ?? ends[1], entry = ends[1] ?? ends[0];
    if (!exit || !entry) throw new Error(`the join between ${from[0]} and ${to[0]} names no door or opening`);
    const result: JoinResult = { from, to, exit, entry, links: 0 };
    this.joins.push(result);
    const size = here.squares.squareSize;
    if (gapSquares === 0) {
      const near = (map: SquareMap, door: Box3) => map.squares.filter((s) => door.distanceToPoint(s.centre) < 1.5 * size);
      result.links = new SquareFinder(new RoomSurfaces([here.surfaces, there.surfaces]), size, here.grid)
        .linkAcross(near(here.squares, exit), near(there.squares, entry));
      return undefined;
    }
    const strip = SceneModel.stripBetween(exit, entry, gapSquares * size, size, here.grid);
    const surfaces = new RoomSurfaces([here.surfaces, there.surfaces]);
    surfaces.addFloor(strip.min.x, strip.min.y, strip.max.x, strip.max.y, strip.max.z);
    const finder = new SquareFinder(surfaces, size, here.grid);
    const squares = finder.find(strip, []);
    result.links = Math.min(finder.linkAcross(here.squares.squares, squares.squares), finder.linkAcross(squares.squares, there.squares.squares));
    this.drawStrip(strip, [from[0], to[0]]);
    SceneModel.assign(squares, [from[0], to[0]]);
    return squares;
  }

  /** The space a door fills, or the point given for an opening without one. In the scene's axes. */
  static opening(room: RoomModel, at?: string | Place): Box3 | undefined {
    if (at === undefined) return undefined;
    if (typeof at === "string") return room.doorway(at);
    const point = new Vector3(...at).add(room.placement);
    return new Box3(point, point.clone()).expandByVector(new Vector3(0.9, 0.9, 0)); // about a square wide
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
