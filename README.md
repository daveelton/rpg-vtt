# rpg-vtt

A browser-based 3D virtual tabletop: 3D rooms to look at, with the simplicity of moving tokens on a 2D grid. It is for any game and any scene. "Callindra Falls", from a SWADE game, is the first test case.

**Start with [docs/design.md](docs/design.md)** for how it works and why. [docs/session-log.md](docs/session-log.md) has the user's decisions, and the conversation the project began with.

## What is here

- `docs/design.md`: how it works, and why
- `docs/session-log.md`: the user's decisions, and the first conversation
- `docs/making-rooms.md`: the starting point for anyone making a room, with a page each for 3D Builds and for the file format
- `tools/cad-to-glb.mjs`: converts a room export to GLB plus metadata (Node only, no packages)
- `scenes/callindra-falls/scene.json`: where the rooms sit, and which doors meet
- `scenes/callindra-falls/rooms/`: converted rooms, a `.glb` and a `.json` each
- `scenes/callindra-falls/built/`: the 3D Builds exports that the converter reads
- `scenes/callindra-falls/source/`: copies of the original Partdown (CAD text) files, for reference

## Convert a room again

```sh
node tools/cad-to-glb.mjs scenes/callindra-falls/built/main-hall.json.gz scenes/callindra-falls/rooms/main-hall
```

## Try it

```sh
npm install
npm run dev
```

Then open http://localhost:5180. To keep it running in the background, start it with `tmux new-session -d -s rpg-vtt 'npm run dev'` instead, and stop it with `tmux kill-session -t rpg-vtt`.

Click a token to pick it up: green squares are within its move, blue within its run. Point at a square to see the way there, and click to go. The panel on the right adds and changes tokens, chooses what the players can see, and sets the rules for counting moves. "Open players' window" opens a clean view in a new tab, to drag out and put on a TV: it shows only what has been shown to the players. It has its own view, moved with the mouse. "Snap players' view to this one" makes it match yours, and "Centre players' view on visible rooms" fits in everything they can see. The TV has to be a second display, not a mirror of this one.

Each map's game is kept in the browser as you play. "This game" saves it to a file, opens one, or starts again.

"Botched foyer" is a deliberately bad map, made by `tools/botch-foyer.mjs`, for seeing how squares cope when a model doesn't fit the grid. `npm test` checks the squares, routes and moves on the real rooms.

## How it fits together

- `src/scene/SceneModel.ts` is the entrypoint: it reads a scene's `scene.json`, loads its rooms and joins them at their doors.
- `src/squares/SquareMap.ts` is the centre of it: the squares, what each links to, and the routes between them. `SquareFinder` works them out from a model's shape.
- `src/room/` holds one room: its model, and the questions a figure asks of its surfaces (can I stand here, can I walk or climb there).
- `src/game/Game.ts` is the state of play: the tokens, the counting rules, what the players may see, and every change to them. It knows nothing of the page.
- `src/gm/GmWindow.ts` is the GM's page, and `src/players/PlayersWindow.ts` the players'. Both draw the board with the views in `src/board/`.

[docs/design.md](docs/design.md) explains how these work and why.

To add a scene, make a folder for it in `scenes/` and list it in `scenes/maps.json`. [docs/room-files.md](docs/room-files.md) says what goes in it.
