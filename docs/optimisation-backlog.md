# Tiny Hoops: optimisation backlog

Ranked from most to least worth doing. Every item keeps the game looking and
playing exactly as it does now, unless the item says otherwise (items 12 and
16 trade a little image quality or smoothness for speed and need a yes from
the owner first). Each item lists what it fixes, the evidence, where the code
is, how to do it, what to watch for, and how to check it.

Measured on 30 Oct 2026, three.js 0.170, in the desktop app's browser pane
(WebKit, Apple GPU, 1280×800 at DPR 2, 4× MSAA). Phones are several times
slower on the CPU, so the CPU numbers here are a floor.

## Status

Items 1 to 5 are done (30 Oct 2026). In the same seeded 3 on 3 demo, draw
calls went from 752 + 618 (main + shadow) to 472 + 85 per frame, warm
restarts no longer leak and take about 2 ms, and `crowd.update` is about 17
times cheaper. How each one turned out:

- **1** `byMaterial()` in `src/voxel.js` regroups box sides by material.
  It's used for the court's instanced blocks, crowd heads and backboards.
  Players no longer need it after item 4.
- **2** `castsShadow()` in `src/player.js` uses a different rule from the
  one below. A box casts if every side is at least 7.5 cm, or if it's at
  least 16 cm long and 3 cm thin. That keeps the stubby tails' shadows,
  which the suggested rule would have lost. About 120 pixels per frame
  differ by more than a small amount (slivers of thumb and nose shadow),
  out of half a million.
- **3** Players share cached kit textures, materials and ring/marker
  geometry. `Player.dispose()` frees each player's own face materials.
  `renderer` is on `window.__tinyHoops`. The players review page now costs
  more CPU per frame: it draws 8 differently lit scenes, and shared
  materials redo a shader lookup when they move between them.
- **4** `mergeParts()` in `src/voxel.js`, and `mergeJoints()` in
  `src/player.js`, build one mesh per moving joint. Joints with more than
  two materials, or with parts that cast no shadow, cast from a shadow-only
  copy instead. Player renders match the old ones to float rounding.
- **5** The crowd's matrices are built once, and only their height is
  updated each frame.

The tables below are the measurements from before this work.

## Where the time goes (before items 1 to 5)

| | 1 on 1 demo | 3 on 3 demo |
|---|---|---|
| Draw calls, main pass | 341 | 755 |
| Draw calls, shadow pass | 211 | 618 |
| Triangles per frame | ~101k | ~142k |
| CPU per frame (JS + WebGL submit) | 2.9 ms | 5.8 to 6.4 ms |
| Buffer uploads per frame | 127 KB | 127 KB |

CPU split of a 3 on 3 frame (6.4 ms): `renderer.render` about 5.1 ms,
`court.update` 0.81 ms (of which `crowd.update` 0.74 ms), `game.update`
0.22 ms, `game.render` 0.18 ms, camera 0.06 ms, UI 0.01 ms. So **draw call
submission is about 80% of the frame**, and almost all of that is the
players: one player is 27 meshes and 90 draw calls, with 34 materials.

GPU timer queries put the shadow pass at about the same cost as the main
pass (3 to 5 ms each at 2560×1600). The shadow map was 1024², because the
pane had no size when the page loaded (see `court.js:854`).

## Measuring

Agents working on these items should measure before and after:

- **Expose the renderer** for tests: add `renderer` to `window.__tinyHoops`
  (`src/main.js:348`). Then `renderer.info.render.calls` and
  `renderer.info.memory` are readable. Note that `info.render.calls` resets
  every `render()` call, and three.js counts the shadow pass in it too.
- **Count draws per pass** without touching the code: wrap the WebGL2 context
  from the page (`document.querySelector('#scene').getContext('webgl2')`):
  wrap `bindFramebuffer` to know whether a framebuffer is bound (shadow
  pass) or not (main pass), and wrap `drawElements`, `drawArrays`,
  `drawElementsInstanced` and `drawArraysInstanced` to count. Wrap
  `window.requestAnimationFrame` to time each frame callback.
- **Switch to 3 on 3** on the menu with `document.querySelector('#mode-3v3').click()`:
  the demo restarts in that mode.
- **Visual check**: `players/` draws every animal, fur, pose and face with
  `src/player.js`. Screenshot it before and after; it should be pixel
  identical for items 1, 3 and 4.

---

## 1. Collapse each box's material groups so faces that share a material draw together

**Impact: high (about 35% fewer draw calls, both passes). Effort: low to
medium. Visual change: none.**

**Why.** A `Mesh` or `InstancedMesh` with an array of materials gets one
draw call per *geometry group*, and three's `BoxGeometry` (and `softBox`,
which is built on it) has six groups, one per side, even when four sides use
the same material. The shadow pass also draws per group
(`WebGLShadowMap.renderObject` loops over `geometry.groups`), although every
group there uses the same depth material.

Examples: fur boxes use `[side, side, top, bottom, side, side]`
(`src/player.js:422`), so 6 draws for 3 materials; a head with a face is
`[side, side, top, bottom, face, side]`, 6 for 4; the crowd heads are
`[white, white, white, white, face, white]` (`src/court.js:776-777`), 6 for 2;
the grass blocks of the island, the sky islands and the floating rocks use
`[side, side, top, dirt, side, side]` (`court.js:219-220`, `403-404`, `437-438`),
6 for 3; the backboard (`court.js:626`), 6 for 2.

Measured in 3 on 3: main pass 738 draws now, **480** if each mesh drew one
group per distinct material.

**How.**

1. In `src/voxel.js`, add a helper, for example `byMaterial(geometry, materials)`,
   that returns `{ geometry, material }`:
   - If `materials` isn't an array, return both unchanged.
   - Deduplicate the array by identity, keeping first-seen order: `unique`.
   - If there is one unique material, return the original geometry and that
     material on its own (not in an array). three ignores groups for a
     single material and draws the whole index in one call.
   - Otherwise build a new `BufferGeometry` that **shares the original's
     attribute objects** (`g.setAttribute(name, geo.attributes[name])` for each;
     three uploads a shared `BufferAttribute` once) and has a new index:
     for each unique material in turn, append the index ranges of every
     original group whose material is that one, then `addGroup(start, count, u)`.
     Copy or compute `boundingBox`/`boundingSphere`.
   - Cache the new geometry by `geometry.uuid` plus the *pattern* of the
     array (for example `'001201'`: which slot uses which unique material),
     not by material identity. Players make new material objects each, but
     share patterns, so all players share the reordered geometries.
2. Use it in `box()` in `src/player.js:335-349` (every player and cap box goes
   through it), in `instanced()` in `src/court.js:122-137`, for the crowd
   heads (`court.js:777`), the backboard (`court.js:626`) and the floating rock
   tops (`court.js:438`), which build their meshes without `instanced()`.

**Watch out.**
- `Player.showFace()` swaps `mat.map` on the face, eye and muzzle materials.
  That keeps working: the material objects are the same, only the geometry
  changes.
- The UV mapping and normals don't change, because the vertices don't.
- `softBox` and `UNIT_BOX` are shared and cached. Never modify them in place.

**Check.** 3 on 3 demo: main pass about 480 draws (from about 755), shadow
pass well under 618. `players/` and the game look pixel identical.

## 2. Stop tiny face and detail parts casting shadows

**Impact: medium (about 18% of the shadow pass in 3 on 3). Effort: very
low. Visual change: none expected; check it.**

**Why.** `box()` sets `castShadow = true` on every part (`src/player.js:344`),
including noses, nostrils, inner ears, thumbs, buckles, the cap button and
the cat's whiskers. Their shadows land inside a bigger part's shadow, or are
smaller than a shadow-map texel (a 1024² map over about 40 m is about 4 cm a
texel; 2048² is about 2 cm). Measured in 3 on 3: the 29 player meshes whose
largest side is under 16 cm make **104 of the 587 shadow draws**. Thin parts
like the whiskers (1.1 cm thick) add a few more.

**How.** In `box()`, cast a shadow only when the box's largest side is at
least about 0.16 m and its smallest side at least about 0.02 m. Keep
`receiveShadow` on. If a part should keep its shadow anyway, pass a
`cast: true` option for it.

**Check.** Shadow-pass draws drop by about 100 in 3 on 3. On `players/`,
compare close-ups of the cat (whiskers), bear and dog (noses), frog
(buckles) and pig (cap): no visible difference.

## 3. Stop leaking textures, materials and geometry on every new game

**Impact: high for stability (GPU memory grows all session; iOS kills tabs
that do this). Effort: low to medium. Visual change: none.**

**Why.** `Game.start()` removes the old players from the scene
(`src/game.js:109`) and builds new ones, but never disposes anything. Each
`Player` makes its kit textures fresh (`kitTextures()` in `src/player.js:54`
isn't cached: about 7 canvas textures per player), about 34 new materials,
and a new `RingGeometry` and `ConeGeometry` (`player.js:549-558`). Measured:
live WebGL textures went **183 → 239 → 251 → 297 → 315 → 349** over six
demo restarts, with no `deleteTexture` call. The menu demo restarts by itself
after every demo game (`main.js:268`), so a game left on the menu leaks
steadily, and so does every Rematch.

**How.** Either (or both):
- **Cache what can be shared** so a rematch builds nothing new: cache
  `kitTextures` by `${colors.jersey}|${colors.trim}|${colors.shorts}|${number}|${species}`
  (bounded: 2 teams × 3 numbers × 7 species), cache `mat(color)` and
  `tmat(texture)` materials by key, and share one ring and one marker
  geometry across players (only their materials differ by team colour).
- **Dispose what isn't shared**: add `Player.dispose()` that disposes the
  player's own geometries and materials (and kit textures, if not cached),
  and call it for each old player in `Game.start()` before building new ones.
  Don't dispose textures from the module caches (`furTexture`, `faceTexture`,
  `legTexture`, `shoeTextures`, `handTexture`, `bandTexture`, cap textures):
  other players use them, and they're bounded.

**Check.** Expose the renderer (see Measuring) and switch between 1 on 1
and 3 on 3 ten times: `renderer.info.memory.textures` and `.geometries`
settle instead of climbing. With caching, a rematch also starts faster
(building 6 players took about 20 ms here, plus an 11 ms first frame to
upload new textures).

## 4. Merge each player's rigid parts into one mesh per moving joint

**Impact: high (after item 1, players are still about 59 draws each in
the main pass and more in the shadow pass). Effort: medium to high. Visual
change: none.**

**Why.** Most of a player's 27 meshes never move relative to their parent
joint: everything on the head except the ears and the jaw, the leg, sole and
shoe under each leg pivot, the sleeve, hand and thumb under each arm pivot,
gear on the torso. They could be one geometry per joint, with one group per
distinct material.

**How.**
1. In `src/player.js`, make `box()` record each box (its geometry from
   `softBox`/`UNIT_BOX`, its materials, and its matrix relative to the joint it
   belongs to) instead of adding a mesh straight away. The joints that move
   on their own are: `this.legs[i]`, `this.arms[i]`, `this.head`, `this.torso`,
   `this.chest` (its `scale.y` breathes, `player.js:952`), `this.body`,
   `this.tail` and each of `this.tailJoints`, each ear group in `this.ears`
   (they rotate, `player.js:969-972`), the jaw hinge, and the cap group
   (static relative to the head: merge it into the head).
2. After `build()`, for each joint, merge its recorded boxes into one
   `BufferGeometry`: transform positions and normals by the box's matrix,
   copy UVs, offset indices, and put the faces into one group per distinct
   material (reusing item 1's face ordering). A small merge in `voxel.js` is
   simplest; `BufferGeometryUtils.mergeGeometries` would need a
   `three/addons/` import, which the import map in `index.html` and the
   `external` handling in `tools/build-artifact.js` don't cover today.
3. Cache the merged geometry per species and kit, so players of the same
   species share it.

**Shadows (optional, on top).** Give each joint a shadow proxy: a second
mesh with the joint's merged geometry *without* groups, one shared material
with `colorWrite: false, depthWrite: false`, `castShadow = true`; set
`castShadow = false` on the visible merged meshes. Then the shadow pass draws
one call per joint (about 13 per player) at the cost of one cheap main-pass
call per joint. Note: three's shadow pass tests `object.layers` against the
*main* camera's layers (`WebGLShadowMap.renderObject`), so a layer-only proxy
won't work; the proxy has to be drawn, invisibly, in the main pass too.

**Watch out.** `this.looks` keeps the face, eye and muzzle *materials* to swap
their maps; those stay separate material groups. `players/index.html` builds
players with this same code, so it doubles as the visual test.

**Check.** 3 on 3 main-pass draws fall well below item 1's figure;
`players/` is pixel identical; the run cycle, tail wag, ear twitch, jaw and
breathing still move.

## 5. Animate the crowd without rebuilding every matrix every frame

**Impact: medium (0.74 ms of a 6.4 ms frame here, the biggest JavaScript
cost). Effort: low. Visual change: none.**

**Why.** `crowd.update()` (`src/court.js:816-841`) calls `place()` for every
fan's body, head and each head part, every frame: a quaternion from the yaw,
a rotated offset, and a full `Matrix4.compose`, about 500 a frame. But for
everyone except the sign wavers, rotation and scale never change; only the
height (`lift`) does. `lift(f)` is also worked out twice per fan.

**How.** At build time, compose every instance's matrix once with `lift = 0`
and keep each instance's base Y (`instanceMatrix.array[i * 16 + 13]`) in a
`Float32Array`. Per frame, compute `lift(f)` once per fan, then for the
bodies, heads and parts just write `array[i * 16 + 13] = baseY[i] + lift` and
set `needsUpdate`. Keep the full `place()` for the sign sticks and boards
(`signers`), which rotate with `wave`.

(Further, optional: move the bob into the vertex shader with
`onBeforeCompile`, per-instance attributes for phase, rate and hype, and
uniforms for time and excitement. No CPU work or uploads at all, but more
code.)

**Check.** `crowd.update` drops to a small fraction of 0.74 ms; the crowd
bobs and cheers exactly as before (watch a basket: `crowd.cheer`).

## 6. Upload only the live particles, and stop parsing colours per particle

**Impact: low to medium (about half of all buffer uploads, every frame).
Effort: very low. Visual change: none.**

**Why.** `FX.update()` (`src/fx.js:92-130`) sets `instanceMatrix.needsUpdate`
and `instanceColor.needsUpdate` every frame, so three uploads the whole
900-instance buffers (57.6 KB plus 10.8 KB) even when there are no particles:
**about 68 of the 127 KB uploaded each frame**. It also calls
`col.set(p.color)`, which parses a hex string, for every particle every frame.

**How.**
- After the loop: if `n > 0` or the last frame had particles, call
  `instanceMatrix.clearUpdateRanges(); instanceMatrix.addUpdateRange(0, n * 16)`
  and the same for `instanceColor` with `n * 3`, then set `needsUpdate`.
  Otherwise skip both. Remember the last `n`.
- In `emit()`, store a `THREE.Color` (from a small `Map` cache keyed by the
  hex string) instead of the string, and `setColorAt(n, p.color)`.

**Check.** Uploads per frame with no particles drop by about 68 KB; confetti,
dust, fire and explosions look the same.

## 7. Make the court floor texture fast to generate (boot time)

**Impact: medium for load time (the first frame waits for it). Effort: low.
Visual change: none; the output must be byte identical.**

**Why.** `courtCanvas()` (`src/court.js:18-84`) loops over 256 × 472 =
120,832 pixels and, per pixel, builds four new arrays and a closure for the
toe check (`court.js:60`), allocates new arrays in `mix()`, and calls
`Math.hypot` up to seven times. Measured: **42 to 98 ms** here (the first
run, before the JIT warms up, is the slow one, and that's the one players
get), out of 110 to 140 ms for the whole of `buildCourt`. On a phone expect
several times that, all before the first frame.

**How.** Hoist the toe offsets to a module constant and test them in a plain
loop; make `mix()` write into a reused 3-slot array (or inline the blend);
compare squared distances where the test is `< R`; only evaluate each
`ring()` when the pixel is inside that ring's bounding box. `buildIsland`
(10 to 15 ms) can also use numeric keys (`i * 1000 + j`) instead of template
strings, as an extra.

**Watch out.** The speckle depends on the order of `rng(7)` calls: `r()` is
only called for pixels that aren't seams (`court.js:49`). Keep exactly the
same calls in the same order.

**Check.** Hash `ctx.getImageData(...)` of the canvas before and after: it
must be identical. Time it: aim for well under 10 ms here.

## 8. Stop forcing a layout every frame while the reels are up

**Impact: low to medium, at the game's key moment. Effort: low. Visual
change: none.**

**Why.** While the slot machine is open, each frame first writes
`style.transform` on the three reel strips (`src/slots.js:276`), then reads
`this.el.offsetWidth` and `offsetHeight` (`slots.js:311-312`), which forces the
browser to lay out the page synchronously. On touch screens `main.js:334`
also calls `$('#buttons').getBoundingClientRect()` every frame. This runs
during the slow-motion shot, the moment that most needs to be smooth.
`ui.js:223` also sets the `--cool` custom property every frame even when it
hasn't changed. (Not measured here; check in a performance trace on a phone.)

**How.** Keep the slot's width and height in fields, updated by a
`ResizeObserver` on `this.el` (and read once in `open()` after it's shown).
Keep the buttons' rect in a field updated in `resize()` in `main.js` and when
the controls are shown. In `updateButtons`, only call `setProperty('--cool')`
when the formatted value changes.

**Check.** A performance trace during a shot shows no forced layout
("Forced reflow" or "Layout" inside the animation frame callback); the slot
still follows the shooter and avoids the buttons in portrait and landscape.

## 9. Paint the faces for every expression before they're needed

**Impact: low to medium (removes small hitches the first time someone
looks happy, shocked, sad or dizzy). Effort: low to medium. Visual change:
none.**

**Why.** Expression textures are painted lazily: the first time a player
shows `blink`, `happy`, `shock`, `sad` or `dizzy`, `showFace()`
(`src/player.js:581-586`) paints new face, eye and muzzle canvases
(`faceTexture` and friends in `src/animals.js`), and the next frame uploads
them with mipmaps. A basket changes several players' faces in the same frame.
Measured: painting six `dizzy` faces took 2.7 ms here, and one 3 on 3 game
made 42 such textures as it went.

**How.** Add `Player.prewarm()` that calls `make(e)` for every entry in
`this.looks` and every expression in `['normal', 'blink', 'happy', 'shock',
'sad', 'dizzy']`, then uploads each texture with `renderer.initTexture(tex)`.
Pass the renderer into `Game` (or a callback) so it can do this. Run it in
idle time after `Game.start()` (`requestIdleCallback`, with a `setTimeout`
fallback for Safari), a player at a time, so starting a game doesn't get
slower. The texture caches in `animals.js` make it a one-time cost per
species and fur.

**Check.** After a minute of play, no new textures are created when faces
change (count `createTexture`, or watch `renderer.info.memory.textures`).

## 10. Audio: work out each clip's loudness ahead of time, and decode small clips first

**Impact: low to medium (main-thread work right after the first tap, and
slower real sounds at start). Effort: low. Audible change: none.**

**Why.**
- `measure()` (`src/audio.js:79`) walks every sample of every clip on the
  main thread to find its lead-in silence and loudness. The 90-second music
  loop alone is about 4.3 million samples per pass, and this runs right after
  the first tap, which is usually Play.
- `decodeClips()` (`audio.js:240`) starts all 77 decodes at once, and the
  ambience and music wait for every one of them. Short effects, which replace
  the synth stand-ins, compete with the 2 MB music file.

**How.**
- In `tools/make-sounds.js`, when writing `sounds/index.json` (line 166),
  also write each file's `lead` (seconds) and `norm` (gain), computed with the
  same algorithm as `measure()`; decode with any Node MP3 decoder, or compute
  them in the browser once and paste them in. In `audio.js`, use those values
  when present and only fall back to `measure()` when missing. Seconds and an
  RMS ratio don't depend on the sample rate the browser decodes to.
- Decode the short clips first, then the ambience, then the music, and
  start each bed as soon as its own clip is ready.

**Check.** Sounds are as loud as before (compare `norm` values against
`measure()` for a few clips); no long main-thread task after the first tap.

## 11. Measure the tilt-shift blur on a phone; move it into WebGL if it's costly

**Impact: unknown, possibly high on phones. Effort: measuring is low;
the fix is high. Visual change: none if the fix matches the look.**

**Why.** The diorama blur is two `backdrop-filter: blur(3px)` overlays with
gradient masks over the canvas (`style.css:71-96`: 26% of the screen at the
top, 16% at the bottom). The canvas changes every frame, so the compositor
re-blurs those areas at full device resolution every frame, on top of
WebGL's own work. On phone GPUs that can be significant, and some browsers
composite a canvas less efficiently with a backdrop filter over it. It
couldn't be measured reliably here.

**How.** First measure: on an iPhone with Safari's Web Inspector
(Timelines, Rendering Frames), compare frame times with and without
`.tilt { display: none }` in a 3 on 3 game. If the blur costs a lot, move it
into WebGL as a final pass: render the scene to a multisampled render target,
blur the top and bottom bands at half resolution with a separable blur, and
blend with the same two gradients as the CSS masks. Compare screenshots side
by side; the look has to match.

## 12. Lower the pixel ratio only while a device can't keep up (needs a yes)

**Impact: potentially high on phones (fill rate). Effort: low to medium.
Visual change: a slightly softer image, and only on devices that are
already dropping frames.**

**Why.** The renderer draws at up to 2× device pixels with 4× MSAA and soft
(PCF) shadows (`src/main.js:50-51`, `src/lighting.js:21-27`), which is a lot
of pixels for a phone GPU. Nothing adapts when a device falls behind.

**How.** Track a moving average of real frame time in `frame()`. If it stays
above about 18 ms for a couple of seconds, step the pixel ratio down
(2 → 1.75 → 1.5) with `renderer.setPixelRatio()` and `resize()`; step back up
after sustained headroom. Add hysteresis so it doesn't flicker between steps.
Devices that hold 60 fps never change.

**Watch out.** This is the one item that can change what the game looks like,
so the owner should agree to it first.

## 13. Merge the small scenery draws

**Impact: low. Effort: low.**

- **Sky islands** (`src/court.js:396-427`): four separate groups of four
  instanced meshes, about 36 draws (about 20 after item 1) for decoration in
  the far distance. Put all four islands' blocks into one instanced mesh per
  material and move each island's instances in `update` (about 100 matrices
  a frame, cheap): about 4 draws.
- **Ball trail** (`src/ball.js:60-72`): 16 meshes, each with its own
  transparent material, so up to 16 draws while it shows. One `InstancedMesh`
  with per-instance colour, plus per-instance opacity through a small
  `onBeforeCompile` or an `InstancedBufferAttribute`, makes it one.

## 14. Small per-frame waste

**Impact: low (garbage-collection pauses and a little CPU). Effort: very
low.**

- Butterflies (`court.js:365`) make a `new THREE.Vector3` per wing per frame,
  and `for (const side of [-1, 1])` makes an array each time: reuse one
  vector and a constant array.
- The camera (`src/camera.js:128, 153, 158, 161-162`) allocates about 20
  `Vector3`s every frame for its framing points. Keep a pool. `fitDistance`
  runs an 18-step binary search from scratch every frame; starting from the
  last distance with a narrower bracket would need fewer steps.
- The hoops' `fade()` (`court.js:675-682`) writes `transparent`, `opacity` and
  `depthWrite` on every hoop material every frame, even when nothing is
  fading. Return early when `seeThrough` has settled. (See side finding 1:
  the fade doesn't show at all right now.)

## 15. Stream the music instead of decoding it whole (only if memory is a problem)

**Impact: memory (about 35 MB). Effort: medium. Risk: iOS audio quirks.**

**Why.** The 90-second music loop decodes to 90 s × 48 kHz × 2 channels ×
4 bytes, about 35 MB of PCM; the 20-second ambience about 7.7 MB. On older
iPhones that's memory pressure.

**How.** Play the music through two `<audio>` elements, each through a
`MediaElementAudioSourceNode` into `musicGain`, alternating with the same
3-second crossfade `loopTrack` uses (`audio.js:320`). A 3-second crossfade
hides the imprecise timing of media elements.

**Watch out.** The project has fought iOS audio sessions (silent mode,
embedded pages). Test on an iPhone in silent mode and inside the artifact
before shipping. Lowest priority for that reason.

## 16. Draw less often behind the pause and level-up screens (needs a yes)

**Impact: battery. Effort: low. Visual change: the scenery behind the
menus (crowd, clouds, flags) animates at 30 fps instead of 60.**

`frame()` renders the full scene at the display's rate even while paused or
picking a bonus. Rendering every other frame on those screens halves the GPU
work there. The menu's attract demo should stay at full rate.

## Also worth doing (smaller still)

- `sounds/music-loop.mp3` is 2.16 MB at 192 kbps; at 128 kbps it would be
  about 1.4 MB with no audible difference at the game's music level. That's a
  faster first load on mobile data.
- All 77 clips (4.1 MB) are fetched at boot. Fetching the music after the
  first tap would leave the bandwidth to everything else first.

## Considered, not recommended

- **Baking static shadows**: the trees, stands and hoops would need a
  separate shadow setup from the moving players, and the two would look
  different.
- **Smaller shadow map, no MSAA, or a lower fixed pixel ratio**: these
  would change the look on every device. Item 12 does it only where needed.
- **Bundling three.js into the artifact**: `tools/build-artifact.js` loads it
  from the CDN on purpose, and the copy is usually cached.

## Side findings (bugs, not optimisations)

1. **The see-through backboard never shows.** `fade()` in
   `src/court.js:675-682` flips `material.transparent` without
   `material.needsUpdate = true`. In three 0.170, an opaque material's shader
   is compiled with `#define OPAQUE`, which forces alpha to 1, and changing
   `transparent` alone doesn't recompile it. Checked with a minimal render: a
   white material faded to 0.28 still drew 255,255,255 until `needsUpdate`
   was set (then 71,71,71). Fix: set `needsUpdate` on each material only when
   `transparent` actually flips. Programs are cached, so only the first flip
   compiles anything.
2. **Boot waits for a font the page never loads.** `fontsReady()`
   (`src/main.js:38-45`) waits for "Lilita One", which isn't in the Google
   Fonts link. The jersey numbers are painted on canvas in Fredoka
   (`player.js:10`), which isn't waited for, so the first game's numbers can
   be drawn in the fallback font. Fix: wait for `600 42px "Fredoka"` instead
   (still capped at 1.5 s).
