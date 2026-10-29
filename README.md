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

**Shooting is a slot machine.** Press shoot and your player jumps, time slows right down, and three reels spin over their head. Press shoot again to stop each reel:

| Reels | Result |
|---|---|
| 3 × ball | Bucket |
| 3 × star | Moonshot: the ball goes up into the sky and comes down through the net for an extra point |
| 3 × bell | Jackpot: it counts, and your team catches fire |
| 2 × bomb | Kaboom: the ball explodes in mid-air and drops loose |
| anything else | Brick |

Longer shots spin faster and carry fewer balls. A defender in your face turns balls into bombs. On Rookie your reel can slide up to two cells to land a match, on Pro one; on Legend it slides one cell, but the reels spin faster.

**Jinx.** When the CPU shoots and you're right on top of the shooter, you get to stop their last reel. If their first two reels match, land on anything else and the shot misses.

**On fire.** Three buckets in a row (or a jackpot) and you're on fire: flames show up on your reels as wild symbols for your next three shots, or until the other team scores.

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
| `src/game.js` | Rules and flow: possessions, slot shots and jinxes, dunks, blocks, steals, jukes, passes, scoring, fire streaks, court events, hit-stop and slow motion. |
| `src/slots.js` | The slot machine: reels, skill-stop with slip, pixel icons, outcome rules. |
| `src/ai.js` | CPU brains: shot choice by expected points (using the same reel odds), drives, help defence, rebounding, spacing. |
| `src/player.js`, `src/animals.js` | Blocky animal players, faces and expressions, procedural animation with squash and stretch. |
| `src/court.js`, `src/voxel.js` | The floating island, pixel-plank court, hoop, bleachers and crowd, trees and clouds; the pixel-texture helpers they use. |
| `src/ball.js`, `src/fx.js` | Cube-ball physics (rim, board, net, floor) and the voxel particle effects. |
| `src/camera.js` | Diorama camera that frames the hoop, the ball and your player, with zoom punches and shake. |
| `src/input.js` | Keyboard, touch joystick/buttons and gamepad. |
| `src/ui.js`, `src/audio.js` | HUD and popups; synthesized sound effects, animal babble and the music loop. |
