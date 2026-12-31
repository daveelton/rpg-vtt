# Making rooms with Blender, another AI, or anything else

Read [making-rooms.md](making-rooms.md) first. Each room is one ordinary `.glb` file (binary glTF 2.0), which most 3D tools can save. This is what the app looks for in it.

- **Metres, at full size.** A square of the floor measures 2 by 2, and a doorway is about 2 high.
- **The usual directions for a `.glb`: Y is up.** Blender and most other tools see to this when they save, even if Z is up inside them. A script that writes the file has to do it.
- **The main floor at height 0,** even upstairs. The app raises it.
- **Separate, named objects** for the floor, the walls, each piece of furniture and each door leaf. A room that is all one object can be played on, but its doors can't open and nothing can be left out.
- **A material whose name says what it is,** such as `Granite`, `Oak` or `Fern leaves`. Colours, pictures and materials that glow are kept. Lights are not: the app lights every map evenly, so show night with glowing windows and flames.
- **No compression** (Draco or Meshopt). Pictures go inside the file.
- Around 250,000 triangles in a room is fine.

## Doors

A door leaf is an object whose name ends in `_swing` or `_slide`:

| Name | What it does |
|---|---|
| `cellar_door_swing` | turns on a hinge, into the room it is in |
| `gate_slide` | slides sideways by its own width |
| `hall_door_left_swing` and `hall_door_right_swing` | a double door, opening together |

The hinge is where the object's own origin is, if that is at one end of the leaf. Otherwise the app picks an end. That name is also what the door is called where rooms meet. For a double door, use the left one.

## Places

Where a file asks for a place in a room, such as for a map token, it is `[x, y, z]` in metres: **x** to the right, **y** away from the front, and **z** up. In Blender those are the usual X, Y and Z. From the numbers inside a `.glb`, they are `[x, -z, y]`.

## Hand over

One room is ready as it is. For several rooms, or for map tokens, make a zip as [room-files.md](room-files.md) shows.
