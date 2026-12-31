#!/usr/bin/env node
// Converts a room exported from 3D Builds ("built 1" JSON) into the two files the app
// reads: <out>.glb and <out>.json. To add a whole map, use add-map.ts instead.
//
// Usage: node tools/cad-to-glb.ts <built.json[.gz]> <out-without-extension> [--keep-tokens]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { gunzipSync } from "node:zlib";
import { RoomConverter } from "../src/import/RoomConverter.ts";

const args = process.argv.slice(2);
const [input, out] = args.filter((arg) => !arg.startsWith("--"));
if (!input || !out) {
  console.error("Usage: cad-to-glb.ts <built.json[.gz]> <out-without-extension> [--keep-tokens]");
  process.exit(1);
}
const raw = readFileSync(input);
const room = RoomConverter.convert((input.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8"), basename(out), args.includes("--keep-tokens"));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(`${out}.glb`, room.glb);
writeFileSync(`${out}.json`, RoomConverter.infoText(room.info));
console.log(`${basename(out)}: ${room.parts} parts, ${room.triangles} triangles, ${room.info.doors.length} moving doors, ${(room.glb.length / 1024).toFixed(0)} KB`);
