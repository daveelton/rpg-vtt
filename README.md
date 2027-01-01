# rpg-vtt

**A 3D tabletop for roleplaying games, played round a TV.** Fight your way up a winding stair, cross a rope bridge with the forest floor far below, or listen in from the room above. Moving is a click, as easy as on a flat map, and the players see only what the GM shows them.

![The treetop village, with a party spread across its platforms, its stair and the ground](docs/images/village.jpg)

This is the treetop village, the map it opens with. It has six floors straight above each other inside a great tree, and rope walkways that cross at different heights. On a flat map that would be a stack of separate sheets. Here it is one place, and everyone can see who is above whom.

## What you can do with it

![The GM's window: a token in hand, with the squares in reach and the way to one of them](docs/images/move.jpg)

**See how far you can go.** Pick up a token and the squares it can reach light up, green for a move and blue for a run. Point at one to see the way there and what it costs, up stairs and round tables, with any climb or squeeze pointed out.

| ![A blast filling half the tavern](docs/images/blast.jpg) | ![A hidden floor shown as a ghost](docs/images/ghost.jpg) |
| --- | --- |
| **Lay down a blast** in three dimensions. Spheres, cones, walls and more show what they cover, and how high they reach. | **Open a building floor by floor.** Hide the floors above to look into a room. Point at a hidden one in the list and it appears as a ghost. |

- **Any game.** It measures and shows, and leaves the rules to the people at the table. It knows the usual blast sizes for Savage Worlds and D&D, and every size can be changed.
- **Any place.** Six maps come with it: a treetop village, a grand hall, a roadside inn, a 1920s hotel, a cavern, and one that is badly made on purpose. Make your own with Claude, Blender or any other 3D tool. Claude made the village from a written description, and an AI can turn a flat map you already have into a 3D one.
- **Your secrets are safe.** The players have a window of their own for the TV. Rooms stay hidden until you show them, and showing a room doesn't show who is lurking in it.
- **Yours to keep.** It is free, runs on your own computer, and needs no account.

It is early days: made for one computer with a TV as a second screen, and tried on a Mac and on Windows 11.

It was built with [Claude](https://claude.com/claude-code), Anthropic's AI.

## Get it running

You need [Node.js](https://nodejs.org) 22.18 or newer, and nothing else. You can make maps of your own in Blender, but you don't need it: neither the app nor its scripts use it. There are also [instructions](docs/making-rooms.md) that let an AI agent make a map from your description, or from a flat map of yours, such as a PDF or one drawn by hand.

In the project's folder:

```sh
npm install
npm run dev
```

Then open http://localhost:5180. The treetop village opens in a few seconds. It looks dim at first, because the players can't see any of it yet: tick "All rooms" under "Player view", on the right, to light it up.

**On Windows,** if PowerShell says that running scripts is disabled, type `npm.cmd` in place of `npm`.

If you use Claude Code, you can point it at this repository and ask it to do this for you.

**To update,** run `git pull`, then `npm install`, and start the app again. If you downloaded it as a zip, download it again and copy your `my-maps` folder into the new one before you delete the old. Games are kept in your browser, so they carry on.

## Things to try

1. **Look around.** Drag to turn, right-drag to move, scroll to zoom in on what the pointer is over. Under "View" at the top, try "From above". To look inside the great tree, untick its top floors under "Rooms" on the right, starting with the Lookout, or use "Cut away above" under "View".
2. **Move a token.** Click one: green squares are within its move, blue within its run. Point at a square to see the way there, then click to go. Nothing is out of bounds. Undo takes back the last thing done, and the token's form on the right has an Undo for just its own last move.
3. **Open a door.** There is one at the foot of the great tree. Click it, and again to shut it. A token can't be led through a shut one, though you can still put it on the other side. The box at the bottom left says how far a token last moved.
4. **Find a hard way.** Some moves need a climb or a squeeze. Where that is a shortcut, both ways are offered. "Show climbs and squeezes" marks them all in red. Hatched squares are rough ground, which costs more to enter: "Mark rough ground", under "Map", adds or clears them.
5. **Show the players a room.** Everything starts hidden. Under "View", click "Open players' window", drag the tab to a window of its own, then tick rooms in the "Player view" column of "Rooms". To tell which room is which, point at one on the map and its row lights up, or point at a row and the room turns from dark to bright, or from bright to dark. A room that is out of your view, or that the players can't see while "See as players" is ticked, appears as a ghost, to you alone. Opening a door doesn't show the room behind it: that is a separate choice.
6. **Hide an ambush.** Under "Tokens", open "Map tokens" at the bottom for the villagers that the map suggests. Click "Add" beside one. It starts hidden, and the players don't see it until you click the crossed-out eye beside its name, in a room they can see. Tokens are listed by room, and the eye beside a room's name hides everybody there at once. The list of rooms has the same eye beside "Player view", so that you can see who would be given away before you show a room.
7. **Lay down a blast.** Under "Regions", pick a shape and click where it goes. A cone or a line is then pointed, a wall goes from click to click, and "Paint" makes any other shape from squares. First choose your rule set under "Settings", so that each shape starts at a likely size and movement is counted your way. The players see it too, if it is in a room they can see. Click it to move it. For one that goes with a character, click their token and choose "Add an area round it".
8. **Add your own characters** with the "+" beside Tokens. Tick "Player controlled" for each player's character: those tokens come along to the next map you start, and stand together where that map has the players begin.

Then try another map. "Botched foyer" is the one that is badly made on purpose, to see how the app copes.

The game is kept in your browser as you play. "Session" saves it to a file, opens one, or starts again.

For a real game the TV has to be a second display, not a mirror of the GM's screen. On Windows, press Windows+P and choose Extend. Double-click the players' window for full screen.

## Add a map of your own

**If someone gives you a map,** drop its file anywhere on the GM's window. The app says what doesn't fit, if anything, and adds it to your list. To try it, use one of the files in [examples/](examples/).

**To make one,** give an AI your idea, or a flat map you already have, and a link to [docs/making-rooms.md](docs/making-rooms.md), or follow that page yourself. Claude can use 3D Builds; anything else that can save a `.glb` file works too. If the app finds something to put right, copy its report back to whoever made the map, and drop the mended file on the window again.

Your maps are kept in `my-maps/`, which updates never touch. `node tools/add-map.ts` does the same from the command line.

## Finding your way around

- [docs/requirements.md](docs/requirements.md): what it has to do, what is left out on purpose, and what may come later.
- [docs/design.md](docs/design.md): how it works, and why. Start here to change anything.
- [docs/making-rooms.md](docs/making-rooms.md): what a room needs, for anyone making one, with a page each for Claude using 3D Builds, for any other tool, and for the file that holds a map.
- `src/scene/SceneModel.ts` loads a scene and joins its rooms. `src/squares/` finds the squares and the routes between them. `src/game/Game.ts` is the state of play. `src/regions/` has the shapes for spells and blasts, and what each rule set makes of them. `src/gm/` is the GM's page, `src/players/` the players', and `src/board/` draws the board for both. `src/import/` reads maps and `src/check/` checks them, both for the page and for the commands in `tools/`.
- `scenes/` holds the maps that come with the app. `built/` and `source/` in Callindra Falls are what its rooms were made from; the app doesn't need them.
- `examples/` holds three of the maps again, each as one file, just as a maker hands it over.
- `npm test` checks the squares, routes, doors and rules on the real rooms, and the reading and checking of maps.

## Licence

[MIT](LICENSE).
