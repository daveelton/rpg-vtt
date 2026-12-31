# Making a room for rpg-vtt

A room is a full-size 3D model to look at and move figures around in, like a battle map. Anyone, or any tool, can make one.

- **One grid.** The room is played on 2 m squares. Mark them on the floor, all on a single grid, and put the inside faces of walls, the sides of doorways and the ends of stairs on its lines. If two parts of a room don't connect, make them two rooms.
- **Room for a figure.** It is 1.8 m tall, takes steps of up to 0.25 m, and is comfortable in a gap 0.8 m wide or more. Leave that much clear past furniture, and where anyone should stand.
- **Doors that open.** Each door leaf is a part of its own, made shut. It may swing either way, or slide.
- **Only the room.** Leave out playing pieces, the ceiling, and anything standing in for the rooms around it. An upper storey is fine: the GM can cut away everything above a chosen height.
- **Doorways that meet.** Put them in the same place in both rooms, and make a shared door or stair in only one, whichever you like. The other room then has a plain opening.
- **Walls cut away to show the room.** Where a wall or rock really goes on up to the ceiling, put "cutaway" in the name of its part, such as `rock_cutaway`. Nobody can then stand on top, however low it was cut. Keep it apart from anything that could be climbed. Without such a name, the app guesses from the shape.
- **Things that can be climbed.** A figure climbs anything up to its own height if there is somewhere to stand on top: a table, a boulder, a ledge.

## Caves and the open air

- Rough ground and slopes are fine wherever a person could walk.
- Natural walls may wander about the grid's lines. Keep to them at openings and in passages one square wide.
- Figures stand on water. If they should wade, keep it shallow.

## What needn't be perfect

The app makes the best of these, so don't change a room to put them right:

- **Open edges and low walls.** Figures never step off an edge, and cross a low wall only if there is somewhere to stand beyond it.
- **Neighbouring rooms.** Their grids needn't match. They may touch, overlap a little, or leave a gap: figures step over 0.4 m, and more can be filled with plain floor between two doors.
- **Doorways a little out of line,** as long as 0.8 m of the opening is shared.
- **Doors and stairs made in both rooms.** The app can leave a part out by name.

## Map tokens, if you like

Suggest who might be met in the room, as a list of names and places kept apart from the model. The GM opens "Map tokens" to see them, in a list and as names on the board, and can add any of them to the game or ignore them.

- **One entry for each kind of character,** not for each one. The GM can add the same one again and again, and the app numbers them: Guard, Guard 2, Guard 3.
- **The place is where they arrive,** such as behind a door they will come through. Choose a clear spot on the floor.
- **Keep names short, and safe for players to read.** A token arrives hidden, but shows its name once the GM reveals it. "Guard" is better than "Traitor in disguise".

## Check it

The app can say what would get in the way of play, without being opened. Pictures don't show this: a step too high to walk up looks like any other. With this project downloaded, and `npm install` run in it once:

```sh
node tools/check-map.ts /path/to/folder
```

The folder holds each room's model and, if there are several rooms, a `scene.json` that says which doors meet. What the report says comes under three headings:

- **Put right:** this gets in the way of play.
- **Is this what you meant?** Only you can tell, so look at each one. A cave that can only be climbed into may be a secret, or a step made too high by mistake.
- **Fine as it is:** the app copes. Leave it alone.

Mend a map with the smallest change that does it, keeping the names of parts and doors.

## Read next

- Claude, using 3D Builds: [making-rooms-3d-builds.md](making-rooms-3d-builds.md)
- Anyone else: [room-files.md](room-files.md)
