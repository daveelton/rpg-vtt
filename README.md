# rpg-vtt

A 3D tabletop for running a roleplaying game round a TV. The GM moves tokens around 3D rooms with a click, and the players see only what the GM shows them. It is for any scene and any rule set.

![The GM's window, with all six rooms of Callindra Falls](docs/images/gm-window.png)

It is early days: made for one computer with a TV as a second screen, and tried on a Mac and on Windows 11. It comes with five maps to explore, and "Callindra Falls" opens first. You can add maps of your own, made with Claude, Blender or any other 3D tool.

![The treetop village, with its great tree, platforms and rope walkways](docs/images/treetop-village.jpg)

Choose "The treetop village" to see what a flat map can't show: six floors straight above each other inside a great tree, a stair winding round the outside, and rope walkways that cross at different heights. Untick the top floors under "Rooms" to look into the ones below.

## Get it running

You need [Node.js](https://nodejs.org) 22.18 or newer, and nothing else. Blender is only one way to make maps of your own: neither the app nor its scripts use it.

In the project's folder:

```sh
npm install
npm run dev
```

Then open http://localhost:5180. The first map takes several seconds to load. Each map is slow only the first time, and the treetop village, the largest, takes about 20 seconds.

**On Windows,** if PowerShell says that running scripts is disabled, type `npm.cmd` in place of `npm`.

If you use Claude Code, you can point it at this repository and ask it to do this for you.

**To update,** run `git pull`, then `npm install`, and start the app again. If you downloaded it as a zip, download it again and copy your `my-maps` folder into the new one before you delete the old. Games are kept in your browser, so they carry on.

## Things to try

1. **Look around.** Drag to turn, right-drag to move, scroll to zoom in on what the pointer is over. Under "View" at the top, try "From above", and "Cut away above" to see under the galleries.
2. **Move a token.** Click one: green squares are within its move, blue within its run. Point at a square to see the way there, then click to go. Nothing is out of bounds. Undo takes back the last thing done, and the token's form on the right has an Undo for just its own last move.
3. **Open a door.** Click it, and again to shut it. A token can't be led through a shut one, though you can still put it on the other side. The box at the bottom left says how far a token last moved.
4. **Find a hard way.** Some moves need a climb or a squeeze. Where that is a shortcut, both ways are offered. "Show climbs and squeezes" marks them all in red. Hatched squares are rough ground, which costs more to enter: "Mark rough ground", under "Map", adds or clears them.
5. **Show the players a room.** Everything starts hidden. Under "View", click "Open players' window", drag the tab to a window of its own, then tick rooms under "Player view". To tell which room is which, point at one on the map and its row lights up, or point at a row and the room turns from dark to bright, or from bright to dark. A room that is out of your view, or that the players can't see while "See as players" is ticked, appears as a ghost, to you alone. Opening a door doesn't show the room behind it: that is a separate choice.
6. **Hide an ambush.** The players don't see the guards until you tick "Players see tokens", and you can hide any one of them.
7. **Lay down a blast.** Under "Regions", pick a shape and click where it goes. A cone or a line is then pointed, a wall goes from click to click, and "Paint" makes any other shape from squares. First choose your rule set under "Settings", so that each shape starts at a likely size and movement is counted your way. The players see it too, if it is in a room they can see. Click it to move it. For one that goes with a character, click their token and choose "Add an area round it".
8. **Add your own characters** with the "+" beside Tokens. "Botched foyer" also suggests some, under "Map tokens". That map is badly made on purpose, to see how the app copes. Tick "Player controlled" for each player's character: those tokens come along to the next map you start, and stand together where that map has the players begin.

The game is kept in your browser as you play. "Session" saves it to a file, opens one, or starts again.

For a real game the TV has to be a second display, not a mirror of the GM's screen. On Windows, press Windows+P and choose Extend. Double-click the players' window for full screen.

## Add a map of your own

**If someone gives you a map,** drop its file anywhere on the GM's window. The app says what doesn't fit, if anything, and adds it to your list. To try it, use one of the files in [examples/](examples/).

**To make one,** give an AI your idea and a link to [docs/making-rooms.md](docs/making-rooms.md), or follow that page yourself. Claude can use 3D Builds; anything else that can save a `.glb` file works too. If the app finds something to put right, copy its report back to whoever made the map, and drop the mended file on the window again.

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
