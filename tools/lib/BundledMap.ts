import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { GlbConverter } from "../../src/import/GlbConverter.ts";
import { SceneModel } from "../../src/scene/SceneModel.ts";
import { MyMaps } from "./MyMaps.ts";

/** Pictures need a browser to read them, and don't matter to the squares. */
class PicturelessLoader extends GLTFLoader {
  override parseAsync(glb: ArrayBuffer, path: string) {
    return super.parseAsync(GlbConverter.withoutPictures(new Uint8Array(glb)).buffer, path);
  }
}

/** A map that comes with the app, and the squares that come with it so that nobody has to wait for them to be found. */
export class BundledMap {
  readonly title: string;
  private readonly folder: string;

  private constructor(title: string, folder: string) {
    this.title = title;
    this.folder = folder;
  }

  static all(): BundledMap[] {
    return MyMaps.bundled().map(({ title, folder }) => new BundledMap(title, resolve(MyMaps.SCENES, folder)));
  }

  /** Opens it as the app would. Those squares are found that aren't there or no longer fit. */
  open(): Promise<SceneModel> {
    const read = async (path: string) => new Uint8Array(readFileSync(resolve(this.folder, path))).buffer;
    return SceneModel.load(new PicturelessLoader(), read, undefined, undefined, async (path) => {
      const file = resolve(this.folder, path);
      return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
    });
  }

  /** Finds whatever squares are missing or out of date. Gives whether there were any. */
  async keepSquares(): Promise<boolean> {
    const scene = await this.open();
    if (scene.hasNewSquares) MyMaps.keepSquares(this.folder, scene.keepSquares());
    return scene.hasNewSquares;
  }
}
