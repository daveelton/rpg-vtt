# How rpg-vtt works, and why

The user's decisions, and the conversation behind the first of them, are in [session-log.md](session-log.md). This describes what has been built on them.

## What it is, and isn't

A 3D tabletop for running a game: rooms to look at, with the ease of moving tokens on a 2D grid. It is for any scene and any rule set. It shows how far a token can go and what the way there costs, and refuses nothing.

It has no character sheets, dice, turns, fog of war or lines of sight. There is no server or login: it is made for a game around a TV, run from one computer.

## Squares

A square is a place to stand, with links to the squares that can be reached from it in one move. Stairs, slopes, galleries over floors and doorways between rooms are all only links. The game is played on these; the 3D model is how they are drawn. `SquareMap` is the central class.

**Nothing is set by hand.** `SquareFinder` works the squares out from the shape of a model, by asking where a figure could stand and walk:

- In each square of the room's grid, any surface with headroom can be stood on. The figure stands in the middle, or at the nearest clear spot, so a square can be shared with a column.
- Two squares link if a figure can get from one to the other without leaving the two of them.
- Places that can be reached are kept. That leaves out only things like the tops of outer walls, and the GM can still put a token there.

A model that doesn't fit the grid still has to be playable without stopping to fix it. "Botched foyer" is a deliberately bad map for testing that. There is no editor: when a real map turns up that doesn't work, decide then what is needed.

Leaves and grass are pushed through, not stood on. The finder knows them by the material the model gives each part.

## Moves

A move is easy, or challenging. It is challenging if it needs a **climb** (a lip above a step and up to head height) or a **squeeze** (narrower than a set width), or enters **a square the GM has marked**. It is the move that is challenging, not the place: getting onto a table is hard, standing on it isn't.

`Routes` finds the cheapest way. By default every second diagonal counts as two, and a challenging square uses double. Both are settings, as rule sets differ. An easy way is always offered if there is one, with a challenging one beside it when that is cheaper.

Each move is counted afresh, so two short diagonals cost one each. Whether that matters is for play to show.

## Scenes and rooms

A scene is a folder with a `scene.json`, saying where each room sits and which doors meet. It is read when the page loads, so adding a scene needs no change to the code. Each room keeps a grid of its own, as rooms' grids don't all line up, and `SceneModel` links them at their doors. Where floor is missing between two doors, a plain strip is added. It belongs to both rooms and is seen from either, so it isn't in the GM's list of rooms.

Rooms come from 3D Builds through `tools/cad-to-glb.mjs`. The originals are not to be changed.

## The game and its windows

`Game` is the state of play: tokens, rules, marked squares, and what is on show. Every change goes through it, and the views watch it. It knows nothing of the page, which is what lets it be copied, saved and sent.

- **The GM's window** (`GmWindow`) turns clicks into moves and has the panels.
- **The players' window** (`PlayersWindow`) is for the TV. It has a small game of its own, holding only what it is sent, and its own camera, moved with the mouse. A button in the GM's window snaps it to the GM's view, cut away in the same place. It doesn't follow the GM by itself: that was tried, and it gave away what the GM was up to.

The GM can take a room out of their own view and leave it in the players'. A dashed outline takes its place in the GM's window, red if the players can see the room and grey if not. The players never see the outlines.

A room starts hidden from the players. Showing it does not show the tokens in it, so an ambush isn't given away. What the players may not know about the game is left out of what is sent, not only of what is drawn. The exception is the 3D models: the players' window loads every room and doesn't draw the hidden ones, so that a room can appear at once.

The windows talk through the browser's `BroadcastChannel`. A server could carry the same messages, one set for each player; `Game` already records which players may see a room, though the page only offers everyone.

Games are kept in the browser, one for each map, and can be saved to files. Squares are written down by where they are, so a saved game survives changes to how squares are found.

## Known limits

- Finding squares takes a few seconds each time a map is opened, in each window. Left alone while there is no server to keep the results.
- Two GM windows open at once in one browser would both keep the game and both talk to the players' window.
- Tokens fill one square. Doors between joined rooms always stand open; other doors are shut, and none can be worked.
- A run that includes a die roll, as in SWADE, has to be typed in as its total.
- Three of the five Callindra Falls rooms are not placed yet.
- Where rooms sit, which doors meet, and how much floor is missing between them are all written in `scene.json` by hand. How that should work when users add rooms themselves is left until there is a case to try.

## Checking that it works

`npm test` checks squares, routes, joins, visibility and saved games, on the real rooms. How it looks and feels has to be judged by eye: run it, open the players' window beside it, and try "Botched foyer" as well as the good maps.
