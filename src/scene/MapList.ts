import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Marker } from "./Marker.ts";
import { SceneModel } from "./SceneModel.ts";

/** One line of maps.json: a scene's folder, and which of its rooms to use if not all. version: changes when one of the user's own is replaced. */
export interface MapChoice { title: string; folder: string; rooms?: string[]; version?: number }

/** The maps there are, and how to open one from the web server. */
export class MapList {
  static async fetch(): Promise<MapChoice[]> {
    return (await fetch("/maps.json")).json();
  }

  /** Whether a map is the user's own, so that it can be removed. */
  static isOwn({ folder }: MapChoice): boolean {
    return folder.startsWith("my-maps/");
  }

  /** Adds a map to the user's own, in place of any of the same name. files: a zip of them. */
  static add(name: string, files: Uint8Array<ArrayBuffer>): Promise<void> {
    return MapList.change(`my-maps/${name}`, { method: "PUT", body: files });
  }

  static remove({ folder }: MapChoice): Promise<void> {
    return MapList.change(folder, { method: "DELETE" });
  }

  /** Keeps the squares found in a map, for the next time it is opened and for the players' window. */
  static keepSquares({ folder }: MapChoice, files: Uint8Array<ArrayBuffer>): Promise<void> {
    return MapList.change(`${folder}/squares/`, { method: "PUT", body: files });
  }

  private static async change(folder: string, how: RequestInit): Promise<void> {
    const answer = await fetch(`/${folder}`, how);
    if (!answer.ok) throw new Error(await answer.text() || "the server turned it down");
  }

  /** onRoom: told which room is being loaded, in time for the page to show it. */
  static open({ folder, rooms }: MapChoice, onRoom?: (title: string, done: number, all: number) => void): Promise<SceneModel> {
    return SceneModel.load(new GLTFLoader(), async (path) => {
      const answer = await fetch(`/${folder}/${path}`);
      if (!answer.ok) throw new Error(`couldn't read ${folder}/${path}`);
      return answer.arrayBuffer();
    }, rooms, async (title, done, all) => {
      onRoom?.(title, done, all);
      await new Promise((painted) => setTimeout(painted, 30));
    }, async (path) => {
      try {
        const answer = await fetch(`/${folder}/${path}`);
        return answer.status === 200 ? await answer.json() : undefined;
      } catch {
        return undefined; // they can always be found again
      }
    });
  }

  /** The map's suggestions for tokens. For the GM's window only: the players' must not ask. */
  static async markers({ folder }: MapChoice, place: SceneModel): Promise<Marker[]> {
    if (!place.markersFile) return [];
    const answer = await fetch(`/${folder}/${place.markersFile}`);
    if (!answer.ok) throw new Error(`couldn't read ${folder}/${place.markersFile}`);
    return place.placeMarkers(await answer.json());
  }

  /** Tells maps apart, for as long as they keep their folder and rooms. */
  static key({ folder, rooms }: MapChoice): string {
    return rooms ? `${folder}/${rooms.join("+")}` : folder;
  }
}
