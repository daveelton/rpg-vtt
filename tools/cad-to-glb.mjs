#!/usr/bin/env node
// Converts a 3D Builds "built design" export (JSON) into:
//   <out>.glb   the room's geometry, one named node per part
//   <out>.json  the room's metadata: bounds, square size, and its moving doors
//
// Usage: node tools/cad-to-glb.mjs <built.json[.gz]> <out-without-extension> [--keep-tokens]
//
// Units: the export is in millimetres, Z up. The GLB is in metres. Its root node
// "room" turns Z up into glTF's Y up, so everything below it keeps the CAD
// coordinates (X right, Y away from the front, Z up), as does the JSON.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { basename, dirname } from "node:path";

const args = process.argv.slice(2);
const keepTokens = args.includes("--keep-tokens");
const [input, out] = args.filter((a) => !a.startsWith("--"));
if (!input || !out) {
  console.error("Usage: cad-to-glb.mjs <built.json[.gz]> <out-without-extension> [--keep-tokens]");
  process.exit(1);
}

const raw = readFileSync(input);
const built = JSON.parse(input.endsWith(".gz") ? gunzipSync(raw) : raw);
if (built.format !== "built 1" || built.up !== "z") throw new Error(`Unexpected export: ${built.format}, up ${built.up}`);

const MM = 0.001;
const nameOf = (body) => body.id.split("#").pop();
// The playtest models carry their own counters and trays. Tokens now belong to the app.
const isToken = (body) => /^(counter_\w+|(\w+_)?tray)\.part$/.test(body.file);

// ---- glTF building -------------------------------------------------------
const chunks = [];
let byteLength = 0;
const gltf = {
  asset: { version: "2.0", generator: "rpg-vtt cad-to-glb" },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ name: "room", rotation: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2], children: [] }],
  meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [],
};

function addView(typed, target) {
  const bytes = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  const pad = (4 - (bytes.length % 4)) % 4;
  gltf.bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: bytes.length, target });
  chunks.push(bytes, Buffer.alloc(pad));
  byteLength += bytes.length + pad;
  return gltf.bufferViews.length - 1;
}

const decode = (base64, Type) => {
  const b = Buffer.from(base64, "base64");
  return new Type(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};

const toLinear = (hex) => [1, 3, 5].map((i) => {
  const c = parseInt(hex.slice(i, i + 2), 16) / 255;
  return +(c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).toFixed(5);
});

const METAL = /bronze|steel|brass|copper|iron/i;
const CLEAR = /glass|acrylic|polycarbonate/i;
const materialIds = new Map();
function materialId(color, stuff) {
  const key = `${stuff} ${color}`;
  if (!materialIds.has(key)) {
    const clear = CLEAR.test(stuff);
    const metal = METAL.test(stuff);
    gltf.materials.push({
      name: key,
      pbrMetallicRoughness: {
        baseColorFactor: [...toLinear(color), clear ? 0.35 : 1],
        metallicFactor: metal ? 0.6 : 0,
        roughnessFactor: clear ? 0.1 : metal ? 0.45 : 0.8,
      },
      ...(clear && { alphaMode: "BLEND", doubleSided: true }),
    });
    materialIds.set(key, gltf.materials.length - 1);
  }
  return materialIds.get(key);
}

const geometry = new Map(); // shape id -> shared vertex accessors
function shapeGeometry(id) {
  if (!geometry.has(id)) {
    const shape = built.shapes[id];
    const positions = decode(shape.positions, Float32Array).map((v) => v * MM);
    const normals = decode(shape.normals, Float32Array);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    positions.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3], v); max[i % 3] = Math.max(max[i % 3], v); });
    const count = positions.length / 3;
    gltf.accessors.push({ bufferView: addView(positions, 34962), componentType: 5126, count, type: "VEC3", min, max });
    gltf.accessors.push({ bufferView: addView(normals, 34962), componentType: 5126, count, type: "VEC3" });
    geometry.set(id, {
      faces: shape.faces, indices: decode(shape.indices, Uint32Array), min, max,
      attributes: { POSITION: gltf.accessors.length - 2, NORMAL: gltf.accessors.length - 1 },
    });
  }
  return geometry.get(id);
}

const meshIds = new Map();
function meshId(body) {
  const key = `${body.shape} ${body.color} ${body.material}`;
  if (!meshIds.has(key)) {
    const geo = shapeGeometry(body.shape);
    const byColor = new Map(); // one primitive per colour
    for (const face of geo.faces) {
      const color = face.color ?? body.color;
      if (!byColor.has(color)) byColor.set(color, []);
      const list = byColor.get(color);
      for (let i = face.first * 3; i < (face.first + face.count) * 3; i++) list.push(geo.indices[i]);
    }
    const primitives = [...byColor].map(([color, list]) => {
      gltf.accessors.push({ bufferView: addView(new Uint32Array(list), 34963), componentType: 5125, count: list.length, type: "SCALAR" });
      return { attributes: geo.attributes, indices: gltf.accessors.length - 1, material: materialId(color, body.material) };
    });
    gltf.meshes.push({ name: body.file.replace(/\.part$/, ""), primitives });
    meshIds.set(key, gltf.meshes.length - 1);
  }
  return meshIds.get(key);
}

// ---- Parts ---------------------------------------------------------------
const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
let triangles = 0;
const kept = new Set();
for (const body of built.bodies) {
  if (!keepTokens && isToken(body)) continue;
  const name = nameOf(body);
  kept.add(name);
  const m = body.matrix.map((v, i) => (i >= 12 && i < 15 ? v * MM : v)); // column major
  gltf.nodes[0].children.push(gltf.nodes.length);
  gltf.nodes.push({ name, matrix: m, mesh: meshId(body), extras: { part: body.file.replace(/\.part$/, ""), title: body.path.at(-1), material: body.material } });
  const geo = shapeGeometry(body.shape);
  triangles += geo.indices.length / 3;
  for (let c = 0; c < 8; c++) {
    const p = [0, 1, 2].map((a) => (c >> a & 1 ? geo.max[a] : geo.min[a]));
    for (let a = 0; a < 3; a++) {
      const w = m[a] * p[0] + m[4 + a] * p[1] + m[8 + a] * p[2] + m[12 + a];
      bounds.min[a] = Math.min(bounds.min[a], w);
      bounds.max[a] = Math.max(bounds.max[a], w);
    }
  }
}

// ---- Doors: every joint that moves a kept part ----------------------------
const doors = [];
const linkage = built.plan.linkage;
for (const link of linkage.joints) {
  if (link.hinges.end - link.hinges.start !== 1) continue; // fixed, or a sliding counter
  const body = built.bodies[link.ends[1].body];
  const joint = built.joints[link.hinges.start];
  if (!body || !joint || !kept.has(nameOf(body))) continue;
  const slides = joint.slides;
  const follows = linkage.hinges[link.hinges.start].follows;
  doors.push({
    joint: joint.name,
    part: nameOf(body),
    kind: slides ? "slide" : "swing",
    origin: joint.axis[0].map((v) => +(v * MM).toFixed(4)),
    axis: joint.axis[1],
    limits: joint.limits && joint.limits.map((v) => (slides ? v * MM : v)), // metres or degrees
    ...(follows && { follows: built.joints[follows[0]].name, ratio: follows[1] }),
  });
}

// ---- Write ---------------------------------------------------------------
gltf.buffers.push({ byteLength });
const pad4 = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
const json = pad4(Buffer.from(JSON.stringify(gltf)), 0x20);
const bin = Buffer.concat(chunks);
const header = Buffer.alloc(12);
header.write("glTF", 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
const chunkHead = (length, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(length, 0); b.write(type, 4, "latin1"); return b; };
mkdirSync(dirname(out), { recursive: true });
writeFileSync(`${out}.glb`, Buffer.concat([header, chunkHead(json.length, "JSON"), json, chunkHead(bin.length, "BIN\0"), bin]));

const round = (list) => list.map((v) => +v.toFixed(3));
writeFileSync(`${out}.json`, JSON.stringify({
  room: basename(out), model: `${basename(out)}.glb`, units: "m", up: "z", squareSize: 2,
  bounds: { min: round(bounds.min), max: round(bounds.max) }, doors,
}, null, 2).replace(/\[\s+([^\[\]{}]*?)\s+\]/g, (_, list) => `[${list.replace(/\s+/g, " ")}]`) + "\n");
console.log(`${basename(out)}: ${kept.size} parts, ${triangles} triangles, ${doors.length} moving doors, ${((28 + json.length + bin.length) / 1024).toFixed(0)} KB`);
