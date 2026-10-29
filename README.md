# Tiny Hoops

A tiny, slightly weird half-court basketball game for the browser, on phone or desktop. Blocky animal villagers play 1 on 1 or 3 on 3 on a floating island, and every jump shot is a slot machine.

It's built with [three.js](https://threejs.org) and plain ES modules. There's no build step and no asset files: the island, the animals, every pixel texture and every sound (music included) are generated in code.

## Run it

ES modules need to be served over HTTP (opening `index.html` from disk won't work):

```sh
python3 -m http.server 8000
# or: npx serve .
```

Then open http://localhost:8000. To play on your phone, open the same address using your computer's LAN IP.

Any static host works as-is, GitHub Pages included ("Deploy from a branch", root folder).

## How it plays

**Shooting is a slot machine, with Balatro-style maths.** Press shoot and your player jumps, time slows right down, and three reels spin over their head. Press shoot again to stop each reel. Every shot shows what it **NEEDS**: more for longer shots, more again with a defender in your face, and a little more every round.

Your three symbols make a hand, and the hand plus each symbol add up to **chips × mult**. Beat the NEED and it goes in.

| Hand | Chips | Mult |
|---|---|---|
| Triple | 20 | 4 |
| Pair | 10 | 2 |
| High roll | 5 | 1 |

| Symbol | Effect |
|---|---|
| Ball | +12 chips |
| Star | +2 mult |
| Bell | +4 chips, and you earn a bell |
| Bomb | Halves mult; two bombs and the ball explodes |
| Flame (on fire only) | Wild, +10 chips, ×1.5 mult |
| Leaf (Clover Patch) | Wild, +6 chips, +1 mult |

Three stars is a **moonshot** (it always goes in, +1 point). Three bells is a **jackpot** (it always goes in and you catch fire). On Rookie your reel can slide up to two cells to land a match, on Pro and Legend one.

**Charms and the timeout shop.** You start each game by picking a free charm, and every few possessions there's a timeout where Biscuit the bear sells charms and fruit for bells. You hold up to five charms (a coconut adds a slot). Charms bend the maths: Ball Hog makes balls worth more chips, Golden Hoop multiplies everything by 1.5, Snowball grows every time you score, Fireworks turns bombs into mult and lets kabooms go in, Showboat gives a bonus point for big overkills, and so on (22 in all). Fruit levels up a hand. You can reroll the shop or sell charms back. The CPU picks charms too, and the defence gets 10% tougher every round.

**Bells** come from bell symbols, every basket, steals and jinxes, plus an allowance and a little interest at each timeout.

**Jinx.** When the CPU shoots and you're right on top of the shooter, and their last reel could still swing it, you get to stop that reel. Land a dud and the shot misses.

**Heat and fire.** Every basket fills your heat bar (big overkills fill it faster). Fill it and you're on fire: flames show up on your reels as wild symbols for your next three shots, or until the other team scores.

**Court events.** Every few possessions something odd happens for three possessions: moon gravity, big heads, a mega hoop, a bouncy court, or everybody gets the zoomies.

**Dunks** skip the reels entirely: get close and tap shoot. They can be blocked, though.

**Rules (FIBA 3x3, simplified):** inside the arc is 1 point, beyond it 2. The shot clock is 12 seconds. After a made basket the other team checks the ball at the top. After a steal or a defensive rebound, take the ball back past the arc before you shoot.

## Controls

| | Keyboard | Touch | Gamepad |
|---|---|---|---|
| Move | WASD / arrow keys | Left thumb, anywhere on the left half | Left stick / d-pad |
| Shoot, stop a reel, jinx | `Space` | **SHOOT** / **STOP** / **JINX** | A |
| Dunk | Near the rim, `Space` | **DUNK** | A |
| Juke / Steal | `Shift` | **JUKE** / **STEAL** | X |
| Pass (3 on 3) | `E` (aims with your movement) | **PASS** | B |
| Block / Jump | `Space` | **BLOCK** | A |
| Pause | `Esc` or `P` | Pause button | Start |

Alternate keys: `J`/`K`/`L` or `Z`/`X`/`C` for shoot / juke / pass. Movement is relative to the screen, so up is always "into" the picture.

## Code tour

| File | What's in it |
|---|---|
| `src/config.js` | Court dimensions, body heights, difficulty levels, slot tuning, and `MODS` (the numbers court events change). Start here to tune the feel. |
| `src/game.js` | Rules and flow: possessions, slot shots and jinxes, dunks, blocks, steals, jukes, passes, scoring, bells and heat, timeouts, court events, hit-stop and slow motion. |
| `src/scoring.js` | The shot maths: hands, symbols, chips × mult, NEED targets, CPU reel stops. Pure functions, no DOM. |
| `src/charms.js` | Every charm and fruit, as data plus small hooks into the scoring. Add a charm here. |
| `src/slots.js`, `src/shop.js` | The slot machine (reels, skill-stop with slip, the count-up) and the timeout shop. |
| `src/ai.js` | CPU brains: shot choice by expected points (using the same reel odds), drives, help defence, rebounding, spacing. |
| `src/player.js`, `src/animals.js` | Blocky animal players with outlines, tails, blinking faces and expressions; procedural animation (gait, stance, celebrations, squash and stretch). |
| `src/court.js`, `src/voxel.js` | The floating island, pixel-plank court, hoop, bleachers and crowd, pond and waterfall, bunting, butterflies, trees, clouds and sky islands; the pixel-texture helpers they use. |
| `src/ball.js`, `src/fx.js` | Cube-ball physics (rim, board, net, floor) and the voxel particle effects. |
| `src/camera.js` | Diorama camera that frames the hoop, the ball and your player, with zoom punches and shake. |
| `src/input.js` | Keyboard, touch joystick/buttons and gamepad. |
| `src/ui.js`, `src/audio.js`, `src/icons.js` | HUD, charm bar and popups; synthesized sound effects, animal babble and the music loop; the 12×12 pixel icons. |
