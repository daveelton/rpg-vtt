import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, resolve, sep } from "node:path";
import type { Connect, Plugin } from "vite";
import type { MapChoice } from "../../src/scene/MapList.ts";

/**
 * People's own maps: the folder my-maps/, which git ignores, so updating the app never
 * touches them. The server offers every map in it along with those in scenes/maps.json.
 */
export class MyMaps {
  static readonly FOLDER = resolve(import.meta.dirname, "../../my-maps");
  private static readonly BUNDLED = resolve(import.meta.dirname, "../../scenes/maps.json");

  /** A folder name made from a map's title. */
  static nameFor(title: string): string {
    const name = title.normalize("NFD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!name) throw new Error(`"${title}" can't be made into a folder name. Give it a --name.`);
    return name;
  }

  static list(folder = MyMaps.FOLDER): MapChoice[] {
    if (!existsSync(folder)) return [];
    return readdirSync(folder).filter((name) => existsSync(resolve(folder, name, "scene.json"))).map((name) => {
      let title = name;
      try {
        title = JSON.parse(readFileSync(resolve(folder, name, "scene.json"), "utf8")).scene ?? name;
      } catch {
        // Listed all the same, so that opening it says what is wrong.
      }
      return { title, folder: `my-maps/${name}` };
    });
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

  private static serve({ url = "" }: IncomingMessage, response: ServerResponse): boolean {
    const { pathname } = new URL(url, "http://localhost");
    if (pathname === "/maps.json") {
      response.setHeader("Content-Type", "application/json");
      response.setHeader("Cache-Control", "no-store");
      response.end(JSON.stringify([...JSON.parse(readFileSync(MyMaps.BUNDLED, "utf8")), ...MyMaps.list()]));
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
}
