# 2026-12-16: Spec changes are logged one file per entry in changes/

- **What changed:** new entries go in `changes/<date>-<topic>.md` (`changes/README.md`), not at the top of
  `CHANGES.md`, which keeps its past entries. `RULES.md`, `.claude/agents/lead.md`, `kit/project.env`
  (`PROTECT_WRITE`, `PROTECT_MERGE`: `changes/*`), `kit/heal.py` and `kit/preflight.sh` point to it, and
  `.gitattributes` drops `CHANGES.md merge=union`.
- **Tests edited:** none.
- **Why, and who approved:** #293 and #292 both added an entry at the top of `CHANGES.md` and collided in the merge
  queue, which ignores `merge=union`, so #293 was dropped twice. Axis (lead), 2026-12-16.
