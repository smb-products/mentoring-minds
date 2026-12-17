# 2026-12-16: S59, Vienne's check view opens each page at 1x after a pinch

- **What changed:** new `plan/features.d/S59.json` (order -10, so lanes take it before every other ready entry).
  After a pinch, Next kept the old zoom when the next page hadn't loaded yet (S54's CheckView, one canvas for every
  page). The fix is in CheckView.jsx only, since AnnotationCanvas.jsx is S58's until that merges.
- **Tests edited:** none.
- **Why, and who approved:** found by Fantem in S55; OSA asked for it as urgent (Vienne grades on her iPad).
  Axis (lead), 2026-12-16.
