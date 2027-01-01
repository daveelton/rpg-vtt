# What rpg-vtt has to do

**This is a virtual tabletop, not the game.** It takes the place of the map and the miniatures, and the people at the table know the rules and apply them.

The requirements, at a high level. Everything here is built, except what is under "Later". How it works is in [design.md](design.md).

## Who it's for

A GM and players round a TV, who want to see the map in 3D and still move about it as easily as on a flat one. It takes the place of a tool like Roll20 for maps, movement and positions, and leaves the rest of the game where it is.

- It suits any rule set and any setting. It was first wanted for Savage Worlds (SWADE) and D&D 5e.
- One computer runs it all: a window for the GM, and one for the players on the TV.
- Friends can get it running on a Mac or on Windows without being programmers, by asking an AI to do it if they like.

## What it must do

**Movement**
- Click a token, then a square, and it goes there. Nothing is dragged, on any level, stair or uneven ground.
- Show how far the token can move and run, the way it would take, and what that costs.
- Point out what is hard about a way: a climb, a squeeze or rough ground. What that means is up to the GM and the rule set, so how it is counted can be changed.
- Let the map say what is easy to climb, such as a ladder or rigging. It is a way like any other, only slower.
- Say how far a token last moved, and let that move be taken back.

**What the players see**
- The GM shows and hides whole rooms, and the tokens in them separately, so that an ambush isn't given away.
- Several rooms can be on show at once, joined where they meet. Changing from one model to another broke the flow of the game.
- Each window has its own camera. The GM can bring the players' view to their own, for a glimpse through a doorway, but it never follows by itself, as that gives away what the GM is up to.
- The GM can clear a room out of their own view, and is still reminded that it is there.
- The GM can tell which room on the map is which in the list, from either one.

**Areas for spells and blasts**
- Lay a see-through shape on the board, and show the squares it crosses and where it cuts through tokens. Who is caught is for the people at the table.
- Offer every shape that the games need: spheres, cones, cubes, cylinders, lines and walls, and any other by painting its squares.
- Start each one as the rule set in use has it, showing only what a GM is likely to change.
- Players see them in rooms they can see, and never in a way that gives away a hidden token.
- Let a token own one, so that whoever runs the token runs it too. It can go where the token goes, or stay until it is moved. See [specs/regions.md](specs/regions.md).
- Save them and undo them like everything else.

**Doors** start shut, and the GM opens and shuts them. A shut door stands in the way of a move.

**Saved games.** A game is still there when the page is opened again, and can be kept as a file.

## Principles

- **Show, don't refuse.** The app says how far and how hard. The GM can still put a token anywhere.
- **Make the best of an imperfect map.** A game shouldn't have to stop while a map is mended.
- **No editing squares by hand.** They come from the shape of the model. An editor is worth thinking about again only if a real map can't be played without one.
- **The GM decides each thing separately.** Opening a door doesn't show the room behind it, and showing a room doesn't show who is in it.
- **Keep it simple.** Leave a sum or a ruling to the people at the table until play shows that they need help with it.

## Maps

- Anyone can make a map, by hand or with an AI, using any 3D tool that saves a common format. Nothing in the app is specific to one scene.
- The instructions for makers stay short, and grow only when a map comes back wrong.
- A map is one file, dropped on the GM's window.
- The maker can check a map without opening the app. The GM sees the same report before adding it, and can accept what doesn't fit or send the report back to be put right.
- The report keeps what gets in the way of play apart from what is fine as it is, so that good rooms aren't rebuilt.
- A map can suggest tokens and where they start. The GM can use them, as many times as they like, or ignore them.
- A map can say where the players start, as one general place. However many there are gather round it, and the same players come along from map to map.

## Left out on purpose

- **Character sheets, dice and automatic rules.** These stay on paper, or in the tool the group already uses.
- **Fog of war and lines of sight.** Showing whole rooms is enough, and people judge what can be seen by looking round the map.
- **Turns, and adding up a move made in parts.** The distance last moved is enough to work it out.
- **Locks on doors.** The GM knows which are locked.

## Later

- **A server,** so that players can use their own computers, each with their own camera, and a room can be shown to only some of them. This is the likely route once playtesting in person, round one screen, is done. Until then nothing is built for it, but a choice that would stand in its way is worth avoiding.
- **How a run is decided:** a set distance, a die roll, or asked for each time. In SWADE it is partly a roll.
- **"Peeking":** a brief look through a door into a room that stays hidden.
- **Hiding tokens more simply.** A token can be hidden by itself or along with its whole room, and the two are odd side by side. Wait for play to show what is wanted.
