import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, extname, resolve, sep } from "node:path";
import { unzipSync } from "three/addons/libs/fflate.module.js";
import type { Connect, Plugin } from "vite";
import type { FileSet } from "../../src/import/MapFiles.ts";
import type { MapChoice } from "../../src/scene/MapList.ts";
import { MapFolder } from "./MapFolder.ts";

/**
 * People's own maps: the folder my-maps/, which git ignores, so updating the app never
 * touches them. The server offers every map in it along with those in scenes/maps.json, and
 * lets the GM's window add and remove them.
 */
export class MyMaps {
  static readonly FOLDER = resolve(import.meta.dirname, "../../my-maps");
  /** What a map may be made of. Nothing else is ever written. */
  private static readonly PART = /^(scene\.json|markers\.json|rooms\/[^/\\]+\.(glb|json)|squares\/(rooms|joins)\/[^/\\]+\.json)$/;
  /** A file of squares kept for a map, which may be one that comes with the app. */
  private static readonly SQUARES = /^\/((?:my-maps\/)?[^/]+)\/(squares\/(?:rooms|joins)\/[^/\\]+\.json)$/;
  private static readonly SCENES = resolve(import.meta.dirname, "../../scenes");
  private static readonly BUNDLED = resolve(MyMaps.SCENES, "maps.json");

  static list(folder = MyMaps.FOLDER): MapChoice[] {
    if (!existsSync(folder)) return [];
    return readdirSync(folder).filter((name) => !name.startsWith(".") && existsSync(resolve(folder, name, "scene.json"))).map((name) => {
      let title = name;
      try {
        title = JSON.parse(readFileSync(resolve(folder, name, "scene.json"), "utf8")).scene ?? name;
      } catch {
        // Listed all the same, so that opening it says what is wrong.
      }
      return { title, folder: `my-maps/${name}`, version: Math.round(statSync(resolve(folder, name, "scene.json")).mtimeMs) };
    });
  }

  /** Adds a map, or puts it in place of the one with that name, which goes with those removed. */
  static keep(name: string, files: FileSet, folder = MyMaps.FOLDER): void {
    MyMaps.check(name);
    const odd = [...files.keys()].find((path) => !MyMaps.PART.test(path) || path.includes(".."));
    if (odd || !files.has("scene.json")) throw new Error(odd ? `"${odd}" isn't part of a map` : "there is no scene.json");
    // Written to one side first, so that a map is never left half done.
    const beside = resolve(folder, `.new-${name}`);
    rmSync(beside, { recursive: true, force: true });
    MapFolder.write(beside, files);
    if (existsSync(resolve(folder, name))) MyMaps.remove(name, folder);
    renameSync(beside, resolve(folder, name));
  }

  /** Keeps the squares found in a map, in place of any kept before. */
  static keepSquares(folder: string, files: FileSet): void {
    const odd = [...files.keys()].find((path) => !path.startsWith("squares/") || !MyMaps.PART.test(path) || path.includes(".."));
    if (odd) throw new Error(`"${odd}" isn't a file of squares`);
    for (const [path, data] of files) {
      // Written to one side first, so that nobody reads half of one.
      const to = resolve(folder, path), beside = `${to}.new`;
      mkdirSync(dirname(to), { recursive: true });
      writeFileSync(beside, data);
      renameSync(beside, to);
    }
  }

  /** The folder of a map that there is, by what maps.json calls it. */
  private static folderOf(name: string): string | undefined {
    if (MyMaps.list().some(({ folder }) => folder === name)) return resolve(MyMaps.FOLDER, name.slice("my-maps/".length));
    return MyMaps.bundled().some(({ folder }) => folder === name) ? resolve(MyMaps.SCENES, name) : undefined;
  }

  /** Every map there is. One of the user's own takes the place of one that comes with the app and has the same name. */
  static offered(folder = MyMaps.FOLDER): MapChoice[] {
    const own = MyMaps.list(folder), names = new Set(own.map((map) => map.folder.slice("my-maps/".length)));
    return [...MyMaps.bundled().filter((map) => !names.has(map.folder)), ...own];
  }

  private static bundled(): MapChoice[] {
    return JSON.parse(readFileSync(MyMaps.BUNDLED, "utf8"));
  }

  /** Moves a map to my-maps/.removed, which keeps the last one of each name. */
  static remove(name: string, folder = MyMaps.FOLDER): void {
    MyMaps.check(name);
    if (!existsSync(resolve(folder, name))) throw new Error(`there is no map in my-maps/${name}`);
    const to = resolve(folder, ".removed", name);
    mkdirSync(resolve(folder, ".removed"), { recursive: true });
    rmSync(to, { recursive: true, force: true });
    renameSync(resolve(folder, name), to);
  }

  private static check(name: string): void {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error(`"${name}" isn't a name for a map's folder`);
  }

  /** For Vite's server. Read afresh each time, so a map just added needs only a refresh. */
  static plugin(): Plugin {
    const use = ({ middlewares }: { middlewares: Connect.Server }) => {
      middlewares.use((request, response, next) => {
        if (!MyMaps.serve(request, response)) next();
      });
    };
    return { name: "my-maps", configureServer: use, configurePreviewServer: use };
  }

  private static serve(request: IncomingMessage, response: ServerResponse): boolean {
    const { pathname } = new URL(request.url ?? "", "http://localhost");
    const [, map, squares] = MyMaps.SQUARES.exec(decodeURIComponent(pathname)) ?? [];
    if (map && request.method === "GET") {
      const folder = MyMaps.folderOf(map), path = folder && resolve(folder, squares);
      response.setHeader("Cache-Control", "no-cache");
      if (path && !squares.includes("..") && existsSync(path)) {
        response.setHeader("Content-Type", "application/json");
        createReadStream(path).pipe(response);
      } else {
        response.statusCode = 204; // not a fault: they are found when the map is opened
        response.end();
      }
      return true;
    }
    if (request.method === "PUT" && pathname.endsWith("/squares/")) {
      void MyMaps.change(request, response, pathname.slice(1, -"/squares/".length), true);
      return true;
    }
    if (request.method === "PUT" || request.method === "DELETE") {
      if (!pathname.startsWith("/my-maps/")) return false;
      void MyMaps.change(request, response, pathname.slice("/my-maps/".length));
      return true;
    }
    if (pathname === "/maps.json") {
      response.setHeader("Content-Type", "application/json");
      response.setHeader("Cache-Control", "no-store");
      response.end(JSON.stringify(MyMaps.offered()));
      return true;
    }
    if (!pathname.startsWith("/my-maps/")) return false;
    const path = resolve(MyMaps.FOLDER, decodeURIComponent(pathname.slice("/my-maps/".length)));
    if (!path.startsWith(MyMaps.FOLDER + sep) || !existsSync(path) || !statSync(path).isFile()) {
      response.statusCode = 404;
      response.end();
      return true;
    }
    response.setHeader("Content-Type", extname(path) === ".json" ? "application/json" : "application/octet-stream");
    response.setHeader("Cache-Control", "no-cache");
    createReadStream(path).pipe(response);
    return true;
  }

  /** Adds or removes a map, or keeps its squares. Only the app's own page may ask, and only on this computer. */
  private static async change(request: IncomingMessage, response: ServerResponse, name: string, isSquares = false): Promise<void> {
    const { host = "", origin } = request.headers;
    const isHere = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) && origin !== undefined && new URL(origin).host === host;
    try {
      if (!isHere) throw new Error("maps can only be changed from the GM's window on this computer");
      if (request.method === "PUT") {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk);
        const files = new Map(Object.entries(unzipSync(Buffer.concat(chunks))));
        if (isSquares) {
          const folder = MyMaps.folderOf(name);
          if (!folder) throw new Error(`there is no map in ${name}`);
          MyMaps.keepSquares(folder, files);
        } else MyMaps.keep(name, files);
      } else MyMaps.remove(name);
      response.statusCode = 204;
      response.end();
    } catch (error) {
      response.statusCode = isHere ? 400 : 403;
      response.end((error as Error).message);
    }
  }
}
