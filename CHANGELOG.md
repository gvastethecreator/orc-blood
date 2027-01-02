# Changes

One number for the whole engine: packages, kit, `orc`, starters and guide. Below 1.0.0 the middle number goes up when something **breaks**, and the last one for everything else.

For agents who bring a game to a newer version: `orc upgrade` in the game's folder shows the parts of this file that the game has not seen. Under **Breaks** stands for each point what it was, what it is now, and what to change in `game/`. Do these one after the other, the oldest version first, and run `orc check` after each.

For those who change the engine: whoever changes something that a game notices writes it under "Unreleased", in the same commit. The parts are **Breaks**, **New** and **Mended**, one line for each thing.

## Unreleased

### Breaks

- **A figure only loses a part in a game that says `fn severs() -> bool { true }`.** It was: `a.sever` and `a.lose` took the part off in any game, and only `p.limb` asked for the line. It is: without it the figure is drawn whole, with what the hand holds, and `problem` names the line. In `game/`: write it in `impl kit.Game` if you call `a.sever` or `a.lose`, as the guide of 0.14.0 already said. `orc upgrade` names the place. Every other game with figures loads 1 KB less for it.
- `kit.wreck`: what is struck falls otherwise than in 0.14.0. What a blow leaves of a pot rocks or goes over, a great shard of glass can break once more where it lands, and a heavy piece of rock tips once and lies. Of wood, and of all the others, what is left when pieces come off something that already lies loose is now struck as well: until now it could stand there as if nothing had happened. So a kept play that breaks such things may end otherwise. Nothing to change in the game itself. Where `orc check` finds such a play wrong, look at it with `orc play NAME`: if what you see is right, change what the play expects, or its steps, and keep it so.

### New

- `kit.Wreck`: a walker can pass through a hole and climb over what fell. `w.solids(thing)` gives the boxes of what still stands, `w.lying()` those of all things that came to rest.
- `kit.Companion` walks somebody along with the hero: beside them, out of the player's view, and round corners by the hero's own way, without a map. `kit.companion()`, then `g.friend.step(g.dog.at, g.hero.at, g.eye.seen(1.0), g.level)` gives the way for its walker, and `g.friend.lost()` says when it can't come after.
- Rings and wakes on water, in a game that says `fn ripples() -> bool { true }`: keep a `rings: kit.ripples()`, call `g.rings.wake([g.lake], g.hero.at, 0.4, g.hero.steer.velocity)` in every step for whoever wades, swims or drives, `g.rings.splash([g.lake], at, 0.4, speed)` where something falls in, `g.rings.step()` once, and `p.ripples(g.rings)` in `draw`. They show on the sea, in the surf and on pools, and drift with the current. `orc help ripples`.
- `kit.wreck`, pots and rocks: what a blow leaves of a pot that stands no longer stays there as if nailed down. Its foot shifts and it rocks; one with much of its near side gone goes over. The heavy pieces of a rock drop, tip once and lie, and seldom roll on.
- `kit.wreck`, rocks: a heavy piece that goes over its edge comes down hard on its next side and lies there. Until now it was held halfway over and sank, and slid while it did. Stone also grips the ground more, and the halves are pushed apart less.
- `orc crack --as stone`: a rock with an old crack in its model splits along that crack, where until now the breaks ran past it. It has to be a real groove in the model, narrow and deep; one that is only painted on doesn't count. A rock without one is cut as before.
- `orc crack --as stone` and `--as wood`: the inside of the pieces is lighter, and broken stone has a deeper relief, with the next `orc crack`. Pieces that are cut already stay as they are.
- `kit.Thing` with `refract`, `glow` and `thin: true`: a flat sheet of glass. It tints more the more it slants, and its cut edges catch the sun. The loose shards of a `kit.Wreck` with `bends_view` are such sheets. All other glass, a bubble or a bottle, stays as it is.
- `orc crack --as clay`: the file of a pot grows by up to half with the next `orc crack`.
- `orc crack --as glass` and `kit.wreck`: a great shard breaks once more where it lands, along cracks of its own, and no shard of a window weighs over a kilo any more. Shards lie on their real outlines: what hangs over an edge with its weight beyond it tips and falls. Run `orc crack NAME --as glass` again to get it; until then a pane breaks as before.
- **Smoke takes light from fires and from the moon:** say `fn lit_smoke() -> bool { true }` in `impl kit.Game`. Smoke near a lamp gets its colour, most on the side towards it, and glows where it is thin before the sun or the moon. Without the word smoke looks as before.
- `orc sense` names what came off a figure and where it lies: `arm of barbarian`, with its place and distance like any other thing in sight, and `on the ground`. `orc see --inspect` has such parts under `limbs`.
- `orc new NAME --empty`: begins a game from nothing instead of a starter: a floor, light, the player's view, one key in `game/game.blood`, one passing play in `plays/start.play`, and the same engine, agent files and licences as a starter.
- `orc crack --as glass`: the cracks of a pane bend, and are broader near the blow, with the next `orc crack`. Until then a pane keeps its straight ones. And `--as stone`: a broken face has broad ledges, with small ones only here and there, and where a stone has an old crack the cut stays in it, however it winds.
- `orc move NAME --onto FILE.glb` finds the joints of a still animal on four legs by itself, whichever way it looks. With no `models/NAME.blood` yet it writes that file, with the points, a calm walk and `faces`, and draws them as numbered joints. Nothing moves until you have looked at the picture and taken the line `// Not looked at yet` out of the file. It never writes over a file. Anything else gets the grid as before. With `--json`, `guessed` names the joints that are only set by share.
- `carve.Figure { like: .Hoofed, .. }`: an animal on hooves walks like one. Its hock folds only backwards and together with the stifle, and its front leg stands straight until the hoof leaves the ground, with the angles measured on horses, sheep and reindeer. `orc move --onto` writes the word by itself where it finds hooves. Every figure without it moves as before.
- `orc move --onto` names lines that lie across the body of an animal on four legs, as when `faces` is wrong by a quarter turn. Such a figure staggers, and passed without a word before.
- Of a large model, such as a whole town, track or cave in one `.glb`, only the pieces in sight are painted, and only those that matter go into each shadow map. Until now all of it went to the graphics card in every pass, also what lay behind the camera. It looks the same and there is nothing to write. A model below 4,096 triangles of one material, or narrower than 16 metres, is one draw as before.
- Figures give way in front of the hero, as roofs and trees do: `opens: true` on a `kit.Actor` opens it where it stands between the eye and `Picture.see`. A thin veil of it stays, and its whole shadow.
- Grass that covers ground and lies down where somebody goes: `g.grass = kit.meadow(corner, 60.0, 40.0, turf)` in `start`, `g.grass.press(g.hero.at, 0.5, g.hero.steer.velocity)` and `g.grass.step()` in every step, `p.meadow(g.grass)` in `draw`, in a game that says `fn meadows() -> bool { true }`. It stands up again, sways in the wind, can be mown (`cut`) or burnt (`burn`), and `high(at)` says how high it stands, to hide in it. `orc help tall grass`.

### Mended

- A page that missed a part of itself stayed black and said nothing. That could happen when the connection broke off, or the computer changed its network, in the moment the page loaded. Now the page is loaded once more by itself. While it waits for an answer there are words on the screen. When a part is missing again, or the page can't be reached any more, it says so, with a button that loads it anew. A game that is already online gets this with its next `orc publish`; there is one small file more in the folder, `begin.js`. A page in one file has all its parts inside and needs none of it.
- `orc see`, `orc check`, `orc speed` and `orc publish` stopped with "orc itself broke: Cannot read properties of undefined (reading 'then')" when that happened to them. They ask once more, and then name the files that didn't come and why.
- The line of 0.14.0 about a game that opens sooner says that it begins once more when the graphics card is lost or has no room "before the first picture". It does so until the game's first step, which comes a moment later. Nothing has changed in that.
- `kit.Surround`: far-off foes and those unable to go for a second no longer hold inner rings against nearer active ones, and huge `away` or `room` values stay finite.
- The bright white lines in dark hollows beside something that glows, such as under the jaw of a stone giant with burning signs, are gone; from close by a faint rest can stay. What a lamp mirrors in a surface goes dark in a hollow, as its plain light and the sky's do already. Shiny things in a corner under a lamp shine a little less.
- `p.nebula`: a sky with a nebula costs less, and the picture is the same to the byte. Where the nebula leaves the sky dark it is no longer worked out. The starter `space` on a Radeon 610M, low, 1920 by 1080: 29 pictures a second instead of 24.
- `kit.follow`: in deep falls (2 to 40 m) the figure stays in view from head to feet, with only the tilt needed within `lowest` (`fall_tilt = false` turns it off); jumps and steps under 2 m stay as before, while games that aim through the camera in a deep fall may see another view and have kept plays end otherwise.
- **A game answers sooner on a slow graphics card.** The page handed over pictures faster than the card could do them, and each waited behind all the others: in the starter `arena` on a Radeon 610M, low, 1920 by 1080, for 0.6 seconds. Now at most about two wait, 0.05 seconds, and as many are shown as before. Where the card keeps up nothing changes. A published game gets this with its next `orc publish`.

## 0.14.0 (2027-01-02)

### Breaks

- `kit.SkillTree`: `excludes` holds both ways. Where node 3 has `excludes: [0]` and node 0 says nothing, a player who had 3 could still take 0. Now `can_unlock(0)` and `unlock(0)` are false then, as the other way round. Nothing to change where two nodes name each other, or where the pair was meant to shut each other out. Shall a player be able to have both, take the id out of `excludes`. A save that has both already keeps them, and they can be raised as before.
- **A camera that follows (`kit.follow`) comes closer evenly while somebody falls off an edge.** It was: it jumped closer by several metres in the step in which the edge got between them. It is: it begins up to half a second earlier and is there in time. In `game/` there is nothing to change. Only a game that reads the camera's place, such as one that shoots from it, can notice: if a play in `plays/` ends differently for it, play it again with `orc play` and write down what is true now.
- `kit.wreck`: what is struck falls otherwise than before: glass, stone, and doors or other thin things of wood. Thicker wood falls by the same rules, but what is struck after a pane has broken may fly another way. So a kept play that breaks such things may end otherwise. Nothing to change in the game itself. Where `orc check` finds such a play wrong, look at it with `orc play NAME`: if what you see is right, change what the play expects, or its steps, and keep it so.

### New

- **Shapes of `orc make` can glow:** `carve.Paint { color, glow: 0.3 }` for embers, lamps, burning signs and eyes, from 0 to 1. Only a model that glows somewhere gets the further picture for it; every other one is made byte for byte as before. Until now only models from `art/` could glow.
- Something large out of `orc make` can lie on several sheets, so that it is sharp on the medium level too: `sheet(f, p)` in a shape says which of its pictures a place belongs to. More sheets make a bigger file, and `orc make` says how many MB the pictures of each one are. A shape without it is made as before.
- `orc check` says so when a kept play shows nothing of the game for two seconds or more while somebody plays, such as with a camera below the ground, and where the camera stands then. `orc see` says it of its pictures. It is a remark and never a fault: games with only words and flat shapes, menus and ends get none.
- `orc check` has a hint when a picture shows `harm` otherwise than it will have been meant: something that a figure holds has `harm` and the game doesn't say `harms`, or more than 4,095 parts have it. Both are drawn whole, as before, and the game still passes.
- `orc sense` no longer names what is too dark to make out, or looks just like what is behind it. It works out sun, shade, lamps and haze from the game's own drawing and then says "in sight", "not sure" or only "too dark to make out" with the place. Night vision counts as light, and with the heat view nothing is judged by light. What fire, signs and monitors light up it can't tell. `--json` has `dim` and `manySure` for it. An answer takes up to a quarter of a second longer, and a minute of play one to two seconds.
- `orc sense` says what a figure in sight holds or wears: `axe … held or worn by barbarian`, and in `--json` as `on`. It sees it by the joint that the thing follows (`p.held`) or hangs from (`p.hangs`), so the game says nothing for it. It takes two looks with another pose between them, and in doubt it says nothing. What is held is no longer said to have nothing under it, nor to be where it lay before.
- The guide in every new game points to free models, pictures, sounds and music that people gave for such games: `docs/resources.md`.
- `orc crack --as wood`: wood tears in strips with straight sides along the grain. Each ends at another height, with small teeth and single fibres, and the cracks run along the grain. Run `orc crack NAME --as wood` again to get it.
- `orc crack` and saves: a thing that is cut anew keeps the numbers of its earlier cuts, and a save from then opens it where it was open; what had fallen lies about where it lay. Until now it stood whole again. Nothing to do for it: run `orc crack NAME` with the old `game/NAME_bits.blood` still there. `--forget` drops the old cuts.
- `kit.SlideDoor` is a door whose leaves slide into the wall: `kit.slide_door(gap).shuts_after(2.0)`, then `d.let_in([hero], 4.0)` opens it for who comes near and `d.step_by([hero])` moves it. It catches nobody. By hand or with a key: `d.use_by(has_key)`.
- `kit.Lift` is a lift with floors: `kit.lift(slab, [0.0, 4.0, 8.0]).doored(door)`, then `l.call(2)` and `l.step_by([hero])`. It stops for every call on its way, opens its door only where it stands, and waits for who stands under it.
- `orc crack --as glass` and `kit.wreck`: a pane no longer sinks as one sheet. Its long shards come away one after the other from the blow outwards, small ones whirl and big ones turn slowly, narrow teeth stay in the frame, and the edges catch the light instead of being dark all round. The falling is new for every pane, the rest comes with the next `orc crack`. A kept play that breaks a pane may end otherwise than before.
- `w.bends_view = 0.15` on a `kit.Wreck`: loose shards of glass tint and slightly bend what is seen through them, and the sun flashes in them as they turn. Say `fn refracts() -> bool { true }` with it. Off unless you set it.
- `kit.Thing` with `refract` and `glow`: the sun flashes in glass that bends the view, from 0 to 1, such as `refract: 0.15, glow: 1.0`. It then mirrors less of the sky, so that broken glass in a room doesn't look like paper. Until now its `glow` only lit what is around it, and it still does, unless you say `lights: false`. For the old look leave `glow` at 0 and put a lamp of your own there.
- `orc crack --as stone` and `kit.wreck`: a rock breaks with rough, angular faces instead of broad folds, and its pieces no longer lie in a ring. The heavy halves are wedged apart as before, and lighter ones go far or hardly at all. The flying is new for every stone, the faces come with the next `orc crack`. A kept play that breaks a stone may end otherwise than before.
- `kit.wreck`, how things fall: a loose shard of glass falls past those that still hang in the frame instead of being held up by them, all come loose within a quarter of a second, and their edges are uneven after the next `orc crack`. Struck from above, a heavy rock opens less wide, and its heaviest piece hardly moves; a smaller one can still roll. A board knocked out of a door goes out behind it, its upper end first. It no longer sinks between the others like a sliding panel, and none sticks up there.
- `kit.WallRun` lets a walker run along a wall: `run.step(mut hero, want, level)` after the hero's step and before that of `kit.WallJump`, which jumps off it. `run.lean(camera, p.between, p.calm)` tips the picture a little.
- `Prop.float_in` lets a loose thing float, drift with a stream or sink. `let under = barrel.float_in([g.lake], 0.5)` before `barrel.step(g.level)`. 0.5 is wood that lies half under, above 1 it sinks.
- A figure can lose a part: `g.orc.sever(mut g.h, "shoulder.R", middle, size, fly)` takes off everything on that joint and lets it fall into the heap, `p.limb(arm, g.h)` draws it there, and `a.lose(joint)` only takes it away. A game in which limbs can come off says so once: `fn severs() -> bool { true }`. Later versions will rely on it. Any file with a skeleton will do.
- `kit.Unseen` finds a place that no screen shows, so that animals, people or foes come and go without popping up. `let view = kit.unseen(g.eye.seen(1.0))` in `step`, then `view.hides(at, level)` and `view.place(from, yaw, 12.0, 40.0, level, wants)`. For a camera that turns fast ask the one of `g.eye.seen(0.0)` as well. Behind a wall counts as well, and with `hides_on` and `place_on` behind a hill.
- `fn wears_sharp() -> bool { true }` beside `wears` keeps old surfaces sharp on the low level, too: 24 MB on the card in place of 16. Bricks, tiles and torn plaster are then there in a whole room where they are a blur otherwise. It costs smoothness, on a small card 45 of 100 pictures late in place of 12, so a game has to ask for it, and without it nothing changes. Where the card hasn't got the room, the page begins anew by itself with the usual 16 MB, before anybody plays.
- `kit.Surround` lets so many of a crowd go at somebody at a time, while the others wait all round with room between them. `kit.surround(1)`, then `g.pack.step(g.hero.at, places, able)`, `g.pack.place(k)` to walk to, `g.pack.goes(k)` and `g.pack.done(k)`. It moves nobody by itself.

### Mended

- `orc sense`: the shares of shapes without a name come in whole percents, also in `--json`. What is too dark or too small to make out counts there as what is behind it, and small things are counted without those that were seen at their place before.
- `orc sense`: the `share` of everything is counted in whole points of the picture, and comes with four decimals at most.
- `orc sense --find` finds a name in any spelling: with capitals, with `_` or `-`, as the name of its file, and in the plural. When nothing of that name was seen, it says what was.
- `orc sense --find` no longer counts one that walked as several: it says at how many places such a thing was seen, and how many there were at one look at most.
- `orc sense`: two things of one kind that are in sight together within the same metre are remembered as two. Before, the one took the place of the other, and `--find` called it last seen earlier while it stood in full view.
- `orc sense --map` says below the map what has no sign of its own there: under another sign, or beyond its edge.
- `orc sense` looks faster where many of one kind walk about: each place where one stood is asked for once, not once for each that is near it.
- `orc sense --do "talk NAME"` also works in a game that doesn't look with the mouse, when the thing is in reach. Going there by name still needs such a game.
- Painted light switched on in the middle of a game no longer makes the picture stand still while the card takes in its shaders: the page begins one of their pipelines in each picture instead of all in one. So the new light comes up to about 24 pictures later than before, and until then the old one stays. Shaders for burnt, wet and frozen things that are asked for in the middle of a game come the same way. What a game asks for with its first picture is begun behind the loading page, as before.
- A word put right from 0.13.0, about arms that give way to the thigh: an arm stays as it was when anything at all hangs on it, a bracelet with a line of its own as well, not only with a weapon or a shield.
- Frost on metal keeps its white while one comes close. At 0.9 to 0.6 m it faded for a moment and came back glittery. From two and a half metres its white patches are smaller. Pictures of frosted metal kept for `--compare` have to be made again.
- `kit.Missile`: one that has hit stands still in the picture when the game goes on stepping it. Before, `seen_at` and `seen_turn` went to and fro between its last two places.
- `kit.Shots`: `left()` holds at the largest number. Before, a shot as long as `std.u32.MAX` with another behind it stopped the game that asked.
- `Vec3.at_most` and `towards` with a length below 0 leave nothing as nothing. Before, it became a place that is no number.
- `kit.HingeDoor`: a door whose `lock_hp` is above 1e9 or below 0 comes back from a save, held to 0 and 1e9. Before, it was saved but not loaded, and stood as in `start`. A save from before with more than 1e9 loads too.
- `kit.Heap`: `push` and `launch` with something that is no number do nothing. Before, that box and the ones beside it got a place that is no number.
- `kit.turn_towards` with a `most` below 0, or one that is no number, turns nothing. Before, it stopped the game.
- `kit.HingeDoor`: a door whose `lock_hp` is no number can be saved, and only its lock falls back to 0: as before, only a key helps. Before, the whole save was refused because of it.
- `kit.HingeDoor`: a save from before with a `lock_hp` below 0 loads, and the lock is 0. Before, the whole door stood as in `start`.
- `kit.Cues`: `advance` of a loop by a huge number of steps comes to an end. When more than a million marks would come out of one call, it fires those of the first rounds, leaves out whole rounds after them, and then stands where it should. Before, a game could stand still.
- `kit.SkillTree`: an old save is never thrown away because of an `excludes` that was added later: who has both keeps both, ranks and points. Before, `load` refused a save with two nodes that name each other, and one with a node that names itself.
- A game opens much sooner, above all on a first visit. The page has the browser make the pipelines that a game begins with side by side, while its files come, and not one after the other in the first picture. On a small graphics card, with the files on the same computer, the first picture of a first visit came after 1.0 s instead of 2.0 s in the arena starter, and after 0.9 s instead of 2.0 s in a game with every effect; opened again, the arena starter was as quick as before. On a busy computer that drew without a graphics card it was 7 s instead of 16 s, and 17 s instead of 58 s. The browser needs more memory for it as long as it lasts, so on a phone or a tablet no more than four are made at once. If the graphics card is lost or has no room before the first picture, the page lets go of everything and begins once more at the same quality, with one after the other as before, also when the address asks for a quality. Only when that fails, too, does it go down to low or stop. A game that is already online gets this with its next `orc publish`.
- `orc doctor` on a Mac with an Intel processor says that Blood has no build for it yet, and which computers work.

## 0.13.1 (2027-01-02)

### Mended

- On the low and the medium level, an old room that came right after a picture in which nothing was old, such as a saved game loaded from a plain menu, looked new for a few pictures and then aged before the player's eyes for about half a second. Now it stands there old from its first picture, softly at first, and gets sharp within about a second. The same where a game changes from one old place to another. That one picture takes longer; while somebody plays, no picture does more than before. This holds where most things are others than in the picture before and the camera has jumped by more than a metre. Without such a jump, as behind the door of a new room or where the menu is seen from the player's place, it ages as it did. A game has to change nothing.
- `kit.wreck`: a blow that goes through a loose strip into the board behind it is told where the hammer is. Dust and sound came from the middle of that board, up to half its length away. What breaks stays the same.
- `kit.SkillTree`: a save in which a player has two nodes of which only one names the other in `excludes` keeps its ranks and points, also one from an older version. Before, `load` threw all of it away. Two that name each other are still refused.
- `kit.HingeDoor`: a door whose `lock_hp` is endless (`std.f32.INFINITY`) can be saved, and is as endless afterwards. Before, the whole save was refused because of it.

## 0.13.0 (2027-01-01)

### Breaks

- **Blood 0.0.29 instead of 0.0.26.** Run `orc doctor --install` once, then `orc upgrade --yes` in the game's folder: it changes `workspace.blood` and `package.lock` by itself. Most games need nothing else. In `game/`, change only what is there of these:
  - `pub impl` and `priv impl` are refused, and so is `pub fn` inside an `impl`. Write `impl` and `fn` alone. `priv impl` stays only where the trait or the type is `priv` itself.
  - `Vec.filled(n, x)` in a function of your own for any type `T` needs to know that `T` can be copied: write `<T: std.Clone>`. With a type that has a name nothing changes.
  - Did you call `blood` yourself in the game's folder? Blood 0.0.29 refuses a folder made for an older one. `orc blood` always takes the right one.
- An exhaustive match on `kit.Shape` needs a case for `.Part(u32, u32)`, a piece of a model that `p.wreck` draws. The one line to add, last in the `match`: `_ => {}`, or the value that your `match` gives for a shape it doesn't care about.
- An exhaustive match on `kit.Stuff` needs a case for `.Plaster`, the new plaster that comes off in plates. The one line to add, last in the `match`: `_ => {}`, or the value that your `match` gives for a stuff it doesn't care about.
- Does your game put a weapon or a tool itself into the hand of a two-legged figure? Once its model is made again, that hand comes a little after the forearm, and what it carries moves along. Write `.Turn("arm.R.hand", 0.0, 0.0, 0.0)` in `.GoWith`, and in a key of each `.Act`, before you make it again. A finished `.glb` stays as it is, and so does a hand on which `carve` hangs something.

### New

- Old and worn surfaces: `fn wears() -> bool { true }` in the game, then `p.wear = .Some(kit.worn(0.6))` for everything in the picture, or `wear` on one thing, from 0 new to 1 a ruin, and where it comes from (`rain`, `touch`, `damp`, `knocks`). Dirt lies in the seams, water runs from the sills, edges are knocked off, and brick, stone, metal, tiles, cloth and paint each age in their own way. `.Plaster` is a new stuff that comes off in plates and shows the brick behind. Nothing to download. On the low and the medium level what boxes show is drawn once and kept, 32 MB on the card at most (16 on the low level). Measured on a Radeon 610M, a small card built into a desktop's processor, at 1920x1080, on a walk through an old room beside the same walk with everything new: on medium about 1.1 ms more for a picture in the middle and 2.8 ms in the worst of 2,400, on low about the same in the middle and 2.0 ms more in the worst of 1,200. Loading takes longer, as the first picture is finished before it is shown: it came after 0.87 seconds instead of 0.70 on medium and after 0.79 instead of 0.70 on low. The high level keeps only its patterns, 39 MB, and works all else out in each picture: there it was 31 ms more, 77 instead of 46, and the first picture took 173 ms more. So a card like that should stay on medium. A game that doesn't use it looks the same, point for point (`engine/kit/README.md`, "Old and worn"). Plain stone and old stone look different: where you mix them give the plain one a small age too, and let a wall that grows old slowly begin at 0.2 and not at 0.
- `kit.focus_within(13.0)` means only what lies at most 13 degrees beside the middle of the view, and `kit.focus_outside()` is for a hero who is seen from outside. Both can be the default of a field, `focus: kit.Focus = kit.focus_within(13.0)`, where the chain `kit.focus().within(..)` doesn't compile. `kit.focus()` stays as it was.
- `surf` on `kit.Sea`: waves break in the shallows, run up a beach and leave foam and dark sand: `p.sea = .Some(kit.Sea { level: 0.0, surf: 0.35 })`, in metres above `level`, in a game that says `fn pools() -> bool { true }`. Without `surf` the sea looks as before.
- `orc crack NAME --as clay|stone|wood|glass` prepares the pieces of any solid model, and `kit.wreck` breaks it where it is struck: a vase, a pane in its frame, a rock, a door along its grain. Cracks show before anything breaks, pieces fall and come to rest, a shard that its frame can't hold slips first and then falls, `news` tells what happened for sound and dust, and saves keep all of it. A game that has such things says `fn breaks() -> bool { true }` in its `impl kit.Game` (`engine/kit/README.md`, "Things that break").
- `fine` on a `kit.Heap` brings chips, splinters and thin panes to rest. Without it nothing changes.
- `h.corners` tells a `kit.Heap` the real corners of a piece that is no box. Floors, tables, their edges and walls then carry those: a shard neither hovers nor sinks in, and a round stone rocks to rest.
- `orc make` makes a figure out of drawings, for figures seen from a distance, not for close-ups: pictures of one character from eight sides in `models/looks/NAME/` and one line in `models/NAME.blood`, `pub fn orc() -> carve.Drawn`. It cuts out the body, lays the drawings on as paint, sets in hands, finds the joints and gives it its walk (`engine/docs/models.md`, "A figure out of drawings"). The way was learned from Bloodlathe (MIT).
- `orc help` knows looks by the names that people give them: `orc help god rays`, `orc help wet asphalt` or `orc help patina` says what that is called here, which part of the guide to read, and what the engine doesn't have. The whole list stands in `engine/docs/looks.md`, "What it is called here".
- `kit.decibels(db)` is the loudness for so many decibels: 0 as it was made, -6 about half the swing, -80 and below silence. `loud: kit.decibels(-12.0)`.
- `kit.turn_to_eye(at, camera)` is the turn that shows a thing's front to the camera, top up. `upright` (the usual) turns only about the vertical, like a tree; `false` also leans, like a name plate seen from above. Only for drawing.
- `Heightfield.flatten` levels a box at the height of `at` plus one extra cell on each side before the slope. `hills.flatten(at, 8.0, 6.0, 3.0)`. Rebuild the mesh as for `dent`.
- `orc model --measure --max-triangles N` fails a file that has more triangles than N. Exactly N passes. A file with bones is not compared. `--json` has `maxTriangles` when the option is given.
- `kit.Spacing` gives places at even distances along the way of something. `kit.spacing(0.5)` then `for at in g.dust.step(g.cart.at)`. A cart that stands still leaves none; one that jumps uses `jump_to`. A shorter interval counts only new marks.
- `kit.Hint` says when to show a short explanation for what the player rests on. `kit.hint()` then `g.hint.step(over)` and `g.hint.shown()`. `hide` sends it away until they go elsewhere. Drawing stays with the game.
- `kit.Frames` says which of some pictures is due: `kit.frames([90, 3, 5])` then `f.at(g.steps)`. A picture with 0 steps is never due. Without `again` the last one stays.
- `kit.Slider` is a value from 0 to 1 in whole steps, for an options screen. Keys use `move_by`, the mouse uses `drag` with the box of the bar, and `share` is what `p.words.bar` draws. The same value again is false, so a click sound does not rattle. Dragging needs `.mouse(.Point).even()` in landscape.
- `kit.in_outline` says whether a point lies inside a flat shape given by its corners. `kit.in_outline((g.hero.at.x, g.hero.at.z), SWAMP)`. A point on an edge or a corner counts as inside.
- `kit.hsv` and `Color.shifted` change only the hue of a colour, or only how strong it is. `kit.hsv(h, s, v)`, `c.hsv()`, `c.shifted(0.5)`. A turned hue doesn't keep how bright a colour looks.
- `Vec3.snapped` pulls a place to the nearest grid, and `kit.snap_yaw` a yaw to a whole multiple of a step. A distance of 0 leaves that direction as it is. Halfway goes up, also below 0. A value just below halfway goes down.
- `kit.LookFeel` is how a player wants looking around to feel. `let i = i.felt(g.feel)` once at the top of `step` scales and turns the look; everything else in the game sees the same numbers.
- `kit.Gradient` keeps colours at places from 0 to 1 and gives the right one for any moment. `kit.gradient([kit.ColorStop { at: 0.0, color: kit.rgb(0xFFF6D0) }, ..])` then `g.fire.at(age)`. Mixes as `Color.mix` does.
- `orc open --seed N` begins that world in the browser and comes back to it after a change. Nothing of a save is loaded or kept.
- `kit.BoostPack` gives a walker bursts in the air, for a second jump or a dash, and fills up again at the landing. `kit.Jetpack` lifts as long as the key is held and there is fuel, and hovers with `max_rise: 0.0`. Call `step` right after the hero's.
- `kit.Pool` keeps places for things that come and go, so an old number is known to be old. `kit.pool(16)` then `p.take()` is a place and which life; `p.has(id)` is false after it was given back, also when that place has a new tenant.
- A pause that really stops the game: `examples/pause.blood`. P opens a menu. The world's own steps stop, and the key that closed the menu throws nothing until it is let go. The picture holds until the next world step, which accepts a fresh throw.
- `orc see --compare` takes `--tile-threshold N`: each 64 by 64 square of the picture has to stay at or under N, as well as the whole picture under `--threshold`. Scattered specks still pass; a missing heart does not. Even a single changed pixel shows a nonzero percentage for its square.
- `Words.fit` shortens a name that is too long for its row, with "..." at the end. A short name stays as it is. `p.words.fit(4.0, 40.0, name)`. A word that fits exactly before the dots stays whole, without trailing spaces.
- `Picture.arrow_to` puts a small arrow at the edge of the picture towards a place that isn't in it. Behind the camera it still points the right way. Nothing shows while the place itself is in the picture.
- `p.debug_ray(shot, most, hit)` and `orc see --debug rays`: a game hands its rays over for looking. A picture shows each as a line, with the place it met and the direction of the surface there. The player never sees any of it.
- `kit.Damp` comes after a number softly and stops without swinging past. `kit.damp(0.0)` then `d.step(goal, 0.3)`. From rest it has gone nine tenths of the way after that many seconds. A yaw: `d.step(d.value + kit.turn_between(d.value, want), 0.3)`.
- `kit.Checkpoints` keeps up to 16 places to begin again, with place, direction and stage, in the game's own save. `reach` lights one, `last` is where to begin after a death. A broken save changes nothing. An older save may list fewer spots, but at least one must be listed.
- `kit.tile_fit` says which of six path pieces fits, and how far to turn it, from whether the four neighbours belong to the same net. Ahead is -z, right is +x. Six models and one line.
- `kit.Tiles` is a floor plan of squares the game can change. `kit.tiles(corner, cols, rows, size)`, then `cell_at`, `middle`, `get` and `set`. Row 0 is farthest ahead.
- `kit.Route` is a line of points measured in metres. `g.round.at(g.far)` is the place and the way there, so a platform or a train goes at an even speed.
- `kit.Captions` shows a short line for what one would hear, a few at a time. The same tag renews the line; when there is no room, the oldest of the lowest rank goes.
- `Ray.at_plane(point, normal)` is where a ray meets a roof or a wall, not only level ground. None when it runs along the plane or the plane lies behind. Limit the distance: a nearly flat view can give a place far away.
- `orc play --auto --seeds 1,7,42` checks many seeds in one go, after one build, and says which of them the game's own player can win. It leaves kept plays alone. Use `--forget` separately.
- `Vec3.bounce_off` is the way on after hitting a surface: what goes into it comes back `bounce` times as fast, what runs along it stays. What already leads away stays as it is.
- `orc publish --max-bytes N` stops if the published folder or page is larger than N bytes. Exactly N passes. The last version stays. `--json` has `maxBytes` when the option is given.
- `kit.pick` chooses an entry by weight: `kit.pick(mut g.loot, [70, 28, 2])`. `but` skips that one when another has a weight, so a line is never the same twice.
- `window.orcStats({ slowFrames: true })` says how long the slowest pictures took: the last 600 that counted, how long 95 of 100 took no more than, and the longest. Without the option the answer is as before. For looking, may change.
- `kit.States` says in a table when a figure goes from one state to the next. One change a step, from the first rule that fits.
- `kit.Patrol` walks a list of stops and waits at each. `back` turns around at the end instead of looping to the first. `skip` gives up a stop with no way, `resume` picks the nearest after a chase. One `Ways` leads to one goal, so each guard needs its own, or walk straight in the open.
- `Ray.first_where` is the first solid along a ray that a rule says yes to, so a shot can go through leaves and stop at a wall without a second list. `which` still counts in the whole list.
- `kit.overlaps` finds every solid a ball touches, and how far the surface is, so a blast or a magnet can fade with distance.
- `kit.Together` counts several actions as one command when they are all held. `pressed` fires in the step the last of them goes down.
- `kit.KeyRepeat` turns a held direction into single moves through a list: one at once, a wait, then one after the other, the same on every computer.
- `kit.Latch`: hold a key or tap it, for aiming, running or crouching. The game's options choose. `g.aim.step(i, AIM)` is true while it is on. A fresh press counts even on the first step after `clear()` or a change of mode.
- `kit.Pose`: build a group once around its own middle and place it anywhere, turned as you like (`pose`, `point`, `unpoint`, `child`, `mix`). It has no size.
- `kit.Timer` counts steps down, once or for ever, and can pause. `kit.timer(kit.steps_of(3.0))` then `t.step()` is true in the last step. A length of 0 never runs. `part` is 0 to 1 for a bar.
- `kit.Phrases` keeps a game's texts in several languages. `t.say("menu.play")` gives the line in the language that is chosen, `t.wrong()` names a missing or doubled one, and `s.text("lang", t.lang())` keeps the choice. A game without it stays as it is.
- `kit.Tween` goes from 0 to 1 in so many steps, and back if you like. Mix with `from.mix(to, g.lift.at(p.between))`. A lift people stand on moves its solid in `step` with `at(1.0)`. `reverse()` turns it round where it is. Endless runs take the same number of steps in either direction. A round trip draws smoothly through zero.
- `kit.Track` draws a value along a timeline with a few points. `kit.track([kit.TrackKey { at: 0, value: 0.2 }, kit.TrackKey { at: 60, value: 1.0 }]).at(step)` holds before the first and after the last.
- `kit.Menu` moves through a list with keys or a pad: wrapping, disabled entries, accept and cancel. The game keeps the texts and draws them.
- `kit.Layout` lays out boxes of one size in rows. `cell` gives the place of each, `over` the one under the pointer, so drawing and the mouse share the same numbers.
- `kit.MixFade` fades the four sound channels from one named mix to another.
- `kit.DeadZone` is a box in which its target moves without being followed. Inside it the picture stays still; only what lies beyond the edge moves the camera. `kit.dead_zone(target, wide, high)`, then `z.step(target, right, up, solids)` each step. `jump_to` puts the target in the middle again after a cut.
- `kit.loose_rope(from, to, links)` and `kit.cloth` move with wind and gravity, hold to pins and meet solids. Use `carry` to move them with a sudden jump and `kit.tether_constrain` to swing.
- `kit.Slots` finds a place near the aim, checks both sides of a swap, sends things home and frees places when things leave the game. A saved game keeps each thing's home.
- `kit.Knocks` sets the loudness, pitch and length of a hit from speed and weight, and keeps a pile of falling things from drowning out other sounds.
- `Actor.jolt` turns a joint for a hit and lets it ease back. `Picture.sign_on` puts a sign on a moving joint. At 16 active joints, hidden names or tints, extra names in that list are ignored and the actor stays visible.
- `Actor.hide` and `hide_camera` hide a material with or without its shadow. `tint_part` colours it and `opacity` cloaks the whole figure and dims its light. Hidden materials give no light and tints colour their light. Inspection and draw counts leave out hidden triangles.
- `p.actor_on` lets a figure carry another on a joint. `orc check` flags unknown joint names in these calls. `kit.Drag` pulls a body along the ground, over steps and around walls. Distinct `reach_id` numbers tell identical passengers apart. `orc see --inspect` includes the passenger at its carried position.
- Say `fn depth_of_field() -> bool { true }` in `impl kit.Game` and set `p.sharp_at` to the distance in metres of a thing in the hand to soften the room behind it. Leave the distance at 0 for the usual picture.
- Say `fn cones() -> bool { true }` in `impl kit.Game`. A `kit.Lamp` with `way` and `cone` lights a cone, uses one map for shadows and can show a beam in the air.
- `Picture.mirror` reflects the room in a tilted or upright mirror, whole or cracked, in a game that says `fn wall_mirrors() -> bool { true }`.
- `Thing.refract` bends the view through glass. `Picture.warp` adds a magnifying lens or shimmering hot air. Both are for a game that says `fn refracts() -> bool { true }`. Warps at equal distance draw in picture order.
- Say `fn soft_shadows() -> bool { true }` in `impl kit.Game`. A lamp with `casts: true` and `size: 0.2` has a radius of 20 cm then, and its shadows soften away from the things that throw them.
- Say `fn pools() -> bool { true }` in `impl kit.Game` to draw ponds, lava or acid with `Picture.pool` and `kit.Liquid`, see the sea from below with `Sea.below` and cast moving sunlight with `Sea.caustics`.
- Say `fn rooms() -> bool { true }` in `impl kit.Game` and set `kit.Reflect.room` to fit a panorama to the walls of a room. Rough reflections follow the light nearby.
- `highlight` on a `Thing` or an `Actor` shows its coloured shape behind walls, and `heat` with `Picture.thermal` shows warm bodies in a cold room, both in a game that says `fn highlights() -> bool { true }`.
- `Actor.reach_to` places a hand on a joint of another actor. `kit.pair` keeps both on the same step and marks contact once. A hand can follow another held by `reach_on` in either drawing order.
- `kit.Glider` is a parachute or a wingsuit for a walker: `kit.parachute()`, `kit.wingsuit()`. It trades height for the way ahead and speed for height, lands on solids, meshes and hills, and never gains more than it gives. Its `step` takes the place of the hero's while it is open.
- `kit.Drone` is a small flying eye for scouting: `kit.drone(at)`. It goes every way, slides along walls, stays within `max_range` of its `origin`, and `camera` is what it sees.
- `kit.Swim` lets a walker wade, swim, dive and climb out, and `kit.Fluid` says where water, a stream or a bog is. `if !g.swim.step(mut g.hero, want, i.axis(DIVE, JUMP), [g.lake], g.level) { g.hero.step(..) }`. `underwater` goes with `kit.Breath`, `splashed` with a sound.
- `kit.Mount` is a gun on its stand or the upper body of a walking machine. `kit.mount(at, yaw, arc, lowest, highest)`, then `gun.step(look_x, look_y)`, `gun.aim_ray(0.9)` and `gun.kick(0.025, 0.008)`. An arc of 0 turns all the way round, `follow_base` carries it along, `step_to` aims by itself.
- `kit.Boat` floats, drives, drifts with the water and slides along rocks and banks. `kit.boat(at, yaw, radius)`, then `raft.step(throttle, steer, water_level, current, rocks)` every step. It gives how hard it ran into something.
- `kit.ShoulderCamera` is a camera with weight over the shoulder. `kit.shoulder_camera(hero.at, level)`, then `eye.step(..)` like `kit.Follow` and `eye.seen(p.between, p.calm)`. It comes a little late, breathes, and `eye.struck(giant.at, 1.0)` kicks it. Nothing changes for games with `kit.follow`.
- Empty hands of a two-legged figure come a little after the forearm in a walk, a run and an act, once its model is made again. A hand that holds, is placed or is turned stays as it was. Does your game put a weapon in a hand that `carve` doesn't know of? `.Turn("arm.R.hand", 0.0, 0.0, 0.0)` in `.GoWith` keeps it in line.

### Mended

- With a larger text size (Controls), a centred line breaks only when it is wider than the window. It broke at half of that before, and its second half ran into other words.
- Frost on metal is white from wherever one looks: clumps with frayed edges that stay on the metal while one walks up to it. From about a metre away it was a soft white that looked like a blurry reflection in the iron. Near by, frost costs a good 1 ms less on a small card (1920x1080, medium). Pictures of frosted metal kept for `--compare` have to be made again.
- A page that says why a game doesn't run, such as "This game needs a keyboard" on a phone, is solid now. The game's name while it loads, and its bar, no longer shine through the words.
- `orc move NAME --onto FILE.glb` of an animal on four legs: when a front leg reaches out, the shoulder takes the side of the breast along. Before, the breast stayed behind and looked cut away. Run the command once more for a model that you already have.
- `orc sense --do "go .."` arrives in games whose camera goes round the hero and that don't say where they stand (`me` in `fn senses`): it finds their place by turning once to each side, which is taken back.
- `orc sense --do "go .."` also finds the hero close to walls and pillars, where the camera is pushed nearer. Where that can't be done it says that the place can't be measured, and names no distance.
- `orc sense --do "go .."` no longer runs past a goal that is near when something holds it up there, and it says when the game went to another state on the way, such as `lost`.
- `orc sense`: a thing in the air has "nothing under it" also when something touches it from above, such as the thigh or a flying coat over a boot in a leap.
- `orc sense`: a shape without a name that stands near a thing without touching it, such as a box on the shelf over a chest, is no longer taken for a part of it.
- `orc sense` sees through leaves and other cut-out pictures as far as they have holes, and a tree with a year is bare in winter for it, too: a wood behind a bare oak is in sight, and how much leaves hide is no longer "not sure". Where a model's picture can't be read, its cards count as closed, as before.
- `orc sense` sees figures as their joints bend them and no longer as slim boxes: what stands behind an arm or between two legs is in sight, and so is what a figure wears or holds. Their place is where the game put them, like that of any other thing. Who is drawn in a crowd isn't read, as before.
- `orc sense` knows the wind: branches, grass and leaves stand where it has them in the picture. A branch close to the eye could hide a whole tree that is in plain sight.
- `orc sense` sees through walls and stones that open for who plays (`Thing.opens`), as round as the hole in the picture, and no longer calls them not sure.
- Whoever walks on two legs with empty hands no longer puts one into the own thigh: the arm gives way as it passes. Walking, such an elbow is also less bent and follows the arm a little later. A broad figure, whose arm and thigh together are thicker than a quarter of the height of its hips, walks as before, and its hands still go into its thighs; somebody in between gives way in part. `.Turn("arm.L.upper", 0.0, 0.0, 10.0)` in `.GoWith` holds that arm further off, with -10.0 for the right one. An arm with a weapon or a shield, or whose hand you turn yourself, stays as it was too. Make the model again to get it; runs stay as they were.
- A figure with `like: .Cat` trots more like a cat: lower, its head carried ahead instead of up, and its paws skim less before they land. Its walk stays as it was. Make the model again to get it, and take out a neck that you turned down in the trot yourself, or the skin folds more under the chin.
- What is burnt, wet or frozen costs a small graphics card about half of what it did. For a shield that fills much of the picture at medium: burning 1.8 ms instead of 3.6, charred 1.8 instead of 3.1, wet 1.4 instead of 2.3, frosted 1.0 instead of 1.7. Cracks in charcoal lie a little differently.
- In a game that says `harms` the shaders for harmed things are begun with the first picture, behind the loading screen. They were begun in the game's first second, and on a small graphics card one picture there came late.
- `orc move` names the parent joint and says how to fix a misplaced or too short collarbone on an arm with `blade`.
- The soft shade in corners costs about half as much on the medium and high level, and looks the same. On a small graphics card that is 1.5 to 2.6 ms less for a picture on medium and 8 to 13 ms less on high.
- `kit.Ways` leads straight to a goal on the edge of a grid cell. Over open ground it could point up to 15 degrees beside such a goal, for example the middle of the world, and a crowd there trembled more.
- Plain stone (`stuff: .Stone`, and models whose material is called stone, rock, marble or concrete) no longer has dotted lines where two of its blocks meet. Colours and cracks stay; the blocks no longer stand at different heights, so all plain stone looks slightly different. No game has to change anything. Pictures that you keep for comparison have to be made again.
- The low level no longer lights what is hidden behind other things. On one computer with a small graphics card built into its processor, in full HD, a picture on low takes 5 to 30 ms less in twelve places of three games: 15 to 30 ms instead of 20 to 51. That is about what medium takes there. For this low sends 53 to 91 % more triangles, which can cost time on a slow phone. A test of your own that counts draws or triangles on low needs its new number. It needs as much graphics memory as before. The picture stays the same except for small spots where two surfaces lie in the same place, at most 0.14 % of its points.
- Weathered limestone (`stuff: .Limestone, old: true`) no longer has broken dark streaks between its chips. Colours, cracks, pits, stains and lichen stay. No game has to change anything; pictures that you keep for comparison have to be made again.
- A wooden model that stands turned, without pictures of its own, now has its grain upright as it has when it stands straight, so it may look different from before.

## 0.12.0 (2027-01-01)

### Breaks

- Empty-hand walk and run on two legs swing the upper arms further, so they no longer hang when the same-side leg steps ahead. The chest of every two-legged figure rolls a little more against the hips, also when it holds something. A figure that you made before moves as it did until you run `orc make` or `orc move` for it again.
- `cloudy` in `kit.Day` never makes the ground lighter, whatever the height of the sun. Under a low sun and at night it made the ground brighter. Noon with the usual `peak` looks the same; where the sun stays lower, a cloudy noon is darker now. A game without `cloudy` looks as before.
- `kit.Weather` never makes the ground lighter, whatever the height of the sun. Clouds, rain and snow made the ground up to almost three times lighter at dusk, and up to about twice by night. With the sun higher than about 40 degrees it looks as before; under a lower one it can be darker now, at noon too.
- `orc sense`: `face` and `go` end with code 1 and `done: false` when the thing isn't ahead in the end, or for `go` is still too far away; before, they said done. A key that rings a bell or opens a gate elsewhere is done now and was code 1. `--find` takes whole words only, so `birch` doesn't find `birches`. In `--json`, `inSight` can have one name twice: once for what says something of itself, once for the others. Look at scripts that read these.
- `orc sense` refuses a game that gives two things the same name in an `orc_senses` of its own. With the kit it was so before. The game itself runs as it did.

### New

- Run `node tools/check-all.mjs` for seven checks of the engine. Use `--fast` for a shorter run.
- `orc open --window` opens the game in a Chrome window of its own, for when it can't start in your browser: WebGPU is switched on there also where Chrome holds it back, as it often does on Linux. It has its own profile, reaches nothing but this computer, and your browser stays as it is. It needs Chrome, Edge or Chromium on this computer, and works only at the computer whose screen you see. When a game can't start, `orc open` says why and offers it.
- Games should run on more older Android phones, in Chrome 146 or newer: where the browser finds no chip for all of WebGPU, the page asks for WebGPU's compatibility mode and draws the same picture there. Some of those chips can't draw games with figures or crowds; then the page says so. Not in a page made with `--one-file`.
- `orc see --unseen` says how many of the things and triangles that went to the graphics card are seen, and why the rest isn't, for the picture and for the shadows apart.
- `orc see --left-out --from .. --to ..` looks from outside at what the player's own camera keeps. `orc see --whole` leaves out nothing, for a comparison with `--compare`.

### Mended

- A game no longer gives up when the browser has no graphics card for a moment, as after a crash. The page asks again for about five seconds, says which of three things it found (the browser keeps the card to itself, draws without it, or finds none) and what helps, has a button, and tries once more by itself after two minutes. On a phone, a tablet or a headset it only says that this device can't run the game yet, and has the button. When the browser then draws the game in software only, a line over the game says why it is slow. A game that is already online gets this with its next `orc publish`.
- Small files that an orc left beside Blood's cache when it was killed while writing them are cleared away by the next tidying.
- The sun's shadow maps leave out what throws no shade into the picture, and a far map what a nearer one already has. The picture is the same. The Sun Court starter sends a quarter to a third fewer triangles.
- A lamp that throws shadows draws only the figures that stand on that side of it, not all of them on every side where one stands.
- `orc sense --do "face .."` and `go` look again after the turn, for a camera that goes round the hero moves with it. When the view can't be turned there, or the turn takes one away from it again, they say so instead of "done".
- `orc sense`: what stands on narrow wheels or feet no longer has "nothing under it", and how much of a thing lies under a panel is counted point by point, with all panels together. When `face` or `go` comes to where a thing was seen and none is there now, it says "not sure".
- `orc sense`: a secret drawn with a model of its own no longer stands out as "something". It is called like the others of its file, and without such others it is a shape without a name. No text about a mistake in the game names a secret either.
- `orc sense --do`: small things can be taken by name when the game says that one stands before them; a thing's own verb goes before a line of a play that begins with the same word (`leave`); a key that rings a bell or opens a gate elsewhere is no longer "NOT DONE"; what went out of sight is looked for where it was seen.
- `orc sense`: what walks and says nothing of itself is no longer new at every metre, and a picture that waited for a file is drawn again.
- 0.11.1 said that `Picture.mend_meshes`, `mend_screens`, `mend_decals` and `mend_filter` would stop being public in 0.12.0. That comes later; please don't call them.

## 0.11.1 (2026-12-31)

### Mended

- `orc sense --do` writes only inside the game's own folder, also when a file there is a link. The same goes for every other command that writes into a game: `check`, `play`, `see`, `sound`, `model`, `publish`, `upgrade`. A path that you name yourself with `--out` or `--write` may lie anywhere, as before.
- `orc upgrade --back` puts back only what an upgrade changes, and stops when the notes of the last one name anything else.
- Control signs in a game's names and words are shown as `?` in the terminal.
- `kit.SkillTree`: a save from before the game got more nodes keeps its ranks and points, and the new nodes begin at 0. Before, `load` threw all of it away. Add new nodes only at the end of the list.
- `kit.SlowMo`: at full speed `between` is the picture's own share of a step. Before, it was always 0, and whoever drew with it was one step late and jerked on fast screens. In slow motion the picture no longer goes back or hops at an even speed, setting `rate` to 1 ends slow motion, and `ramp_steps` also holds after `rate` was changed. The guide says how a camera glides along, and where loops, `mix` and `muffle` belong.
- `kit.Combo`: a press too many at the beginning no longer spoils the sequence: up, up, up, down, down, left, right fires for up, up, down, down, left, right. Of several actions pressed in one step, as by a key that two actions share, the wanted one counts. Before, that was a wrong press.
- `kit.Inventory`: up and down stay in their column when the last row isn't full. The guide says which later changes to a bag make old saves come back empty.
- `Heightfield.mesh`: the outermost points of a slope are lit like the rest. Before, they had half its steepness, and the ground had a seam of light round its edge.
- `kit.Harm`: a `reach` below 0 means the fire has reached nothing yet, so one that spreads can start there. 0 is still everywhere at once, so let it go on from 0.01, or the whole thing is burnt for one picture. In 0.11.0 all below 0.0001 was everywhere.
- `hawthorn_wood` burns like wood, not like horn, and `furniture_oak` not like fur: `kit.Harm` no longer finds hide, horn, bone, cord and the like in the middle of another word in a material's name.
- `Picture.mend_meshes`, `mend_screens`, `mend_decals` and `mend_filter` are not for games, and their comments say so now. The kit alone calls them. They stop being public in 0.12.0, so please don't use them.

## 0.11.0 (2026-12-31)

### New

- `orc sense` says in words what the player has before them: what is in sight, how far, which way, behind what, what the screen says and what was heard. It needs no browser. `orc sense walk --do "go birch"` goes on with the player's own keys, says what changed and writes it into `plays/walk.play`, an ordinary play. It says where, what and in which state. Colour, light, surfaces, movement and beauty still need `orc see`.
- `harm` on a `kit.Thing`: `kit.Harm { burnt, embers, wet, frost, from, reach }` makes a model or shape look burnt, wet or frozen, without a picture for it. Glass, cutouts, leaves with seasons and figures don't take it. Names of materials such as `larch_wood`, `iron`, `hide` or `tusk` say how each part takes it (`engine/kit/README.md`, "Harm"). A game that uses it says `fn harms() -> bool { true }` in `impl kit.Game`. It only changes the look: when and where something burns or rains is the game's.
- `fn senses` in `impl kit.Game` lets things say what they are, their state and what one can do with them: `s.thing(kit.sensed("cellar door", DOOR, 2.0).is_now("closed").can("open", USE, 1.5))`. Then `orc sense --do "open cellar door"` goes there and does it. A game without it plays as before. `game/web.blood` has one export more, `orc_senses`: `orc upgrade` shows it.
- `kit.Focus` chooses which thing the key means: the one the player looks at, in reach, with nothing in between. One list, `fn Play.things(g: Play) -> Vec<kit.Sensed>`, then serves the key (`g.focus.deed(i)`), the hint on the screen (`g.focus.on()`, `m.words(24)`) and `orc sense` (`s.all(g.things(), g.focus)`), so none of them says what another doesn't do. See "Doors, things to take, people" in `engine/kit/README.md`.
- `kit.HingeDoor` says what it is and what one can do with it: `g.cellar.sensed("cellar door", USE, g.has_key)`. `use_by` does just that, turns a moving door round, and finds out that one is locked. `step_by([g.hero])` never goes through anybody: the door waits. `save` and `load` keep it. `toggle` and `step` are as they were.
- `kit.Talk` has a beginning and an end: `meet`, `end`, `is_open`, `speaking`, and `ends_beyond` for whoever walks off. `g.baker.sensed("baker", BAKER, USE)` tells whether they are silent, listening, thinking or speaking. Without `meet` everything, saves too, is as it was.
- `mesh.called("bridge")` names a shape of your own for `orc sense` and `orc speed --prices`, which said `shape 0` before.
- The player may type to the people in a game. `p.words.field(..)` shows the line, `g.baker.typed()` gives the words, and `g.baker.ask_free("talk", words, "Say that again?")` hands them on whole; the card has a moment with `"free": true` and all that this person openly knows. The line is there only while somebody can answer, so not in a published game. Escape and a cross leave it, and on a phone it keeps above the keyboard. In a play: `type baker How old are you?` and `leave baker`.
- `p.words.tap(..)` makes a place on the screen a button for an action, for a mouse and for a finger.
- `carve.Figure { like: .Cat, .. }`: a figure on four legs walks and trots like a cat, with its steps, paws and shoulder blades. The legs of the walk were measured on films of real cats. Without the word every figure goes as before.
- The marching example `kit/example/march` looks richer. Six kinds of soldiers lead the column, drawn one by one in front of the crowd. Their cloaks hang, grass and stones cover the ground beside the road, and the salute of the troops there runs down the lines as a wave of fire. This costs some speed: on an integrated graphics chip (Radeon 610M, 1920 x 1080, medium quality) it ran at 27 pictures a second over the army, 33 before, at 27 among the soldiers, 28 before, and at 36 at the gate, 35 before. At high quality it was 12 to 15.
- In `about`, `.priority("hit", 2)` keeps a quiet one-shot sound ahead of louder ones at the 24-voice limit. Dialogue still comes first.
- `Picture.update_mesh` replaces a shape from `meshes` before shadows, in a game that says `fn meshes_change() -> bool { true }`. Give its current shape in every `draw` after a change. A version number lets the painter skip repeated uploads.
- `Picture.filter` takes a `kit.ScreenFilter` for coloured edges, desaturation, a tint, night vision and drops on the lens, in a game that says `fn filters() -> bool { true }`. Words and boxes stay clear.
- Use `Picture.decal` to lay footprints, tyre tracks, splashes, scorch marks, cracks and puddles across uneven surfaces, in a game that says `fn decals() -> bool { true }`.
- `s.muffle(.Sfx, 650.0)` cuts high frequencies on one channel for this step, in play and in films. Leave it out to hear the full range again.
- `s.hush(who)` ends sounds started with `s.play` and that number in `kit.How.who`. Other voices of the same sound keep playing.
- `Picture.screen` shows another camera on a monitor in the world, in a game that says `fn monitors() -> bool { true }`.
- A game carries only the parts it asks for. Without its word (`harms`, `meshes_change`, `decals`, `monitors`, `filters`) a game has none of a part's shaders and next to nothing of its program, and a picture that uses it anyway says which line to write.
- `Heightfield.set_height` and `Heightfield.dent` change the ground during play. `Heightfield.mesh` makes matching triangles.
- `kit.SkillTree` spends points on a branching skill tree. Ranks, exclusions and refunds are checked, and a save that breaks those is refused.
- `kit.SlowMo` skips world steps for slow motion, each still 1/60 s, so a jump is as high. What is pressed on a skipped tick is not lost.
- `kit.Combo` matches an ordered sequence of actions. `kit.Prompt` is a timed press or a mash-or-hold struggle.
- `Ray.all`, `Ray.all_spans` and `Ray.all_balls` hit every solid along a ray, nearest first. `all_spans` also gives how thick each solid is, so a shot can lose power as it goes through a wall.
- `kit.Inventory` stacks items in a row of slots. `add` fills matching stacks then empty ones, `take` is all or nothing, and `step_cursor` wraps across a grid.
- `kit.Prop` bounces, rolls and comes to rest. Hold it in the air, throw it or let it fall about a hinge. `kit.Vortex` draws things into a rising wind.

### Mended

- A text with one of the two rare line-end signs in it (U+2028, U+2029), which pasted text can bring along, no longer stops the page. It becomes a space.
- `orc make` and `orc move` say FAIL to a figure whose skin is torn to pieces. Before, that was a remark beside a PASS.
- `orc move --onto` with a still four-legged model: its belly now goes with the trunk and no longer with the thighs, the rump not with the thigh either, and the flank up to the withers with the shoulder blade. In a walk the skin tore out in points between the legs. Run the command once more for a model you made before. Upright figures, snakes and files with a skeleton stay as they are.

## 0.10.0 (2026-12-31)

### New

- `kit.Talk` is for people who talk. `g.baker.ask("bread", "Any bread left?", "One loaf.")` asks, `g.baker.says()` gives the answer. Each answer has a written line, and a voice from outside may say it in other words. In a new game that voice only pretends, in `orc open`, `orc play` and `orc see`, without a key, the net or money; a published game says the written lines. New in `kit.Game` are `told` and `asks`, in a play `voice silent` and `tell answer ..`, and in the contract `orc_tell` and `orc_asks` (`engine/kit/README.md`, "People who talk"). A game without them notices nothing.
- In `orc open` the people in a game can speak with a real voice, on your own computer and with your own key: an AI model that finds the words. The answers are text, nothing is spoken aloud. One line in `talk/settings.json` names gateway and model (`"voice": "neon/glm-5-4"`), a card in `talk/` says who somebody is and what they may tell. `orc talk` says what is missing, keeps a key outside every game, and holds a limit for the day over all games. `orc talk try` tries a voice once: it names what that costs, usually and at the very worst, asks, and only then lets this game speak with it (`engine/kit/README.md`, "A real voice"). Only Neon was ever used for real, the other gateways only against stand-ins. `orc publish` refuses a real voice for now.
- `Words.wrap` breaks text into lines. `Words.paragraph` draws a page and counts the lines in the whole text.
- `kit.Stance` checks room above and beside a walker before standing up or coming out of a narrow gap.
- `kit.Weather` blends six skies, wets the ground and gives a cue for thunder. `Picture.precipitation` draws rain or snow around a place.
- `kit.pull_door` and `kit.pull_drawer` let a hand move a door or a drawer, a heavy one more slowly. A walker in the way stops it.
- `kit.Projectile` falls and drifts with the wind. `kit.Scope` changes the lens, look speed and sway together.
- `Follow.lift` lets a camera rise and look down in tight rooms, as far as the ceiling allows.
- `kit.SpreadField` passes fire between flammable solids and carries a charge through water and metal. Water puts out fire.
- `kit.Vehicle` drives, brakes, reverses and slides on roads and hills. A hit gives the speed into the wall.
- `kit.Press` tells a tap from a hold or a pull on the same key.
- `kit.Ledge` lets a walker catch a rim, move along it, jump away, pull up or vault a low fence.
- `kit.inspect` turns and enlarges a thing in the hand. Weight changes how far it turns after letting go.
- `Picture.arc` draws a bolt between two points with up to four forks. It changes more slowly in calm pictures.
- `kit.RailRider` moves a walker up ladders and ropes, down a rappel or zipline, or across an overhead bar.
- `Shots.step_looking` lets the player look around within a shot. `Shots.chase` tracks a moving subject until the game takes the camera back.
- `kit.heard` lowers a sound and takes off its high notes when there is a wall in the way. A door can let some through.
- `orc see --match TARGET.jpg` says in numbers how far the mood of the game's picture is from a picture that you name, such as a photo or one picture of a film: brightness, shadows, contrast, warmth, colours, sky and what is far away, the biggest difference first, each with the setting that most likely moves it and a value to try. `--json` has all of it under `match`. It compares mood and not content, and it doesn't judge whether the picture looks good. It remembers the first picture of a view in a few numbers, and says LOST when near things have sunk into the dark, lie under haze or have lost their colour, or when the figure hardly stands out: then a readable picture matters more than a nearer one. The target is never copied, uploaded or packed ("A target look" in `engine/docs/looks.md`). For the present values of the settings a game needs the kit of this version; without them the hints only say which way.
- `orc see --inspect --json` tells the settings of light and air, too, under `inspect.look`.

### Mended

- In the marching example the guards now plant their boots, hold their pikes as their arms swing and pass through the open gate. The troops beside the road salute in a wave.
- On a phone, `.thumbs` no longer brings a stick when each direction has a key of its own there. The stick took every finger on the left half of the screen, so a game that aims with one couldn't hit anything there. A game that wants stick and direction keys together leaves one direction out of `.thumbs`.
- A walker who crouches on a ladder or a rappel stays on it.
- The shadows of trees with a year cost the graphics card less than half as much in autumn and winter, and look the same.
- `orc make` and `orc move` say so when a hand that slides along what it holds, such as the shaft of a hammer in a fast blow, leaves it between two moments of the clip. Before, only a hand that held on at one place was looked at.
- `orc` works in a folder on a disk that has no hard links, such as an exFAT drive. Before, every command that builds stopped there with `EISDIR: illegal operation on a directory, link`.

## 0.9.1 (2026-12-31)

### Mended

- Painted light has shaders of its own. A game without `p.painted_light` pays nothing for it any more. One that asks in its first picture opens with them. If a later picture is the first to ask, they are made beside the game, which goes on in the light it had until all are there. `orc see` and films wait for them.

## 0.9.0 (2026-12-31)

### Breaks

- A model with pictures that has a second set of picture places (`TEXCOORD_1`) stood still in the wind, also with `sway` on its thing. Now that set says how it moves, as `TEXCOORD_0` does for a model without pictures. If yours holds something else, a second layout for example, leave `sway` out of the thing in `game/`. Things without `sway` and figures stay as they were.

### New

- `orc make` grows trees out of numbers. `models/oak.blood` is one function, `pub fn oak() -> carve.Tree { carve.Tree { seed: 7, high: 13.0, wide: 16.0 } }`, and `orc make oak` writes the tree with roots, bark and leaves, one leaf that falls, and a patch of them for the ground. Another kind of tree is other numbers and other pictures (`engine/docs/models.md`, "A tree").
- Trees have a year: `season` on a thing goes from 0, midwinter, over 0.25, buds, and 0.5, summer, to 0.8, the height of autumn. Leaves turn and come loose one by one. `p.leaves_fall` lets them drift down with the wind to the game's own ground, more of them in a gust, and `p.leaves_lie` lets a carpet grow (`engine/kit/README.md`, "Trees and seasons"). `rich` in `kit.Shed` lets a tree that stands alone shed more. The same play gives the same leaves. A thing that says nothing of it has summer and is the same as before, to the byte.
- A model may bring coarser forms of itself for far away: nodes called `form_0`, `form_28` and so on, from so many metres on. They share their pictures, and the kit shows the right one.
- Models with pictures sway in the wind, too, if they say in `TEXCOORD_1` what a model without pictures says in `TEXCOORD_0`.
- `p.shadow_reach` holds how far the sharpest shadows reach, for a game in which one walks through a wood or a town.
- `kit.heap` lets boxes fall, tip, slide, bump into each other, stack and come to rest, the same on every run: crates, bricks, a bridge that gives way. Several boxes can move as one body and break apart later. `h.hits` tells what struck what, for sound and dust (`engine/kit/README.md`, "Things that fall and stack").
- `orc move` takes a `.glb` without a skeleton, too: `points` in the lines, as in `orc make`, say where its joints go, and orc gives the skin its weights. It draws the model over a grid in metres to read the points from, and turns, scales and grounds it when `fn still` says so. See "A still file" in the models guide. Files with a skeleton come out as before, byte for byte.
- `p.painted_light = true` lights matt things as a painter does, with a warm side, a cool side and a soft edge. It saves the graphics card work in scenes full of grass, trees and animals, and gives up gloss, fine relief and the darkest corners for it. Lamps keep their colour and shadows on painted things, but not their gleam on the ground. Off unless a game asks (`engine/kit/README.md`, "Painted light").
- `Picture.bar_at` places a bar over a point in the world and keeps it clear of names and other bars.

### Mended

- The page that says why a game can't start gives the advice that helps on that device. An iPhone or iPad is told to update to version 26, where it was sent to Chrome, which draws with the same engine there; a phone is no longer told to update a graphics driver. A game that is already online gets it with the next `orc publish`.
- A sound with `ring` above what a headset can carry no longer starts its filter out of range there.
- `orc model` and `orc move` no longer say that skin folds over where it doesn't: that came for figures whose skin lies turned in the file, as many programs write it, and a real fold could be missed there.

## 0.8.0 (2026-12-31)

### New

- `kit.Panel3d` draws buttons on a sign and lets a player aim at them or move focus with keys.
- A painted sky in one line: `.sky("evening.jpg")` in `about` shows a picture that the game brings, and `p.haze` fades into its colours at the horizon. `p.painted` turns, exchanges, brightens or fades it. It doesn't change with `p.daylight` (`engine/kit/README.md`, "A painted sky"). A game without one looks the same, point for point.
- `kit.HingeDoor` swings away from the visitor, takes a key or a kick and keeps the collision box on its hinge.

### Mended

- Every game has less to download: its program no longer carries a decoder for WebP that nothing could use. The arena's is about 750 KB packed instead of 970. Models hold PNG and JPEG as before, with the same pictures to the byte, and one with WebP pictures is refused with the same words. A PNG inside a model takes about 7% longer to unpack and up to 9 MB more memory for a moment. `orc upgrade` brings it; nothing to change in `game/`.
- A picture no longer asks the memory for a list for each thing in it. With 61 things it was about 184 requests a picture and is now 118, and with 600 boxes 147. The pictures stay the same. Nothing to change in `game/`.

## 0.7.0 (2026-12-31)

### New

- Games on phones and after a crash: two fingers no longer zoom the page over buttons and panels, and words at the edges, stick, keys and buttons keep clear of a notch and the home bar, with the picture going on behind them. A game that aims (`.mouse(.Point)` or `.touch()`) has its whole picture clear of them instead, so its own buttons stay where a finger finds them. After a lost graphics card or a crash a published game begins again by itself, from its save if it has one, twice in a row at most; `orc open` still stops at once and says why. A page whose files are gone because the game was uploaded anew loads itself again, once for each upload. Nothing to change in `game/`; `orc publish` once more brings it to a game that is online.
- When a game asks for a sound, the page asks the browser, where it has `navigator.audioSession`, to play it also with a phone's silent switch on. Whether it does is up to the browser. Other music on that phone may stop meanwhile.
- Saves are kept in two copies by turns, each with a check sum, so a writing that breaks costs no progress. Saves from before are read as they are. A second tab no longer writes over the first in silence: the one played last goes on, the other stops and offers to go on from there. Nothing to change in `game/`.
- `.saves("three-moons", 1).save_link()`: a button in Controls copies the player's progress as one link, to look at or to take over on another device. It stands behind the `#` and goes to no server. Without `.save_link()` everything is as before.
- Live sound out of the game's own numbers, without recordings. `.recipe("motor", kit.loop_of(2.0).hum(..).rush(..))` in `about` makes a sound (`kit/recipe.blood`); `kit.How` has `side`, `below`, `above`, `ring`, `narrow`, `fade_in`, `fade_out`, `late`, `long` and `who`, and a held sound follows them without a jump; `s.note` and `kit.tempo` play music in time, `s.scatter` strews many little sounds (`engine/kit/README.md`, "Sound"). Games that use none of it sound as before.
- `Picture.crowd` draws walking figures in three rings, with shared motion on the graphics card beyond the nearest actors. `kit.bystanders` brings offscreen passers-by round to a street ahead. See "Thousands of walkers" in the kit guide and `kit/example/march`.
- `kit.herd(radius)`: a crowd that gathers round a goal and comes to rest. `Ways.from` with `kit.apart` or `kit.apart_all`, as the guide had it, is right on the way, but pressed together at a goal the walkers tremble for ever and stand in each other. A herd in the game's state remembers who has arrived: `let go = g.herd.step(g.ways, places)`, `g.herd.looks(k)`, `g.herd.arrived(k)` (`engine/kit/README.md`, "A crowd at a goal"). `apart` and `apart_all` stay as they are, and so do games that use them.
- `Ways.remove_solid`, `replace_solid` and `add_solid` update nearby parts of the crowd map when a door opens, a floor breaks or a wall moves.
- Shadows of clouds that drift over the land: `p.cloud_shade = .Some(kit.CloudShade { much: 0.45 })`, on ground, plants, figures, crowds, water, smoke, beams and haze, with the wind and by the sun. A game that doesn't set it looks the same, point for point.
- `kit.Keypad`, `kit.DialLock` and `kit.PinLock` (`kit/lock.blood`): a keypad, the dial of a safe and a lockpick, each with its step and its drawing. They play with the directions, use and back, on keys or a gamepad. The keypad takes a mouse or a finger by itself; how the other two do stands in `kit/README.md` under "Locks". Games that do not use them stay as before.
- `kit.PackGrid` fits, moves and rotates rectangular items in a bag. Saves keep item ids and reject overlaps.
- `kit.LockOn` follows a visible target in an aim cone. `kit.Missile` limits each turn, sweeps the flight path for hits and keeps a short trail.
- `kit.Statuses` keeps timed effects by tag. Refresh, stack or ignore them, save the time and strength left and get the tags that end each step.
- `kit.Trail` keeps up to 512 footprints or wheel tracks. A coat wears off with each stamp, and `seen_by` finds the newest print in sight.
- `kit.Radar` places targets on round or square maps. `kit.damage_angle` and `kit.damage_offset` point to the source of a hit.
- `kit.lit_at` estimates light for game rules. `Prey.seen_scale` changes how far eyes see a target, even behind them. It defaults to 1.
- `kit.EarlyPress` remembers one press for a few steps until the action is ready.
- `kit.turn_from_to(from, to)` takes the shortest turn from one direction to another in space.
- `velocity.on_plane(normal)` gives the part of a velocity along a slope or wall.
- `thing.point(local)` gives the place of a point on a thing as it stretches, turns and moves.
- Optional browser-host checks in Firefox and WebKit (Safari's engine) on Linux x86-64, beside Chrome: `orc doctor --install --engines` fetches pinned headless builds into `ORC_HOME` only when asked, and `npm run test:engines --prefix cli` (split into `start`, `input`, `touch`, `sound`, `saves` and `layout`, no window) checks `cli/web/` up to the clear no-WebGPU player screen where headless Linux builds have no WebGPU. `orc` and existing tests work without them as before.

### Mended

- On a very low screen the page that says why a game stopped can be scrolled. Before, its link to the lower quality could lie out of reach.
- A game that ended gives the browser's sound device and its sounds back.
- `orc see --film --sound`: a loop now comes in as quickly as in the browser. In films it took about four times as long.
- The example warrior's leap and fall: in the leap both arms swing the hammer up to the chest on the way through the air, where they held it still, and it sinks a moment after the feet land. In the fall the palm meets the ground, not the fist. Its test asks for each of these.
- The kit's guide told games to use `p.aspect` and `p.shadow_reach`. `kit.Picture` has neither, so a game that did so didn't build. Both paragraphs are gone. What is behind the camera the kit has left out by itself since 0.4.0.

## 0.6.0 (2026-12-30)

### New

- Wind in plants: `p.wind = kit.Wind { strong: 0.6 }` and `sway` on a `kit.Thing` move grass, bushes and trees in gusts on the graphics card, along with their shadows from the sun and from lamps. `kit.tuft`, `Mesh.blown` and models without textures mark which part moves how much (`engine/kit/README.md`, "Wind"); models with textures stand still. `wind.at(place, p.time)` tells a game how strong the wind is at a place, for sound or loose leaves. Without `sway` no plant moves, and a game has to change nothing. A shadow-casting lamp redraws any side that holds a swaying plant.
- A material named `thin_leaves` in a model without textures lets sunlight through, like `thin: true` on a thing.
- `kit.apart_all(radius, places)` keeps a whole crowd from standing in each other with one call per step. For each walker it gives the same answer as `kit.apart(k, radius, places)` to the last bit, by looking only at neighbours. Use it for more than a few dozen; a game that keeps `apart` plays as before.

### Mended

- Big crowds of far figures cost the processor less. Figures lower than about 7% of the picture (about 75 of 1080 points) that only play one clip share their pose with all others in the same sixtieth of a second of it: 2,000 light figures take 4.5 to 4.7 ms instead of 10.4 to 11.3 ms on the processor on our computer; with 200 and fewer we measured no clear gain. Whoever turns on a foot, looks somewhere, reaches, stands on steps or slopes, changes its shape or leaves a blade trail (`p.sweep`) is posed as before. Nothing to change in `game/`.
- `orc make` and `orc move` tell all that is wrong with the movements in one run: every wrong name or number in the keys once, and every arm or leg that is too short at its worst moment, clip after clip. Before, each run told only the first. Their numbers have three digits, and the highest and lowest speeds they name for a gait work when entered.
- The example warrior walks, leaps and falls more like a person carrying a heavy hammer: the hammer rides with the body in the walk instead of bobbing at every step, drops with the crouch and stays below the visor in the leap, and in the fall one hand lets go first to catch the ground before the back lands.
- `orc see --film`: if the browser ends on its own while filming, `orc` saves the pictures taken so far and names the film instead of saying `orc itself broke`.

## 0.5.1 (2026-12-30)

### Mended

- The example warrior strikes more like a person: at the hit the arms reach ahead instead of hanging at the ribs, the upper hand slides down the shaft until just before it, and the body sinks a little longer after it. Its test now asks for that.
- `orc move`: while clips stay from the source, the list of which joints are arms keeps the source's arms beside the new ones. Before, a figure that named only one arm made the check silent about the other.

## 0.5.0 (2026-12-30)

### New

- `kit.dungeon(seed, plan)` makes rooms, doors, corridors and places to spawn. Draw and walk on the same blocks from `d.solids()`. Set `plan.floor` for the next floor.
- `kit.Eyes` checks a view cone and line of sight. Walls halve the range of a `kit.Noise`. A `kit.Memory` remembers a sighting, noise or warning until it fades.
- `kit.first_person(hero, level)` makes a `kit.FirstPerson` camera for a walker. It reports footfalls and landings. `eye.ray()` keeps the same aim with head bob on or off.
- `kit.breath(seconds)` limits sprint time. After running out, a walker has to recover 35% before sprinting again.
- `kit.Ease` and `Turn.mix` (`kit/ease.blood`): easing curves (`Linear`, `Smooth`, `In`, `Out`, `InOut`) for `Vec3.mix`, `Camera.mix`, `Color.mix` and shortest-arc `Turn.mix`. Games that do not use them stay as before.
- `kit.cues(long, items)`: deterministic timed `Mark` sequences counted in integer steps (`step`, `advance`, `active`, `progress`, `seek`, `snapshot`, `restore` and `cues_loop`). Games that do not use them stay as before.
- `kit.wall_jump()` lets a walker jump off a wall, keeping speed along it. Another jump needs a landing or a different solid facing another way. Keep the solids in the same order.
- `kit.shots()`: camera shot queue over the game's camera with cut or glide transitions (`shot_cut`, `shot_glide`, `shot_path`, `shot_home`), a smooth path through all keys, `skip`, `hold`, and anchor-tracked hand-back without a jump. Shots and glides go through walls, so cut indoors. Games that do not use it stay as before.
- `kit.daylight(hour, kit.Day {})` and `p.daylight(hour, kit.Day {})`: sun, moon, sky, horizon, shade and stars from one hour (0 to 24), with dawn and dusk apart, optional compass turn, peak height, night ember glow and overcast sky; leaves `p.beams`, `p.reflect`, `p.wet` and `p.sea` untouched, and glides `sun` smoothly to the moon while `sun_color` stays black between -1 and -6 degrees so shadows, `p.beams`, glints and horizon haze hand over cleanly. Games that do not call it stay as before.
- `.thumbs([JUMP, FIRE])`: a stick and keys for these actions on a phone's screen, for several fingers, and with `.mouse(.Look)` a finger beside them turns the view. The stick and a key were tried on one real phone, the finger that turns the view only in a browser that plays a phone. Without `.thumbs(..)` everything is as before.
- `orc play`, `orc see`, `orc check`, `orc speed` and `orc open` take the last build when no file of the game's packages changed since. That leaves out a few seconds of Blood each time.
- `kit.shots()` and `kit.FirstPerson` follow Reduce motion. Hand `p.calm` on: `director.seen(cam, p.between, p.calm)`, `eye.seen(p.between, p.calm)` and `eye.hand(p.camera, p.between, p.calm, thing)`. Shots then stand still and cut in place of gliding, and head and hands no longer move with the walking.

### Mended

- The guide says when to leave `.Whip` out: in a blow that is lifted over the head it crowds the arms before the face. There hips and chest go ahead with keys of their own.
- The sky, high clouds and mirror reflections now blend smoothly over `p.stars` from `0` to `0.25` instead of switching in one step as soon as `stars` rises above `0`. A game with `stars` between `0` and `0.25` looks different; pictures with `stars == 0` or `stars >= 0.25` stay equal to the pixel.
- Walkers, sliding balls, following cameras and rays spend less time among many solids. They skip the exact test for solids beyond the whole trip, keeping the order of the list.
- A mouse click leaves a finger's press alone. With `.touch()` a finger can aim again after the tab was hidden or a mouse button went up unseen. Escape also drops clicks the game has not seen yet.
- A moving camera could tremble while a hit held the game still. Use `eye.seen(hit.between(p))` in place of `eye.seen(p.between)` before `hit.seen`.
- A loop released while the sound device sleeps now ends. `window.orcSound.stats()` counts loops the device could not buffer and sounds still waiting when the game stops as unavailable.
- `orc move` leaves a figure its feet when clips stay from the source file. It named only those that the new clips hold: after a new wave of the hand `orc model` said that it had no feet, `Walk` lost its steps, and nobody looked at how it walks.
- `orc check` and `orc open` say with a `LOOK` when an action waits for a key that doesn't exist, such as `"Spacebar"` or `"Shift"`, and which one was most likely meant. Before, only the person at the keyboard found out, for plays hold actions and not keys.
- `orc make` says what to mend by what is wrong, in the shape, in bones by hand, or in lines and moves; for stretched, squeezed or folded skin at a stiff part it names the `zone` first.
- On the live page, the button for reduced motion could say the old choice for a moment after the system's changed. Now it changes together with the game.
- `orc play --auto --write FILE` says so when the game wasn't won: the play then expects `state = lost` or `playing`.
- `orc publish --one-file` speaks of a surface that was left out only where the game may want it: not of old limestone, and not because of models made of something else.
- The skill said that there is no open landscape: hills are there, only an endless one isn't. It also names now what an agent wants to know while planning: crowds, hits, saves, later loading, cameras, senses, rooms from a seed, the hour of the day, pictures in the display and named scenes. And the guides say that only arms hold something in a gait, and where the button Controls lies.
- Blood's advice names commands that work here (`orc blood map`).
- `orc model` gives no pace for a fall.

## 0.4.0 (2026-12-30)

### Breaks

- `orc make` and `orc move`: whoever stands upright on two legs walks and runs with another trunk. Walking, the chest follows the hips a quarter of a round later; running, the shoulders turn much further than the hips; the head looks ahead. Free arms bend at the elbow, go further back than ahead, and bring the hand in before the body. Who holds something with both hands keeps the shoulders steadier in a run. A model that is made already stays as it is. If you make one again whose `.GoWith` turns chest, hips, neck or arms, look at its walk and run: your `.Turn` adds to these movements now.
- `orc make` and `orc move`: an `.Act` that turns a shoulder blade by `.Turn` is refused with words. Before, that did nothing.
- An exhaustive match on `carve.Do` needs a case for `.Whip(f32)`.
- An exhaustive match on `kit.Form` needs a case for `.Capsule { radius, half }`. The straight part is twice `half` long.

### New

- `orc make`, `orc move` and `orc model` say more about the arms of a figure: a joint that turns over from one moment to the next, a hand turned further than people can, and an arm that swings ahead together with the leg of its side. Which joints are arms stands in the file, in `extras` of its skin beside `feet`; one made before says nothing of its arms until it is made again.
- `orc make` and `orc move`: `.Whip(seconds)` gives a blow in an `.Act` weight with one word: in the key where it is lifted, and `.Whip(0.0)` where it hits. What a hand holds stays where and when its keys say, and the body goes ahead under it: the hips first, then the chest. An arm that holds and carries nothing goes ahead as well, so a blow with the bare hand hits by that much before its key.
- `orc move`: an `.Arm` line may name the joint of the collarbone in the file as `blade`. It then turns with the shoulder, which goes the same way as on a figure that `orc make` makes.
- `orc speed --prices`: measures the GPU cost of each marked shader part (`// part: NAME => REPLACEMENT` ... `// end: NAME`) and the costliest drawn shapes, models, and figures on one frozen steady picture using paired ABBA WebGPU timestamp queries against a whole-vs-whole noise floor. Below-noise numbers are suppressed in both text and `--json`. `orc_draw_stats` now also reports drawn `items` (`name`, slot-0 vertex `buffers`, `instances`, `triangles`) for games using `plain`.
- `orc see --inspect [--json]` and `orc see --debug lights,bounds,solids|all`: opt-in read-only scene inspection (placed camera with ground footprint, rendering flags, drawn things including held items, animated actor bounds, ranked lights with exact shadow-slot assignments, optional `p.debug_solid(s)` / `p.debug_solids(list)` collision solids, and main-view top triangle contributors) plus 3D-projected X-ray debug overlays (capture skipped on ordinary frames and live play). Did you change `game/web.blood` yourself, then add `orc_inspect` from `.orc/upgrade/game/web.blood`.
- `p.words.image(corner, x, y, w, h, file, dim)` and `p.words.icon(corner, x, y, size, color, path)` draw asset images (`.webp`, `.jpg`, `.png` below `assets/`, including inside `--one-file` builds, with `dim` 1.0 full to 0.0 darkened) and safe 100x100 SVG paths in the display. The page reuses DOM elements across frames instead of rebuilding `#words` on every text change, and `orc see` waits for images to decode and reports icons or images that run past the picture's edge. Without these calls old games behave as before.
- `p.label(at, size, color, text)` places world-space labels on fitted dark grounds, nearest first (stable across small camera moves), stacked without overlap, at most ten, dropping behind-camera and off-screen points. `kit.over(i.now, x, y, w, h)` and `kit.over_at(i.now, corner, x, y, w, h)` test deterministically in `step` whether the pointer is over a `.Middle`, `.Top`, or `.Bottom` box (needs `.mouse(.Point).even()`, landscape `width >= height`). Without these calls old games behave as before.
- `Picture.see` opens a round view through solid things marked `opens: true` in front of a point. Their shadows and reflections stay whole.
- Fixed medium now lights at most 864 lines and restores contrast as the picture grows to the screen. High stops drawing extra lines above 1440 and always covers the screen. The automatic pace keeps its steps.
- Solid models and figures with normal maps can skip the surface patterns. A lamp out of reach and the sun behind a solid face take less work. Nothing to change in a game.
- Named scenes for looking, measuring and testing: override `fn scenes() -> Vec<str>` and `fn scene(mut g: Self, name: str)` in `impl kit.Game`, then run `orc see --scene NAME`, `orc speed --scene NAME`, `orc open --scene NAME`, `orc play --auto --scene NAME`, or put `scene NAME` at the top of a `.play` file. `orc check` runs each scene for a second and draws one picture (emitting a `LOOK` if it still matches the start); published pages ignore `?scene=`. A game made before gets it with `orc upgrade`. Did you change `game/web.blood` yourself, then add the export `orc_scene` from `.orc/upgrade/game/web.blood`.
- `p.sweep(actor, joint, base, tip, color, bright)` draws light along a swinging blade from the clip itself. It fades as the blade slows down. `orc check` checks the joint.
- `kit.ways(level, 0.4)` finds a way to one goal for a crowd of walkers. `lead_to` counts once for everybody, `from` gives a direction and `far` a distance on foot. `kit.apart` keeps the walkers apart.
- Hits that are felt: `kit.Impact.new()` gives a hit that stops everything for 2 to 8 steps when a blow lands and shakes the camera, and what is pressed meanwhile counts afterwards. `g.hit.lands(1.0)`, `let .Some(i) = g.hit.step(i) else { return }` and `p.camera = g.hit.seen(eye, mut p)`.
- `actor.act("Slam", g.since)`: a clip that is played once and follows the game's own count of steps, with `pace`. `orc check` knows the clip's name.
- `orc see --compare BASELINE.png [--diff-out DIFF.png] [--threshold N]` and `orc check --compare-shots DIR [--threshold N]` compare rendered screenshots against immutable PNG baselines (validating headers and dimensions before decode, rejecting path/symlink aliases and filename collisions, reporting unrounded changed-pixel fraction and max channel delta, and optionally writing amplified visual diff PNGs).
- Live performance and memory diagnostics in the browser: `window.orcStats()` returns a detached snapshot (`fps`, `between`, `work`, `stepMs`, `drawMs`, `passes`, `draws`, `instances`, `triangles`, `lights`, and live GPU/WASM/pending `memory` plus header-estimated `heaviestModels` for loaded `.glb` files) with zero extra WASM calls on ordinary frames, and `?stats` displays a non-interactive top-right overlay updated at most every 250 ms.
- **Controls on the live page.** Use a standard gamepad, change the keys and buttons, enlarge the words, give them a dark backing or reduce motion. Reduce motion starts as the player's system has it: `kit.Impact` then stops shaking, and `p.calm` tells a game's own `draw`. A game made before gets it with `orc upgrade`; did you change `game/web.blood` yourself, then add `orc_calm` from `.orc/upgrade/game/web.blood`. The browser remembers these choices for each game. Written plays still use action names.
- **A save is tried in `orc play`.** The second run writes it, and new games try it whole and damaged. A trap names the change. LOOK if reading and writing again changes it.
- **A game can save and go on.** `.saves("three-moons", 1)` in `about`, and `fn save(g: Self, mut s: kit.Save)` and `fn load(mut g: Self, s: kit.Saved) -> bool` in `impl kit.Game for Play`: values with names, `s.count("level", 3)`, read back with their limits, `s.count("level", 1, 9) ?? 1`. The page keeps them in the player's browser. A save that is broken, too new or stops the game is put aside, and the game begins. Plays and all of `orc` begin without one. A game without them is as before. `engine/kit/README.md`, "Saves". `orc upgrade` brings the two new exports; did you change `game/web.blood` yourself, then add `orc_save` and `orc_load` from `.orc/upgrade/game/web.blood`.
- Audio mixer channels (`.channel("name", .Music | .Dialogue | .Ambient)` in `about()`, default `.Sfx`), per-step channel loudness (`s.mix(channel, loud)`, `0.0..1.0`, defaulting to `1.0` when omitted), dialogue eviction protection at the 24-voice cap, and automatic ducking of `music` and `ambient` while audible dialogue plays — mirrored identically in live playback and `orc see --film --sound`. Games without channels sound as before.
- `kit.Actor` places feet on steps and ramps with `ground` and `slope`. `reach` and `reach_on` bring a hand to a place or a tool, `bend` guides the elbow and `stop_reach` lets go.
- `kit.Actor`: `actor.shape(name, weight)` and `actor.clear_shape(name)` drive `.glb` morph targets deterministically from `step` (interpolated between steps, up to 64 active targets, 8 strongest drawn per mesh, finite weights checked in `Actor.odd()`, unknown names reported with what the file has). `actor.passes_on(joint, clip, long, seconds)` checks timestamp crossings on limb layers (`play_on` / `play_on_once`), and `actor.done_once(clip, long)` / `actor.done_on_once(joint, clip, long)` check whether a one-shot clip has reached `long` seconds. `orc check --quick` validates plain-text shape, `passes_on`, `done_once`, and `done_on_once` names against `.glb` figures.
- When the picture itself needs more texture memory than the budget, the largest textures lose detail first. If the graphics card runs out of memory before the first picture at the default level, the page tries once at low. Choosing a level rules out a restart, as does starting play.
- `hero.step_on` and `kit.slide_on` move among solids and over static triangles or a heightfield together.
- `kit.heightfield` gives ground height, surface normals and hits from a grid of heights. A ray looks only at the cells below its way, so a long look over a large field costs little.
- `kit.mesh_collider(mesh, surface)` searches a tree of boxes for the first triangle a ray or a flying ball hits.
- Shared `kit` helpers: `kit.soft(from, to, x)` smooth step, `Ray.at_height(y)` horizontal-plane ray intersection, `Words.key(corner, x, y, size, name)` centered HUD key cap, and `Sea.foam` (`0.0` to `2.0`, default `1.0`) for controlling shore foam on brooks, ponds, and surf. Without setting `Sea.foam`, existing pictures stay the same.
- `solid.of(kit.Surface { tag: 1, grip: 0.1 })` changes the grip under a walker. Rays and swept balls report `hit.surface` with the tag, grip and bounce for game rules.
- `kit.capsule(at, radius, height)` gives a solid with round ends that can face any way.
- Walkers follow the wall in a corridor that climbs and leans, and can walk along a low ceiling on a rising floor.
- `kit.ramp(from, to, wide, thick)`: a block to walk up, whose top goes from one place to the other. And any solid can be tilted, `solid.turned(turn)`: rays, `first_ball`, `touches`, `bounds`, the walker, the camera and `p.solid` go by it. Solids without a turn are reckoned as before, to the last digit. `kit/README.md`, "Tilted ground".
- Model and figure textures make room on the graphics card when over budget, while a game loads as well. Returning to a room restores them from the same files. If such a file can't be loaded then, its small copy stays, the game goes on, and it is tried again later. No game changes needed.
- `orc publish` shows how much loads before the first picture beside the size of the whole folder. The 30 MB warning follows the first picture. For models and figures of 10 MB or more together that the first picture can do without, `orc check` suggests a list for `.later`.
- `.later(["cave.glb", "troll.glb"])` in `about`: these models and figures load while one plays, and the game begins without them. Is one needed before it is here, the game stands still for it and goes on where it was, never with a hole in the picture. Plays and `orc see` come out as before. Without it a game waits for all its files, as before. Did you change `game/web.blood` yourself, then add the export `orc_waits` from `.orc/upgrade/game/web.blood`.
- What the camera can't see is no longer painted, neither in the picture nor in the mirror of a wet floor, and what is too far away to throw a shadow into the sun's shadow maps isn't drawn into them. Figures are tested in their pose, except those with morph targets. Things behind the camera still light and throw shadows, and pictures look as before. Nothing to change in `game/`. `orc see` says how many things were in sight; with `--json` it is `drawn.things`.
- `orc see` reports GPU and WASM memory weight (`drawn.memory` in `--json`: `textureBytes`, `screenBytes` for render targets and shadow maps, `bufferBytes`, `wasmBytes`, `peakWaitingBytes` for the largest command-stream hand-over, and header-estimated `heaviestModels` for loaded `.glb` files), `orc check` emits a `LOOK` hint when estimated model weight exceeds initial GPU thresholds on any quality level, and `docs/looks.md` notes the unpacked GPU cost of 1024 and 2048 pictures.
- `orc make` and `orc move` say when the clang of this computer has a known fault, and which version mends it.
- [A hammer in both hands](carve/example/warrior.md) shows how one hand slides down the shaft as a figure strikes and both let go as it falls.
- More figures made of formulas, with the game that moves them, in [carve/example](carve/example/README.md): a dock crane, a snake and a cat. And a practice yard in `kit/example/yard`, with a crowd that finds its way, hits that are felt and named scenes.
- `game/web.blood` has seven exports more: `orc_scene`, `orc_spare`, `orc_waits`, `orc_calm`, `orc_inspect`, `orc_save` and `orc_load`. `orc upgrade` brings them. Did you change that file yourself, then take them over from `.orc/upgrade/game/web.blood`; without them the game runs as before.

### Mended

- `orc make` and `orc move`: a hand that holds something turns its arm the same way walking, running, at rest and in an `.Act`. Before, that hung on how the arm hung or swung just then, and the hand slipped off while one faded into the other. A `.Turn` of the upper arm or forearm before its `.Hold`, once needed against that, changes nothing any more.
- `orc make` and `orc move`: when a hand is turned about the length of its forearm, the forearm takes half of it, and the skin at the wrist is no longer wrung alone. The hand lies as before.
- `orc make` and `orc move`: an arm whose elbow was bent backward, or that was turned over, no longer flips within one moment when its hand takes hold or lets go in an `.Act`.
- `orc make` and `orc move`: a shoulder that goes along with its hand moves round the inner end of its collarbone and as far as that is long, no longer straight and by the length of the arm.
- Smooth metal no longer picks up a second blue tint from the sky. So in a game made before, gold looks warmer and a bright blade darker: look at your metal after `orc upgrade`. A joint stretching the skin across a fold could make white specks there.
- Plain-language out-of-memory errors in the browser and tools: WASM memory exhaustion (trap code 7 at 512 MB or above, failed `blood_alloc`, worker OOM, or JS buffer allocation failure) and WebGPU `GPUOutOfMemoryError` (deduplicated after the first error) show a clear player message with a clickable link to reopen in lower quality (preserving `seed` and other query parameters) or advice to close other tabs on `low`, while `orc play`, `orc see`, and `orc check` report live memory bytes and the heaviest loaded `.glb` model. `device.lost` keeps its base wording and adds the lower-quality suggestion only when live GPU bytes are at or above the level threshold.
- Figures respect `MASK` and light the back of a `doubleSided` material from its own side.
- Figures now show glass (`BLEND`) in the same pass as panes on models.
- On models, `MASK` cuts holes in the surface and its shadow at the file’s alpha cutoff.
- A model material with `doubleSided: true` shows both sides, in the picture and in the mirror.
- Glass panes on models are painted from far to near as the camera turns, even when the nearer one came first in the picture.
- A line that breaks off for a moment cost a game that file, and often the game: now a file is asked for twice more, after one and after three seconds. What the host says isn't there is asked for once, as before.
- After loading, up to four workers kept the memory they had needed for the largest pictures, 60 MB each and more, for as long as the page was open. Now they end after ten seconds without work.
- A game's sound files that nobody preloads were fetched all at once and took a slow line from its models. Now they come one after the other, and one that is played before its turn comes at once.
- A thing with a `size` below 0 and a mesh that doesn't stand round its middle could lose the shadow that a lamp with `casts: true` throws of it.
- `orc doctor` now lists `orc move` among the commands that need clang 16 or newer.
- `orc check` stops a game that takes longer than 15 seconds to return from `orc_about` and names the call that took too long.
- If a figure seems to face away from +z, `orc move` now suggests checking the source model before exporting it again. Turning the actor only changes playback.
- `orc check` holds the names in `stride`, `point` and `stop_point` against the figure's file, too. `stride("walk", ..)` for a clip called `Walk` was only told when the game stopped there.
- For stretched or squeezed skin, `orc move` now suggests turning the joint less or adjusting the source model's skin weights.
- When a gait is too fast or too slow, `orc move` now suggests checking the source model's units before changing the speed.
- `orc move` reads nodes that are placed with a matrix, as some programs write them, and writes them as place, turn and size. Only a slanted one is refused.
- `orc move`: a clip that is replaced takes its numbers out of the file. Before, the file grew with every run over a clip of the same name.
- `orc move`: a `blade` that isn't the joint its leg hangs on, or that hangs on no joint of the back, is refused with the names of both. Before, the leg moved oddly.
- `orc move`: legs whose hips lie in one place, as a spider's may, count as pairs of their own by where their feet stand. Before, they all stepped at once.
- When there are more than eight clips, `orc move` shows new and replaced clips first. The order in the file stays the same.
- On Windows the program built by `orc make` no longer gets the user's name, home or search path. It uses its own folder for temporary files. On all systems it no longer gets Node's coverage folder.
- `orc model` and `orc make` draw a figure without feet, such as a bird, so high on the sheet of its clips that nothing of it vanishes in the ground, and say by how much: `raised` in `--json`.
- The sea, and what a wet floor mirrors, threw their pixels away before they were done. Some versions of Safari can make bright dots of any colour of that on an iPhone or a Mac. Now they do it last. Nothing to change in `game/`; in shaders of your own, too, `discard` belongs behind the last loop.
- `orc make` and `orc move`: in an `.Act`, the shoulder blade of a front leg goes up with a paw that is lifted, as it does in a walk. Before, it only slid ahead and back. A model that is made already stays as it is.
- `orc make`: on a figure that stands upright, skin on the inside of one leg, such as a knee guard, no longer goes partly with the other leg where nothing is between the two. Before, it was drawn into a ridge when the knees were far apart. A robe or the seat of trousers still goes with both. A model that is made already stays as it is.
- `docs/models.md` says what ends a `.Leap`: the first key without it. And in which order a `.Turn` with more than one number goes: about z, then y, then x.
- Guides (`kit/README.md`, `cli/CONTRACT.md`, `skills/orc-blood/`): document built-in half-res SSAO, dynamic internal resolution scaling (capped at up to `432p`–`1760p` on live `medium` pages), swept-sphere continuous collision detection (CCD), `Actor.passes` animation-event moments, lamp shadows/priority and joint attachments, `orc speed`, `orc check --save-shots` / `.play` `see` checkpoints, `orc publish --one-file` per-asset breakdown, `window.orcSound.stats()`, and `window.orcTook`.
- A game whose models have very heavy shapes could still end with a trap while it loaded: only decoded pictures were counted, and the shapes waited in its memory for the first picture. Now everything that waits counts, and it goes to the graphics card from 24 MB on instead of 96. With many large pictures a game needs about half as much memory while it loads. A game has it once this `orc` publishes it again.
- `orc upgrade` left the old `package.lock` in a game that has no record of it (begun before 0.1.0, or with a record made by hand), and then blamed the network. Now it changes a list that nobody touched. One that was changed in the game still stays, and `orc` says what to do with it.

## 0.3.0 (2026-12-29)

### Breaks

- **Blood 0.0.26 instead of 0.0.23.** Run `orc doctor --install` once, then `orc upgrade --yes` in the game's folder: it changes `workspace.blood` and `package.lock` by itself. Most games need nothing else. In `game/`, change only what is there of these:
  - `std.bytes.Writer` is gone. Use a `Vec<u8>`: `Vec.new<u8>()` instead of `std.bytes.Writer.new()`, `.push(v)` instead of `.push_u8(v)`, and leave `.into_vec()` out.
  - `{ FULL }` in a pattern was compared with a `const FULL` of that name. Now it is a new name that takes any value, and with `is` nothing tells you. Write `{ FULL: FULL }`. Patterns such as `.Some(FULL)` and `{ left: FULL }` compare as before.
  - `impl<T> Trait for Thing` where `Thing` has no `T` is refused. Leave the `<T>` out.
  - `.sin()` and `.cos()` of an `f32` are more exact: about one value in six is another one in its last digit. If a play in `plays/` ends differently for it, play it again with `orc play` and write down what is true now.

### New

- `orc make`: a shape with `fn figure` says where the lines through its body run (`.Back`, `.Neck`, `.Leg`, `.Arm`, `.Follow`, `.Swim`, `.Stiff`) and gets a skeleton, skin weights, and movements with feet that stay on their prints — walk and trot (run on two legs, and on six or more) on two, four, six, or eight legs, gallop on four legs, and `.Swim` waves for snakes, fish, and beating wings, with the `stride` line told also for figures without feet. `docs/models.md`, "A figure that walks" and "More legs, a gallop, and none at all".
- `orc make`: `.Act` (at most 30 seconds) for blows, leaps, coils, falls, and machines as poses in time (`.Turn`, `.Curl` on `.Follow`, `.Swim`, or `.Stiff` lines, `.Put`, `.Hold`, `.Free`, `.Elbow`, `.Late`, `.Body`, `.Crouch`, `.Sit`, `.Leap`, `.Lean`, `.Stand`, with `comes: .Soft`, `.Hard`, `.Over`, `.Even`, `.Through`, and shoulders that follow a held hand), `.Rest` for standing and breathing, `.GoWith` and `.RestWith` for carried weapons or folded parts (`.Swing` lets them heave in step), and `.Follow` for tails, ears, chains, and ropes that swing after. `docs/models.md`, "Blows, leaps, and things that open".
- `orc move NAME --onto FILE.glb`: puts movements written with `impl carve.Moves` (`figure` with `joints: [..]` in place of `points`, optional `blade` for four-legged shoulder blades, `.Swim` lines of two or more non-upright joints, plus `clips` and `pose`) onto an existing `.glb` with a skeleton, writes a new `assets/NAME.glb` without touching `FILE.glb`, keeps existing clips (replacing any of the same name and saying so), keeps `asset` copyright, author and licence fields (`copyright`, `extras`, `extensions`), refuses skeletons stretched unevenly above their joints, tells the `stride` line also for figures with no feet, and checks the result with `orc model`. `docs/models.md`, "A file with a skeleton of its own: orc move".
- `orc make` and `orc model` say in words what is wrong with how a figure moves, with the clip, the joint, the second, and how much: a foot or hand that slides or slips, a foot that hangs or goes into the ground, skin that is stretched, squeezed, folded, or too coarse, a jump or jolt where a round begins anew, or a clip whose speed is not the one its feet go. Each is a `LOOK` hint and changes no verdict. `orc model` reads the feet that `orc make` names instead of guessing, and says nothing of feet for a snake or machine.
- `kit.Actor`: `actor.stride(clip, rate, round, lands)` keeps steps matched to the ground covered, stays in step while fading between clips (such as Walk and Run), and keeps low soles on their prints through turns (`orc make` and `orc move` print the exact call; for any other figure `orc model` tells its three numbers). `actor.point(joint, tip, place)` and `actor.stop_point(joint)` point a limb at a place in the world and let go.
- `orc sound` and `orc check` emit a `LOOK` hint when a game preloads more than 8 cues or more than 10 MB of sound files behind the loading page.
- One expression can hold some 500 calls in a chain, as in `kit.about(..).model(..).model(..)`. Before, Blood refused it from about 190 on.

### Mended

- A game made for another Blood than this orc's: `orc check`, `orc see` and the others say so and name `orc upgrade`. Before, they spoke of the network. And an `orc upgrade` that goes back because the game doesn't pass with the new Blood says what is wrong and what to change.

## 0.2.2 (2026-12-29)

### New

- `orc see` says how many lights a picture had, how many the level had room for, and whether any with `priority: true` were left out; with `--json` it is `drawn.lights`. A game made before gets it with `orc upgrade`. Did you change `game/web.blood` yourself, then add the export `orc_draw_stats` from `.orc/upgrade/game/web.blood`.

## 0.2.1 (2026-12-29)

### Mended

- `orc new` now allows a folder that holds only what `npx skills add` puts there (`skills-lock.json` and the agent's skill folder), while still refusing folders with any other files.

## 0.2.0 (2026-12-29)

With contributions from [dnh33](https://github.com/dnh33) ([#2](https://github.com/TheOrcDev/orc-blood/pull/2), [#3](https://github.com/TheOrcDev/orc-blood/pull/3)) and [BriyanPatel](https://github.com/BriyanPatel) ([#4](https://github.com/TheOrcDev/orc-blood/pull/4)).

### New

- `About.add_models(["a.glb", "b.glb"])` adds several models in one call in order, without deep fluent chaining.
- `orc publish --one-file` now reports per-asset raw, compressed, and embedded sizes, compression (`gzip` or `none`), and observed usage (`startup`, `replay`, `both`, or `unknown`) in both `--json` (`assets` and `summary`) and text output, while keeping unrequested user assets embedded for safety.
- `orc model --measure FILE.glb FILE.glb` only measures, many models at once and in a moment, without the engine and without a browser. It says that nobody has seen them.
- `orc see` names words that run out of the box they begin in, or out of the picture, and by how much. It measures them where they are drawn, with the real letters.
- Lamps can throw shadows: `casts: true` on a `kit.Lamp`, and `clear` for what is too near to it to throw one. A lamp with `casts: true` has priority by itself so decorative glow can't push it out. Without it a lamp lights as before.
- A wet floor that mirrors what stands on it, with puddles: `p.wet = .Some(kit.Wet { level: 0.0, much: 0.4 })`. On the low level it mirrors only the sky.
- Beams of sunlight or moonlight in dusty air: `p.beams = .Some(kit.Beams { much: 0.15, reach: 18.0 })`.
- `orc make NAME` makes a model out of a shape written as formulas, `models/NAME.blood`: triangles, baked pictures, joints and movements. It needs clang 16 or newer, and no other program. `docs/models.md` is its guide; `docs/looks.md` says when to take it and when `sculpt.mjs`. It runs what lies in `models/` as programs, without rights to files, programs or the network: still not in a game that you don't trust. It writes only over its own models.
- Models of `orc make` weigh about half of what the same pictures weigh as plain JPEGs: they are written in passes from coarse to fine, with codes made for each, and the shape in fewer bytes.
- `docs/looks.md` has the numbers of a closed hall by night.
- `orc publish` packs the game and its models, and the page unpacks them: a smaller download from any host, without settings. What is packed and can't be opened again, or is over 512 MB then, keeps a game from being published: nobody could say whether something private is in it.
- `orc speed` measures how many pictures a second this computer's own graphics card draws and how much of the processor the game takes (on a Mac, leaving out what other programs disturbed). Loads the real card fully: ask the person first, and never run it on a stranger's game.
- `orc see --film --sound` mixes synchronized game audio offline at 48 kHz stereo (Opus track) directly on the deterministic replay clock, with optional `--sound-events FILE` JSON output. Without `--sound`, `--film` stays single-track and silent.
- `priority: true` on a `kit.Lamp`: things that glow can't push it out of the lights that a level has room for, four on low. `lights: false` on a `kit.Thing` or a `kit.Actor`: it glows and blooms and lights nothing, so it takes no lamp's place. Without them every picture is as before.
- Sparks, flashes and lines of light that stay at a figure's joint while it walks, turns and swings its arm: `p.sprite_on(g.man, "hand.R", sprite)` for a muzzle flash, `p.line_on(g.man, "hand.R", barrel, to, width, color, bright)` for a tracer or a laser, `p.tether(from, to, ..)` between two ends with `kit.at_joint(..)`, and `p.lamp_held(..)` for a light that turns with the hand. `orc check` knows their joint names.
- Baked interior reflection maps for smooth metal and glass: `.reflection("hall.jpg")` in `about` (2:1 PNG or JPEG below `assets/`) and `p.reflect = .Some(kit.Reflect { map: 0, mix: 1.0, bright: 1.0, yaw: 0.0 })` in `draw`. Without `p.reflect`, mirrors show the sky as before.
- Depth-tested in-world text surfaces for cockpit readouts and control panels: `p.sign(kit.Sign { at, turn, wide, high, size, color, back, glow, text })`, using a deterministic built-in monospaced SDF font with tabular digit widths. Games without `p.sign` are unchanged.
- `orc check --tests` looks only at types, rules and the game's own unit tests, without a picture and without the plays: for tuning a game's numbers.
- Kept `.play` scripts may add `see [LABEL]` or `see at TIME [LABEL]` render checkpoints: `orc check` renders those moments in the same headless WebGPU browser, checks shader/GPU/blank-frame errors with an exact `orc see` repro command, and with `--save-shots` saves PNGs under `.orc/check/`. Plays without `see` behave identically.
- `.mouse(.Point).even()`: `point_x` has the same measure as `point_y`, and `camera.ray_through(i.now.point_x, i.now.point_y, 1.0)` goes exactly through the arrow in a window of any shape. Without `.even()` everything is as before.
- `.touch()`: a game that can be played with one finger says so. A phone then begins it without the notice about a keyboard, and a tap with `.mouse(.Point)` counts where it lands. More fingers than one are passed over. Tried in a browser that plays a phone, and on no real phone yet. Without `.touch()` everything is as before.
- `.modifiers()`: opts a game into receiving bound `Control*` or `Alt*` keys (and bound keys held with them) in the browser while keeping unbound shortcuts and `Meta*` browser-owned. Without `.modifiers()` everything is as before, and `orc check` and `orc open` now emit `LOOK` hints when a game binds `Control*`, `Alt*` or `Meta*` or pairs `Control*` with `KeyW`/`KeyT`/`KeyN`.
- `.font("NAME.ttf")`: letters of the game's own for its words, from a .ttf in `assets/`, with a line in CREDITS.md as for every file. Without `.font(..)` everything is as before.
- `p.words.width(5.0, "text")` tells how wide a text comes out, so that a box can be made to fit it: `p.words.width(5.0, says) ?? 60.0`. Before, games could only guess, and words ran out of their boxes.
- `shaded: false` on a `kit.Thing`: the shadows of others don't fall on it. For a sea of clouds below the game, which looked like snow with the sharp shadows of what floats above it. Without it everything is as before.
- `docs/looks.md` shows how an opponent of stone or metal is made that moves, a golem, a statue or a robot: stiff parts that hang on each other, sculpted with Node alone. `AGENTS.md` of a game, `orc model --help` and the kit's README lead there. It says plainly that people and animals can't be made this way.
- `.preload("NAME")` in `about`: loads and decodes named sounds behind the loading page before the game begins, so critical cues play on the step requested instead of dropping when decoded late. Without `.preload(..)` everything is as before.

### Mended

- Sounds dropped as late, unavailable, overwritten while loading or cleared when the tab hides are now counted on `window.orcSound.stats()` instead of disappearing in silence, and a hidden tab clears pending late cues so stale speech never plays after returning.

- Declaring more than 24 actions in `about()` now reports the count, the 24-action limit, and action #25 by name in `orc check` and `orc play` (and names duplicate or invalid action names), instead of trapping inside `orc_about` with a generic assert failure.
- `orc check` now gives a targeted split-chain hint when a long `kit.about(..).model(..)` chain hits Blood's `nesting exceeds maximum resolve depth` limit, and `docs/blood.md` and `kit/README.md` document the split-chain pattern.
- `orc publish --one-file` tells of the engine's surfaces that it leaves out only where the game may want one.
- `CREDITS.md` of both starters says that "nothing by others" is about the game's own files, and Sun Court's says which ten models have pictures in them.
- Without JavaScript a game's page says what is missing. Before, it stayed black.
- "Click to begin" is true in a game that looks with the mouse: the first click takes the mouse and, where the action `begin` has `Mouse0` among its keys, also begins. Before, it took a second click. After Escape a click only takes the mouse back, as before, and so does the first one in every other game.
- Two buttons of the mouse at once: each one is held for as long as it is down, in any order. Before, the second one was lost, and the first one could stay held after both were up. What was held also ends when the page gives the mouse back or its tab is hidden.
- A game with many large pictures could end with a trap while it loaded, most of all on `high`: all of them waited in the game's memory for the first picture. Now the page hands them to the graphics card on the way. `orc play` and `orc check`, which have no card, let them go.
- `orc upgrade` says, where it finds nothing to do, that a newer orc may be out and how to get it.
- `orc play --auto --write` also keeps `wait` lines that you put behind the end of the play, and what you expect after them, and it looks at the file before it builds the game.
- `orc check` writes the numbers of a failed unit test as one writes them, 1.5 and 999 instead of 1.50000000e+00 and 9.99000000e+02.
- `orc check`, `orc play` and `orc publish` give loading a game's files 60 seconds of its own and say so when that isn't enough, with the file it was at. Until now it counted as a part of the first step, so that large models on a busy computer were called a loop that never ends after 15 seconds. A step still has its 15 seconds.
- With `sun_color` 0x000000, as in a closed room, the sun's shadows are no longer drawn and looked up for nothing.
- Water isn't worked out any more for the pixels where something stands before it. A game with a sea looks the same and leaves the graphics card more room.
- `orc check` shows mistakes of form first, and says when names that are missing elsewhere may only follow from them: one wrong bracket could stand in the middle of thirty other messages.
- A model with a normal picture could show bright and black blotches where a lamp only grazed it: there its own shape decides now, as it does for the relief of a stuff.
- `AGENTS.md` of a game says that files are read one at a time, because many agents' tools cut a long output off, and a file above 30 KB in parts.
- `docs/blood.md` and `kit/README.md` show how a small helper for an own shape is written: as a `fn` beside it, because a closure kept in a `let` cannot use the local values of the function around it.
- `AGENTS.md` of a game says how a failed unit test shows its values, and what to tell a person about a game that looks with the mouse: click the picture first, and Escape gives the mouse back.
- `docs/looks.md` says when words need a dark box behind them: over anything bright or busy. Before, it told games to use none at all, and white words on clouds could hardly be read.
- `engine/art/sculpt.mjs` names the bounds of a model as they are in the file. Before, they missed the rounded corners by a few hundredths of a millimetre, and a material's name with letters such as ö put the data off the step of four bytes that glTF asks for. Shapes and pictures stay the same.
- `kit/README.md` says how many own shapes a game may have (hundreds), and that an empty one does no harm.

## 0.1.1 (2026-12-28)

**Still an early version: experimental, not stable yet, and its graphics are still growing.**

This version is about looks, and `orc` now also runs on Windows. We made a game of our own look better, and what we learned from it is in the engine now. Nothing in `game/` has to be changed. What is made of `.Limestone` or `.Leaves` looks different by itself, see Mended, which also names the way back. Leaves, mist, old stone and fuller colours come only when a game asks for them.

What we have not tried is the same as for 0.1.0 below, with two differences: the normal map seen from very near is mended, and Windows is tried on one computer. We ourselves still test on Linux. Many leaves and baked models cost more to draw, and how fast that is on ordinary computers we don't know either.

### New
- Pictures of surfaces that the engine brings along: `.Limestone` and `.Leaves`. A game asks for them as for every stuff, `p.of(.Limestone)` after `p.box(..)`, and has no file to load. `seed: 1` and so on in a `kit.Thing` lets equal things look different.
- Low mist: `p.mist` (0 none, 1 so thick that one sees about 10 m at its level), `p.mist_level` (the height at which it lies, in metres) and `p.mist_high` (so many metres higher about a third is left). None unless a game asks.
- Colours in the corners of own shapes: `m.painted(at, normal, kit.rgb(0x4F7233).light())` instead of `m.corner(at, normal)`, times the thing's `color`.
- Hedges, bushes, treetops, ivy and grass out of real leaves: `kit.leaves_on(body, kit.Leaf { .. }, 7)`, `kit.ivy_along` and `kit.tuft` make shapes for `meshes`. Draw them with `stuff: .Leaves, thin: true`, and the sun shines through.
- Limestone that has stood outside for long: `old: true` in a `kit.Thing`, or `p.old()` after `p.of(.Limestone)`. Rain streaks, lichen, dirt in its corners and moss on what looks up.
- Darker darks and fuller colours: `p.vivid = 1.0` in `draw`. 0, exactly as before, unless a game asks. Shade gets darker and bluer with it, dark skin and dark wood nearly black: so raise `p.shade` by about 0.1 and take a less blue `p.sky`, and look at your darkest scene with `orc see`.
- Every game brings the sculptor along: `engine/art/sculpt.mjs` makes models from formulas and bakes colour, relief, roughness, metal and dirt into one `.glb`, with Node only and in seconds. `node engine/art/milestone.mjs` in a game's folder is a whole example. Nothing in a game changes by itself.
- A guide to looks, `engine/docs/looks.md`: what gives a beginner's work away, how large and how rich things should be, how to sculpt and bake them, numbers for light and air, and how to look and mend. `AGENTS.md` of a game leads to it.
- `orc` runs on Windows 10 and 11 (x86-64), with the same commands. It is tried on one computer with Windows 11, where Slipstream has also been played in Brave. Its tools lie in `%LOCALAPPDATA%\orc-blood`.
- A new game has a `.gitattributes`, so that Git on Windows leaves every file as it is. A folder that has one already counts as not empty for `orc new`. In an older game that is also worked on with Windows, write the two lines `* text=auto eol=lf` and `/engine/** -text` into that file.
- What Blood keeps of its builds stays below 5 GB, or what `ORC_CACHE_GB` or `~/.config/orc-blood/cache-gb` says: after a build, `orc` removes what belongs to deleted folders and then what was not used for longest. `orc doctor` says how much it is, and `orc doctor --clean` clears it. What 0.1.0 has left there counts only from the next build of its game on, and what belongs to games you have deleted since stays. To be rid of that, delete the folder `cache` in `~/.local/share/orc-blood` once, while no `orc` runs: the next build of each game makes its part anew and takes longer. On Windows this is untried.

### Mended
- `orc doctor` notices when a computer has no Git, and says how to get it. Until now it passed, and the first build then blamed the network.
- `AGENTS.md` of a game says how a win is recorded with `auto()`, and what to tell a person who has never used a terminal. The agent also tells them what `orc check` did not check, above all when the unit tests could not run.
- `orc doctor --install` names no percentage when the server doesn't say how much is coming, and says how much room the tools take on the disk.
- `orc check` says it when Git changed the ends of the lines in `engine/`, once for all files, and no longer calls each of them changed by hand.
- `orc publish` also finds the folder of somebody whose name has letters beyond a to z.
- `orc new` takes a `.GITIGNORE` in capitals for what it is on Windows and most Macs, the same file as `.gitignore`, and doesn't write over it.
- The relief of a model's pictures no longer drops out in whole triangles when one looks at it from very near.
- `.Limestone` and `.Leaves` look like real stone and real leaves instead of a worked-out pattern. You see it in every game that uses them, also on a model or a figure whose material has such a name (`limestone`, `sandstone`, `leaves`, `hedge` and so on) and no pictures of its own. Nothing has to be changed. For the old look: `p.pictured = false` in `draw`, which brings the patterns back for the whole picture.

## 0.1.0 (2026-12-27)

**Early version. ORC BLOOD is experimental and not stable yet, and its graphics are still growing.** Not stable means: things may change from one version to the next, also how the same game looks. This file then says what changed, and `orc upgrade` brings a game along.

This is the first version. With it a coding agent can make a small 3D game, and you play it in your browser.

What we have not tried, and what is rough:
- **The whole way on a Mac**, from the clone to the open game as README.md describes it. Parts of it ran before this version on a single Mac, with an M4: `orc doctor`, the tests, and both games. We work and test on Linux. Windows isn't supported.
- **Firefox.** All our tests run in Chromium. In Safari 26.5 on a Mac, Slipstream has been played, with picture and sound as they should be; more than that is not tried there. Games need WebGPU, and a current Chrome or Edge is the safest choice.
- **Phones and tablets.** There is no touch control, so the two games can't be played there, and no gamepad either.
- **Speed** on ordinary computers. The tests draw in software, and that says nothing about it.
- **How good a game becomes** when an agent works alone from one sentence. That is not shown yet, so look at it, play it, and say what should be different.
- **A model with a normal map, seen from very near.** At about a metre, for some models already at two, whole triangles can lose their relief. That is not mended in this version.

### New
- The kit that games are made of: models, figures that move by the clips in their file, light and shadows, sounds and music, words and bars on the screen, walking and jumping, simple solids, a camera that follows. `kit/README.md` shows it with a whole small game.
- The command `orc`, which begins a game, checks it, plays it, takes pictures of it, measures its sounds and models, and makes the finished folder. `orc help` names everything.
- Two games to play and to build on: `space` (Slipstream) and `arena` (Sun Court).
- For agents: a skill in `skills/orc-blood/`, `llms.txt`, a guide to the language, and an `AGENTS.md` in every new game.
- The engine has a version. `orc --version` and `orc doctor` say it, `orc new` writes it into the game, and `orc check` says how the engine in a game stands to this one.
- `orc upgrade` brings a newer engine into a game. It shows first what would change, runs `orc check` afterwards, and goes back if that fails.

### Breaks
Only for a game begun before the engine had a version (`orc check` says "from before 0.1.0"). `orc upgrade` works for it too. Its `AGENTS.md`, `CLAUDE.md` and `GEMINI.md` stay as they are when they differ, because nobody can say who changed them: the new text lies in `.orc/upgrade/`.
- `step` takes a third thing, what is to be heard. In `game/game.blood`, in `impl kit.Game for Play`, it was `fn step(mut g: Self, i: kit.Input)` and is `fn step(mut g: Self, i: kit.Input, mut s: kit.Sound)`. A game without sounds leaves `s` alone.
- The folder `assets/engine/` belongs to the engine. A game could have files of its own in it, and now `orc check` refuses that and nothing in it is loaded. Give the folder another name, and change that name wherever `game/` asks for the files.
- `orc play` and `orc check` also notice a missing file that only the very last picture of a play asks for. A play that passed before can fail for that: put the file there, or take its name out of the game.
