# rpg-vtt

A browser-based 3D virtual tabletop: 3D rooms to look at, with the simplicity of moving tokens on a 2D grid. It is for any game and any scene. "Callindra Falls", from a SWADE game, is the first test case.

**Start with [docs/session-log.md](docs/session-log.md).** It has the decisions so far, what is done, what comes next, and the conversation behind it.

## What is here

- `docs/session-log.md`: handover and conversation log
- `tools/cad-to-glb.mjs`: converts a room export to GLB plus metadata (Node only, no packages)
- `scenes/callindra-falls/scene.json`: how the rooms fit together (a first draft)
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

Click a token to pick it up: green squares are within its move, blue within its run. Point at a square to see the way there, and click to go. The panel on the right adds and changes tokens, chooses what the players can see, and sets the rules for counting moves. Nothing is saved yet, so a refresh starts again.

"Botched foyer" is a deliberately bad map, made by `tools/botch-foyer.mjs`, for seeing how squares cope when a model doesn't fit the grid. `npm test` checks the squares, routes and moves on the real rooms.

## How it fits together

- `src/scene/SceneModel.ts` is the entrypoint: it reads a scene's `scene.json`, loads its rooms and joins them at their doors.
- `src/squares/SquareMap.ts` is the centre of it: the squares, what each links to, and the routes between them. `SquareFinder` works them out from a model's shape.
- `src/room/` holds one room: its model, and the questions a figure asks of its surfaces (can I stand here, can I walk or climb there).
- `src/game/Game.ts` is the state of play: the tokens, the counting rules, what the players may see, and every change to them. It knows nothing of the page.
- `src/gm/GmWindow.ts` is the GM's page. It turns clicks into moves in the game, and the views beside it draw the result.

To add a scene, make a folder in `scenes/` with a `scene.json` and a `rooms/` folder of converted rooms, and list it in `scenes/maps.json`.
