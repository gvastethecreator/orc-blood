# Somebody else in Maren's place

This game is one place with one person in it. It is made to be changed: who she is, how she feels, what she knows and what she says stand in two files,
`game/person.blood` and `talk/person.json`. Only the game's own name, her looks and the place stand elsewhere:

| What you want to change | Where |
|---|---|
| Her name, her mood, her first words, the line under the title, the ending | the constants at the top of `game/person.blood` |
| The questions and what she answers | `questions()` in `game/person.blood` |
| How an AI plays her, and all that she may tell | `talk/person.json` |
| The game's name | `kit.about("Maren's Orchard")` in `game/game.blood`, and the title in `game/hud.blood` |
| The name of its save | `.saves("orchard", 1)` in `game/game.blood`: a name of its own, once, before anybody plays your game. After that it stays, or their saves are lost |
| How she looks and moves | `models/person.blood`, then `orc make person` |
| The place | `game/picture.blood` |
| What her answers change in the game | beside `g.her.ask(..)` in `game/game.blood` |

**What keeps its name, whoever stands there:** the actions `talk`, `how`, `one`, `two`, `bye`, `again`, the moments `how`, `one`, `two`, `bye`, `talk` on the
card, the card's file `talk/person.json`, and the figure's clips `Idle`, `Talk`, `Think`, `Sway`, `Grieve`, `Point`, `Ease` and `Nod`. The plays go by these names, so they pass with another person, too.
`her`, `HER` and `she` in the code and the plays can stay as well: no player sees them.

## Step by step

1. **Decide four things** before you write: a name, a mood with a reason for it, and two things that this person knows and the player would like to know.
   Good ones can be used: where something is, when something happens, what one should never do. The mood goes away when both are told, so let it hang on them.
2. **`game/person.blood`:** `NAME`, `MOOD`, `MOOD_AFTER`, `GREETING`, `HINT`, `ENDING`, `ANYTHING`, `AGAIN_PLEASE`, then the four questions. Leave `action`,
   `key` and `moment` as they are. `verb` is one word for `orc sense`. `HINT` stands under the title and says whom to ask about what: mind "her" in it.
   - `line` is the whole answer for everybody who plays without an AI, and online that is everybody. Read each one alone: does it answer the question?
   - `clip` is the movement that goes with the answer: `"Talk"`, and without this line it is that, suits every answer. `"Grieve"`: head and
     shoulders go down. `"Point"` looks up into the tree on the player's right, with an open hand. `"Ease"`: looks after the bees that fly home to the yellow hive, and then
     the shoulders come down. `"Nod"` is for a goodbye. Does each still suit its new answer? `"Ease"` makes sense only with something to look at there.
   - Up to 200 letters fit well on a phone, 600 are the limit. A question fits in one row with up to 34 letters,
     `HINT` and `ENDING` with up to 48.
3. **`talk/person.json`:** the same person for an AI. `speaks` says in two or three sentences who this is and how they talk, `samples` shows it.
   - `express` in `how`, `one`, `two` and `bye` says the same as the written line. `may` are the only facts that may be added.
   - `may` in `talk` is all that this person knows when the player types something of their own, 24 sentences at most: name, age, work, family, the place, both
     things, what they like and don't. What isn't there they don't know. If nothing of Maren's is to remain, every sentence has to be new.
4. **Look for what is left of her:** `grep -rniE "maren|bee|hive|swarm|orchard|honey|smoker|veil" game talk` finds the names of the game and the place, too.
   - **What stays in the picture needs a reason.** If another person stands between the same hives, in the same hat and veil, let a written answer say why, best
     the one to `how`: "The hives are my neighbour's." What stands only in `talk/person.json` is never heard without an AI.
   - In `plays` and `models` her name stands only in comments. `CREDITS.md` says where the two models come from: leave those lines while you use them.
5. **Try it:**

```sh
orc check --quick
orc play win typed again              # they need no change
orc sense --do "talk NAME"            # what is here, and what one can ask, the name as it stands there
orc sense --do "talk NAME" --do "VERB NAME"     # and the answer: each call begins anew, so both stand in one
orc see win --at 0.5s --at 2s --at 3s --at 4s --at 5s --at 11s     # title, first words, three answers, ending: is any line cut off?
orc see win --at 0.5s --at 2s --at 3s --at 4s --at 5s --at 11s --size 390x844     # and on a phone
orc open                              # play it, and type something of your own
```

## A whole example

A lighthouse keeper who waits for a boat. In `game/person.blood`:

```blood part
const NAME: str = "Tomas"
const MOOD: str = "impatient"
const MOOD_AFTER: str = "calm"
const GREETING: str = "Not now. Or yes, now, but quickly."
const HINT: str = "The lighthouse keeper waits for a boat. Ask why."
const ENDING: str = "Now you know the way in, and the hour for it."
const ANYTHING: str = "Ask Tomas anything"
const AGAIN_PLEASE: str = "The wind took that. Once more?"
```

and one of the four questions:

```blood part
        Question {
            action: ONE, key: "2", moment: "one", verb: "rocks",
            said: "How does a boat get in?",
            line: "Between the two black rocks, never beside them. When they look like one rock, you are on the right line.",
        },
```

In `talk/person.json` the moment `one` then says: `"express": "A boat has to come in between the two black rocks. When they look like one, it is on the right line."`

## What to know about it

- **It plays at once and offline.** No key, no account and no call. The line to type into shows itself only where somebody can answer: in `orc open`, where a
  pretended voice says that it can't really answer, or with an AI of your own. In a published game there are only the four ready questions.
- **An AI for her** needs a key and money of a person's own, never yours: `engine/kit/README.md`, "A real voice". Say then that an AI answers.
- **Nothing hangs on what was typed or answered.** The game is won by the two ready questions. Keep it that way: an answer may be anything.
- **After the ending** one can go on talking, and nothing else comes: here your own game begins. Both things are told once `g.done` is true in `step`, and what
  happens then belongs there: a swarm to find in the tree, a gate that opens, the next person. `state` says when the game is won: move that to your own ending.
- **More questions:** an action in `about()`, a constant for it, a `Question`, a moment on the card. The screen makes room for six.
- **Another figure:** the face is made in `models/person.blood` by `face`, its colours, brows, eyes and mouth in `complexion`. It holds up under a brim and from
  three steps away. Nearer, or in full light, a bare face out of `orc make` soon looks like a doll's: then give it a hood, a mask or a veil. Or take a `.glb` with a
  skeleton that you may use, name its clips in `QUIET`, in `long` with their seconds, in `step` and in each `clip` of `questions()`, and give it its line in `CREDITS.md`.
- **Where she looks in `"Ease"`:** her head and her hand are in `models/person.blood`, the bees are `flies_home` in `game/picture.blood`. Change one, and look at
  both. On a phone one sees only a narrow strip beside her: `NEAREST` stands in it.
- **Another tree:** `orc make oak` also writes `assets/oak_leaf.glb` and `assets/oak_litter.glb`. This game uses neither: delete them, or `orc publish` asks
  whose they are.
