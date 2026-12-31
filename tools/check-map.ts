#!/usr/bin/env node
// Checks a map, or a room on its own, and says what would get in the way of play.
//
// Usage: node tools/check-map.ts <folder>            a map: scene.json and its rooms
//        node tools/check-map.ts <room.json> ...     rooms exported from 3D Builds
import { MapFolder } from "./lib/MapFolder.ts";
import { MapReport } from "../src/check/MapReport.ts";

const paths = process.argv.slice(2);
if (paths.length === 0) {
  console.error("Usage: node tools/check-map.ts <folder of a map> | <exported room.json> ...");
  process.exit(2);
}
try {
  const report = await MapReport.of(MapFolder.read(paths));
  console.log(report.toString());
  process.exitCode = report.toFix > 0 ? 1 : 0;
} catch (error) {
  console.error(`Couldn't check it: ${(error as Error).message}`);
  process.exitCode = 2;
}
