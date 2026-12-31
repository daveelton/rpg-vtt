# Session log: planning the 3D tabletop

What was decided for the app, and what was known about the first models, starting from a planning conversation between the user and Claude on 30 December 2026.

## The idea

Replace Roll20 for maps, movement and positioning, using 3D rooms instead of flat maps. Browser-based. Eventually a server with GM and player logins. It must work for any scene and system: the user runs SWADE (Savage Worlds Adventure Edition) and D&D 5e 2024. Callindra Falls is only the first test case, so nothing in the app should be specific to it.

**The next test is in person, around a TV.** So version one needs no server and no logins.

## Decisions the user made

1. **No dragging.** Click a token, see its movement ranges, click a square, and it moves there.
2. **Show movement, don't police it.** Show how far and by what route. Never block a move for being too far.
3. **Squares are laid over the 3D surfaces**, per level, including stairs and uneven ground such as caves. Playing should feel as simple as a 2D map.
4. **Rooms connect** at doors, edges or entries, and more than one can be shown at once. Switching between separate models broke the flow of the game.
5. **Visibility is per room:** the GM makes a room visible to one player or to all. No fog of war and no automatic sightlines; the group never uses them in Roll20.
6. **Hide non-player tokens room by room** (changed in Claude Code, from one switch for all). A table of rooms has three ticks each: in the GM's view, in the players' view, and whether players see the tokens there.
7. **"Peek" is out of version one** (a brief look into a hidden room through a door). Revisit it once the rest hangs together.
8. **The project is general.** The user rejected a Callindra-specific name.
9. **No hand editing of squares** (decided later, in Claude Code). The user sees two cases: a map that isn't quite perfect should still run a game without pausing to fix it; and a GM testing maps before a session needs to be told where things don't fit, to accept it or pass it back, probably to the Claude session that made the model. Don't design for either yet: wait for a map that doesn't fit, try it, then define the requirements.
10. **Move and run have a default for the whole game**, which a token's own numbers override (decided in Claude Code). In SWADE the run is partly a die roll, so tokens often differ, and how to set that well is still to be worked out.
11. **Challenging moves are named and counted, not judged** (decided in Claude Code). A climb, a squeeze or a square the GM has marked is challenging. Every second diagonal counts as two, by default.
12. **The players' window has its own camera** (decided in Claude Code, instead of following the GM's with a freeze button). One button in the GM's window snaps it to the GM's view. Following gave away what the GM was doing.
13. **A map is one file, dropped onto the GM's window** (this and the rest decided in Claude Code). Rooms can come from any 3D tool, not only from Claude in 3D Builds. Examples are added in the same way, and aren't in the list to begin with.
14. **The maker of a map can check it without opening the app,** and is told what matters apart from what is fine as it is.
15. **Nobody stands on top of a wall that would really go on up to the ceiling.** The maker can say which those are.
16. **Doors start shut, and the GM opens them.** Opening a door and showing a room are separate choices. There are no locks.
17. **A door is made only in the room it opens into,** so that rooms made by different people agree.
18. **No turns, and no adding up of split moves.** The GM is told how far a token last moved, and does the sum.
19. **A token's form shows its state, with its settings folded away.** How a run is decided (set, by dice, or asked each time) is to go in there later. Each token's last move can be undone by itself, and the GM's Undo stays.
20. **Uneven ground, such as the top of a boulder, starts out marked as rough.** The GM can change it.

## Worked well in the playtest, so keep

- Seeing the map in 3D, and zooming around it to judge line of sight by eye.
- Positioning the camera outside a room, looking in, to show what a character glimpses through a door.

## Claude's proposals, not explicitly confirmed

The user raised no objection to these, but did not specifically agree to them either.

- **Data model:** a square is a node with a position, a height and links to its neighbours. Stairs, slopes and doors between rooms are then all just links. One flat grid draped from above cannot work, because galleries sit over floors.
- **Each room keeps its own grid**, and rooms link only at their doors. The rooms' grids do not all line up.
- **Squares are generated** from the model's surfaces.
- **Two ranges per token** (such as move and run/dash), set in squares so they suit either system. They bend around walls.
- **Two windows on one computer:** a GM window with controls and a clean player window to cast. (See decision 12 for the cameras.)
- **Each token can also be hidden individually**, besides the switch for all.
- **Walls fade** when they block the view into a room behind.
- **A top-down button** for the Roll20 feel.
- **Store per-player room visibility now**, though only "everyone" matters on a TV.
- **Leave character sheets, dice and rules automation in Roll20** at first.
- **Libraries:** three.js for the viewer. Later, Node and WebSockets for a server that owns the state and never sends hidden things to players. No framework or build tool has been chosen.

## Status

**Step 1, converting the models, is done** for all five rooms, not just the two planned. It was the main technical unknown.

- 3D Builds can export a fully built design as JSON, with every part's mesh, placement, colours and door hinges. Those exports are in `scenes/callindra-falls/built/`.
- `tools/cad-to-glb.mjs` (now `.ts`) turned one into a GLB and a metadata file. It leaves out the 94 counters and trays that were built into the models, since tokens now belong to the app.
- Checked by loading rooms in three.js in headless Chrome: all five were looked at, and colours, stairs, glass and opening doors came through correctly.
- See `docs/images/foyer-and-hall-joined.png`.

This was written before the app was begun. For what exists now, see [design.md](design.md).

| Room | Parts | Triangles | Moving doors | GLB |
|---|---|---|---|---|
| lift-lobby | 41 | 80,426 | 9 | 1.0 MB |
| grand-foyer | 53 | 284,648 | 6 | 2.3 MB |
| main-hall | 94 | 169,772 | 6 | 2.5 MB |
| backstage | 45 | 42,830 | 4 | 0.9 MB |
| staff-passages | 36 | 21,352 | 6 | 0.6 MB |

## Next steps, as they were then

2. **Lay the squares** on the foyer and main hall, including stairs, stage and galleries. Join the two rooms, with the missing strip of floor between them.
3. **GM window:** click to move with route and distance, two ranges per token, room and token visibility, top-down view. The user can first try the feel of movement here, so stop for feedback.
4. **Player window** for the TV, plus saving and resuming a session.
5. **Add the other three rooms** once the first two feel right.

## Facts about the models

Coordinates are in metres in each room's own axes: X right, Y away from the front, Z up. The GLB's root node, `room`, turns this into glTF's Y up, so nodes beneath it keep these coordinates. The metadata files use them too.

- **Squares are 2 m.** D&D uses 5 ft (about 1.5 m), so count squares and label them per system rather than measuring metres.
- **Levels:** floor at 0, stage at 1.2, galleries and landings at 4.9.
- **Foyer and hall:** place the hall at y +38 from the foyer. That comes from the upstairs passages, which connect to both. It leaves 4 m (two squares) between the foyer's inner doors and the hall's main doors, with no floor modelled.
- **The staff passages are drawn with their floor at 0**, but belong at 4.9.
- **The staff passages' grid is 0.4 m off** the foyer's along X. Their two foyer doors are also each 0.4 m nearer the centre than the foyer's upper doors, so no single placement lines up both.
- **Foyer stairs** run from x 8.5 to 11.5 (mirrored on the left), so they are 1.5 squares wide and straddle the grid lines. Each is about 7.6 m long and climbs 4.9 m. Proposed: two squares wide by four long.
- **Main hall gallery stairs** are the same size, from x 20.5 to 23.5, down from the back of each gallery.
- **The stage** has six steps at each end, and a bowed front edge that cuts through squares.
- **Tall walls:** each room has full-height walls at the back and left. The right wall is cut to 1 m, and the front is a flat line on the floor. The foyer's back wall is 8.5 m high, so it stands between the usual camera angle and the hall.
- **The staff passages stand on a solid block** (part `block`, "Building below, cut away") that stands in for the rooms underneath. Hide it when the rooms are shown together.
- **The staff stair is modelled twice**, in the lift lobby and in the staff passages. Hide one.
- **Doors:** in a room's metadata, each door has its hinge line or slide direction, and limits in degrees or metres. The second leaf of a pair names the one it `follows`, with a `ratio`.
- **Low doors:** some doors are cut to 1 m high to match the cut-away walls, so the same doorway can look different from each side.
