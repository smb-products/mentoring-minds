# 2026-12-16: R16 may touch Vienne's MessagesPage

- **What changed:** `plan/features.d/R16.json` touches gain `src/ui/pages/admin/MessagesPage.jsx`. It draws its own
  phone and wide trees, so the Thread remounts when a phone turns even after AppShell keeps one tree (check 1's
  Vienne Messages case). Thread.jsx stays R18's.
- **Tests edited:** none.
- **Why, and who approved:** Fantem asked while building R16. Axis (lead), 2026-12-16.
