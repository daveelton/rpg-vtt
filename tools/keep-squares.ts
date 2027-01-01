#!/usr/bin/env node
// Finds the squares of the maps that come with the app, and keeps them beside each one. Without
// them a map is slow to open the first time. Run it after changing one of those maps, or the way
// that squares are found.
//
// Usage: node tools/keep-squares.ts
import { BundledMap } from "./lib/BundledMap.ts";

for (const map of BundledMap.all()) console.log(`${map.title}: ${(await map.keepSquares()) ? "found and kept" : "nothing to do"}`);
