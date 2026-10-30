# Tiny Hoops

A tiny, slightly weird basketball game for the browser, on phone or desktop. Blocky animal villagers play 1 on 1 on half a court or 3 on 3 on the whole thing, on a floating island, and every jump shot is a slot machine.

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

**Shooting is a slot machine, with Balatro-style maths.** Press shoot and your player jumps, time slows right down, and three big reels spin over their head. Press shoot again to stop each reel. Every shot shows what it **NEEDS**: more for longer shots, and more again with a defender in your face.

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
| Clover (Lucky Clover) | Wild, +6 chips, +1 mult |

Three stars is a **moonshot** (it always goes in, +1 point). Three bells is a **jackpot** (it always goes in and you catch fire). On Rookie your reel can slide up to two cells to land a match, on Pro and Legend one.

**Levels and bonuses.** Bells fill your level bar: every basket pays 2 or 3, and steals, blocks, jinxes and bell symbols pay 1 each. When the bar is full you level up, and at the next dead ball the game stops for a quick pick: one of three bonuses, each one line of plain English. You hold up to three; picking one you already have powers it up to LV 2, which is how later level-ups stay useful. There are 13 bonuses:

| Bonus | LV 1 | LV 2 |
|---|---|---|
| Golden Hoop | ×1.5 mult on every shot | ×2 |
| Ball Hog | Each ball gives +10 more chips | +20 |
| Star Gazer | Each star gives +2 more mult | +4 |
| Deep Range | 2-pointers get ×2 mult | ×3 |
| Snowball | +4 chips for every basket you've made | +8 |
| Underdog | ×2 mult while you're behind | ×3 |
| Lucky Clover | 2 wild clovers on each reel | 4 |
| Slowpoke | Your reels spin 30% slower | 50% |
| Fireworks | Bombs give +4 mult instead of halving it, and two bombs still go in | +8 |
| Showboat | +1 point when you beat the NEED 3 times over | 2 times over |
| Sticky Paws | Longer steal reach; a shielded ball gets stolen 1 time in 3 | Half the time |
| Jinx Fox | Jinx from twice as far, their reel 35% slower | 3× as far, 55% slower |
| Zoom Shoes | Run 12% faster | 24% |

The first level takes 5 bells and each one after that 3 more, so a game to 11 usually gives two or three picks. The CPU levels up the same way and picks its own bonuses.

**Steals.** A dribbler keeps the ball on the side away from you. Get close and a ring appears under them: **green** means the ball is on your side and a steal will almost always work, **amber** means it's shielded. Harder CPUs move the ball away faster. A miss (WHIFF!) leaves you off balance for a moment, and the steal button shows its cooldown.

**Jinx and blocks.** When the CPU shoots and you're right on top of the shooter, and their last reel could still swing it, you get to stop that reel. Land a dud and the shot misses. When the jinx can't change it, or the CPU goes up for a dunk next to you, the jump button flashes **BLOCK!**: jump as they go up. Mistimed blocks tell you why: TOO EARLY, TOO LATE or TOO FAR. The CPU can block your dunks, but never your jump shots (you beat the reels for those).

**Heat and fire.** Every basket fills your heat bar (big overkills fill it faster). Fill it and you're on fire: flames show up on your reels as wild symbols for your next three shots, or until the other team scores.

**Court events.** Every few possessions something odd happens for three possessions: moon gravity, a mega hoop, a bouncy court, or everybody gets the zoomies.

**Dunks** skip the reels entirely: get close and tap shoot. They can be blocked, though.

**The CPU** plays like a team, not a magnet. Defenders give a shooter room out past the arc and tighten up as they get into range, sag into the paint and help when someone beats their man, and backpedal slower than they run, so a quick first step can beat them. Each one has its own cushion. With the ball, the CPU probes round the arc, attacks the side away from its defender, backs out when the paint is clogged, takes open looks rather than deep heaves, and cuts backdoor when nobody's watching. In 3 on 3 it runs the floor, passes ahead only when the lane is clear, and gets back on defense instead of pressing.

**Rules (FIBA 3x3, simplified):** inside the arc is 1 point, beyond it 2.

- **1 on 1** is played on one half. The shot clock is 12 seconds. After a made basket the other team checks the ball at the top. After a steal or a defensive rebound, take the ball back past the arc before you shoot.
- **3 on 3** uses the whole court. You attack the near hoop and the CPU the far one. The game starts at centre court; after a basket the other team inbounds under its own hoop and brings it up, with a 20-second shot clock. Steals and rebounds just go the other way.

## Controls

| | Keyboard | Touch | Gamepad |
|---|---|---|---|
| Move | WASD / arrow keys | Left thumb, anywhere on the left half | Left stick / d-pad |
| Shoot, stop a reel, jinx | `Space` | **SHOOT** / **STOP** / **JINX** | A |
| Dunk | Near the rim, `Space` | **DUNK** | A |
| Juke / Steal | `Shift` | **JUKE** / **STEAL** | X |
| Pass (3 on 3) | `E` (aims with your movement) | **PASS** | B |
| Jump / Block | `Space` | **JUMP** / **BLOCK!** | A |
| Pick a bonus | `1` `2` `3`, or arrows and `Enter` | Tap a card | |
| Pause | `Esc` or `P` | Pause button | Start |

Alternate keys: `J`/`K`/`L` or `Z`/`X`/`C` for shoot / juke / pass. Movement is relative to the screen, so up is always "into" the picture.

## Code tour

| File | What's in it |
|---|---|
| `src/config.js` | Court dimensions, body size, difficulty levels, slot, steal and block tuning (`DEFENSE`), level thresholds (`LEVELS`), and `MODS` (the numbers court events change). Start here to tune the feel. |
| `src/game.js` | Rules and flow: half and full court possessions, slot shots and jinxes, dunks, blocks, steals and ball shielding, jukes, passes, scoring, bells and levels, heat, court events, hit-stop and slow motion. |
| `src/scoring.js` | The shot maths: hands, symbols, chips × mult, NEED targets, CPU reel stops. Pure functions, no DOM. |
| `src/charms.js` | Every bonus, as data plus small hooks into the scoring, and the level-up offers. Add a bonus here. |
| `src/slots.js`, `src/levelup.js` | The slot machine (reels, skill-stop with slip, the count-up) and the level-up pick. |
| `src/ai.js` | CPU brains: shot choice by expected points (using the same reel odds), probing, drives and cuts, cushion and help defence, transition, rebounding, spacing. |
| `src/player.js`, `src/animals.js` | Blocky animal players with outlines, tails, blinking faces and expressions; procedural animation (gait, stance, celebrations, squash and stretch). |
| `src/court.js`, `src/voxel.js` | The floating island, full-size pixel-plank court with both hoops, bleachers and crowd, pond and waterfall, bunting, butterflies, trees, clouds and sky islands; the pixel-texture helpers they use. |
| `src/ball.js`, `src/fx.js` | Ball physics against both hoops (rim, board, net, floor) and the voxel particle effects. |
| `src/camera.js` | Diorama camera that frames the hoop, the ball and your player (and the whole court on the menu), follows play the length of the court in 3 on 3, with zoom punches and shake. |
| `src/input.js` | Keyboard, touch joystick/buttons and gamepad. |
| `src/ui.js`, `src/audio.js`, `src/icons.js` | HUD (score, level bar, bonus tiles, button cues) and popups; synthesized sound effects, animal babble and the music loop; the 12×12 pixel icons. |
