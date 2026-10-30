# Tiny Hoops: backlog

Changes and ideas for the game that aren't built yet, in the order they were
added (not ranked). Performance work has its own list in
[optimisation-backlog.md](optimisation-backlog.md).

Each item says what the owner asked for, what the code does today (so nobody
has to rediscover it), some ideas, the questions to settle before building,
and a way to tell it's done. Ideas are options, not decisions. When an item
is built, move its line into "Done" at the bottom with the date.

Added 30 Oct 2026, from the owner's play-testing.

## 1. Make the slot's symbols and bonuses easy to rate

**Asked for.** The items in the slot machine don't make it clear how helpful
each one is. After 10+ games the owner still doesn't understand them. Tweak
them so it's clear.

**Today.**
- Symbols pay in three different currencies (`SYMBOLS` in `src/scoring.js`):
  ball +12 chips, bell +4 chips, star +2 mult, bomb halves mult. Flame and
  clover are wilds that pay chips and mult. A bell's real worth isn't in the
  shot at all, it's the level bar.
- The score is chips × mult, so what a symbol is worth depends on the rest of
  the hand. A pair of balls with a bomb is 34 × 1 = 34; the same pair with a
  star is 34 × 4 = 136.
- The slot counts the maths up step by step only after all three reels have
  stopped (`src/slots.js`), and the reel window has no legend. The values are
  spelled out in "How to play" in the menu, so while you're choosing when to
  stop, the symbols carry no hint of their worth.
- The 13 level-up bonuses (`src/charms.js`) get one line each on their card,
  like "Each ball gives +10 more chips", with no sense of how big that is for a
  normal shot. They also do very different jobs: scoring, the reels, defence
  and running speed.

**Ideas.**
- Say every symbol's worth in one thing the player already watches, like how
  much of the NEED it fills, instead of chips and mult separately.
- Put a small value on the symbols themselves (on the reel, or a legend under
  it) so you can read them while you're choosing when to stop.
- On the level-up cards, tag each bonus by what it does (Shooting, Reels,
  Defence, Speed) and show a typical gain, like "about +25% on a normal shot".
- If two symbols or bonuses can't be told apart in one line, merge or reshape
  them until each has one clear job.

**Decide first.** Which items does the owner mean: the six reel symbols, the
13 level-up bonuses, or both? The ideas above cover both. Symbols come first
because they show up on every shot.

**Done when.** Someone who hasn't read the rules can say which of two symbols
(or which of two offered bonuses) is better, in their first game.

## 2. Momentum: good plays make your next shot more likely to go in

**Asked for.** Take the shot-odds idea further. If you did something good
recently, your chance of success, your points and your multiplier go up.
Examples: a recent block, a pass interception or a successful dribble adds to
the multiplier and helps make the next shot.

**Today.**
- A shot goes in when chips × mult reaches the NEED. The NEED comes from
  distance and how contested the shot is (`needFor` in `src/scoring.js`).
- Everything else that changes a shot reaches the maths through
  `shotContext()` in `src/game.js`: whether you're behind, how many baskets
  you've made, your bonuses. A new input like "momentum" would go in the same
  place, and `scoreShot` already turns bonus effects into lines of the
  count-up.
- The game already notices the plays you named. Blocks, steals, pass
  interceptions (shown as PICKED OFF!, counted as steals) and jinxes are in
  the team stats. A juke that drops a defender (ANKLES!) is announced but not
  counted anywhere.
- Heat and fire (`team.heat` in `game.js`) already reward a streak, but only
  from baskets. Momentum would be for defence and ball handling, so it has to
  sit next to heat without being a copy of it.
- The CPU uses `shotContext()` too (`aiMakeChance`), so it would pick up the
  same boost unless that's switched off for it.

**Ideas.**
- Each good play adds a momentum stack that fades after a few seconds or is
  spent on your next shot. A block would be worth more than a juke.
- A stack can feed any of: a ×mult line in the count-up, a lower NEED, kinder
  reels (fewer bombs, an extra star or wild, the way fire adds flames through
  `stripCounts`), or +1 point on a big shot. Probably two of these, not all.
- Show it before the shot, so you feel it when you shoot. A small pip near the
  heat bar would do, along with a named line in the count-up.
- Keep every number in `src/config.js` with the other tuning.

**Decide first.**
- How long does it last: seconds, possessions, or until your next shot?
- In 3 on 3, is it per player or per team?
- Is there a cap on stacks?
- Does it share the heat bar or get its own display?
- What else counts: a rebound, a pass that leads to a basket, a fast-break
  score? Does the CPU get it too?

**Done when.** After a block, steal, pick-off or ankle-breaker, your next shot
shows the boost in its count-up, and the boost is gone if you wait too long.

## 3. Pick your player, and give players sniper, dribble and defend scores

**Asked for.** A player selection in the menu, across the available
characters. Each player gets scores for a few parameters. So far: **sniper**,
**dribble** and **defend**, and that may be enough. Each character has a score
in all three, so each one feels slightly different. In 3 on 3 you pick all
three of your characters.

**Today.**
- There are 7 animals (cat, bear, rabbit, frog, duck, pig, dog, in
  `src/animals.js`). Which one a player gets is random for every game: the
  species is `seed % 7`, from a random seed in `Game.start()` (`src/game.js`)
  and `build()` in `src/player.js`.
- The animal is only how a player looks. Nothing in the rules, the reels or
  the AI reads the species, so every player moves, steals and shoots the same.
  Skill comes from the difficulty (CPU only) and from bonuses, and bonuses
  belong to the team.
- The menu has Mode, Difficulty and Game to, saved in `localStorage`
  (`loadSettings` in `src/main.js`). A picked roster would be saved there too.
  The menu works by touch, keyboard and gamepad, and a new picker has to as
  well.
- `players/` already shows every animal in every fur, so it's the place to
  show a character's scores.
- The menu's demo game plays behind the menu with random animals.

**Ideas.**
- The scores could reuse numbers that already exist:
  - **Sniper:** how far a reel can slip to land a match and how fast your
    reels spin (`DIFFICULTY.slip`, `reelSpeed`), a lower NEED on long shots,
    or more mult on 2-pointers.
  - **Dribble:** juke cooldown and how often a juke drops a defender, how
    often a shielded ball still gets stolen (`DEFENSE.stealBad`), and a
    little running speed.
  - **Defend:** steal range and success (`DEFENSE.stealRange`, `stealGood`),
    block range, and jinx range and slowdown (the same flags Sticky Paws and
    Jinx Fox already change).
- Give every character the same total, so none is simply the best, and keep
  the differences small, about ±10 to 15%. The aim is that each one feels a
  bit different, not a tier list.
- Bonuses are read per team (`teamSum` in `game.js`). The scores belong to one
  player, so the lookups need to take a player.
- The picker is a card per animal with three small bars. In 3 on 3, three
  slots to fill.

**Decide first.**
- What scale: 1 to 5 pips, or numbers?
- In 3 on 3, can you pick the same animal twice?
- Who does the CPU play: random animals, or a roster of its own?
- Does the menu demo show the animals you picked?
- Which animal gets which profile? Pick them by how each animal looks and
  feels, and review them on `players/`.

**Done when.** Your pick is still there next time you open the game, and two
animals with different profiles can be told apart by how they play, not only
by how they look.

## Done

Nothing yet.
