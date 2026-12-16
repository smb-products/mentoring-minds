# 2026-12-16: T2, r6-fields "Keep it on my list of locations" waits for the drawer and the colour

- **What changed:** `tests/e2e/r6-fields.spec.ts`, the Add session "Keep it" test. Its check that the native
  checkbox sits over the drawn box now waits until they coincide (the drawer slides in, and the two boxes were
  measured one after the other), and its check that a click changes the box's colour waits for the change (the box
  fades with transition-colors). Both assert the same thing as before.
- **Tests edited:** `tests/e2e/r6-fields.spec.ts` (merged, so a lead's change), those two reads only.
- **Why, and who approved:** it failed once in S57's run; reproduced 2 of 69 runs at the alignment check, then
  60 of 60 and the whole file 27 of 27 passed with both waits (`plan/reports/T2.md`). Axis (lead, T2), 2026-12-16.
