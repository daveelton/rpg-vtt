# Testing with maps made by agents

An AI agent is given one sentence about a place and the public instructions, and makes a map. The map is then checked, added to the app and tried. The agent knows no more than a volunteer would, so each run tests four things at once:

- **The instructions:** are they enough for someone who has nothing else?
- **The checker:** does it find what is wrong, and say so in a way that its reader can act on?
- **Adding a map:** do rooms from a new source convert, and land where their maker meant?
- **The app:** does it cope with shapes nobody here thought of?

`npm test` can only guard against faults that are already known. This finds new ones. Every run is different and takes from ten minutes to an hour, so it isn't part of `npm test`. It suits a change to the instructions, the checker, how maps are read, or how squares are found.

It can't say whether a map looks good or is fun to play. That takes a person.

## A run

Claude Code can do all of this but the last step: one session runs the test, and starts a separate agent as the maker.

1. **Choose a wish** that needs something earlier ones didn't (see "What has been tried").
2. **Start the maker** with the brief below. Several can work at once, each with a different wish and its own folder.
3. **Check the map yourself.** Don't rely on the maker's account: one finished without saying that two faults were left.

   ```sh
   node tools/check-map.ts <the map>
   ```

   The exit code is 0 if there is nothing to put right, 1 if there is, and 2 if the map couldn't be read.
4. **Add it to a separate copy of the project,** so that nobody's own maps or games are touched. Use `node tools/add-map.ts <the map>`, or drop it on the GM's window to test that too.
5. **Try it in the app.** Open each room, from above as well. Walk a token through every doorway and up every stair, look at the map tokens, and open the players' window. Watch the browser's console for errors.
6. **Read the maker's diary,** and sort what it says (see "Reading the result").
7. **Mend our side, then run a second round.** The same maker reads the changed pages, checks its map again and mends what it chooses to. This shows whether the changes helped. For a fair test of the pages alone, use a new maker, as the first one remembers the old ones.
8. **Let a person play on it.**

## The brief

Fill in the parts in angle brackets.

> You are standing in for a volunteer who wants to make a map for a 3D tabletop app. The purpose is to test whether the project's written instructions are enough on their own.
>
> The wish: "\<one or two sentences: the place, what might happen there, and one thing that is awkward to build\>"
>
> Your instructions are the page \<path or link to making-rooms.md\> and the pages it links to. Read those and follow them. \<Use 3D Builds. / Don't use 3D Builds: follow the page for "anything else", and make the `.glb` files with a script of your own.\>
>
> Rules:
> - Read nothing else from the project: not its code, tests, history, examples or other maps. You may run the check command that the pages describe, from \<the project's folder\>. Don't add the map to the app, and don't change, commit or push anything.
> - Write only in \<output folder\> and \<working folder\>.
> - Work alone, and decide things yourself instead of asking.
> - No real people or brands, and no places from existing books, films or games.
> - Make it somewhere worth playing in, not just boxes on a floor. Look at pictures of it before you finish.
>
> Hand over, in \<output folder\>:
> 1. The map, as the pages ask for it.
> 2. `diary.md`: what you did in order and roughly how long it took; what you relied on in the pages; what was unclear, missing, wrong or misleading, quoting the line; what you guessed; what the check said each time and what you changed because of it; and what you would change in the pages. Be frank and specific: this is what the test is for.
>
> Then report in under 250 words: what you made, what the last check said, and the three most useful things you learned about the instructions.

For the second round:

> The pages have changed, partly because of your diary. Read them again, check your map as they describe, and decide for yourself what to mend. If nothing needs changing, change nothing. Then, in copies, make some mistakes on purpose and see whether the check finds them. Add a section "Second round" to your diary: what you ran, what it said, what you changed and why, and anything in the pages or the report that was unclear, wrong or missing.

Why it is worded this way:

- **Nothing but the pages.** `design.md` and the code explain the faults that a maker should be able to avoid without them. A maker that finds the answer there tests nothing. An early run had to be repeated because it came across an earlier run's report. Afterwards, look through the maker's log for files it shouldn't have opened.
- **The diary matters more than the map.** Most of what was mended came from the lists of guesses and of unclear lines.
- **No questions.** A maker that has to guess, and writes the guess down, shows exactly where a page has a gap.
- **Mistakes on purpose.** Makers turned out to be good at this, and it has found faults that the checker missed.

A model without tools of its own needs a small program around it that lets it read the pages, write files, run a script with no network, run the check and see pictures of a room.

## Reading the result

A run **passes** if:

- the last check has nothing to put right, and the maker meant everything under "Is this what you meant?"
- the map adds without help, and its rooms land where the maker says they should
- a token can walk everywhere the maker says it can
- there are no errors in the app

A run that fails has still done its job. What counts is where the fault lies:

| What you see | Where to look |
|---|---|
| The maker guessed, or misread a line | The instructions |
| The check is clean, but a token can't get somewhere | The checker, then how squares are found |
| The check finds a fault that isn't there, or its message sends the maker the wrong way | The checker |
| Much of a sensible room can't be walked on | How squares are found, not the map |
| The maker had clear instructions and a clear report, and still got it wrong | The maker: change nothing |

Before changing anything, find the cause on the map itself. A maker describes what it saw, and its explanation can be wrong. Try a change to the app on the other maps too: allowing slightly higher steps mended one inn's stair, but took squares away in two other maps, so the instructions changed instead.

**Then make the find permanent.** Add the smallest case that shows the fault to `npm test`. If the map itself is a good example, it can join `examples/`: the cavern there is now used by the tests for rough ground (`src/squares/cavern.test.ts`).

## What has been tried

All on 30 and 31 December 2026.

| Wish | Maker | Result | What it showed |
|---|---|---|---|
| 1920s hotel lobby with a gallery | Claude, 3D Builds | Three rooms in about 15 minutes | Lines painted on the floor cut a room into single squares. Some doors between rooms were wrongly called a squeeze. "Leave out counters" read as an order to leave out the reception desk |
| Cavern with caves around it | Claude, 3D Builds | One room in about 20 minutes | The pages assumed a building. A cave that nobody could walk into was listed as "Fine as it is", which led to the heading "Is this what you meant?". Figures could climb onto the tops of walls |
| Roadside inn with a cellar | Claude, own script | Two rooms in about 10 minutes | The pages didn't say how to put one room above another. Tall barrels were reported as floors that overlap |
| The same inn | Qwen4 35B, run locally | Playable, in about 55 minutes, after one prompt to carry on | Steps of exactly 0.25 m counted as climbs, though the page allowed them. Trapdoors aren't covered |
| The same inn | Gemma 4 31B, run locally | Not playable: the cellar came up through the floor | Height and depth are easily mixed up in a script. The report then sent it looking in the wrong place |

Giving several makers the same wish shows which troubles come from the pages and which from the maker. A new wish finds more in the app. Not tried yet: open ground, and a building with several storeys.
