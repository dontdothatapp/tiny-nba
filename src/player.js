import * as THREE from 'three';
import { PLAYER, PROFILE, COURT, BOUNDS, BODY, HEIGHTS, MODS, G, clamp, damp } from './config.js';
import { HEAD, SPECIES, SPECIES_NAMES, rating, faceTexture, eyeTexture, muzzleTexture, earTexture, furTexture, partColor, shade, soften } from './animals.js';
import { mergeParts, paintTexture, softBox, UNIT_BOX } from './voxel.js';

const SOLE = '#ebe0d2';
const SOCK = '#fbf7f0';
const STRING = '#fffaf2';
const HIP = 0.42; // the legs hinge here, inside the shorts
const NUMBER_FONT = '"Fredoka", "Trebuchet MS", "Arial Rounded MT Bold", sans-serif';
// How far a beak (the duck's lower half) drops open for each face.
const JAW = { happy: 0.5, shock: 0.62, dizzy: 0.3, sad: 0.1 };

// Textures and materials every player shares. There's a bounded number of
// them (two teams, a few numbers, the animals and their furs), so they're
// kept for good and a rematch builds next to nothing new.
const cache = new Map();
const cached = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

// Materials: one per colour, one per texture.
const mat = (c) => cached(`mat|${c}`, () => new THREE.MeshLambertMaterial({ color: c }));
const tmat = (map) => cached(`tmat|${map.uuid}`, () => new THREE.MeshLambertMaterial({ map }));

// Every player's ring and marker are the same shape; only the colour differs.
const RING_GEO = new THREE.RingGeometry(0.42, 0.56, 8);
const MARKER_GEO = new THREE.ConeGeometry(0.16, 0.26, 4);

// Chest art: the number, a star or a lightning bolt, with an optional
// outline so it reads over stripes.
function drawArt(ctx, art, number, x, y, size, color, edge) {
  ctx.fillStyle = color;
  ctx.strokeStyle = edge;
  ctx.lineWidth = size * 0.14;
  ctx.lineJoin = 'round';
  if (art === 'number') {
    ctx.font = `600 ${size}px ${NUMBER_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (edge) ctx.strokeText(String(number), x, y);
    ctx.fillText(String(number), x, y);
    return;
  }
  const r = size * 0.5;
  const pts =
    art === 'star'
      ? Array.from({ length: 10 }, (_, i) => {
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          const k = i % 2 ? 0.45 : 1;
          return [Math.cos(a) * k, Math.sin(a) * k];
        })
      : [[0.1, -1], [-0.45, 0.12], [0.02, 0.12], [-0.2, 1], [0.5, -0.2], [0.06, -0.2], [0.45, -1]];
  ctx.beginPath();
  for (const [px, py] of pts) ctx.lineTo(x + px * r, y + py * r);
  ctx.closePath();
  if (edge) ctx.stroke();
  ctx.fill();
}

// The clothes, painted smooth: a top in the team's colour (a tank, a tee,
// or an open hoodie over a jersey), sleeves and shorts. It's streetball, so
// each animal dresses its own way (see `kit` in animals.js). Shared by
// every player in the same team, number and kit.
function kitTextures(colors, number, kit) {
  const { jersey, trim, shorts } = colors;
  // Numbers painted before the number font has loaded use a stand-in font,
  // so those are kept apart and the next game paints them again.
  const font = !document.fonts || document.fonts.check(`600 42px ${NUMBER_FONT}`, String(number));
  return cached(`kit|${jersey}|${trim}|${shorts}|${number}|${JSON.stringify(kit)}|${font}`, () => paintKit(colors, number, kit));
}

function paintKit(colors, number, kit) {
  const { jersey, trim } = colors;
  const role = (c) => (c === 'team' ? jersey : c === 'trim' ? trim : c);
  const hoodie = kit.top === 'hoodie';
  const base = hoodie ? shade(jersey, -0.12) : jersey;
  const t = { base };
  const W = 128;
  const H = 90;
  // Stripes run all the way round, so the sides match the front.
  const pattern = (ctx, w) => {
    ctx.fillStyle = trim;
    if (kit.pattern === 'stripes') for (const y of [32, 52, 72]) ctx.fillRect(0, y, w, 6);
    if (kit.pattern === 'panels' && w === W) {
      ctx.fillRect(0, 0, 24, H);
      ctx.fillRect(W - 24, 0, 24, H);
    }
  };
  const hem = (ctx, w) => {
    ctx.fillStyle = shade(base, -0.12);
    ctx.fillRect(0, H - 6, w, 6);
  };
  const armholes = (ctx) => {
    if (kit.top !== 'tank' || kit.pattern === 'panels') return;
    ctx.fillStyle = trim;
    ctx.fillRect(0, 0, 7, H);
    ctx.fillRect(W - 7, 0, 7, H);
  };
  const edge = kit.pattern === 'stripes' ? base : null;
  if (hoodie) {
    const zip = shade(base, -0.18);
    const rib = shade(base, -0.1);
    t.front = paintTexture(W, H, ({ ctx }) => {
      soften(ctx, W, H, base);
      ctx.fillStyle = jersey;
      ctx.fillRect(34, 0, 60, H);
      drawArt(ctx, kit.art, number, 64, 60, 30, trim);
      ctx.fillStyle = zip;
      ctx.fillRect(31, 0, 4, H);
      ctx.fillRect(93, 0, 4, H);
      ctx.fillStyle = rib;
      ctx.fillRect(0, H - 10, 31, 10);
      ctx.fillRect(97, H - 10, 31, 10);
      // Drawstrings.
      ctx.strokeStyle = STRING;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (const x of [40, 88]) {
        ctx.beginPath();
        ctx.moveTo(x, 2);
        ctx.lineTo(x, 36);
        ctx.stroke();
      }
    });
    t.back = paintTexture(W, H, ({ ctx }) => {
      soften(ctx, W, H, base);
      drawArt(ctx, 'number', number, 64, 48, 48, jersey);
      ctx.fillStyle = rib;
      ctx.fillRect(0, H - 10, W, 10);
    });
    t.side = paintTexture(64, H, ({ ctx }) => soften(ctx, 64, H, base));
  } else {
    t.front = paintTexture(W, H, ({ ctx }) => {
      soften(ctx, W, H, base);
      pattern(ctx, W);
      armholes(ctx);
      // A scooped collar on a tank, a crew neck on a tee.
      ctx.strokeStyle = trim;
      ctx.lineWidth = kit.top === 'tank' ? 6 : 9;
      ctx.beginPath();
      if (kit.top === 'tank') ctx.ellipse(64, -2, 26, 16, 0, 0, Math.PI);
      else ctx.ellipse(64, -4, 22, 12, 0, 0, Math.PI);
      ctx.stroke();
      hem(ctx, W);
      drawArt(ctx, kit.art, number, 64, 56, kit.art === 'number' ? 42 : 46, trim, edge);
    });
    t.back = paintTexture(W, H, ({ ctx }) => {
      soften(ctx, W, H, base);
      pattern(ctx, W);
      armholes(ctx);
      ctx.fillStyle = trim;
      ctx.fillRect(34, 0, 60, 6);
      hem(ctx, W);
      drawArt(ctx, 'number', number, 64, 48, 50, trim, edge);
    });
    t.side = paintTexture(64, H, ({ ctx }) => {
      soften(ctx, 64, H, base);
      pattern(ctx, 64);
      if (kit.top === 'tank') {
        ctx.strokeStyle = trim;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(32, 0, 22, 0, Math.PI);
        ctx.stroke();
      }
      hem(ctx, 64);
    });
  }
  // Sleeves: a tee's own, a tee worn under a tank, or the hoodie's.
  const sleeve = hoodie ? base : kit.sleeves && role(kit.sleeves);
  if (sleeve) {
    t.sleeve = paintTexture(32, 48, ({ ctx }) => {
      soften(ctx, 32, 48, sleeve);
      ctx.fillStyle = kit.sleeves === 'team' ? trim : shade(sleeve, -0.12);
      ctx.fillRect(0, 41, 32, 7);
    });
  }
  // Shorts, team or not, carry a team stripe down each side.
  const shorts = kit.shorts === 'team' ? colors.shorts : kit.shorts;
  t.shorts = shorts;
  t.shortsFront = paintTexture(W, 40, ({ ctx }) => {
    soften(ctx, W, 40, shorts);
    ctx.fillStyle = shade(shorts, -0.3);
    ctx.fillRect(62, 22, 4, 18);
    ctx.fillStyle = shade(shorts, -0.1);
    ctx.fillRect(0, 37, W, 3);
  });
  t.shortsSide = paintTexture(96, 40, ({ ctx }) => {
    soften(ctx, 96, 40, shorts);
    ctx.fillStyle = jersey;
    ctx.fillRect(43, 0, 10, 40);
  });
  return t;
}

// Legs: fur, with socks pulled up out of the sneakers if they wear them
// (team socks have two stripes). The visible bit is the bottom half.
function legTexture(fur, socks, jersey) {
  return cached(`leg|${fur}|${socks}|${jersey}`, () =>
    paintTexture(32, 64, ({ ctx }) => {
      soften(ctx, 32, 64, fur);
      if (!socks) return;
      ctx.save();
      ctx.translate(0, 38);
      soften(ctx, 32, 26, SOCK);
      ctx.restore();
      ctx.fillStyle = socks === 'team' ? jersey : shade(SOCK, -0.07);
      ctx.fillRect(0, socks === 'team' ? 42 : 38, 32, 3);
      if (socks === 'team') ctx.fillRect(0, 47, 32, 3);
    }),
  );
}

// Sneakers: an upper (white unless said), laces, and a swoosh on each side.
// On the +x side the toe is at the left of the texture, on the -x side the
// right, so the swoosh is drawn both ways.
function shoeTextures(upper, accent) {
  return cached(`shoe|${upper}|${accent}`, () => {
    const dark = parseInt(upper.slice(1, 3), 16) < 128;
    const side = (flip) =>
      paintTexture(96, 40, ({ ctx }) => {
        soften(ctx, 96, 40, upper);
        if (!accent) return;
        if (flip) {
          ctx.translate(96, 0);
          ctx.scale(-1, 1);
        }
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.moveTo(86, 27);
        ctx.quadraticCurveTo(46, 40, 12, 12);
        ctx.quadraticCurveTo(48, 30, 86, 17);
        ctx.closePath();
        ctx.fill();
      });
    const top = paintTexture(64, 96, ({ ctx }) => {
      soften(ctx, 64, 96, upper);
      ctx.fillStyle = shade(upper, dark ? 0.1 : -0.05);
      ctx.fillRect(18, 58, 28, 34);
      ctx.strokeStyle = dark ? '#f4eee6' : '#cfc3b4';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      for (const y of [66, 76, 86]) {
        ctx.beginPath();
        ctx.moveTo(20, y);
        ctx.lineTo(44, y);
        ctx.stroke();
      }
    });
    const plain = paintTexture(32, 32, ({ ctx }) => soften(ctx, 32, 32, upper));
    return { right: side(false), left: side(true), top, plain };
  });
}

// Mitten hands: creases between the fingers (a thumb block sits in front).
function handTexture(fur) {
  return cached(`hand|${fur}`, () =>
    paintTexture(48, 48, ({ ctx }) => {
      soften(ctx, 48, 48, fur);
      ctx.strokeStyle = shade(fur, -0.28);
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      for (const x of [16, 32]) {
        ctx.beginPath();
        ctx.moveTo(x, 47);
        ctx.lineTo(x, 30);
        ctx.stroke();
      }
    }),
  );
}

// A band (headband) with two thin stripes round it.
function bandTexture(color, stripe) {
  return cached(`band|${color}|${stripe}`, () =>
    paintTexture(64, 32, ({ ctx }) => {
      soften(ctx, 64, 32, color);
      ctx.fillStyle = stripe;
      ctx.fillRect(0, 6, 64, 3);
      ctx.fillRect(0, 23, 64, 3);
    }),
  );
}

// A baseball cap in the team's colour: a domed crown with seams and a white
// front panel, a brim curved down at the sides, a button on top, worn at a
// slight angle.
function buildCap(parent, at, colors) {
  const crown = colors.jersey;
  const seam = shade(crown, -0.2);
  const g = new THREE.Group();
  g.position.set(at[0], at[1], at[2]);
  g.rotation.set(-0.06, 0.12, 0.05);
  parent.add(g);
  const side = tmat(
    cached(`capSide|${crown}`, () =>
      paintTexture(64, 32, ({ ctx }) => {
        soften(ctx, 64, 32, crown);
        ctx.fillStyle = seam;
        ctx.fillRect(31, 0, 2, 32);
      }),
    ),
  );
  const front = tmat(
    cached(`capFront|${crown}`, () =>
      paintTexture(96, 32, ({ ctx }) => {
        soften(ctx, 96, 32, crown);
        ctx.fillStyle = '#fffaf2';
        ctx.beginPath();
        ctx.moveTo(24, 32);
        ctx.lineTo(24, 12);
        ctx.quadraticCurveTo(48, -4, 72, 12);
        ctx.lineTo(72, 32);
        ctx.closePath();
        ctx.fill();
        drawArt(ctx, 'star', 0, 48, 20, 15, crown);
      }),
    ),
  );
  const top = tmat(
    cached(`capTop|${crown}`, () =>
      paintTexture(64, 64, ({ ctx }) => {
        soften(ctx, 64, 64, shade(crown, 0.04));
        ctx.strokeStyle = seam;
        ctx.lineWidth = 2;
        for (const [x, y] of [[0, 0], [64, 0], [0, 64], [64, 64], [32, 0], [32, 64]]) {
          ctx.beginPath();
          ctx.moveTo(32, 32);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
      }),
    ),
  );
  box(g, 0.92, 0.2, 0.86, [side, side, top, mat(seam), front, side], 0, 0, 0, { round: [0.16, 0.05, 0.16], shape: { arc: 3, mid: 4, top: 0.13, dome: 0.05 } });
  const brim = mat(shade(crown, -0.06));
  box(g, 0.34, 0.045, 0.27, brim, 0, -0.08, 0.53, { round: 0.02 });
  for (const s of [-1, 1]) box(g, 0.2, 0.045, 0.25, brim, s * 0.25, -0.11, 0.515, { rotZ: s * -0.3, round: 0.02 });
  box(g, 0.09, 0.05, 0.09, mat(colors.trim), 0, 0.16, 0, { round: 0.02 });
}

const angleDiff = (a, b) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);

// Only blocks big enough for the sun's shadow map (texels of 2 to 4 cm)
// cast a shadow: chunky ones, stubby tails included, and long ones that
// aren't paper-thin. Thumbs, noses, inner ears, buckles and whiskers don't:
// their shadows hide in a bigger block's or are lost between texels.
function castsShadow(w, h, d) {
  const min = Math.min(w, h, d);
  return min >= 0.075 || (min >= 0.03 && Math.max(w, h, d) >= 0.16);
}

// A rounded box in its own group, so it can be rotated as one piece. Bigger
// blocks are rounder; tiny details stay crisp. No outlines: the light and
// the rounded edges shape everything. `shape` passes extra softBox options.
// It's only recorded here: build() merges it with the rest of its joint.
function box(parent, w, h, d, mat, x = 0, y = 0, z = 0, { rotX = 0, rotZ = 0, round, shape } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.set(rotX, 0, rotZ);
  const min = Math.min(w, h, d);
  const r = round ?? (min >= 0.08 ? Math.min(0.1, min * 0.28) : 0);
  const geo = r ? softBox(w, h, d, r, { arc: Math.max(...[r].flat()) >= 0.05 ? 2 : 1, ...shape }) : UNIT_BOX;
  boxes.push({ g, geometry: geo, material: mat, size: [w, h, d], scaled: !r });
  parent.add(g);
  return g;
}

// The boxes of the player being built, merged at the end of build().
const boxes = [];
// Draws nothing on screen: for the meshes that only cast a shadow.
const SHADOW = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

// Merge the recorded boxes into one mesh per joint (a group that moves on
// its own), one draw per material. Each box rides on the nearest joint above
// it, placed by the groups in between, which are dropped once they're empty.
// A joint with more than two materials, or with boxes that cast no shadow,
// casts it from a second mesh of the boxes that do, in SHADOW: one draw in
// the shadow map, not one per material. three only draws the shadows of
// what the camera draws, so that mesh is drawn in the main pass too, but
// leaves no trace there.
function mergeJoints(joints) {
  const byJoint = new Map();
  for (const b of boxes) {
    const matrix = new THREE.Matrix4();
    if (b.scaled) matrix.makeScale(...b.size);
    let joint = b.g;
    while (!joints.has(joint)) {
      joint.updateMatrix();
      matrix.premultiply(joint.matrix);
      joint = joint.parent;
    }
    if (!byJoint.has(joint)) byJoint.set(joint, []);
    byJoint.get(joint).push({ ...b, matrix });
  }
  for (const [joint, parts] of byJoint) {
    const { geometry, materials } = mergeParts(parts);
    const mesh = new THREE.Mesh(geometry, materials);
    mesh.receiveShadow = true;
    joint.add(mesh);
    const casters = parts.filter((p) => castsShadow(...p.size));
    if (casters.length === parts.length && materials.length <= 2) mesh.castShadow = true;
    else if (casters.length) {
      const shadow = new THREE.Mesh(mergeParts(casters.map((p) => ({ ...p, material: SHADOW }))).geometry, SHADOW);
      shadow.castShadow = true;
      joint.add(shadow);
    }
  }
  for (const b of boxes) {
    for (let g = b.g; !joints.has(g) && !g.children.length; ) {
      const parent = g.parent;
      g.removeFromParent();
      g = parent;
    }
  }
  boxes.length = 0;
}

export class Player {
  // The animal and its fur (a colour from its `furs`) come from the seed,
  // unless `species` and `fur` say which.
  constructor({ team, slot, number, colors, seed = 0, species, fur }) {
    this.team = team;
    this.slot = slot;
    this.number = number;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.y = 0;
    this.vy = 0;
    this.facing = Math.PI;
    this.prevFacing = Math.PI;
    this.faceTarget = null;
    this.intent = { x: 0, z: 0 };
    this.hasBall = false;
    this.action = null;
    this.cool = { steal: 0, juke: 0, pass: 0, grab: 0, dash: 0 };
    this.human = false;
    this.brain = {};
    this.speedMult = 1;
    this.runPhase = Math.random() * 6;
    this.dribblePhase = 0;
    this.dribbleSide = 1;
    this.ballSide = 1; // where the ball actually is, easing towards dribbleSide
    this.guarded = false; // a defender is close: tuck the ball away (set by the game)
    this.tuck = 0;
    this.spin = 0;
    this.pendingJump = -1;
    this.mark = null;
    this.squash = 0;
    this.launch = 0;
    this.landed = 0; // impact speed of the last landing, read and cleared by the game
    this.footPlant = 0; // set when a foot hits the floor, read and cleared by the game
    this.stance = false; // set by the game while guarding the ball
    this.lookAt = null; // where the head turns to look (usually the ball)
    this.hop = null;
    this.expr = 'normal';
    this.exprT = 0;
    this.blinkT = 1 + Math.random() * 3;
    this.earT = 2 + Math.random() * 4;
    this.earK = 0;
    this.headYaw = 0;
    this.lean = 0;
    this.build(colors, seed, species, fur);
  }

  get airborne() {
    return this.y > 1e-4 || this.vy > 0;
  }

  build(colors, seed, species, fur) {
    if (!SPECIES_NAMES.includes(species)) species = SPECIES_NAMES[seed % SPECIES_NAMES.length];
    const def = SPECIES[species];
    if (!def.furs.includes(fur)) fur = def.furs[(seed * 7 + 3) % def.furs.length];
    this.species = species;
    this.fur = fur;
    // What this player makes for itself, freed by dispose(). Everything else
    // comes from the shared caches.
    this.owned = [];
    // Side materials, with a front whose texture changes with the face. The
    // front is this player's own, so each player pulls its own faces.
    const fronted = (sides, make) => {
      const front = new THREE.MeshLambertMaterial({ map: make('normal') });
      this.owned.push(front);
      this.looks.push({ mat: front, make });
      const m = Array.isArray(sides) ? [...sides] : Array(6).fill(sides);
      m[4] = front;
      return m;
    };
    const kit = def.kit;
    const tex = kitTextures(colors, this.number, kit);
    const paint = (role) => (role === 'team' ? colors.jersey : role === 'trim' ? colors.trim : role === 'outfit' ? tex.base : partColor(role, fur));
    // Fur: soft gradient sides, plain top and bottom.
    const furTop = mat(shade(fur, 0.03));
    const furBottom = mat(shade(fur, -0.12));
    const sided = (side) => [side, side, furTop, furBottom, side, side];
    const furMats = sided(tmat(furTexture(fur)));
    const colorMats = (c) => (c === fur ? furMats : mat(c));
    const side = tmat(tex.side);
    const top = mat(tex.base);
    const torsoMats = [side, side, top, top, tmat(tex.front), tmat(tex.back)];
    const shortsSide = tmat(tex.shortsSide);
    const shortsFace = tmat(tex.shortsFront);
    const shortsMats = [shortsSide, shortsSide, mat(tex.shorts), mat(tex.shorts), shortsFace, shortsFace];
    this.looks = [];
    const headMats = fronted(furMats, (e) => faceTexture(species, e, fur));
    this.faceMat = headMats[4];

    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    // Short legs (socks or not) in big, chunky sneakers.
    const legMats = sided(tmat(legTexture(fur, kit.socks, colors.jersey)));
    legMats[3] = mat(kit.socks ? SOCK : fur);
    const shoe = kit.shoes || {};
    const st = shoeTextures(shoe.upper || '#fffaf3', shoe.accent && paint(shoe.accent));
    const plain = tmat(st.plain);
    const shoeMats = [tmat(st.right), tmat(st.left), tmat(st.top), mat(SOLE), plain, plain];
    const sole = mat(SOLE);
    this.legs = [-1, 1].map((s) => {
      const pivot = new THREE.Group();
      pivot.position.set(0.14 * s, HIP, 0);
      box(pivot, 0.19, 0.27, 0.19, legMats, 0, -0.12, 0);
      box(pivot, 0.28, 0.06, 0.42, sole, 0, -0.39, 0.05, { round: 0.025 });
      box(pivot, 0.26, 0.15, 0.38, shoeMats, 0, -0.295, 0.04);
      body.add(pivot);
      return pivot;
    });
    // The shirt hangs over the top of the shorts, so the shorts are a little narrower.
    box(body, 0.56, 0.17, 0.38, shortsMats, 0, 0.395, 0);

    // Tail, hinged at the back of the shorts so it can wag. A chain tail is
    // a row of segments, each bent a little further, that sways.
    this.tail = new THREE.Group();
    this.tail.position.set(0, 0.43, -0.19);
    body.add(this.tail);
    this.tailJoints = [];
    for (const t of def.tail || []) {
      const m = colorMats(partColor(t.color, fur));
      if (!t.chain) {
        box(this.tail, ...t.size, m, ...t.at, { rotX: t.rotX || 0 });
        continue;
      }
      let parent = this.tail;
      for (let i = 0; i < t.chain; i++) {
        const joint = new THREE.Group();
        if (i === 0) joint.position.set(...t.at);
        else joint.position.y = t.size[1] * 0.92;
        const rest = i === 0 ? t.rotX : t.bend;
        joint.rotation.x = rest;
        parent.add(joint);
        box(joint, ...t.size, m, 0, t.size[1] / 2, 0);
        this.tailJoints.push({ g: joint, rest, lean: i === 0 ? t.lean || 0 : 0 });
        parent = joint;
      }
    }

    const torso = new THREE.Group();
    torso.position.y = 0.44;
    body.add(torso);
    this.chest = box(torso, 0.6, 0.42, 0.42, torsoMats, 0, 0.21, 0);

    // Bare arms (a tank top) unless they wear sleeves; mitten hands with a thumb.
    const upper = tex.sleeve ? tmat(tex.sleeve) : furMats;
    const handMats = sided(tmat(handTexture(fur)));
    this.arms = [-1, 1].map((s) => {
      const pivot = new THREE.Group();
      pivot.position.set(0.4 * s, 0.34, 0);
      box(pivot, 0.16, 0.2, 0.16, upper, 0, -0.08, 0);
      box(pivot, 0.22, 0.22, 0.22, handMats, 0, -0.25, 0);
      box(pivot, 0.075, 0.1, 0.07, furMats, -s * 0.06, -0.21, 0.125, { round: 0.03 });
      torso.add(pivot);
      return pivot;
    });

    const head = new THREE.Group();
    head.position.y = 0.42;
    torso.add(head);
    // A little rounder and domed on top.
    box(head, HEAD.w, HEAD.h, HEAD.d, headMats, 0, HEAD.h / 2, 0, { round: 0.09, shape: { arc: 3, mid: 6, top: 0.17, dome: 0.035 } });
    this.ears = [];
    this.jaw = null;
    for (const part of def.parts) {
      if (part.crowd) continue;
      const color = paint(part.color);
      const [w, h] = part.size;
      let m = colorMats(color);
      if (part.eye) {
        const s = Math.sign(part.at[0]);
        m = fronted(m, (e) => eyeTexture(e, fur, s, w, h));
      } else if (part.muzzle) m = fronted(m, (e) => muzzleTexture(species, e, color, w, h));
      else if (part.inner) {
        m = Array.isArray(m) ? [...m] : Array(6).fill(m);
        m[4] = tmat(earTexture(fur, part.inner, w, h));
      }
      const y = HEAD.h / 2 + part.at[1];
      if (part.jaw) {
        // Hinged at its top back edge, so it drops open.
        const hinge = new THREE.Group();
        hinge.position.set(part.at[0], y + h / 2, part.at[2] - part.size[2] / 2);
        head.add(hinge);
        box(hinge, ...part.size, m, 0, -h / 2, part.size[2] / 2, { round: part.round });
        this.jaw = { g: hinge, open: 0 };
        continue;
      }
      const g = box(head, ...part.size, m, part.at[0], y, part.at[2], { rotX: part.rotX || 0, rotZ: part.rotZ || 0, round: part.round });
      if (part.ear) this.ears.push({ g, side: part.ear, rest: part.rotZ || 0, restX: part.rotX || 0 });
    }
    for (const item of def.gear || []) {
      const on = { head: [head], torso: [torso], arms: this.arms, arm0: [this.arms[0]], arm1: [this.arms[1]] }[item.on];
      const at = [item.at[0], item.at[1] + (item.on === 'head' ? HEAD.h / 2 : 0), item.at[2]];
      if (item.hat === 'cap') {
        buildCap(on[0], at, colors);
        continue;
      }
      const color = paint(item.color);
      const m = item.stripes ? tmat(bandTexture(color, paint(item.stripes))) : mat(color);
      for (const parent of on) box(parent, ...item.size, m, ...at, { rotX: item.rotX || 0, rotZ: item.rotZ || 0, round: item.round });
    }

    // Floor ring and a bobbing marker over the head mark the player you control.
    this.ring = new THREE.Mesh(
      RING_GEO,
      cached(`ring|${colors.ring}`, () => new THREE.MeshBasicMaterial({ color: colors.ring, transparent: true, opacity: 0.95, depthWrite: false })),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.rotation.z = Math.PI / 8;
    this.ring.position.y = 0.03;
    this.ring.visible = false;
    this.ring.renderOrder = 3;
    this.marker = new THREE.Mesh(MARKER_GEO, cached(`marker|${colors.ring}`, () => new THREE.MeshBasicMaterial({ color: colors.ring })));
    this.marker.rotation.x = Math.PI;
    this.marker.visible = false;

    // Everything that doesn't move on its own is merged into the joint it
    // hangs from.
    const joints = new Set([root, body, torso, head, this.chest, this.tail, ...this.legs, ...this.arms]);
    for (const j of this.tailJoints) joints.add(j.g);
    for (const e of this.ears) joints.add(e.g);
    if (this.jaw) joints.add(this.jaw.g);
    mergeJoints(joints);

    root.scale.setScalar(BODY);
    this.root = root;
    this.body = body;
    this.torso = torso;
    this.head = head;
    this.group = new THREE.Group();
    this.group.add(root, this.ring, this.marker);
  }

  // Frees what this player made for itself once it's out of the scene. The
  // shared textures, materials and geometry stay for the next game.
  dispose() {
    for (const r of this.owned) r.dispose();
    this.owned = [];
  }

  setHighlight(on) {
    this.ring.visible = on;
    this.marker.visible = on;
  }

  setExpression(expr, dur = 1) {
    this.exprT = dur;
    this.showFace(expr);
  }

  showFace(expr) {
    if (expr === this.expr) return;
    this.expr = expr;
    for (const l of this.looks) l.mat.map = l.make(expr);
    if (this.jaw) this.jaw.open = JAW[expr] || 0;
  }

  forward() {
    return { x: Math.sin(this.facing), z: Math.cos(this.facing) };
  }

  // Hop over to a spot (used to line up for the check instead of teleporting).
  hopTo(x, z) {
    const d = Math.hypot(x - this.pos.x, z - this.pos.z);
    if (d < 0.4) {
      this.pos.set(x, 0, z);
      return;
    }
    this.hop = { fx: this.pos.x, fz: this.pos.z, tx: x, tz: z, t: 0, dur: clamp(0.25 + d * 0.03, 0.3, 0.55) };
  }

  // World position of the ball while this player holds it.
  ballAnchor(out, dt) {
    const f = this.forward();
    const r = { x: f.z, z: -f.x }; // the model's +x side
    const a = this.action;
    if (a && (a.type === 'shot' || a.type === 'dunk')) {
      // Held up over the head, "item get" style.
      const lift = a.type === 'dunk' ? HEIGHTS.slam : HEIGHTS.release;
      const bob = a.type === 'shot' && !a.released ? Math.sin(a.t * 30) * 0.03 : 0;
      out.set(this.pos.x + f.x * 0.08, this.y + lift + bob, this.pos.z + f.z * 0.08);
      return false;
    }
    if (a && a.type === 'hold') {
      out.set(this.pos.x + f.x * 0.45, this.y + HEIGHTS.chest, this.pos.z + f.z * 0.45);
      return false;
    }
    const sp = Math.hypot(this.vel.x, this.vel.z);
    const prev = this.dribblePhase;
    this.dribblePhase += dt * (6.2 + sp * 0.9);
    let height = HEIGHTS.dribble;
    if (a && a.type === 'juke') {
      // Crossover: ball swaps hands low and quick.
      const k = clamp(a.t / a.dur, 0, 1);
      this.ballSide = -this.dribbleSide + 2 * this.dribbleSide * k;
      height = 0.5;
    } else {
      // Switching hands to shield the ball takes a moment, and the ball
      // crosses in front on the way: that's the moment to steal it.
      this.ballSide += (this.dribbleSide - this.ballSide) * damp(9, dt);
    }
    // Guarded: the ball is tucked to the side, away from the defender.
    this.tuck += ((this.guarded ? 1 : 0) - this.tuck) * damp(8, dt);
    const side = this.ballSide * (0.42 + this.tuck * 0.1);
    const fwd = 0.32 - this.tuck * 0.34;
    const bounce = Math.abs(Math.sin(this.dribblePhase));
    const bounced = Math.floor(this.dribblePhase / Math.PI) !== Math.floor(prev / Math.PI);
    out.set(
      this.pos.x + (r.x * side + f.x * fwd) * BODY,
      0.15 + bounce * height,
      this.pos.z + (r.z * side + f.z * fwd) * BODY,
    );
    return bounced;
  }

  step(dt) {
    for (const k in this.cool) this.cool[k] = Math.max(0, this.cool[k] - dt);
    const a = this.action;
    if (a) a.t += dt;

    if (this.hop) {
      const h = this.hop;
      h.t += dt;
      const k = clamp(h.t / h.dur, 0, 1);
      this.pos.x = h.fx + (h.tx - h.fx) * ease(k);
      this.pos.z = h.fz + (h.tz - h.fz) * ease(k);
      this.y = Math.sin(k * Math.PI) * 0.55;
      this.vel.set(0, 0, 0);
      if (k >= 1) {
        this.hop = null;
        this.y = 0;
        this.squash = 0.5;
      }
      return;
    }

    let max = (this.hasBall ? PLAYER.ballSpeed * rating(this, 'dribble', PROFILE.dribble.ballSpeed) : PLAYER.speed) * this.speedMult;
    let control = 1;
    if (a) {
      if (a.type === 'shot') control = 0;
      else if (a.type === 'stumble') max *= 0.2;
      else if (a.type === 'reach') max *= 0.45;
      else if (a.type === 'whiff') max *= 0.3;
      else if (a.type === 'hold') control = 0;
      else if (a.type === 'celebrate') max *= 0.3;
    }
    if (this.airborne && (!a || a.type !== 'dunk')) control = Math.min(control, a?.type === 'block' ? PLAYER.airControl : 0.15);

    if (a && (a.type === 'dunk' || a.type === 'hang')) {
      this.stepDunk(dt);
    } else {
      const tx = this.intent.x * max;
      const tz = this.intent.z * max;
      let dvx = tx - this.vel.x;
      let dvz = tz - this.vel.z;
      const dl = Math.hypot(dvx, dvz);
      const maxDv = PLAYER.accel * dt * Math.max(control, 0.05);
      if (dl > maxDv) {
        dvx *= maxDv / dl;
        dvz *= maxDv / dl;
      }
      this.vel.x += dvx;
      this.vel.z += dvz;
      if (a && a.type === 'juke') {
        // Explosive first step that fades back into normal control.
        const k = Math.max(0, 1 - a.t / a.dur);
        this.vel.x = this.vel.x * (1 - k) + a.dx * 8 * k;
        this.vel.z = this.vel.z * (1 - k) + a.dz * 8 * k;
      } else if (a && a.type === 'dash') {
        // A burst in one direction that eases back into normal running.
        const k = Math.max(0, 1 - a.t / a.dur) ** 0.7;
        this.vel.x = this.vel.x * (1 - k) + a.dx * PLAYER.dashSpeed * k;
        this.vel.z = this.vel.z * (1 - k) + a.dz * PLAYER.dashSpeed * k;
      } else if (a && (a.type === 'steal' || a.type === 'whiff') && a.dx !== undefined) {
        // A quick lunge at the ball.
        const k = Math.max(0, 1 - a.t / 0.14);
        this.vel.x = this.vel.x * (1 - k) + a.dx * 4.5 * k;
        this.vel.z = this.vel.z * (1 - k) + a.dz * 4.5 * k;
      }
      this.pos.x += this.vel.x * dt;
      this.pos.z += this.vel.z * dt;

      if (this.airborne) {
        this.vy -= G * MODS.gravity * dt;
        this.y += this.vy * dt;
        if (this.y <= 0) {
          this.landed = -this.vy;
          this.squash = Math.min(1, -this.vy / 6);
          this.y = 0;
          this.vy = 0;
          if (a && (a.type === 'block' || (a.type === 'shot' && a.released))) this.action = null;
        }
      }
    }

    // Timed actions end on their own; dunks and hangs are driven by the game.
    if (a && a.dur && a.t >= a.dur && this.action === a && a.type !== 'dunk' && a.type !== 'hang') {
      if (a.type === 'juke') this.dribbleSide *= -1;
      this.action = null;
    }

    this.pos.x = clamp(this.pos.x, -BOUNDS.x, BOUNDS.x);
    this.pos.z = clamp(this.pos.z, BOUNDS.z0, BOUNDS.z1);

    const sp = Math.hypot(this.vel.x, this.vel.z);
    let want = null;
    if (this.faceTarget !== null && (sp < 2.6 || (a && a.type === 'shot'))) want = this.faceTarget;
    else if (sp > 0.4) want = Math.atan2(this.vel.x, this.vel.z);
    if (want !== null) this.facing += angleDiff(this.facing, want) * damp(14, dt);
  }

  stepDunk(dt) {
    const a = this.action;
    if (a.type === 'dunk') {
      const s = clamp(a.t / a.dur, 0, 1);
      const e = 1 - (1 - s) * (1 - s);
      this.pos.x = a.fx + (a.tx - a.fx) * e;
      this.pos.z = a.fz + (a.tz - a.fz) * e;
      this.y = a.peak * Math.sin(Math.min(1, s / 0.9) * Math.PI * 0.5);
      this.vel.set(0, 0, 0);
    } else if (a.type === 'hang') {
      this.y += (COURT.hoop.y - HEIGHTS.hang - this.y) * damp(18, dt);
      if (a.t >= a.dur) {
        this.action = null;
        this.vy = 0;
        this.vel.x = (this.pos.x - COURT.hoop.x) * 1.5;
        this.vel.z = 1.5 * (a.dir ?? 1);
      }
    }
  }

  // Visual-only animation; called once per rendered frame.
  animate(dt, t) {
    const a = this.action;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    const k = clamp(sp / PLAYER.speed, 0, 1.2);
    const grounded = !this.airborne && !(a && (a.type === 'dunk' || a.type === 'hang')) && !this.hop;
    if (grounded) {
      const prev = this.runPhase;
      this.runPhase += dt * (3 + sp * 2.1);
      if (k > 0.45 && Math.floor(this.runPhase / Math.PI) !== Math.floor(prev / Math.PI)) {
        this.footPlant = Math.floor(this.runPhase / Math.PI) % 2 ? 1 : -1;
      }
    }
    const swing = grounded ? Math.sin(this.runPhase) * 0.9 * k : 0.25;
    const stance = this.stance && !a && grounded;

    let legL = swing * (stance ? 0.5 : 1);
    let legR = -swing * (stance ? 0.5 : 1);
    let legLz = stance ? -0.3 : 0;
    let legRz = stance ? 0.3 : 0;
    let armL = -swing * 0.8;
    let armR = swing * 0.8;
    let armLz = -0.12;
    let armRz = 0.12;
    let lean = 0.14 * k;
    let tilt = 0;
    let bodyY = grounded ? Math.abs(Math.sin(this.runPhase)) * 0.12 * k : 0;
    let bodyZ = 0;
    let flip = 0;
    let extraYaw = 0;

    if (stance) {
      armL = armR = -0.5;
      armLz = -0.95;
      armRz = 0.95;
      lean = 0.22;
      bodyY -= 0.07;
    }
    if (this.hasBall && !a) {
      // arms[1] (armR) is on the +x side, where a positive ballSide puts the ball.
      const d = -0.5 - Math.abs(Math.sin(this.dribblePhase)) * 0.5;
      if (this.ballSide > 0) armR = d;
      else armL = d;
      // The free arm goes out to hold the defender off.
      if (this.tuck > 0.3) {
        if (this.ballSide > 0) {
          armL = -1.2;
          armLz = -1.1 * this.tuck;
        } else {
          armR = -1.2;
          armRz = 1.1 * this.tuck;
        }
      }
    }
    if (a) {
      const p = a.dur ? clamp(a.t / a.dur, 0, 1) : 0;
      switch (a.type) {
        case 'shot':
        case 'dunk':
          armL = armR = -3.0;
          armLz = 0.15;
          armRz = -0.15;
          lean = -0.05;
          if (a.released) armL = armR = -2.4;
          legL = 0.35;
          legR = -0.15;
          if (a.type === 'dunk' && a.spinDunk) extraYaw = ease(clamp(a.t / a.dur, 0, 1)) * Math.PI * 2;
          break;
        case 'hang':
          armL = armR = -3.1;
          armLz = armRz = 0;
          legL = 0.4 + Math.sin(t * 18) * 0.3;
          legR = 0.2 - Math.sin(t * 18) * 0.3;
          lean = 0;
          break;
        case 'block':
          armL = armR = -3.05;
          armLz = -0.35;
          armRz = 0.35;
          legL = 0.4;
          legR = 0.25;
          break;
        case 'dash':
          // Low and leaning in, arms swept back.
          lean = 0.55;
          armL = armR = 0.9;
          armLz = -0.35;
          armRz = 0.35;
          legL = Math.sin(t * 30) * 0.9;
          legR = -legL;
          bodyY = -0.04;
          break;
        case 'steal':
        case 'reach':
          armR = armL = a.type === 'steal' ? -1.7 : -1.2;
          lean = 0.45;
          break;
        case 'whiff': {
          // Swiped at nothing: overreach, then wobble back.
          const w = Math.sin(p * Math.PI);
          armR = -1.7 + p * 1.2;
          armL = -0.4;
          armLz = -0.9 * w;
          lean = 0.55 * (1 - p);
          tilt = Math.sin(t * 22) * 0.18 * w;
          break;
        }
        case 'stumble': {
          // Ankles broken: down on the bum, legs in the air, then back up.
          const down = p < 0.6 ? Math.min(1, p / 0.18) : 1 - (p - 0.6) / 0.4;
          bodyY = -0.26 * down;
          lean = -0.65 * down;
          legL = legR = -1.25 * down;
          legLz = -0.2 * down;
          legRz = 0.2 * down;
          armL = -2.2 + Math.sin(t * 28) * 0.5;
          armR = -2.2 - Math.sin(t * 28) * 0.5;
          armLz = -0.6;
          armRz = 0.6;
          break;
        }
        case 'celebrate': {
          const style = a.style || 'cheer';
          if (style === 'spin') {
            extraYaw = ease(p) * Math.PI * 2;
            bodyY = Math.sin(p * Math.PI) * 0.5;
            armL = armR = -2.9;
            armLz = -0.5;
            armRz = 0.5;
          } else if (style === 'flip') {
            flip = ease(p) * Math.PI * 2;
            bodyY = Math.sin(p * Math.PI) * 0.6;
            armL = armR = -2.6;
            legL = legR = 0.6;
          } else if (style === 'dance') {
            armL = -2.6 + Math.sin(t * 12) * 0.7;
            armR = -0.4 - Math.sin(t * 12) * 0.7;
            tilt = Math.sin(t * 6) * 0.2;
            bodyY = Math.abs(Math.sin(t * 12)) * 0.12;
            legL = Math.sin(t * 12) * 0.4;
            legR = -legL;
          } else {
            armL = -2.8 + Math.sin(t * 16) * 0.3;
            armR = -2.8 - Math.sin(t * 16) * 0.3;
            armLz = -0.4;
            armRz = 0.4;
            bodyY = Math.abs(Math.sin(t * 9)) * 0.2;
          }
          break;
        }
        case 'hold':
          armL = armR = -1.0;
          armLz = 0.3;
          armRz = -0.3;
          break;
        default:
          break;
      }
    }
    if (!grounded && !a) {
      legL = 0.5;
      legR = -0.25;
    }

    // Lean into turns while running.
    const turn = dt > 0 ? angleDiff(this.prevFacing, this.facing) / dt : 0;
    this.prevFacing = this.facing;
    this.lean += (clamp(-turn * 0.05 * k, -0.3, 0.3) - this.lean) * damp(10, dt);
    tilt += this.lean;

    const s = damp(22, dt);
    const L = this.legs;
    L[0].rotation.x += (legL - L[0].rotation.x) * s;
    L[1].rotation.x += (legR - L[1].rotation.x) * s;
    L[0].rotation.z += (legLz - L[0].rotation.z) * s;
    L[1].rotation.z += (legRz - L[1].rotation.z) * s;
    const A = this.arms;
    A[0].rotation.x += (armL - A[0].rotation.x) * s;
    A[1].rotation.x += (armR - A[1].rotation.x) * s;
    A[0].rotation.z += (armLz - A[0].rotation.z) * s;
    A[1].rotation.z += (armRz - A[1].rotation.z) * s;
    this.torso.rotation.x += (lean - this.torso.rotation.x) * s;
    this.body.rotation.z += (tilt - this.body.rotation.z) * s;
    // A flip pivots around the hips, not the feet.
    this.body.rotation.x = -flip;
    const hip = 0.62; // about the middle of a chibi body
    this.body.position.set(0, bodyY + hip - hip * Math.cos(flip), hip * Math.sin(flip) + bodyZ);

    // Breathing, a wagging tail, twitching ears.
    const happy = this.expr === 'happy' || a?.type === 'celebrate';
    this.chest.scale.y = 1 + Math.sin(t * 2.4 + this.slot) * 0.025;
    this.tail.rotation.y = Math.sin(t * (happy ? 22 : 7 + k * 6)) * (happy ? 0.6 : 0.3);
    this.tail.rotation.x = -k * 0.3;
    // A chain tail sways in a wave from the base to the tip.
    const rate = happy ? 9 : 3.2 + k * 3;
    this.tailJoints.forEach((j, i) => {
      j.g.rotation.z = j.lean + Math.sin(t * rate - i * 0.8) * (happy ? 0.32 : 0.16) * (0.6 + i * 0.3);
      j.g.rotation.x = j.rest + Math.sin(t * rate * 0.6 - i * 0.9) * 0.07;
    });
    if (this.jaw) this.jaw.g.rotation.x += (this.jaw.open - this.jaw.g.rotation.x) * damp(16, dt);
    this.earT -= dt;
    if (this.earT <= 0) {
      this.earT = 2 + Math.random() * 5;
      this.earK = 1;
    }
    this.earK = Math.max(0, this.earK - dt * 4);
    const twitch = Math.sin(this.earK * Math.PI * 2) * 0.35;
    for (const e of this.ears) {
      e.g.rotation.z = e.rest + e.side * twitch;
      e.g.rotation.x = e.restX + (this.species === 'rabbit' ? -k * 0.5 : 0);
    }

    // Look at the ball (within reason).
    let yaw = 0;
    if (this.lookAt && !(a && (a.type === 'shot' || a.type === 'dunk' || a.type === 'hang'))) {
      const want = Math.atan2(this.lookAt.x - this.pos.x, this.lookAt.z - this.pos.z);
      yaw = clamp(angleDiff(this.facing, want), -0.75, 0.75);
    }
    this.headYaw += (yaw - this.headYaw) * damp(8, dt);
    this.head.rotation.y = this.headYaw;
    this.head.rotation.z = stance ? 0 : Math.sin(t * 1.3 + this.slot * 2) * 0.04;

    // Squash on take-off and landing, stretch while rising.
    if (this.launch) {
      this.squash = Math.max(this.squash, 0.55);
      this.launch = 0;
    }
    this.squash = Math.max(0, this.squash - dt * 5);
    const stretch = !grounded && !this.hop ? clamp(this.vy / 7, -0.08, 0.14) : 0;
    const sq = Math.sin(this.squash * Math.PI) * 0.28 + this.squash * 0.06;
    const sy = 1 - sq + stretch;
    const sxz = 1 + sq * 0.6 - stretch * 0.5;
    this.root.scale.set(BODY * sxz, BODY * sy, BODY * sxz);

    // Faces: expressions time out, and everyone blinks now and then.
    if (this.exprT > 0) {
      this.exprT -= dt;
      if (this.exprT <= 0) this.showFace('normal');
    } else {
      this.blinkT -= dt;
      if (this.blinkT <= 0) {
        this.showFace('blink');
        if (this.blinkT < -0.11) {
          this.showFace('normal');
          this.blinkT = 1.5 + Math.random() * 3.5;
        }
      }
    }

    if (a && a.type === 'juke') this.spin = (a.t / a.dur) * Math.PI * 2 * (a.spinDir || 1);
    else this.spin += (0 - this.spin) * damp(20, dt);

    this.root.position.set(this.pos.x, this.y, this.pos.z);
    this.root.rotation.y = this.facing + extraYaw + (a && a.type === 'juke' && a.spinMove ? this.spin : 0);
    this.ring.position.x = this.pos.x;
    this.ring.position.z = this.pos.z;
    this.ring.scale.setScalar(1 + Math.sin(t * 6) * 0.06);
    this.marker.position.set(this.pos.x, this.y + HEIGHTS.top + 0.55 + Math.abs(Math.sin(t * 4)) * 0.15, this.pos.z);
    this.marker.rotation.y = t * 2;
  }
}
