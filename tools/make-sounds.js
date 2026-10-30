// Makes every sound in the game with ElevenLabs and saves it to sounds/:
// the announcer (text to speech), the effects, crowd and player voices
// (sound effects) and the music. sounds/index.json lists what exists, for
// the game and for the review page at sounds/index.html. Anything missing,
// the game synthesises instead.
//
//   npm run sounds                         make whatever is missing
//   npm run sounds -- vo-bucket sfx-cheer  remake just these
//   npm run sounds -- --all                remake everything
//
// The SDK reads ELEVENLABS_API_KEY, which `npm run sounds` loads from .env.local.

import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';
import { createWriteStream, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const OUT = new URL('../sounds/', import.meta.url);

// Charlie: young, hyped, Australian. Any voice ID from your ElevenLabs
// voice library works here.
const VOICE_ID = 'IKne3meq5aSn9XLyUdCD';
const VOICE_MODEL = 'eleven_v4';
const MUSIC_MODEL = 'music_v2_5';

// Requests at once. Starter plans allow a few; raise it on bigger plans.
const PARALLEL = 3;

// Every clip. `call` is the popup or banner an announcer line goes with;
// `sound` is the name src/audio.js plays it by. `speech`, `sfx` or `music`
// is what ElevenLabs gets, and `use` says where you hear it, for the review
// page. `variants` makes several takes, which the game picks between at
// random so repeated sounds don't feel canned.
const CLIPS = [
  // Eleven v4 takes delivery cues in square brackets.
  { group: 'Announcer', id: 'vo-tip-off', call: 'TIP OFF', speech: "[excited] Welcome to Tiny Hoops! Let's play some ball!", use: 'You press Play' },
  { group: 'Announcer', id: 'vo-bucket', call: 'BUCKET!', speech: '[excited] Bucket!', use: 'A basket off the rim' },
  { group: 'Announcer', id: 'vo-swish', call: 'SWISH!', speech: '[excited] Nothing but net!', use: 'A clean 1-pointer' },
  { group: 'Announcer', id: 'vo-splash', call: 'SPLASH!', speech: '[excited] Splash! From downtown!', use: 'A clean 2-pointer' },
  { group: 'Announcer', id: 'vo-overkill', call: 'OVERKILL!', speech: '[shouting] Overkill!', use: 'Beating the NEED three times over' },
  { group: 'Announcer', id: 'vo-slam', call: 'SLAM!', speech: '[shouting] Slam dunk!', use: 'A dunk' },
  { group: 'Announcer', id: 'vo-moonshot', call: 'MOONSHOT!', speech: '[excited] Moonshot! To the moon!', use: 'Three stars' },
  { group: 'Announcer', id: 'vo-jackpot', call: 'JACKPOT!', speech: '[shouting] Jackpot!', use: 'Three bells' },
  { group: 'Announcer', id: 'vo-fireworks', call: 'FIREWORKS!', speech: '[excited] Fireworks!', use: 'A Fireworks bonus shot' },
  { group: 'Announcer', id: 'vo-kaboom', call: 'KABOOM!', speech: '[shouting] Kaboom!', use: 'Two bombs blow the ball up' },
  { group: 'Announcer', id: 'vo-blocked', call: 'BLOCKED!', speech: '[shouting] Blocked!', use: 'A blocked shot' },
  { group: 'Announcer', id: 'vo-rejected', call: 'REJECTED!', speech: '[shouting] Rejected!', use: 'A blocked dunk' },
  { group: 'Announcer', id: 'vo-stolen', call: 'STOLEN!', speech: '[excited] Stolen!', use: 'A steal' },
  { group: 'Announcer', id: 'vo-picked-off', call: 'PICKED OFF!', speech: '[excited] Picked off!', use: 'An intercepted pass' },
  { group: 'Announcer', id: 'vo-ankles', call: 'ANKLES!', speech: '[laughs] Oh, the ankles!', use: 'A juke drops a defender' },
  { group: 'Announcer', id: 'vo-fire-you', call: "YOU'RE ON FIRE", speech: "[shouting] You're on fire!", use: 'You catch fire' },
  { group: 'Announcer', id: 'vo-fire-cpu', call: 'CPU ON FIRE', speech: "[nervous] Uh oh... they're on fire.", use: 'The CPU catches fire' },
  { group: 'Announcer', id: 'vo-level-up', call: 'LEVEL UP!', speech: '[excited] Level up!', use: 'Your level bar fills' },
  { group: 'Announcer', id: 'vo-moon-gravity', call: 'MOON GRAVITY', speech: '[excited] Moon gravity! Things are getting floaty.', use: 'Court event' },
  { group: 'Announcer', id: 'vo-mega-hoop', call: 'MEGA HOOP', speech: '[excited] Mega hoop!', use: 'Court event' },
  { group: 'Announcer', id: 'vo-bouncy-court', call: 'BOUNCY COURT', speech: '[laughs] Bouncy court!', use: 'Court event' },
  { group: 'Announcer', id: 'vo-zoomies', call: 'ZOOMIES', speech: "[excited] Zoomies! Everybody's fast now!", use: 'Court event' },
  { group: 'Announcer', id: 'vo-shot-clock', call: 'SHOT CLOCK', speech: '[sighs] Shot clock violation.', use: 'The shot clock runs out' },
  { group: 'Announcer', id: 'vo-you-win', call: 'YOU WIN', speech: "[excited] And that's the game! You win!", use: 'You win' },
  { group: 'Announcer', id: 'vo-cpu-wins', call: 'CPU WINS', speech: "[sighs] And that's the game. The CPU takes it.", use: 'The CPU wins' },

  { group: 'Crowd', id: 'sfx-cheer', sound: 'cheer', seconds: 2.5, sfx: 'Small, happy cartoon crowd in wooden bleachers cheering and clapping after a nice basket, outdoor court', use: 'Your baskets, steals, blocks and jinxes' },
  { group: 'Crowd', id: 'sfx-cheer-big', sound: 'cheer-big', seconds: 3.5, sfx: 'Small crowd in wooden bleachers erupting into a big excited roar with whistles and clapping after a slam dunk, outdoor court', use: 'Your dunks and 2-pointers' },
  { group: 'Crowd', id: 'sfx-ooh', sound: 'ooh', seconds: 1.5, sfx: 'Small crowd going "ooooh!" in surprise at a flashy move, outdoor court', use: 'Blocks and ankle-breakers' },
  { group: 'Crowd', id: 'sfx-groan', sound: 'groan', seconds: 1.5, sfx: 'Small crowd groaning "awww" in disappointment, outdoor court', use: 'The CPU scores or steals' },
  { group: 'Crowd', id: 'sfx-ambience', sound: 'ambience', seconds: 20, loop: true, sfx: 'Calm outdoor ambience on a small grassy island: gentle breeze, distant songbirds, a small waterfall trickling, a faint relaxed crowd murmuring in the bleachers', use: 'Loops under everything' },

  { group: 'Ball and court', id: 'sfx-dribble', sound: 'dribble', variants: 3, seconds: 0.5, sfx: 'A basketball bouncing once on a hardwood gym floor, a loud, punchy close-up thump', use: 'Dribbling and loose-ball bounces' },
  { group: 'Ball and court', id: 'sfx-rim', sound: 'rim', variants: 2, seconds: 0.8, sfx: 'Basketball hitting the metal rim of a hoop, a short ringing clang', use: 'The ball hits the rim' },
  { group: 'Ball and court', id: 'sfx-board', sound: 'board', seconds: 0.6, sfx: 'Basketball banging hard off a wooden backboard, a loud thud with a rattle', use: 'The ball hits the backboard' },
  { group: 'Ball and court', id: 'sfx-swish', sound: 'swish', variants: 2, seconds: 0.6, sfx: 'Basketball dropping cleanly through a nylon net, a crisp swish', use: 'Every basket' },
  { group: 'Ball and court', id: 'sfx-dunk', sound: 'dunk', seconds: 1.2, sfx: 'Basketball slammed through a hoop, rim rattling hard and the backboard shaking', use: 'A dunk' },
  { group: 'Ball and court', id: 'sfx-release', sound: 'release', seconds: 0.5, sfx: 'Quick soft whoosh of a basketball leaving the hands on a jump shot', use: 'A shot leaves the hands' },
  { group: 'Ball and court', id: 'sfx-pass', sound: 'pass', seconds: 0.5, sfx: 'Basketball whooshing through the air on a fast chest pass', use: 'A pass (3 on 3)' },
  { group: 'Ball and court', id: 'sfx-catch', sound: 'catch', seconds: 0.5, sfx: 'Basketball caught in two hands with a soft slap', use: 'A pass or rebound is caught' },
  { group: 'Ball and court', id: 'sfx-steal', sound: 'steal', seconds: 0.5, sfx: 'Quick hand swipe and slap as a basketball is poked away, cartoon', use: 'A steal' },
  { group: 'Ball and court', id: 'sfx-whiff', sound: 'whiff', seconds: 0.5, sfx: 'Fast hand swipe through empty air, a short whoosh', use: 'A missed steal' },
  { group: 'Ball and court', id: 'sfx-block', sound: 'block', seconds: 0.6, sfx: 'A hand slapping a basketball away in mid-air, a loud, sharp, punchy smack', use: 'A block' },
  { group: 'Ball and court', id: 'sfx-squeak', sound: 'squeak', variants: 3, seconds: 0.5, sfx: 'One loud, sharp basketball sneaker squeak on a gym floor, close up', use: 'A juke' },
  { group: 'Ball and court', id: 'sfx-whistle', sound: 'whistle', seconds: 0.8, sfx: "Referee's whistle, one short sharp blast", use: 'Tip-off' },
  { group: 'Ball and court', id: 'sfx-buzzer', sound: 'buzzer', seconds: 1, sfx: 'Basketball arena buzzer, one short loud honk', use: 'Shot clock and end of the game' },
  { group: 'Ball and court', id: 'sfx-boom', sound: 'boom', seconds: 1.2, sfx: 'Cute cartoon explosion, a punchy poof with sparkles and confetti', use: 'Two bombs blow the ball up' },
  { group: 'Ball and court', id: 'sfx-slide-up', sound: 'slide-up', seconds: 1, sfx: 'Cartoon slide whistle rising up', use: 'A moonshot goes up' },
  { group: 'Ball and court', id: 'sfx-slide-down', sound: 'slide-down', seconds: 1, sfx: 'Cartoon slide whistle falling down', use: 'A moonshot comes down' },

  { group: 'Players', id: 'sfx-hop', sound: 'hop', seconds: 0.5, sfx: "Tiny cartoon character jump, a quick light springy 'boop'", use: 'Jumping to shoot or dunk' },
  { group: 'Players', id: 'sfx-boing', sound: 'boing', seconds: 0.7, sfx: 'Cartoon spring boing, bouncy and silly', use: 'Block jumps on the bouncy court' },
  { group: 'Players', id: 'sfx-babble', sound: 'babble', variants: 3, seconds: 1, sfx: 'Cute little cartoon animal villager talking quick high-pitched gibberish, like a cozy life-sim game character, no real words', use: 'Banners like YOUR BALL, and a jinx' },
  { group: 'Players', id: 'sfx-giggle', sound: 'giggle', seconds: 1, sfx: "Cute little cartoon animal giggling mischievously, 'hehehe'", use: 'A jinx lands' },
  { group: 'Players', id: 'sfx-yay', sound: 'yay', variants: 2, seconds: 0.7, sfx: "Cute little cartoon animal cheering 'yay!' happily", use: 'The shooter celebrates a basket' },
  { group: 'Players', id: 'sfx-oof', sound: 'oof', seconds: 0.6, sfx: "Cute little cartoon animal going 'oof!' as it stumbles", use: 'Ankles broken, ball blown up' },

  { group: 'Slots and menus', id: 'sfx-reel-tick', sound: 'reel-tick', seconds: 0.5, sfx: 'Single tiny mechanical click of a slot machine reel, very short', use: 'A reel spins past a symbol' },
  { group: 'Slots and menus', id: 'sfx-reel-stop', sound: 'reel-stop', seconds: 0.5, sfx: 'Slot machine reel stopping with a solid clunk', use: 'You stop a reel' },
  { group: 'Slots and menus', id: 'sfx-count', sound: 'count', seconds: 0.5, sfx: 'Single short bright chiptune blip, one clean note, 8-bit video game', use: 'Chips and mult counting up (pitched up each step)' },
  { group: 'Slots and menus', id: 'sfx-mult-hit', sound: 'mult-hit', seconds: 0.7, sfx: 'Heavy punchy video game score multiplier hit, a deep thump with a sparkle', use: 'A × mult lands in the count' },
  { group: 'Slots and menus', id: 'sfx-coin', sound: 'coin', seconds: 0.5, sfx: 'Cute retro video game coin pickup, a bright two-note bell ding', use: 'You earn a bell' },
  { group: 'Slots and menus', id: 'sfx-slot-win', sound: 'slot-win', seconds: 1.2, sfx: 'Short happy slot machine win jingle with bright bells', use: 'Your reels beat the NEED' },
  { group: 'Slots and menus', id: 'sfx-slot-lose', sound: 'slot-lose', seconds: 1.2, sfx: "Short sad descending 'wah wah wah' cartoon fail sound", use: 'Your reels fall short' },
  { group: 'Slots and menus', id: 'sfx-level-up', sound: 'level-up', seconds: 1.5, sfx: 'Bright magical level-up jingle, a quick rising sparkly arpeggio, video game', use: 'Level up, and picking a bonus' },
  { group: 'Slots and menus', id: 'sfx-sting', sound: 'sting', seconds: 1, sfx: 'Short bright fanfare sting announcing something exciting, cute video game', use: 'Court events and catching fire' },
  { group: 'Slots and menus', id: 'sfx-fire-on', sound: 'fire-on', seconds: 1, sfx: 'Whoosh of flames bursting alight, fiery power-up, video game', use: 'Catching fire, overkill shots' },
  { group: 'Slots and menus', id: 'sfx-clear', sound: 'clear', seconds: 0.5, sfx: 'Soft positive video game UI ping', use: 'You take the ball back past the arc' },
  { group: 'Slots and menus', id: 'sfx-deny', sound: 'deny', seconds: 0.5, sfx: 'Short soft negative video game UI buzz, error', use: 'Shooting before clearing the ball' },
  { group: 'Slots and menus', id: 'sfx-click', sound: 'click', seconds: 0.5, sfx: 'Soft bubbly UI button click pop', use: 'Menu buttons' },

  {
    group: 'Music',
    id: 'music-loop',
    sound: 'music',
    seconds: 90,
    music: 'Cozy, bouncy instrumental for a cute casual basketball video game on a sunny floating island. Ukulele, marimba, light pizzicato strings, soft hand claps, gentle kick and shaker, around 100 BPM, playful and warm. A steady groove from the first second to the last, with no intro, no outro and no big ending, so it loops smoothly.',
    use: 'Background music (loops)',
  },
];

const args = process.argv.slice(2);
const picked = new Set(args.filter((a) => !a.startsWith('--')));
const known = new Set(CLIPS.map((c) => c.id));
for (const id of picked) {
  if (!known.has(id)) {
    console.error(`No sound called ${id}. Pick from: ${[...known].join(', ')}`);
    process.exit(1);
  }
}

const filesOf = (c) => (c.variants > 1 ? Array.from({ length: c.variants }, (_, i) => `${c.id}-${i + 1}.mp3`) : [`${c.id}.mp3`]);
const exists = (file) => existsSync(new URL(file, OUT));
const wanted = (c) => (picked.size ? picked.has(c.id) : args.includes('--all') || !filesOf(c).every(exists));

const client = new ElevenLabsClient();

function request(c) {
  if (c.speech) {
    return client.textToSpeech.convert(VOICE_ID, {
      text: c.speech,
      modelId: VOICE_MODEL,
      // Low stability gives a livelier, more expressive read.
      voiceSettings: { stability: 0.3, similarityBoost: 0.8 },
    });
  }
  if (c.music) {
    return client.music.compose({ prompt: c.music, musicLengthMs: c.seconds * 1000, modelId: MUSIC_MODEL, forceInstrumental: true });
  }
  return client.textToSoundEffects.convert({ text: c.sfx, durationSeconds: c.seconds, loop: c.loop, promptInfluence: 0.5 });
}

// Writes to a .part file first, so a failed download never looks finished.
async function make(c, file) {
  const part = new URL(`${file}.part`, OUT);
  await pipeline(Readable.fromWeb(await request(c)), createWriteStream(part));
  renameSync(part, new URL(file, OUT));
  console.log(`  sounds/${file}`);
}

function writeIndex() {
  const clips = CLIPS.filter((c) => filesOf(c).every(exists)).map((c) => ({
    id: c.id,
    group: c.group,
    kind: c.call ? 'call' : 'sound',
    key: c.call ?? c.sound,
    use: c.use,
    prompt: c.speech ?? c.sfx ?? c.music,
    files: filesOf(c),
  }));
  writeFileSync(new URL('index.json', OUT), `${JSON.stringify({ clips }, null, 2)}\n`);
  return clips.length;
}

mkdirSync(OUT, { recursive: true });
const jobs = CLIPS.filter(wanted).flatMap((c) => filesOf(c).map((file) => [c, file]));
console.log(`Making ${jobs.length} file${jobs.length === 1 ? '' : 's'}...`);
const failed = [];
async function worker() {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const [c, file] = job;
    try {
      await make(c, file);
    } catch (err) {
      failed.push(c.id);
      console.error(`  ${file} failed: ${err.message ?? err}`);
    }
  }
}
await Promise.all(Array.from({ length: PARALLEL }, worker));
const n = writeIndex();
console.log(`${n} of ${CLIPS.length} sounds ready in sounds/.`);
if (failed.length) {
  console.error(`To retry the failures: npm run sounds -- ${[...new Set(failed)].join(' ')}`);
  process.exit(1);
}
