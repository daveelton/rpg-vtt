# The files of a room

What the app reads. Read [making-rooms.md](making-rooms.md) first for what a room needs.

For rooms exported from 3D Builds, only the scene and the map tokens below need writing. Put them in a folder with the exports, and `tools/add-map.ts` does the rest. So far only our own converter has written the other files, so expect to iron things out with the first room from another tool.

Lengths are in metres. In a room's own axes, X is to the right, Y is away from the front, and Z is up, with the main floor at 0.

A map is a folder. Your own go in `my-maps/`, which updates to the app never touch:

```
my-map/
  scene.json
  markers.json        (optional: map tokens)
  rooms/
    hall.glb
    hall.json
```

## The model: `hall.glb`

- One node called `room`, with every part directly under it, in the axes above. `room` itself carries the turn from Z up to glTF's Y up: rotation `[-0.7071068, 0, 0, 0.7071068]`.
- Each part has a name of its own, and is a closed solid with its faces outwards. Meshes are not compressed.
- A part's `extras.material` names what it is made of. Figures push through fern, foliage, leaves, grass and reeds.

## The details: `hall.json`

```json
{
  "room": "hall",
  "squareSize": 2,
  "bounds": { "min": [-12, -16, -0.5], "max": [12, 16, 8.8] },
  "doors": [
    { "joint": "main_door", "part": "door_left", "kind": "swing", "origin": [-3, 16, 0], "axis": [0, 0, 1], "limits": [-95, 0] },
    { "joint": "main_door_other", "part": "door_right", "kind": "swing", "origin": [3, 16, 0], "axis": [0, 0, 1], "limits": null, "follows": "main_door", "ratio": -1 }
  ]
}
```

A `swing` door turns about `axis` through `origin`, with limits in degrees. A `slide` door moves along `axis`, with limits in metres. Both are modelled shut. The second leaf of a pair `follows` the first.

## The scene: `scene.json`

```json
{
  "scene": "My scene",
  "rooms": {
    "hall": { "title": "Great hall", "placement": [0, 0, 0] },
    "attic": { "title": "Attic", "placement": [0, 0, 4.9], "hide": ["block"] }
  },
  "joins": [{ "from": ["hall", "main_door"], "to": ["attic"] }],
  "markers": "markers.json"
}
```

- Each room's name is that of its files.
- `placement` is where the room's origin sits in the scene. Leave it out, for every room if you like, and they are placed by the doors that meet.
- `hide` leaves parts out.
- A join says where two rooms meet, and links their squares there. Each end is a room, then a door's name. If the door is in the other room, give the middle of the opening instead, at the height of its floor and in the room's own axes: `["attic", [0, 7, 0]]`. How far into the wall that is doesn't matter. For a double door, name the leaf that the other follows.
- `gapSquares` adds that many squares of plain floor between two doors.

## Map tokens: `markers.json`

```json
{ "hall": [{ "name": "Guard", "at": [3, -5, 0] }, { "name": "Cook", "at": [-8, 11, 0] }] }
```

Names and places for the tokens a map suggests, by room, in that room's own axes. A map of one room can have this without a `scene.json`: the room's name is that of its file. [making-rooms.md](making-rooms.md) says how to choose them. Each is put on the nearest square of its room. Only the GM's window reads this file. A new game on a map that has one starts with two player tokens and no others.
