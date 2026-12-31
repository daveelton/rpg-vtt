#!/usr/bin/env node
// Adds a map to the app: converts its rooms, works out where each one sits, checks them, and
// puts the result in my-maps/. Adding a map again brings it up to date.
//
// Usage: node tools/add-map.ts <folder>            exported rooms, with a scene.json if there are several
//        node tools/add-map.ts <room.json>         one room exported from 3D Builds
//        ... --name <folder-name>                  what to call it in my-maps/
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { MapFolder } from "./lib/MapFolder.ts";
import { MapReport } from "../src/check/MapReport.ts";
import { MyMaps } from "./lib/MyMaps.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { name: { type: "string" } } });
if (positionals.length === 0) {
  console.error("Usage: node tools/add-map.ts <folder of a map> | <exported room.json> [--name <folder-name>]");
  process.exit(2);
}
try {
  const map = MapFolder.read(positionals);
  const report = await MapReport.of(map);
  console.log(report.toString());
  if (!report.scene) throw new Error("the rooms can't be put together until that is put right.");

  const name = MyMaps.nameFor(values.name ?? map.info.scene);
  const folder = join(MyMaps.FOLDER, name);
  const old = join(folder, "scene.json");
  if (!values.name && existsSync(old) && JSON.parse(readFileSync(old, "utf8")).scene !== map.info.scene) {
    throw new Error(`there is another map in my-maps/${name}. Give this one a different --name.`);
  }
  MyMaps.keep(name, map.converted());
  const lost = Object.values(map.info.rooms).filter(({ placement }) => !placement).map(({ title }) => title);
  console.log(`Added "${map.info.scene}" in my-maps/${name}${lost.length > 0 ? `, without ${lost.join(" and ")}` : ""}. Refresh the GM's window and choose it from the list of maps.`);
} catch (error) {
  console.error(`Not added: ${(error as Error).message}`);
  process.exitCode = 2;
}
