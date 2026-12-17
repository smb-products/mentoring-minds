# 2026-12-16: DESIGN.md describes the rail and menu on a phone in landscape (R20)

- **What changed:** `docs/DESIGN.md` gains a "Phone in landscape" line after the compact rail. On a short, wide screen,
  the links sit two across in 44px rows. The compact rail drops the names (they stay for screen readers), and the menu
  keeps them. A screen too short for that scrolls by whole rows with a fade. The compact rail's own entry (labels under
  each link) still holds on tablets.
- **Tests edited:** none.
- **Why, and who approved:** R20's amend line (#339): the doc said every link has its label under it, and a phone in
  landscape now differs. R20 came from OSA's R16 screenshots, and OSA passed #339's. Axis (lead), 2026-12-16. Javaris
  approved DESIGN.md, so this line is for him to see when he next reads it.
