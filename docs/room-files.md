# The files of a room

What the app reads. Read [making-rooms.md](making-rooms.md) first for what a room needs. So far only our own converter has written these files, so expect to iron things out with the first room from another tool.

Lengths are in metres. In a room's own axes, X is to the right, Y is away from the front, and Z is up, with the main floor at 0.

A scene is a folder in `scenes/`:

```
my-scene/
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

- `placement` is where the room's origin sits in the scene.
- `hide` leaves parts out.
- A join links the squares either side of a door. Each end is a room and a door, or only a room if the door is in the other one. `gapSquares` adds that many squares of plain floor between two doors.
- Add the scene to `scenes/maps.json` to see it in the app.

## Map tokens: `markers.json`

```json
{ "hall": [{ "name": "Guard", "at": [3, -5, 0] }, { "name": "Cook", "at": [-8, 11, 0] }] }
```

Names and places for the tokens a map suggests, by room, in that room's own axes. [making-rooms.md](making-rooms.md) says how to choose them. Each is put on the nearest square of its room. Only the GM's window reads this file. A new game on a map that has one starts with two player tokens and no others.
