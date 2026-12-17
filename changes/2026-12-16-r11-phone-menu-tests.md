# 2026-12-16: R11, the locked tests and holdouts read the phone menu instead of the bottom bar

- **What changed:** R11 (Javaris, option A) removes the phone's bottom bar; a menu button slides the sidebar in.
  The tests that read the bar now read the menu, from Soap's amend lines on #301.
- **Tests edited:**
  - `tests/r1-design.test.ts`: the phone nav has no `Main navigation` bar; PhoneNav renders the Rail in a dialog
    named 'Menu'; the 18px icon check stays for Rail.jsx.
  - `tests/e2e/p1-app-shell.spec.ts` (phone test): no `Main navigation` nav; 'Open menu' opens 'Menu', whose one
    selected link is white with blue text; the no-navy and no-sideways checks stay.
  - `tests/e2e/r4-spacing.spec.ts` and holdout `R4.spec.ts`: the reply box and Send end on the screen (its bottom),
    not above the nav.
  - `tests/e2e/s10-paused-while-signed-in.spec.ts` and holdouts `S9`, `S10`: `nav()` opens the menu first on a
    phone. s10's paused test asserts one refresh in all (three moves and one refresh) instead of a second load of
    Learning: on a phone the menu's counts load when it opens, so the one refresh can come on Home, just before the
    move (seen in 2 of 4 and 3 of 5 phone runs; 25 of 25 after).
  - Holdouts `A1`, `R7`, `R9`, `R1`: the phone's way in is the 'Open menu' button, where they looked for the bar or a
    bar link (R7 and R9 also at 767px).
- **Why, and who approved:** Javaris approved option A on 2026-12-16 (via OSA); R11 check 3 says Axis updates the
  locked tests. On R11's build: design tests 28 of 28, the browser specs above and r11's own 34 of 34 with s10 25
  of 25 repeated, the seven holdouts 23 of 23. Axis (lead), 2026-12-16.
