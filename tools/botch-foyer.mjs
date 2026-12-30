#!/usr/bin/env node
// Makes a deliberately bad copy of the Callindra foyer, to see how squares cope
// with a model that doesn't fit the grid. Three kinds of fault:
//   turned stairs   the left flight and its landing are turned 30 degrees
//   high landing    the right landing is 0.6 m above where its stairs arrive
//   off-grid gaps   a wall crosses the room. Its 1.4 m gap falls between two squares, and its
//                   0.6 m gap is off to one side of a square
//
// Usage: node tools/botch-foyer.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const from = "scenes/callindra-falls/rooms/grand-foyer";
const to = "scenes/botched-foyer/rooms/foyer";
const glb = readFileSync(`${from}.glb`);
const jsonLength = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength));
let bin = Buffer.from(glb.subarray(28 + jsonLength));
const node = (name) => gltf.nodes.find((n) => n.name === name);

// Turned stairs: about the middle of the left landing, swinging the foot into the room.
const turn = (30 * Math.PI) / 180, [px, py] = [-10, 14];
const [c, s] = [Math.cos(turn), Math.sin(turn)];
const about = [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, px - c * px + s * py, py - s * px - c * py, 0, 1];
const multiply = (a, b) => b.map((_, i) => [0, 1, 2, 3].reduce((sum, k) => sum + a[(i % 4) + 4 * k] * b[4 * Math.floor(i / 4) + k], 0));
for (const name of ["stair_left", "stair_rail_left"]) node(name).matrix = multiply(about, node(name).matrix);

// High landing: raise the slab, and leave the flight and its rail where they are.
const stair = gltf.accessors[gltf.meshes[node("stair_right").mesh].primitives[0].attributes.POSITION];
const start = gltf.bufferViews[stair.bufferView].byteOffset + (stair.byteOffset ?? 0);
for (let i = 0; i < stair.count; i++) {
  const y = bin.readFloatLE(start + i * 12 + 4), z = bin.readFloatLE(start + i * 12 + 8);
  if (z > 4.87 || (y > 11.99 && Math.abs(z - 4.5) < 0.01)) bin.writeFloatLE(z + 0.6, start + i * 12 + 8);
}
stair.max[2] += 0.6;

// Off-grid gaps: grid centres are at odd metres, so both gaps miss them all.
const positions = [], normals = [], indices = [];
for (const [x0, x1] of [[-12, -0.7], [0.7, 8.3], [8.9, 12]]) {
  const lo = [x0, -3.2, 0], hi = [x1, -2.8, 1.2];
  for (let axis = 0; axis < 3; axis++) for (const end of [0, 1]) {
    const [a, b] = [(axis + 1) % 3, (axis + 2) % 3], base = positions.length / 3;
    for (const [i, j] of end ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 1], [1, 0]]) {
      const p = [0, 0, 0];
      p[axis] = end ? hi[axis] : lo[axis]; p[a] = i ? hi[a] : lo[a]; p[b] = j ? hi[b] : lo[b];
      positions.push(...p);
      normals.push(...[0, 1, 2].map((k) => (k === axis ? (end ? 1 : -1) : 0)));
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}
const accessor = (typed, componentType, type, extra = {}) => {
  gltf.bufferViews.push({ buffer: 0, byteOffset: bin.length, byteLength: typed.byteLength });
  bin = Buffer.concat([bin, Buffer.from(typed.buffer)]);
  gltf.accessors.push({ bufferView: gltf.bufferViews.length - 1, componentType, type, count: typed.length / (type === "VEC3" ? 3 : 1), ...extra });
  return gltf.accessors.length - 1;
};
gltf.meshes.push({ name: "botched_wall", primitives: [{
  attributes: { POSITION: accessor(new Float32Array(positions), 5126, "VEC3", { min: [-12, -3.2, 0], max: [12, -2.8, 1.2] }), NORMAL: accessor(new Float32Array(normals), 5126, "VEC3") },
  indices: accessor(new Uint32Array(indices), 5125, "SCALAR"),
  material: gltf.meshes[node("back_wall").mesh].primitives[0].material,
}] });
gltf.nodes[0].children.push(gltf.nodes.length);
gltf.nodes.push({ name: "botched_wall", mesh: gltf.meshes.length - 1 });
gltf.buffers[0].byteLength = bin.length;

const text = Buffer.from(JSON.stringify(gltf));
const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
const words = (...list) => { const b = Buffer.alloc(list.length * 4); list.forEach((v, i) => b.writeUInt32LE(v, i * 4)); return b; };
mkdirSync("scenes/botched-foyer/rooms", { recursive: true });
writeFileSync(`${to}.glb`, Buffer.concat([words(0x46546c67, 2, 28 + json.length + bin.length, json.length, 0x4e4f534a), json, words(bin.length, 0x004e4942), bin]));
writeFileSync(`${to}.json`, JSON.stringify({ ...JSON.parse(readFileSync(`${from}.json`, "utf8")), room: "botched-foyer", model: "foyer.glb" }, null, 2) + "\n");
writeFileSync("scenes/botched-foyer/scene.json", JSON.stringify({
  scene: "Botched foyer", rooms: { foyer: { title: "Botched foyer", placement: [0, 0, 0] } }, joins: [], markers: "markers.json",
}, null, 2) + "\n");
writeFileSync("scenes/botched-foyer/markers.json", JSON.stringify({
  foyer: [
    { name: "Guard at the gap", at: [1, 1, 0] },
    { name: "Guard on the stairs", at: [-9, 13, 4.9] },
    { name: "Lurker behind the desk", at: [-11, -7, 0] },
  ],
}, null, 2) + "\n");
console.log(`Wrote ${to}.glb and .json, and its scene.json`);
