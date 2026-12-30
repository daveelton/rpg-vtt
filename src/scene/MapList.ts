import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Marker } from "./Marker.ts";
import { SceneModel } from "./SceneModel.ts";

/** One line of maps.json: a scene's folder, and which of its rooms to use if not all. */
export interface MapChoice { title: string; folder: string; rooms?: string[] }

/** The maps there are, and how to open one from the web server. */
export class MapList {
  static async fetch(): Promise<MapChoice[]> {
    return (await fetch("/maps.json")).json();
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
