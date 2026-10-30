# Tiny Hoops

A tiny, slightly weird basketball game for the browser, on phone or desktop. Blocky animal villagers play 1 on 1 on half a court or 3 on 3 on the whole thing, on a floating island, and every jump shot is a slot machine.

It's built with [three.js](https://threejs.org) and plain ES modules. There's no build step: the island, the animals and every pixel texture are generated in code. The sounds (music, ambience, crowd, effects, player voices and an announcer) were made with [ElevenLabs](https://elevenlabs.io) and live in `sounds/`.

## Run it

ES modules need to be served over HTTP (opening `index.html` from disk won't work):

```sh
python3 -m http.server 8000
# or: npx serve .
```

Then open http://localhost:8000. To play on your phone, open the same address using your computer's LAN IP.

**Working on it?** Open http://localhost:8000/?mute for no sound or music. It doesn't change your saved sound settings, and it works with the `#sound` and `#pad` checks below (`?mute#pad`).

Any static host works as-is, GitHub Pages included ("Deploy from a branch", root folder).

**Review the players** at http://localhost:8000/players/. Every animal is built by the game's own code, in each fur, in either team's kit, in every pose and face. Write a note on any you want changed and the page copies them all as one list.

**Publish it as a Claude artifact.** The artifact has the game and the players page as single files with the code bundled in (three.js still comes from its CDN). To build them:

```sh
npm install
npm run artifact
```

That writes `dist/artifact/index.html`, which is the artifact's page, and `dist/artifact/players/index.html`, which goes up as `players/index.html`. Everything in `sounds/` goes up as it is.

## Sounds

Every sound is an MP3 in `sounds/`, made with ElevenLabs by `tools/make-sounds.js`: an announcer ("Nothing but net!", "Rejected!"), crowd reactions, ball and court effects, the players' babble, yays and oofs, the slot machine and menu sounds, an island ambience loop and a 90-second music loop. Sounds that repeat a lot, like dribbles, rim hits and squeaks, have two or three takes that the game picks between at random. The game levels every clip to the same loudness as it loads, and while a clip is still loading (or if one was never made) it plays the old WebAudio synth version instead.

**No sound on a phone?** Open the game with `#sound` on the end of the address: a line at the bottom shows whether audio is running, how many clips have loaded and whether the iPhone silent-mode workaround (a silent clip, `sounds/silence.wav`, looping while you play) is on.

**Review them** at http://localhost:8000/sounds/ while the game is being served. Every sound is listed with where you hear it and the prompt that made it. Mark any you don't like and the page builds the command to remake them.

To make or remake sounds you need Node 20.6+ and an ElevenLabs API key in `.env.local`. That file is gitignored, and the key never goes into the page. To sign in and save a key there, run `npx -y @elevenlabs/cli@latest onboard init`. Then:

```sh
npm install
npm run sounds                          # make whatever is missing
npm run sounds -- vo-bucket sfx-cheer   # remake just these
npm run sounds -- --all                 # remake everything (about 2,000 credits)
```

To change a sound, edit its prompt in the list at the top of `tools/make-sounds.js` and remake it. The same list holds the announcer's voice, and how loud each sound plays in the game is set in `src/audio.js`, as is how often the announcer speaks up (only the tip-off and the result are always called).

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

**Dash.** Away from the dribbler, the same button is **DASH**: a short burst of speed towards where you're steering (or the ball, if you're not), with a cooldown. Press it in the air and you dash the moment you land, so a missed rebound doesn't leave you stranded.

**Rebounds.** A loose ball shows a ring on the floor where it's coming down: **orange** while it's still out of reach, **green** once it's low enough to catch. Step into the ring and the ball is yours, no button needed. A ball rolling along the floor gets scooped up from a little further. When a ball is too high to reach, the jump button glows: jump to grab it, and you can steer in the air.

**Jinx and blocks.** When the CPU shoots and you're right on top of the shooter, and their last reel could still swing it, you get to stop that reel. Land a dud and the shot misses, and if you're close to the shooter it can be a block instead: you leap and swat it away (likelier the closer you are, and if you're already in the air). When the jinx can't change it, or the CPU goes up for a dunk next to you, the jump button flashes **BLOCK!**: jump as they go up. Mistimed blocks tell you why: TOO EARLY, TOO LATE or TOO FAR. The CPU can block your dunks, but never your jump shots (you beat the reels for those).

**Heat and fire.** Every basket fills your heat bar (big overkills fill it faster). Fill it and you're on fire: flames show up on your reels as wild symbols for your next three shots, or until the other team scores.

**Court events.** Every few possessions something odd happens for three possessions: moon gravity, a mega hoop, a bouncy court, or everybody gets the zoomies.

**Dunks** skip the reels entirely: get close and tap shoot. They can be blocked, though.

**The CPU** plays like a team, not a magnet. Defenders give a shooter room out past the arc and tighten up as they get into range, sag into the paint and help when someone beats their man, and backpedal slower than they run, so a quick first step can beat them. Each one has its own cushion. With the ball, the CPU probes round the arc, attacks the side away from its defender, backs out when the paint is clogged, takes open looks rather than deep heaves, and cuts backdoor when nobody's watching. In 3 on 3 it runs the floor, passes ahead only when the lane is clear, and gets back on defense instead of pressing.

**Rules (FIBA 3x3, simplified):** inside the arc is 1 point, beyond it 2.

- **1 on 1** is played on one half. The shot clock is 12 seconds. After a made basket the other team checks the ball at the top. After a steal or a defensive rebound, take the ball back past the arc before you shoot. If you win it straight back before the other team has cleared it, you don't have to: it's still your attack.
- **3 on 3** uses the whole court. You attack the near hoop and the CPU the far one. The game starts at centre court; after a basket the other team inbounds under its own hoop and brings it up, with a 20-second shot clock. Steals and rebounds just go the other way.

## Controls

| | Keyboard | Touch | Gamepad |
|---|---|---|---|
| Move | WASD / arrow keys | Left thumb, anywhere on the left half | Left stick / d-pad |
| Shoot, stop a reel, jinx | `Space` | **SHOOT** / **STOP** / **JINX** | A |
| Dunk | Near the rim, `Space` | **DUNK** | A |
| Juke / Steal / Dash | `Shift` | **JUKE** / **STEAL** / **DASH** | X |
| Pass (3 on 3) | `E` (aims with your movement) | **PASS** | B |
| Jump / Block | `Space` | **JUMP** / **BLOCK!** | A |
| Pick a bonus | `1` `2` `3`, or arrows and `Enter` | Tap a card | Stick or d-pad, then A |
| Pause | `Esc` or `P` | Pause button | Start (Start or B resumes) |
| Menus | `Tab` and `Enter` | Tap | Stick or d-pad to move, A to press, B to back out, Start to play |

Alternate keys: `J`/`K`/`L` or `Z`/`X`/`C` for shoot / juke / pass. Movement is relative to the screen, so up is always "into" the picture.

On a gamepad the triggers and bumpers work too: right trigger shoots, left trigger jukes, right bumper passes. The button names are the Xbox ones, and the hints switch to them as soon as you touch the controller.

**Controller not doing anything?** A browser only lets a page see a controller after you press one of its buttons with the page in front. Open the game with `#pad` on the end of the address to see every controller the browser has found and what each one is pressing. If the list stays empty, the browser isn't passing the controller on: Chrome on a Mac can miss an Xbox controller over Bluetooth that Safari sees fine.

## Code tour

| File | What's in it |
|---|---|
| `src/config.js` | Court dimensions, body size, difficulty levels, slot, steal and block tuning (`DEFENSE`), level thresholds (`LEVELS`), and `MODS` (the numbers court events change). Start here to tune the feel. |
| `src/game.js` | Rules and flow: half and full court possessions, slot shots and jinxes, dunks, blocks, steals and ball shielding, jukes, passes, scoring, bells and levels, heat, court events, hit-stop and slow motion. |
| `src/scoring.js` | The shot maths: hands, symbols, chips × mult, NEED targets, CPU reel stops. Pure functions, no DOM. |
| `src/charms.js` | Every bonus, as data plus small hooks into the scoring, and the level-up offers. Add a bonus here. |
| `src/slots.js`, `src/levelup.js` | The slot machine (reels, skill-stop with slip, the count-up) and the level-up pick. |
| `src/ai.js` | CPU brains: shot choice by expected points (using the same reel odds), probing, drives and cuts, cushion and help defence, transition, rebounding, spacing. |
| `src/player.js`, `src/animals.js` | Chibi animal players (big rounded head, short body, mitten hands, chunky sneakers) with painted faces and expressions, tails, and a streetball outfit each in the team's colour (tanks, tees, a hoodie; stripes, socks, shoe colours) plus gear (sweatbands, a cap, a backpack); procedural animation (gait, stance, celebrations, squash and stretch). |
| `src/lighting.js` | The light rig the game and the player review page share: warm key sun, sky and floor fill, rim light, soft shadows and tone mapping. |
| `players/` | The player review page: every animal, fur, pose and face, drawn with `src/player.js`. |
| `src/court.js`, `src/voxel.js` | The floating island (cliffs with hanging vines, a rocky underside, floating rocks and a sea of cloud below), full-size pixel-plank court with both hoops, bleachers and crowd, pond and waterfall, bunting, butterflies, trees, clouds and sky islands; the pixel-texture, painted-texture and rounded-box helpers they use. |
| `src/ball.js`, `src/fx.js` | Ball physics against both hoops (rim, board, net, floor) and the voxel particle effects. |
| `src/camera.js` | Diorama camera that frames the hoop, the ball and your player (and the whole court on the menu), follows play the length of the court in 3 on 3, with zoom punches and shake. |
| `src/input.js` | Keyboard, touch joystick/buttons and gamepad (every connected controller counts), plus the gamepad's menu moves. |
| `src/ui.js`, `src/audio.js`, `src/icons.js` | HUD (score, level bar, button cues) and popups; loading, levelling and playing every sound, the music and ambience loops, and the synth stand-ins; the 12×12 pixel icons. |
| `tools/make-sounds.js`, `sounds/` | Every sound's prompt, and the script that makes them with ElevenLabs (`npm run sounds`); the MP3s, their index and the review page. |
| `tools/build-artifact.js` | Bundles the game and the players page into the single-file pages the artifact publishes (`npm run artifact`). |
