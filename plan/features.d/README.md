# One file per plan entry

A new plan entry is its own file here, `plan/features.d/<id>.json`, not a new item in `plan/features.json`.
Two plan PRs that each add an entry then never touch the same file, so the merge queue doesn't drop one for the
other. The entries already in `plan/features.json` stay there. Moving one here is fine: delete it there in the
same PR.

```json
{
  "id": "S60",
  "order": 10,
  "title": "…",
  "deps": [],
  "touches": [],
  "checks": []
}
```

- **The file name is the id.** `kit/plan.py lint` fails a file whose `id` doesn't match its name, or an id that is
  already in use.
- **`order` (a number) is the claim order.** The entries in `plan/features.json` count as 0 and keep their
  order. An entry with 1 or more comes after them, and a negative number comes before them. Entries with the
  same order go by file name. Leave gaps (10, 20, 30) so a later entry can go in between.
- Every other field is the same as in `plan/features.json` (`deps`, `touches`, `checks`, `held`, `status`,
  `role`). `deps` can name entries in either place.
