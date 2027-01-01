# Making a map for rpg-vtt

A map is one or more rooms: full-size 3D models to look at and move figures around in, like a battle map. Anyone can make one, with any 3D tool or AI that can save a `.glb` file, or with Claude in 3D Builds.

## Starting from a flat map

- **Make each square of the drawing one 2 m square,** whatever it stands for in the drawing's own scale. If its walls are drawn inside the outer squares, move them out to the grid lines.
- **List what is on it before building,** with the square each thing is in, and go through the list again at the end. Say what you left out or changed.
- **Decide the heights,** as the drawing doesn't give them, and say what you chose. 3 m is right for a platform that people walk under.
- **Only hand on what you may.** A map from a book or a shop belongs to its maker, and so does a model made from it. Keep it for your own games unless they allow more.

## What a room needs

- **One grid.** The room is played on 2 m squares, with grid lines at every multiple of 2 from the room's own 0, 0. Mark them on the floor as tiles, lines or a picture, all on that single grid. Put the inside faces of walls and the ends of stairs on its lines. A doorway is one square wide, or narrower in the middle of a square. If two parts of a room don't connect, make them two rooms.
- **Room for a figure.** It is 1.8 m tall, and is comfortable in a gap 0.8 m wide or more. Leave that much clear past furniture, and where anyone should stand.
- **Solid walls and floors.** Give everything a thickness, closed on every side. Figures walk through a wall that is only a sheet. One part may be made of several solids that touch or overlap.
- **Doors that open.** Each door leaf is a part of its own, made shut. The GM opens and shuts it during the game. It may swing or slide.
- **Only the room.** Leave out playing pieces, the ceiling, and anything standing in for the rooms around it. An upper storey is fine: the GM can cut away everything above a chosen height.
- **Doors between rooms.** Put the doorway in the same place in both rooms, but make the door only in the room it opens into. The other room has a plain opening. For a sliding door, or a shared stair, either room will do.
- **Doors that lead nowhere** are fine, such as one to the street.
- **Walls cut away to show the room.** Where a wall or rock really goes on up to the ceiling, put "cutaway" in the name of its part, such as `rock_cutaway`. Nobody can then stand on top, however low it was cut. Keep it apart from anything that could be climbed. Without such a name, the app guesses from the shape.
- **Steps to walk up.** Make each step 0.2 m high or less wherever figures should simply walk, such as on a stair. A 3 m stair then needs 15 steps.
- **Things to climb.** Higher than that, up to a figure's own height, is a climb, which costs more to move. There must be somewhere to stand on top: a table, a boulder, a ledge. Nobody gets up anything higher without steps, or an easy way up.
- **Easy ways up.** Put "climbable" in the name of any part that is easier to climb than the wall beside it, such as `ladder_climbable`: a ladder, a ship's rigging, vines on a cliff, a bookcase. Make it as it would really be, and as high as you like. It needs a clear place to stand beside its foot, and another beside its top. Nobody can stop partway, so give a long climb a ledge.
- **Plants to push through.** Figures pass through parts made of fern, foliage, leaves, grass or reeds. Everything else is solid.

## One room above another

- Put the stair in the lower room. It climbs to a landing at the height of the upper room's floor, just beyond the upper room's door. The upper room's wall closes the landing off, so it needs none of its own.
- Leave 3 m or more from floor to floor.
- A ladder can go from one room up into another. Make it in either room, and join the two at its foot, as [room-files.md](room-files.md) shows.
- The GM can put the upper room out of sight to see the one below, so make both to be seen from above.

## Caves and the open air

- Rough ground and slopes are fine wherever a person could walk. The app marks the tops of boulders and other uneven squares as rough ground, which costs more to enter, and the GM can change that.
- Natural walls may wander about the grid's lines. Keep to them at openings and in passages one square wide.
- Figures stand on water. If they should wade, keep it shallow.

## What needn't be perfect

The app makes the best of these, so don't change a room to put them right:

- **Open edges and low walls.** Figures never step off an edge, and cross a low wall only if there is somewhere to stand beyond it.
- **Neighbouring rooms.** Their grids needn't match. They may touch, overlap a little, or leave a gap: figures step over 0.4 m, and more can be filled with plain floor between two doors.
- **Doorways a little out of line,** as long as 0.8 m of the opening is shared.
- **Doors and stairs made in both rooms.** Two doors in one doorway work as one, and the app can leave any part out by name.

## Map tokens, if you like

Suggest who might be met in the room, as a list of names and places kept apart from the model. The GM opens "Map tokens" to see them, in a list and as names on the board, and can add any of them to the game or ignore them.

- **One entry for each kind of character,** not for each one. The GM can add the same one again and again, and the app numbers them: Guard, Guard 2, Guard 3.
- **The place is where they arrive,** such as behind a door they will come through. Choose a clear spot on the floor.
- **Keep names short, and safe for players to read.** A token arrives hidden, but shows its name once the GM reveals it. "Guard" is better than "Traitor in disguise".

## Where the players start

Mark one place, in the same list as the map tokens. Choose where they would come in, such as just inside a door or at the end of a path. Nobody knows how many players there will be, so leave open floor round it, three squares or so each way. The app stands them close together, on squares that can be walked to from there without a climb or a shut door.

## How to make the rooms

- Claude, using 3D Builds: [making-rooms-3d-builds.md](making-rooms-3d-builds.md)
- Anything else, such as Blender or another AI: [making-rooms-glb.md](making-rooms-glb.md)

## Hand over one file

Look at the rooms from above and from the front first, as nothing else will show ugly colours or flickering surfaces. The front is the side nearest whoever is looking, so keep its wall low.

Put the rooms in a zip, with two small text files: `scene.json` says which doors meet, if there are several rooms, and `markers.json` holds any map tokens and where the players start. [room-files.md](room-files.md) shows both. A single room with neither can be handed over as it is.

**To add it,** the GM drops that file anywhere on the GM's window.

## Check it

The app says what doesn't fit when a map is dropped on it, and the GM can copy that report for whoever made the map. Pictures don't show this: a step too high to walk up looks like any other. Whoever makes the map can also get the report without opening the app. With this project downloaded, and `npm install` run in it once:

```sh
node tools/check-map.ts /path/to/map.zip
```

It has three headings:

- **Put right:** this gets in the way of play.
- **Is this what you meant?** Only the maker can tell, so look at each one. A cave that can only be climbed into may be a secret, or a step made too high by mistake.
- **Fine as it is:** the app copes. Leave it alone.

Mend a map with the smallest change that does it, keeping the names of parts and doors. Adding it again puts it in place of the old one, and the game goes on.
