# Tiny Hoops: backlog

Changes and ideas for the game that aren't built yet, in the order they were
added (not ranked). Performance work has its own list in
[optimisation-backlog.md](optimisation-backlog.md).

Each item says what the owner asked for, what the code does today (so nobody
has to rediscover it), some ideas, the questions to settle before building,
and a way to tell it's done. Ideas are options, not decisions. When an item
is built, move its line into "Done" at the bottom with the date. The full
write-ups of done items are in git history.

## 4. Settle a few numbers the new odds made visible

**Asked for.** Nothing yet: these came up while building items 1 and 2 (31
Oct 2026), and each one needs the owner's call. No scoring numbers were
changed.

**Today.**
- **Showboat LV 1 can't happen on its own.** The smallest NEED is 75, so it
  needs 225, and the best plain hand (triple balls) is 56 × 4 = 224. LV 1 at
  2.5× instead of 3× would make it work.
- **Open 2-pointers at NEED 140 and 200 have the same odds** without
  bonuses: only triples beat 140, and every triple beats 200. So a deeper
  shot past the arc isn't harder until you hold bonuses (`needFor` in
  `src/scoring.js`).
- **Fireworks LV 2 adds nothing to a 1-pointer.** LV 1 already lifts every
  one-bomb hand past 100; LV 2 only helps 2-pointers (Pro: 43% → 53%).
- **Star Gazer is the weakest scoring bonus,** and its LV 2 adds about 3
  points of make chance.
- **One momentum stack is a big step on an open 1-pointer** (47% → 66%).
  Hands score in steps, so +10 points isn't possible there; the choice is
  about +4 or about +19. `need: [1, 0.95, 0.85, 0.75]` in `MOMENTUM`
  (`src/config.js`) gives +4 / +21 / +29 for 1 / 2 / 3 stacks, against +19
  / +27 / +30 now.

**Done when.** The owner has picked a yes or no for each, and the README and
the level-up card numbers match.

## Done

- **1. Make the slot's symbols and bonuses easy to rate** (31 Oct 2026).
  Every reel symbol carries a small value tag, with your bonuses included.
  Chips × mult and the power bar count up after each reel stops, so you can
  see what the last reel needs, in jinxes too. Level-up cards show what kind
  of bonus each is (Shooting, Reels, Defence, Speed) and, where the maths can
  say, the make chance on a typical shot before and after (worked out exactly
  from the reel and slip rules, `shotOdds` in `src/scoring.js`). The pause
  screen lists the bonuses you hold. Covers both the symbols and the bonuses.
- **2. Momentum** (31 Oct 2026). Per team, up to 3 stacks: a block or a
  pick-off gives 2, a steal, a won jinx or an ankle-breaker 1. They last 15
  seconds after the last good play and the next jump shot spends them all.
  Each stack lowers the NEED (struck out in the slot) and adds a Momentum
  ×mult line to the count-up. Pips sit by each heat bar. The CPU earns and
  spends it the same way. Ankle-breakers are now counted on the game-over
  screen.
- **3. Pick your players, with Sniper, Dribble and Defend scores** (31 Oct
  2026). A Team row on the menu, with a picker of all 7 animals (3D
  portraits and pips). One pick in 1 on 1, three different ones in 3 on 3,
  saved per mode. Every animal has 1 to 5 pips per score, 9 in all, and 3
  pips plays exactly like before. Each pip moves each lever by 4 to 6%
  (`PROFILE` in `src/config.js`). The CPU and the menu demo play random
  animals.
