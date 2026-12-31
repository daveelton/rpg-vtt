import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { MapFiles, type FileSet } from "../../src/import/MapFiles.ts";

/** Maps on disk: as a folder, as one zip file, or as only some rooms. */
export class MapFolder {
  static read(paths: readonly string[]): MapFiles {
    const [first] = paths;
    for (const path of paths) if (!existsSync(path)) throw new Error(`there is nothing at ${path}`);
    if (paths.length === 1 && !statSync(first).isDirectory()) return MapFiles.fromFile(first, readFileSync(first));
    if (paths.length > 1) return new MapFiles(new Map(paths.map((path) => [basename(path), readFileSync(path)])), "Unnamed map");
    const files = readdirSync(first, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && /\.(glb|json|gz|gltf|obj|fbx|stl|blend)$/i.test(entry.name))
      .map((entry) => join(entry.parentPath, entry.name));
    return new MapFiles(new Map(files.map((path) => [relative(first, path), readFileSync(path)])), MapFiles.title(basename(resolve(first))));
  }

  static write(folder: string, files: FileSet): void {
    for (const [path, data] of files) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), data);
    }
  }
}
