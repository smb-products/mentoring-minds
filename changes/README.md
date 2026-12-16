# Changes to the spec

Any change to `docs/WIRING.md`, `docs/CONTRACT.md`, a locked test or a check in `plan/features.json` that alters
behaviour gets **one file here**, in the same PR as the change. Entries up to 2026-12-16 are in `CHANGES.md`.

- **Name:** `changes/<date>-<topic>.md`, e.g. `changes/2026-12-16-t1-two-tabs.md`. The date is the day it was
  approved; the topic is a few lowercase words with dashes, usually starting with the feature id.
- **One file per entry, never edited after it merges.** A later change gets its own file. Separate files mean two
  PRs never touch the same lines, so the merge queue never drops one for the other's entry.
- **Order:** the names start with the date, so `ls changes/` lists them oldest first and the newest last (with
  this README among them).

```markdown
# 2026-12-16: <feature id>, <what changed, in one line>

- **What changed:** the spec, check or test, and how. Name the files.
- **Tests edited:** the locked tests or holdouts touched, if any, and what in them.
- **Why, and who approved:** the reason, and who approved it (Javaris, or the lead), with the date.
```
