# Making rooms with Claude in 3D Builds

Read [making-rooms.md](making-rooms.md) first. Then follow 3D Builds' own instructions for how to model. This only adds:

- 3D Builds suits this: a room is a full-size 3D model, not a floor plan or a game asset.
- Nobody will build the room, so there is no need to ask how it will be made, or for a first sketch or a Try it scene. Warnings about strength and separate pieces don't matter.
- Put the main floor at height 0, even upstairs. The app raises it.
- Put each door leaf on a joint that swings into its own room. The joint's name is the door's name in the app.
- Give each colour a part of its own, as the export drops the colours of single faces.
- Around 250,000 triangles in a room is fine.
- Give parts their true materials.

**To export a room,** set up the command that 3D Builds' instructions call `$cad`, download the latest saved version of the design, and run this with full paths:

```bash
$cad model.export /path/to/room/project '{"file":"/path/to/map/room-name.json"}'
```

Ending the name in `.json` is what chooses this format. The file should start with `"format":"built 1"`. Leave its units as they are.

**Hand back one zip** of the map's folder, named after the map, with:

- each room, exported as above;
- a `scene.json` if there are several rooms, and a `markers.json` if there are map tokens, as [room-files.md](room-files.md) shows. They can't go in the model, as the export drops anything that isn't solid;
- a `handover.md` for anything else a GM should know, such as a part that can be left out to open a way.

Check it first if you can, as [making-rooms.md](making-rooms.md) says.
