# 2026-12-16: R14, the page tabs are Masthead.jsx's, not ui/Tabs.jsx

- **What changed:** `plan/features.json`, R14 check 1 and touches: the 44px-by-touch tabs are the ones
  `src/ui/components/shell/Masthead.jsx` draws for PageHeader (Learning's To do / Redo / Done), not
  `src/ui/components/ui/Tabs.jsx`, which nothing imports. R14's touches swap the one for the other.
- **Tests edited:** none.
- **Why, and who approved:** Soap found it while building R14; no live ticket touches Masthead.jsx. Axis (lead),
  2026-12-16.
