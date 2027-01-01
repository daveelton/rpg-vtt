# The file of a map

A map is one `.zip`:

```
haunted-inn.zip
  taproom.glb
  cellar.glb
  scene.json      if there are several rooms: which doors meet
  markers.json    if there are map tokens, or a place for the players to start
```

Each room is a `.glb` ([making-rooms-glb.md](making-rooms-glb.md)) or an export from 3D Builds ([making-rooms-3d-builds.md](making-rooms-3d-builds.md)), and one map can have both. Its name is that of its file, without the ending. Anything else in the zip is ignored, so a note for the GM can go in too. A single room with no map tokens needs no zip. There are three finished maps in [examples/](../examples/).

Places are `[x, y, z]` in metres: x to the right, y away from the front, and z up.

## Which doors meet: `scene.json`

```json
{
  "scene": "The haunted inn",
  "rooms": {
    "taproom": { "title": "Taproom" },
    "cellar": { "title": "Cellar", "hide": ["old_stair"] }
  },
  "joins": [
    { "from": ["taproom", "cellar_door_swing"], "to": ["cellar", [5, 12, 3]] }
  ]
}
```

This cellar is under the taproom. Its stair climbs to a landing 3 m up, and the taproom's cellar door meets the landing at x 5, y 12.

- A join says where two rooms meet. Each end is a room, then a door's name. If the door is in the other room, give the middle of the opening instead, at the height of its floor and in the room's own axes. How far into the wall that is doesn't matter. For a double door, name the leaf that the other follows, or the left one.
- The app works out from this where each room sits. It moves rooms but doesn't turn them, so make them all facing the same way. To place a room yourself, add `"placement": [x, y, z]`, which is where its origin goes.
- For a ladder from one room up into another, both ends are the place of its foot: `{ "from": ["cellar", [5, 12, 0]], "to": ["taproom", [5, 12, -3]] }`. Each is in its own room's axes, so for the upper room it is under the floor.
- `hide` leaves parts out, by name.
- `"gapSquares": 2` in a join adds that many squares of plain floor between the two doors.

## Map tokens and where the players start: `markers.json`

```json
{
  "taproom": [
    { "name": "Players", "at": [-5, 5, 0], "start": true },
    { "name": "Guard", "at": [3, 5, 0] },
    { "name": "Cook", "at": [-8, 11, 0] }
  ]
}
```

Names and places by room, in that room's own axes. [making-rooms.md](making-rooms.md) says how to choose them. Each is put on the nearest square of its room. Only the GM's window reads this file. A new game starts with the players and, if the map suggests nobody else, two guards.

`"start": true` marks the one general place where the players start. The app puts however many there are close round it. Without one, they start at the front of the map.
