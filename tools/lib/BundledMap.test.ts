import assert from "node:assert/strict";
import { test } from "node:test";
import { BundledMap } from "./BundledMap.ts";

for (const map of BundledMap.all()) {
  test(`${map.title} comes with its squares already found`, async () => {
    assert.ok(!(await map.open()).hasNewSquares, "Some are missing or out of date, so it would be slow to open the first time. Run: node tools/keep-squares.ts");
  });
}
