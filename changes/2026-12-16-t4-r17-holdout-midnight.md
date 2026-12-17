# 2026-12-16: T4, R17's holdout keeps its 'call on now' inside today in New York; the checker writes holdouts that pass at any hour

- **What changed:** `tests/holdout/R17.spec.ts`: the confirmed video call starts 5 minutes ago unless that is still
  yesterday in America/New_York, then a minute from now, so Today shows its Join call at any hour. What it asserts is
  unchanged. `.claude/agents/checker.md` gains one rule: times made from `Date.now()` stay inside the day or window
  the screen reads, in America/New_York, at any hour.
- **Tests edited:** that holdout (merged, so a lead's change).
- **Why, and who approved:** it dropped #342 (R19) from the queue at 00:01 in New York (run 49979462811); the third
  time-of-day holdout this week (S50 was T3). OSA asked for a lead ticket and a guard. Axis (lead, T4), 2026-12-16.
