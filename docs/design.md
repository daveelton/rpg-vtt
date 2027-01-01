# How rpg-vtt works, and why

What the app has to do, and what is left out on purpose, is in [requirements.md](requirements.md). This describes what has been built, and why it is built that way.

## Squares

A square is a place to stand, with links to the squares that can be reached from it in one move. Stairs, slopes, galleries over floors and doorways between rooms are all only links. The game is played on these; the 3D model is how they are drawn. `SquareMap` is the central class.

**Nothing is set by hand.** `SquareFinder` works the squares out from the shape of a model, by asking where a figure could stand and walk:

- A room's grid is read from the squares drawn on its floor, or starts at the room's origin if there are none.
- In each square of the grid, any surface with headroom can be stood on. The figure stands in the middle, or at the nearest clear spot, so a square can be shared with a column. Its tile then covers the clear ground beside the column.
- Two squares link if a figure can get from one to the other without leaving the two of them. It steps over narrow slots in the floor.
- Places that can be reached are kept. The tops of walls are not, even where rough rock could be climbed, as most walls are cut away to show the room and really go on up to the ceiling. A model can say so in the names of its parts. If none does, `HighPlaces` guesses: one solid piece, too high to climb to from the ground beside it. A cliff meant to be climbed in stages looks the same, so a map with one has to name its walls. Boulders and rubble higher than a single climb are left out too, whatever footholds they have. The GM can still put a token anywhere that was left out.

A model that doesn't fit the grid still has to be playable without stopping to fix it. "Botched foyer" is a deliberately bad map for testing that.

What is easy to climb can't be told from its shape, as shelves, railings and fences look like ladders. So the maker says it, with "climbable" in the name of the part: a ladder, rigging, vines, a bookcase. `Climbables` finds where somebody could get onto it, and links those squares to the nearest ones above or below. Recognising the word "ladder" by itself was dropped, as it leaves out everything else that is easy to climb and is a guess all the same. The map check asks about a ladder that isn't marked.

Leaves and grass are pushed through, not stood on. The finder knows them by the material the model gives each part.

## Moves

A move is easy, or challenging. It is challenging if it needs a **climb** (a lip above a step and up to head height) or a **squeeze** (narrower than a set width), or enters **a square the GM has marked**. It is the move that is challenging, not the place: getting onto a table is hard, standing on it isn't. "Show climbs and squeezes" marks those joins in red (`ChallengesView`). "Mark rough ground" is how the GM marks a square, for mud or rubble. A new game starts with the plainly uneven ones marked, such as the tops of boulders. `SquareFinder` tells those from stairs, slopes and tables by how far the ground strays from flat.

An **easy climb**, by something marked as climbable, is not a challenge. It counts by how far up it goes, and not by squares crossed, and each square's length of it uses a set amount of movement. Scrambling up beside it is still a challenge. A token can't stop partway up, as there is no square there.

`Routes` finds the cheapest way. By default every second diagonal counts as two, and a challenging square uses double. How movement is counted is a setting for the whole app, filled in by the rule set. An easy way is always offered if there is one, with a challenging one beside it when that is cheaper.

Each move is counted afresh, so two short diagonals cost one each. Whether that matters is for play to show.

## Scenes and rooms

`scenes/maps.json` lists the maps that come with the app. Each names a scene's folder, and may use only some of its rooms. People's own maps are the folders in `my-maps/`, which git ignores and the server finds by itself (`MyMaps`). One of their own takes the place of one that comes with the app if its folder has the same name. Three of those that come with the app are also in `examples/` as they were handed over. The treetop village isn't, because of its size. The folder in `scenes/` is what the app made of the file when it was added, so a change to one has to be made in both. The scene's `scene.json` says:

- which rooms there are, and where each one sits. A room's name is also the name of its files: a model, and a details file with its doors;
- any parts to leave out, such as a stair that two rooms both have;
- which doors meet, and whether floor is missing between them. A room can also be joined at an opening that has no door, or to whatever a door opens onto.

All of this is read when the page loads, so adding a scene needs no change to the code. `SceneModel` loads the rooms, lets each find its own squares on its own grid, and then links them at the doors, wherever a figure can walk across.

**The squares are kept once found** (`KeptSquares`), as finding them is nearly all the work of opening a map: 26 seconds for one of 3,600 squares, and under one when they have been kept. They go in a `squares` folder beside the rooms, which the server writes only for the GM's window on its own computer. That happens when a map is added, or the first time one is opened that has none. Each file has a mark made from everything its squares were found from. If that has changed, they are found and kept again. `KeptSquares.VERSION` is part of the mark, and has to be raised when the way of finding them changes. A test notices when it should be. Squares that come in somebody's zip aren't used. The maps that come with the app have theirs beside them already, so that a newcomer doesn't have to wait. After changing one of those maps, or the way squares are found, `node tools/keep-squares.ts` makes them again, and a test fails until it has been run.

Each room and each join has a file of its own. With a server, a player's computer could then be sent the squares of only the rooms it may see, and hold on to them until their mark changes.

**What finding squares needs is let go** once the map is open (`RoomSurfaces`, which can be read from the model again). Kept, it came to nearly all the memory the app used. Nearby spots share an answer, so how many are kept can tip a borderline case. Working them out without sharing was tried, and moved squares in about half of 33 maps.

Where floor is missing between two doors, a plain strip is added. It belongs to both rooms and is seen from either, so it isn't in the GM's list of rooms.

**A map is handed over as one file,** a zip that `MapFiles` reads. Its rooms are ordinary GLB files (`GlbConverter`) or exports from 3D Builds (`RoomConverter`). Both are turned into what the app itself reads: a GLB with every part directly under one node called `room`, which turns Z up into glTF's Y up, and a details file with the room's extent and its doors. [making-rooms.md](making-rooms.md) is the starting point for anyone making a map. It leads to a page for Claude sessions using 3D Builds, and to one for any other tool. They are kept short on purpose: they say only what the app needs, so as not to fight a tool's own instructions as those change, and grow only when a room comes back wrong.

**Adding a map** is done by dropping its file on the GM's window (`AddMap`), or with `tools/add-map.ts`. The page does the reading and checking, and sends the server the result to keep. The server takes that only from its own page, on the same computer, and keeps the last map replaced or removed under each name in `my-maps/.removed`. The server doesn't watch `my-maps/` for changes, because Windows can't move a folder while one inside it is watched or being read. `RoomPlacer` works out where each room sits: it moves the rooms, without turning them, so that the doors that meet lie against each other. A map with faults can still be added, because it may be good enough to play.

**Checking a map** happens whenever one is added. Whoever makes it, person or LLM, can do the same without opening the app (`tools/check-map.ts`). `RoomChecker` looks at each room alone, and `SceneChecker` at how they meet. Both use the squares that the app itself finds, so they can't disagree with it. The report keeps what gets in the way of play apart from what the app copes with, because makers without that second list set about rebuilding rooms that were already fine. Between the two is what only the maker can judge. A cave cut off by a high step was once listed as fine, and went unnoticed.

**Doors** start shut, and the GM opens and shuts them with a click. A shut door stops the squares a token can reach at the doorway, and `Door` says which moves it stands in the way of. The GM can still put a token on the other side, as nothing is refused. Which doors are open is part of the game. It has nothing to do with which rooms are shown: opening a door reveals nothing by itself, and a room can be shown with its door shut. A door belongs to the room it opens into, but is drawn whenever either of its rooms is, or there would be a hole in the wall. A door made in both rooms is taken as one (`DoorModel`), unless there is floor between the two. Only a door in plain sight can be clicked, so that one under a gallery isn't opened by accident. From above, where the wall hides them, doors are drawn as on a floor plan (`DoorsView`).

A map can come with **map tokens** (`Marker` in the code): names and places that its maker suggests for tokens. They are a list in a file of their own, not part of the model. They are listed by room under "Map tokens" in the GM's window, and show as faint names on the board while that is open and in view. The GM can make hidden tokens from any of them, as many as the fight needs, or ignore them. A name already in play gets a number after it. The players' window never reads the file.

**Where the players start** is an entry in the same list, marked as such. It is one place, as a map can't know how many players there are. `Cluster` finds squares for them round it: the nearest by an easy way, not through a shut door, with a gap between them unless the place is cramped. Without one they start at the front. The entry also shows among the map tokens, where "Bring here" gathers the players there again, in any game. That is one thing to undo and doesn't count as a move.

How many players there are comes from `Party`: the player-controlled tokens as they were when one was last added, changed or removed, on whatever map. A new game starts with the same ones, by name, colour and ranges. They are kept in the GM's browser. Opening an older game doesn't change them, so that a look at an old map doesn't lose anyone.

## Regions

What they are for, and what was decided about them, is in [specs/regions.md](specs/regions.md). Regions are part of the game (`Game`), so they are saved, sent and undone like the rest of it. The one being placed or adjusted is a clone that `RegionTool` works on. It goes into the game when it is in place, or when a slider is let go. So a half-placed region is never saved or seen by the players, and dragging a slider is one thing to undo. While one is in hand, Undo takes back its last point or stroke of paint.

**It shows, and decides nothing.** The shape is drawn as coloured glass. Squares it crosses are shaded, and a token is tinted where it is inside, with a bright line where the shell cuts it. Nothing says who is caught, as rule sets differ on what being partly inside means. A square is shaded strongly where its ground is inside, and faintly if the shape only enters the space of a figure standing there. Regions go through walls, because the app can't tell what a wall would stop: most are cut low to show the room.

**Most shapes are an outline on the floor with a height** (`Outline`, `Prism`): cubes, cylinders, walls, and any other shape, which is made by painting its squares. Each painted square is measured from its own floor, so stairs and galleries work. Drawing an outline freehand was left out, as it is slow in the middle of a game, and on stairs it isn't clear which floor its height is from. Spheres, cones and lines are shapes of their own. The last two are aimed, and can slope up to another storey. A region may have several pieces, and `Volume` is all of them together.

The same sums are done twice: in each shape's `outside`, to find the squares, and on the graphics card in `VolumeShading`, for the exact cut on any surface. A change to one needs the same change to the other. The tests cover only the first, so look at the second.

**Where it goes.** A click on a region picks it up. Anything else under the pointer comes first, as so much can be inside one, and of several regions the smallest is taken. A region snaps to the middles and corners of squares, as rule sets differ on which. It can also be held where nobody can stand, such as under a column, in line with the square next to it and level with its ground. A cone or a line that is moved is pointed again. A cube goes only where it fits the squares, unless it is turned. A cone or a line pointed almost straight, or almost corner to corner, is made so.

**How far it moves** is shown while it is moved, and kept with it as its last move (`Region.distanceFrom`). Height isn't counted, so a gallery overhead is no distance away. Like a token's, each move is counted afresh from where the region last lay. The players aren't sent it.

**What the players see of one.** They see all of it if every place it is held by is in a room they can see. If it is held out of sight but reaches into such a room, they see only the squares it reaches there, as a flat patch. That patch is all that is sent, so it can't be traced back. A blast behind a shut door therefore shows on the players' side of the wall; the GM can hide any region, even before placing it. Its name is never sent. The GM sees fainter those that the players don't see.

**A region that is carried** is held to the middle of its owner's square. Only a shape that is all round one place can be: a sphere, a cube, a cylinder or a ring. The players see it only when they see the token. Otherwise it would give a hidden token away, even by the squares it reaches. While the token glides, both windows draw the region where the token is at that moment, though the game has it at the end of the move already. "Add an area round it" makes one of a likely size. D20 rules measure such an area from the edge of the creature's space, so its radius is half a square more than they say.

**The rule set** is a setting for the whole app (`Settings`), kept in the browser. `RuleSet` says what each shape starts as, what it is called, which sizes are on show, and which shapes are offered first. The rest is folded under "Advanced", so that a GM sees only what they are likely to need. The D20 sizes and order come from the shapes of the spells and monsters in the free D&D rules. The Savage Worlds ones are the printed templates. A region keeps the rules it was made for when the setting is changed.

Choosing a rule set also fills in how movement is counted (`RuleSet.rules` and `ranges`), and each of those can then be changed. They hold for every map, so the map that is open follows at once, and any other when it is next opened. A saved game still writes them down, as the players' window needs them. For D&D 5e every diagonal is one square, as counting every second one as two is optional there. Nothing official was found for Savage Worlds, so it keeps the usual count.

## The game and its windows

`Game` is the state of play: tokens, regions, rules, marked squares, open doors, and what is on show. Every change goes through it, and the views watch it. It knows nothing of the page, which is what lets it be copied, saved and sent.

- **The GM's window** (`GmWindow`) turns clicks into moves and has the panels. The top one has four tabs (`TopTabs`): Map, View for what shows and where from, Settings for what holds on every map, and Session for the game. The side one has three (`SideTabs`) for what is used in play: Tokens, Regions and Rooms. Clicking a token or a region on the map opens its tab. Pointing at a room doesn't, as that happens all the time. Map tokens are folded away under the tokens and not mixed in with them, or a suggestion would look like a hidden token. Marking rough ground goes on while another tab is open, so that the view can be cut away meanwhile. Its Undo takes back the last thing done, of any kind. A token's own takes back its last move, whatever has been done since. Neither outlasts a refresh of the page. On a phone the panels move out of the way of the board, but there is no pointing with a finger, so a move is made without seeing the way first.
- **The players' window** (`PlayersWindow`) is for the TV. It has a small game of its own, holding only what it is sent, and its own camera, moved with the mouse. It opens on the first rooms shown to the players, and stays put as more are shown. Two buttons in the GM's window move it: one snaps it to the GM's view, cut away in the same place, and the other centres it on all the rooms the players can see. It doesn't follow the GM by itself: that was tried, and it gave away what the GM was up to.

**Moving the 3D view goes by the map** (`GroundControls`). three.js measures every move by the distance to the point its camera turns about. Zooming in crept up on that point and stopped there, with dragging slower and slower. That point is now put on what is seen each time the view is taken hold of: under the pointer to zoom or drag, and in the middle of the window to turn. Zooming goes towards the pointer, or the middle of the window if that is chosen in the settings, from above too. It stops 2 m short. Zooming out stops before the map is too far off to be drawn. The right button drags the ground with the pointer, at the same height.

**The squares show only when they are of use:** while the pointer is on a room, while a token or region is in hand, and while the GM is placing something, marking rough ground or looking for places nobody can get to. Otherwise the map is left clear, hatching and all. The players' window goes by its own pointer, and by whether a token of theirs is in hand. It isn't told where the GM's pointer is. A grid that is part of a room's model always shows.

**From above,** every step and ledge is a level top in the same light, so stairs looked like plain floor. `LedgesView` therefore draws the edges: it finds how high each point of the picture is, and where that jumps by more than 8 cm it puts a light line on the upper side and a shade on the lower one. Ground that is walked on is told from the rest by lying at the level of a square and having room for a foot. Furniture, rocks and walls are outlined more faintly (`FAINT`), as the stairs were lost among them when all were alike. Something with squares on top of it, such as a low glass case, counts as ground. A stair whose steps are each a separate part with less than half a square metre of tread is drawn faintly. The lines grow fainter further out, and steps too small to be told apart aren't marked.

The GM can take a room out of their own view and leave it in the players'. A dashed outline takes its place in the GM's window, red if the players can see the room and grey if not. The players never see the outlines.

**The map and the list of rooms point to each other** in the GM's window. Pointing at a room marks its row and names it at the bottom left, as the row may be scrolled out of sight. What counts is the nearest part of a room under the pointer, so a tree's bark names the level it belongs to, and something that joins two rooms names both. Pointing at a row draws that room the other way, bright for dark or dark for bright. Every room then changes visibly, whatever is on show, and it is what ticking "Player view" would do. A tick ends it until the pointer comes back, or the room would at once look the opposite of what was chosen. A room that is out of view, because the GM has hidden it or is seeing as the players do, appears as a ghost instead: a see-through copy with a blue glow (`GhostsView`), without its tokens or squares. The room itself stays hidden, so nothing else takes it for one on show. The players' window is told nothing of any of this.

A room starts hidden from the players. Each token says for itself whether it is hidden. The list of tokens has them by room, with an eye beside each, and one beside the room's name that sets all of them at once. It is half shut when some are hidden and some aren't, and a click then hides the rest: what the players have once seen can't be taken back. One undo puts back whichever were shown and hidden before, for a room or for all the rooms at once, so that a slip doesn't cost a careful choice. The list of rooms has that same eye beside "Player view", as the time to check is just before showing a room. That is no setting of the room's own, so that showing a token always works and nothing else has to be found first. Where the players can't see a room, the list says so above its tokens. The players' own tokens are a group by themselves. Tokens other than the players' start hidden, so that showing a room doesn't give an ambush away. In older games the room had a setting too, and what it kept out of sight is hidden when one is opened. What the players may not know about the game is left out of what is sent, not only of what is drawn. The exception is the 3D models: the players' window loads every room and doesn't draw the hidden ones, so that a room can appear at once.

The windows talk through the browser's `BroadcastChannel`. The GM's and the players' each have one to speak on, and hear only the other's. When they shared one, GM's windows answered each other without end: three, left open for three quarters of an hour, used up a Mac's memory and froze it. A server could carry the same messages, one set for each player; `Game` already records which players may see a room, though the page only offers everyone.

Games are kept in the browser, one for each map, and can be saved to files. Squares are written down by where they are, so a saved game survives changes to how squares are found.

## Known limits

- Checking a map finds its squares once or twice over, so adding a large one is slow: 18 seconds for 1,800 squares, and 46 for 3,600. The page can't respond meanwhile.
- Two GM windows open at once in one browser would both keep the game and both talk to the players' window.
- Tokens fill one square.
- There can be sixteen regions at once.
- Cones, lines, walls along a path and paintings can't be carried by a token. A painting can't be moved either, only painted again.
- A region moved by hand jumps to its new place in the players' window. Only carried ones glide.
- While squares are being painted, dragging with the left button paints and doesn't turn the view.
- Moves aren't added up. The box at the bottom left says how far a token last moved, for working out what is left when a move is split. So does the token's form, where that move can be taken back by itself, whatever has been done since.
- A run that includes a die roll, as in SWADE, has to be typed in as its total.
- Which doors meet is written by hand, by whoever makes the map. Rooms can't be turned, only moved.
- Maps can be added only while the app is served by Vite, as with `npm run dev`. Something has to keep the files.

## Checking that it works

`npm test` checks squares, routes, joins, doors, visibility and saved games, on the real rooms, how maps are read, placed and checked, the shapes of regions, and what players may see of them. How it looks and feels has to be judged by eye: run it, open the players' window beside it, and try "Botched foyer" as well as the good maps.

For faults that nobody has thought of, have an agent make a new map from the instructions alone, and add it. [testing-with-new-maps.md](testing-with-new-maps.md) says how.
