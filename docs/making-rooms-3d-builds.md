# Making a room with 3D Builds

Read [making-rooms.md](making-rooms.md) first. Then follow 3D Builds' own instructions for how to model. This only adds:

- 3D Builds suits this: a room is a full-size 3D model, not a floor plan or a game asset.
- Nobody will build the room, so there is no need to ask how it will be made, or for a Try it scene.
- Put the main floor at height 0, even upstairs. The app raises it.
- Put each door leaf on a joint.
- Give parts their true materials. Figures push through fern, foliage, leaves and grass, and nothing else.

**Hand back:**

- Each room's fully built design, exported as below.
- Which doors meet, by room and joint name (for a double door, the leaf the other follows), and the height of any upper storey in metres.
- Any map tokens, as a list: the room, a name, and its x, y and z in metres in that room. They can't go in the model, as the export drops anything that isn't solid.

**To export a room,** set up the command that 3D Builds' instructions call `$cad`, download the latest saved version of the design, and run this with full paths:

```bash
$cad model.export /path/to/room/project '{"file":"/path/to/room-name.json"}'
```

Ending the name in `.json` is what chooses this format. The file should start with `"format":"built 1"`. Leave its units as they are.
