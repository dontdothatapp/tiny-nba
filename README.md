# Tiny Hoops

A small half-court streetball game for the browser, on phone or desktop. Play 1 on 1 or 3 on 3 against the CPU, first to 7, 11 or 21.

It's built with [three.js](https://threejs.org) and plain ES modules. There's no build step and no asset files: the court, players, crowd and every sound are generated in code.

## Run it

ES modules need to be served over HTTP (opening `index.html` from disk won't work):

```sh
python3 -m http.server 8000
# or: npx serve .
```

Then open http://localhost:8000. To play on your phone, open the same address using your computer's LAN IP.

Any static host works as-is, GitHub Pages included ("Deploy from a branch", root folder).

## How to play

| | Keyboard | Touch | Gamepad |
|---|---|---|---|
| Move | WASD / arrow keys | Left thumb, anywhere on the left half | Left stick / d-pad |
| Shoot | Hold `Space`, let go in the green | Hold **SHOOT**, let go in the green | A |
| Dunk | Near the rim, tap `Space` | Near the rim, tap **DUNK** | A |
| Juke | `Shift` | **JUKE** | X |
| Pass (3 on 3) | `E` (aims with your movement) | **PASS** | B |
| Block / Steal | `Space` / `Shift` | **BLOCK** / **STEAL** | A / X |
| Pause | `Esc` or `P` | ⏸ button | Start |

Alternate keys: `J`/`K`/`L` or `Z`/`X`/`C` for shoot / juke / pass.

**Rules (FIBA 3x3, simplified):** inside the arc is 1 point, beyond it 2. The shot clock is 12 seconds. After a made basket the other team checks the ball at the top. After a steal or a defensive rebound you have to take the ball back past the arc before you can shoot (the arc glows and the shoot button dims until you do).

**Tips:**
- A perfect release (the green band) goes in almost every time when you're open. A hand in your face cuts that a lot.
- Jukes can freeze your defender ("ANKLES!"). Use one, then drive or pull up.
- On defense, time your jump with the shooter's release to block. Steals are a gamble: a miss leaves you stuck reaching for a moment.

## Code tour

| File | What's in it |
|---|---|
| `src/config.js` | Court dimensions, player constants, difficulty levels, the shot-make model. Start here to tune the feel. |
| `src/game.js` | Rules and flow: check ball, possession, clearing, shot clock, shooting, dunks, blocks, steals, jukes, passes, scoring. |
| `src/ai.js` | CPU brains: shot selection by expected points, drives, help defense, rebounding, off-ball spacing. |
| `src/player.js` | Low-poly player model and procedural animation. |
| `src/ball.js` | Ball physics: rim, backboard, net, floor. |
| `src/court.js` | The diorama: court texture, hoop, stands, crowd, lighting. |
| `src/camera.js` | Camera framing for landscape and portrait screens. |
| `src/input.js` | Keyboard, touch joystick/buttons and gamepad. |
| `src/ui.js`, `src/audio.js` | HUD, popups, shot meter; synthesized WebAudio sound. |
