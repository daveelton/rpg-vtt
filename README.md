# rpg-vtt

A 3D tabletop for running a roleplaying game round a TV. The GM moves tokens around 3D rooms with a click, and the players see only what the GM shows them. It is for any scene and any rule set.

![The GM's window, with all five rooms of Callindra Falls](docs/images/gm-window.png)

It is early days: made for one computer with a TV as a second screen, and tried on a Mac and on Windows 11. "Callindra Falls" is an example to explore. You can add maps of your own, with rooms made by Claude in 3D Builds.

## Get it running

You need [Node.js](https://nodejs.org) 22.18 or newer. In the project's folder:

```sh
npm install
npm run dev
```

Then open http://localhost:5180. The first map takes several seconds to load.

**On Windows,** if PowerShell says that running scripts is disabled, type `npm.cmd` in place of `npm`.

If you use Claude Code, you can point it at this repository and ask it to do this for you.

## Things to try

1. **Look around.** Drag to turn, right-drag to move, scroll to zoom. Try "From above", and "Cut away above" to see under the galleries.
2. **Move a token.** Click one: green squares are within its move, blue within its run. Point at a square to see the way there, then click to go. Nothing is out of bounds, and Undo takes it back.
3. **Find a hard way.** Some moves need a climb or a squeeze. Where that is a shortcut, both ways are offered. "Show climbs and squeezes" marks them all in red.
4. **Show the players a room.** Everything starts hidden. Click "Open players' window", drag the tab to a window of its own, then tick rooms under "Player view".
5. **Hide an ambush.** The players don't see the guards until you tick "Players see tokens", and you can hide any one of them.
6. **Add your own characters** with the "+" beside Tokens. "Botched foyer" also suggests some, under "Map tokens". That map is badly made on purpose, to see how the app copes.

The game is kept in your browser as you play. "This game" saves it to a file, opens one, or starts again.

For a real game the TV has to be a second display, not a mirror of the GM's screen. On Windows, press Windows+P and choose Extend. Double-click the players' window for full screen.

## Add a map of your own

Ask Claude to make one, giving it your idea and a link to [docs/making-rooms.md](docs/making-rooms.md). It hands back a folder. Then, in this project's folder:

```sh
node tools/add-map.ts /path/to/that/folder
```

This says what doesn't fit, if anything, and adds the map. Refresh the GM's window and choose it from the list. If something needs mending, give the report to whoever made the map, then add it again. Your maps are kept in `my-maps/`, which updates never touch.

## Finding your way around

- [docs/design.md](docs/design.md): how it works, and why. Start here to change anything.
- [docs/making-rooms.md](docs/making-rooms.md): what a room needs, for anyone making one, with a page each for Claude using 3D Builds and for the file format.
- [docs/session-log.md](docs/session-log.md): what was decided along the way.
- `src/scene/SceneModel.ts` loads a scene and joins its rooms. `src/squares/` finds the squares and the routes between them. `src/game/Game.ts` is the state of play. `src/gm/` is the GM's page, `src/players/` the players', and `src/board/` draws the board for both. `src/check/` and `src/import/` are behind the two commands in `tools/`, which check and add maps.
- `scenes/` holds the maps. `built/` and `source/` in Callindra Falls are what its rooms were made from; the app doesn't need them.
- `npm test` checks the squares, routes and rules on the real rooms.

## Licence

[MIT](LICENSE).
