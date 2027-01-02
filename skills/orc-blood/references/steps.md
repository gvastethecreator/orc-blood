# From an empty folder to a finished game: six prompts

Six prompts for a person to paste to their coding agent, one after the other, and a table for the moments when something looks wrong. Each step ends with something the person can look at or play. They go on when they like it, and stay as long as they want. The first one goes to an agent in an empty folder.

**If you are the agent:** offer these steps when somebody wants to make a game and doesn't know how to begin, or pastes one of them. Do the step that was asked for and no more, show what came out, and wait for the person's word. `look/target.png` lies in the game's folder on purpose, so that it stays with the game; `orc publish` doesn't pack it. If somebody else made that picture, leave it out of Git. `orc see --match look/target.png` says in numbers how far light and colours are from it.

## 1. Plan

You say what you want to play, and your agent writes the plan.

```text
Let us plan my game before you build anything. If ORC BLOOD isn't set up on this computer yet, do that first: get the engine and run its `orc doctor --install`, as https://www.orcblood.dev/llms.txt says, but don't begin a game yet.

Ask me one question at a time, six at most: what the player does all the time, what stands in the way, how one wins, how one loses, where it takes place, and how it should feel. If I have no answer, suggest two and let me choose.

Then show me the plan, on one page:
- the game in one sentence
- the first ten seconds, the middle and the end
- the keys
- the three to five things one sees most
- what we leave out

Say now if the engine can't do something I want, and what comes nearest. Change the plan until I say yes. Then begin the game with `orc new`, from the starter that is nearer to my idea or with `--empty`, save the plan as PLAN.md in the game's folder, and put the folder under Git, so that we can always go back. Build nothing else yet.
```

## 2. Target picture

One picture of your own shows how it should look.

```text
Now we settle how the game should look. Ask me for one picture of my own: a drawing, a photo I took, or a picture made for this game. Save it as look/target.png in the game's folder, as a real PNG, and not in assets/, so that it isn't published.

Look at it closely and add to PLAN.md what it asks for:
- the light: where it comes from, how warm it is, how deep the shadows are
- the five main colours, each with a name and its colour code
- how far away the camera is, how high, and how much of the picture the player fills
- what the ground and the largest things are made of
- the one thing that makes this picture what it is

Tell me what we can reach and what we can't. If I have no picture, describe three different looks to me, let me choose one, and write that down in the same way. Don't change the game yet.
```

## 3. Grey test

You play for the first time, all in grey boxes.

```text
Build the game from PLAN.md so that I can play it, with plain grey shapes and nothing else: no models, no surfaces, no decoration. What matters is that one can tell at a glance what is me, what is dangerous and where I have to go.

It needs a beginning, a goal, a danger, a win, a loss and a way to start again. Take out what the starter brought and we don't need, the way AGENTS.md says under "Make the starter your own". Use the camera from the plan.

Write one test play that wins and one that loses. Run both with `orc play`, so that they are kept, and then the whole `orc check`, until all of it passes. Look at your own pictures before you show me anything. Then tell me step by step how I open the game, and the keys, and ask me what I noticed when I played. Save this state in Git.
```

## 4. Tuning

You say how it felt, until it is fun.

```text
Let us make it fun before we make it beautiful. Put the numbers that decide how the game feels in one place, each with a name and a line that says what it does: speeds, distances, times, how much one can take.

Then ask me how it felt: too slow or too fast, too easy or too hard, unclear, unfair, boring in the middle. Change one or two numbers at a time, tell me what they were and what they are now, and let me play again. If numbers don't help, suggest one change to the rules and wait for my yes.

After each round `orc check` has to pass, with a kept play that wins and one that loses. Where the changes broke a play, make it anew and run it with `orc play`. Go on until I say that it is fun, then write the final numbers into PLAN.md and save this state in Git.
```

## 5. Looks

The grey boxes become your world.

```text
Now make the game look like look/target.png, or like the look we wrote down. The rules and the numbers stay as they are. Read engine/docs/looks.md first.

Go in this order, and show me a large picture after each part:
1. light, sky, air and camera, still with the grey shapes
2. the ground
3. the one thing I see most, alone and close up, until it is really good
4. the other things from the plan, made the same way
5. sounds, checked with `orc sound`, and the title, win and loss screens

After each part look at your picture and at the target, one after the other, and take yours from the same place each time. Write down the three things that differ most, mend the worst first, and look again. Be strict: say what still looks like a beginner's work. Say also how many triangles the picture has now and how many it had before, and take away what nobody can see. Save every part that I like in Git.
```

## 6. Publish

One file for a friend, or a folder for the web.

```text
Get the game ready for other people. Run the whole `orc check` and tell me what it didn't check. Look at large pictures of the title, the middle of the game, the win and the loss, and mend what isn't clear to somebody who has never seen it.

Fill in CREDITS.md: the name I want to be known by, and for everything in assets/ who made it and under which licence. Ask me where you don't know, don't guess, and wait for my answers before you go on.

Then run `orc publish --one-file` for one file that opens with a double click in Chrome or Edge, and `orc publish` for the folder that goes on the web. Tell me where both are and how large they are. Don't put anything online yourself: explain in a few steps how I do it, and what you couldn't try, such as other browsers or how fast it runs elsewhere.
```

## When something looks wrong

Paste the words beside what you see. They work at any time, also between the steps.

| What you see | Paste this |
|---|---|
| The picture is black or empty | I see nothing. Ask me when it happens, and check whether `orc see` shows it too. Run `orc check` and tell me the first mistake in plain words. If it finds none, take that moment with `orc see --inspect --json` and find out where the camera is, where it looks, and which things and lamps are in view. If your picture is fine and mine isn't, look into my browser. Mend the cause and show me a picture. |
| Too dark, or everything is pale | I can't see well. Find out why before you turn anything up: where the sun stands, which lamps really light the scene (`orc see --debug lights`), how much light comes from everywhere, how much haze and mist there is, and last the exposure. Leave the things as they are. Show me three versions of the same picture and let me choose. |
| Everything looks like plastic | The surfaces all look alike. Take a close picture of each of the three things I see most, and say what is missing: patches of light and dark, dirt in corners, worn edges, relief, places that shine and places that don't. Give them real surfaces by engine/docs/looks.md, the worst first, and show me before and after. |
| Something floats, or sinks into the ground | Something floats or sinks in. Ask me where I saw it, if I haven't said so. Look at it from the side and from close by, then at everything else that should stand or hang on something. Measure the gap and find its cause: the model's own zero point (`orc model`), the place where it is put, or the ground itself. Mend the cause, so that what I see and what I bump into still agree, and show me before and after. |
| The feet slide | The feet slide when the figure walks, sets off or stops. Let `orc model` say whether the walk itself slides, and mend that first. Then tie the steps to the metres walked instead of to the time, with `actor.stride`. Look also at the moments when it sets off and stops. Show me one second of each as a strip of twelve pictures, from the side and near the ground. |
| Something hides my figure | I lose sight of my figure. Find the places where something stands between it and the camera. Let the camera come nearer there, or let roofs and trees open up (`p.see`, `opens: true`). Take nothing away, and what one can bump into stays solid. Show me the worst place before and after. |
| I walk through things, or get stuck | What I bump into doesn't fit what I see. In `draw`, hand the solids the game really uses to `p.debug_solids(..)`, look at that place with `orc see --debug solids`, and correct those that don't fit. Then write a play that walks there, run it with `orc play` so that it is kept, and show me before and after. |
| It looked better before | The last change made it worse. Show me the picture from before and the one from now, from the same place. Take back only that change, run `orc check`, and tell me what you would try instead. |
