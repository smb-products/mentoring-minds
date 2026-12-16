# Changes to the spec

Any change to `docs/WIRING.md`, `docs/CONTRACT.md`, a locked test or a check in `plan/features.json` that alters
behaviour: date, feature id, what changed, why, who approved.

**New entries go in `changes/`, one file each** (`changes/README.md`; since 2026-12-16, Axis). Two queued PRs that
both added an entry at the top of this file collided in the merge queue, which ignores `merge=union`. The entries
below stay here as the record up to that day. Never edit them.

## 2026-12-16: Releasing, production migrations run from the Migrate production workflow
- **Docs and CI:** `docs/DEPLOY.md` → Releasing. A merge with a migration now starts **Actions → Migrate
  production** (`.github/workflows/migrate-production.yml`), which waits for Javaris's approval in the
  `production-migrate` environment, then runs `prisma migrate status`, `prisma migrate deploy`, `status` again,
  and redeploys production through a Vercel deploy hook. The database URL and the hook are that environment's
  secrets, entered by Javaris. The manual steps stay as the fallback.
- **Why, and who approved:** so Javaris never types or pastes the production database URL again (it reached a
  chat). D5 holds: no production migration runs without his approval. Javaris (option A, 2026-12-16, via OSA).

## 2026-12-16: R13, Messages fills the screen (urgent); R14, picker and tabs 44px by touch; S57 grows
- **What changes:** new R13, next for a lane: Messages (Vienne's and a parent's) fills the screen's height at every
  text size, with the thread scrolling inside and the composer always in view, growing to about 4 lines. Today at
  Large text the composer starts below the fold on a tablet and a laptop, and a two-line reply clips at 768. New R14:
  PhotoPicker's Remove and arrow buttons and the shared Tabs are 44px on touch (R12 is already being built, so it
  isn't widened). S57 also says 'Handed in on <date>.' and makes the hand-in page's back link 44px on touch; S55 now
  waits for S57, since both edit that page.
  S53 check 5 now says a lead adds the docs/CONTRACT.md lines, since builders can't edit it (Kade's amend; done on #291).
  R11 check 2 (Soap's questions): the phone top row keeps the bell and account as today, beside the new menu button,
  and Messages' height is R13's, so R11 doesn't edit the Messages pages.
- **Tests edited:** none.
- **Why, and who approved:** OSA's review of S47 and R10 (2026-12-16); the Messages fix is urgent because Vienne
  works on a tablet. Axis (lead).

## 2026-12-16: R10's list column on tablets only; R11 keeps the page when a phone turns; S57, two small fixes
- **What changes:** R10 check 1 narrows the Messages list column to 15rem on tablets only (768–1023px); a desktop
  keeps 18rem and 21rem, as its other checks say (Soap's amend). R11 adds a check: the page stays in one tree at
  every width, so turning a phone sideways no longer remounts it and drops chosen photos or typed text (Fantem,
  from S47's report; S46 has it too). New S57: Home names a photo assignment 'On paper' as Learning does, and the
  Needs hand-in hint gets the usual gap above the note at 390 (OSA, from S52's screenshots).
- **Tests edited:** none.
- **Why, and who approved:** Axis (lead), from the builders' reports and OSA's review; no change of scope.
## 2026-12-16: T1, k2-accounts "two tabs" waits out a navigation the app already started
- **Tests edited:** tests/e2e/k2-accounts.spec.ts, the last step of "two tabs": the focus event it sends after
  bringToFront() now accepts that the page is already navigating to Today (the acting bar reacts to
  visibilitychange first) and rethrows any other error. It still waits for /admin/today. Nothing else changed.
- **Why, and who approved:** it failed 4 of 30 runs on a production build, always at that step and always after
  the check that no message reached the other family had passed (plan/reports/T1.md). After the change, 60 of 60
  passed beside three lanes' suites. Axis (lead, T1); w5-assignments:44 passed 60 of 60 and is unchanged.

## 2026-12-16: Mrs. Elliott marks up handed-in work as she grades (S53–S56, new feature), and phones get the sidebar (R11)
- **What changes:** checking a hand-in becomes one full-screen view where she marks up each page (pen, highlighter,
  text, stamps, eraser, undo and redo; smooth ink with Apple Pencil pressure and palm rejection) and gives stars, a
  score and a note in the same view. Her marks are a separate layer saved as she goes (a new table, PhotoMarkup;
  `assignments.saveMarkup`), and the family sees her marked pages in Result with a 'Show her marks' toggle once she
  has checked it or sent it back. One shared annotation canvas serves her markup and S49 (the child writes on a
  worksheet), so S49 now follows S54 and S55, and pdf.js moves to S54. S56 is one browser spec for the whole flow.
  Order: S53 (server, Zero) → S54 (her view) → S55 (the family's view) → S49 → S56. Phones (R11, after R10): the
  bottom bar goes, and a menu button slides the full sidebar in. docs/DESIGN.md gains both.
  Also: S54 fixes OSA's two S48 leftovers on the same page ('Photos to check' at 0, and 'To check' showing for a
  moment after Send back), and R12 makes the default Button 44px on touch screens.
- **Tests edited:** none yet. R11 changes the locked tests that read the bottom bar; Axis updates them on R11's branch
  and logs it here.
- **Why, and who approved:** Javaris, 2026-12-16 (via OSA): high priority, tablet-first, marking up is part of
  grading, and option A for phones. Zero shaped the data side.

## 2026-12-16: R9's amend (the compact rail is about 83px), and T1, a lead ticket for two flakes
- **What changes:** R9 check 1 and docs/DESIGN.md → Compact rail say about 83px (5.5rem on the 15px root), not 88px.
  The width is unchanged; only the number is corrected. New T1 (Axis): k2-accounts 'two tabs' and w5-assignments:44
  each failed once in R9's full run and passed on rerun, so they're run 30 times each and their traces read.
- **Tests edited:** none yet. T1 may make a locked test wait properly, and it would log that here.
- **Why, and who approved:** R9's builder's amend on #280 (the root font is 15px), and RULES.md → Tests (a flake that
  passes on rerun gets a lead ticket). Axis (lead), 2026-12-16.
## 2026-12-16: S52, New assignment's From switch on a phone, and the hand-in note hint
- **What changes:** new S52, after S46. Below @md/page the three From choices stack, so none is cut on a 390 phone, and
  the note's placeholder says to hand in a photo when 'Needs hand-in' is ticked, not 'tap Mark done'.
- **Tests edited:** none.
- **Why, and who approved:** OSA's screenshots of #276 (S46 round 2) found both. OSA queued S46 and asked for a
  follow-up instead of a round 3, so S47 and Javaris's demo aren't held up. Axis (lead), 2026-12-16.

## 2026-12-14: OSA's cases from R6's screenshots: Settings' dates fit a phone (R8), Messages on a tablet (R10); R6's checkbox amend
- **What changes:** R8 round 2 also keeps Settings' FAST testing dates whole on a 390 phone at every text size (the
  window's name goes above its two dates). New R10, after R9: on a tablet, Messages' list column is narrower below
  @4xl/page, so the open thread is at least 22rem wide. R6 check 4: Add session's checkbox keeps its native input
  transparent over the custom box, not sr-only.
- **Tests edited:** none merged.
- **Why, and who approved:** OSA's R6 review: dates cropped to '08/13/2' at Large text, and an open thread about 170px
  wide at 820. R6's amend: an sr-only input can't be hit, and the locked places.spec unchecks it by role. Axis (lead),
  2026-12-14.

## 2026-12-14: R8's amend, and its round 2 (Settings' time selects never cut a time)
- **What changes:** R8 check 2: Schedule's day strip goes seven across from @md/page, not @3xl/page, and the tests
  check measures it at 820×1180, not 1280. R8 check 4 (reopened): on a 390 phone the hours row has no max-width cap,
  so at Normal and Large text no time select cuts its time, and at Extra large the remove button wraps instead.
- **Tests edited:** none merged.
- **Why, and who approved:** the strip only shows below 1024px, where the page column never reaches @3xl/page (from
  the R8 builder's amend on #267). Round 1 cut '3:00 PM' to '3:00 PI' at Vienne's Large text (OSA's screenshot).
  Axis (lead), 2026-12-14.

## 2026-12-13: R7's and R4's amends: 44px is h-[44px], the layout measures on-screen width, R4's 664 case
- **What changes:** R7 check 2 (and R6 check 1 for Chip and Segmented) say `pointer-coarse:h-[44px]` (IconButton
  `size-[44px]`), not `h-11`. R7 check 4 says useLayoutMode measures the border box times the CSS zoom. P-ui's report
  (T3, T7) is corrected to match.
- **R4 (amend on #252):** check 6's 390×664 case is covered by Rigg's holdout (plan/holdouts/R4.spec.ts), not by
  the merged, locked r4-spacing spec, which stays at 390×844.
- **Tests edited:** none merged.
- **Why, and who approved:** the root font is 15px, so `h-11` is 41.25px, under the 44px target. T7's 768px phone
  layout came from the Large text size's zoom (1.125), not a scrollbar. Both are from the R7 builder's amend lines
  (#256); Axis (lead), 2026-12-13.

## 2026-12-13: Look-alike email addresses and place names are told apart (S44 and S41 reopens)
- **What changes:** checks added to S44 and S41. Google's child check (S44), the taken-email check when Mrs. Elliott
  changes a parent's email (S41) and the same-name check for a meeting place compare exactly, in any case. An
  underscore or a percent sign is just a character, and two accounts that differ only in case, one a child's, are
  refused for Google.
- **Why, and who approved:** Rigg's holdouts (2026-12-13) found the underscore cases. Prisma's case-insensitive
  match is ILIKE on Postgres, where `_` and `%` are wildcards. Zero (lead), a bug fix within the approved S44 and S41.
## 2026-12-13: A compact sidebar on tablets (R9, DESIGN.md)
- **What changes:** from 768 to 1023px wide (an iPad in portrait, or a narrow window) the 232px sidebar becomes a
  compact rail of about 88px: each link's coloured icon tile with its label under it, counts on the tile, Alerts and
  Account as icons. From 1024px nothing changes. docs/DESIGN.md → Kids look gains the "Compact rail" line, and R9
  builds it after R7.
- **Tests edited:** none. Every sidebar test runs at 1024px or wider, and R7's check that 768px shows the sidebar
  still holds (the rail is the same "Main navigation" panel).
- **Why, and who approved:** Javaris, 2026-12-13 (via OSA), from P-ui's tablet finding: at 768–834px the full
  sidebar leaves the page about 500–560px, less than a large phone.

## 2026-12-13: A Zoom Start link is saved and sent as its Join link (S50)
- **What changes:** a Zoom Start link (…/s/<id>, or the web client's …/wc/<id>/start) pasted into Settings or a
  session's own link is saved as its Join link (…/j/<id>), and Zoom's zak parameter is dropped. Links saved before this
  reach families, /call/<id> and the session email only as their Join link (lib/validate.ts, joinLink and meetingFor).
  Every other link is still saved as she pastes it (#238).
- **Why, and who approved:** Javaris, 2026-12-13 (via OSA), from Zero's review of #239: a Start link carries her own
  Zoom sign-in, so a family who opened it would start the meeting as her.

## 2026-12-09: K3, sign-up is closed
- **What changes:** Mrs. Elliott makes every account (K2), so /sign-in only signs in. This replaces J2's open sign-up. Google
  signs in someone who has an account, and makes one only from her invite link (src/lib/google-gate.ts). Invite links and
  parents already waiting for approval work as before. On the landing page, Get started goes to the form that messages
  her, and the three steps say so. docs/DESIGN.md → Open sign-up.
- **Locked tests edited:** auth, a1-auth-screens, auth-hydration, j2, j3, l1, l3, l4, s37 and invite-links (browser); s14,
  s36 and p-sec (integration); the A1, J2, J3, L3, S14, S29, S36 and W2 holdouts. Where a test only needed a new parent,
  it now makes the account in the database; the sign-up limits' tests are gone with the limits.
- **Why, and who approved:** Javaris, 2026-12-09, for the client: "we don't want parents signing up".
## 2026-12-13: Upload design for S46 and S47; R4 fits a real iPhone's height
- **What changes:** S46's PhotoPicker and S47's hand-in get their design in their checks: two large camera and library
  buttons (library only on a desktop, which also takes dropped files), page-shaped tiles in order with Remove and
  "Move earlier/later", a running "Uploading 2 of 3…" count, a failed tile with "Try again", and a calm "Handed in"
  state with no motion. R4 (reopened) adds a check that Vienne's phone thread fits 390×664 at every text size, and
  its spec also checks 390×664.
- **Tests edited:** none merged. R4's holdout (plan/holdouts/R4.spec.ts, #246) is the new case.
- **Why, and who approved:** Javaris, 2026-12-13 (via OSA): the upload screens "should look and feel great on a phone
  and tablet". R4: Rigg's holdout found the reply box behind the nav at XLARGE on a 390×664 screen.

## 2026-12-12: Homework from a photo, and worksheet hand-in (S45–S49, new feature)
- **What changes:** a third kind of assignment, PHOTO. On New assignment, "From a photo": Vienne takes or chooses
  photos of the pages, adds a title, a note, a due date and the students, and assigns it from one screen. The pages
  are private to the assigned families. The child works on paper, and the parent (or the child's own sign-in) hands
  in photos of the finished work. The hand-in lands in her "To grade" list, and she gives 1–3 stars, an optional
  score and a note, or sends it back. New server functions: `assignments.createPhotoAssignment`, `submitPhotoWork`,
  `gradePhotoWork`; `Assignment.pages` and `AssignmentKind.PHOTO` (one additive migration, Zero's to shape).
- **Worksheet hand-in (2026-12-13):** a library worksheet assigned as Practice can be marked "Needs hand-in"
  (`Assignment.needsHandIn`, in the same migration). The family opens and prints it, then hands in photos or a PDF
  of the finished pages through the same `submitPhotoWork`, and Vienne checks it in the same drawer. Off by default:
  a plain practice keeps its Done button. Hand-ins take PDFs as well as photos. S49 (phase 2) adds "Write on it":
  the worksheet opens in the app (pdf.js, a new dependency) with pen, eraser, 3 colours and text, a draft kept on
  the device, and each page handed in as a photo.
- **Tests edited:** none. Book and practice assignments behave as before.
- **Why, and who approved:** Javaris, 2026-12-12 (via OSA): "an upload feature where she can take a picture of a
  paper with assignments or content and have students assigned to do the work." The worksheet hand-in and
  "Write on it": Javaris, 2026-12-13 (via OSA).
## 2026-12-12: Paste a link on a new practice assignment
- **What changes:** New assignment → "A link or resource" has a **Link (optional)** box. A pasted https link is saved
  as a published link in her library, shared with exactly the chosen students, and opens from their homework. The
  library list is now labelled "Or from your library" (one or the other). The note's placeholder fits a link.
- **Why, and who approved:** Javaris, 2026-12-12, from Mrs. Elliott: "I'm trying to add a link here, but cannot."

## 2026-12-12: A Zoom chat link is refused; a call always opens her meeting
- **What changes:** Settings, a session's own link and booking refuse a Zoom chat, profile or sign-in link ("That's a
  Zoom chat or account link, not a meeting…"). Every other link is saved as she pastes it. A session that already has
  one opens her Settings meeting link instead, everywhere: the family's Join, the child's Join, /call/<id> and the
  email's Join on Zoom button (lib/validate.ts, meetingFor).
- **Why, and who approved:** Javaris, 2026-12-12: the chat invite link asked families for a contact request and put
  them in Zoom chat; "that guard and instantly redirect user to her zoom video".

## 2026-12-12: A child's own sign-in gets the bell
- **What changes:** a child with their own sign-in gets their own copy of the family's session and homework alerts
  (confirmed, moved, declined, reminder, "video call is ready", new homework, checked, returned). Tapping one opens
  their page: /student/home (where Join is) or /student/learning. Their screens show the bell.
  `notifications.listForUser`, `markRead` and `markAllRead` take a child's sign-in (each reads only its own feed).
- **Tests edited:** tests/e2e/k2-accounts.spec.ts (locked): the child's screens had "no bell"; now they show it.
- **Why, and who approved:** Javaris, 2026-12-12, after Mrs. Elliott's video-call test: "make sure notifications are
  received in app and redirected to the proper place".

## 2026-12-12: Join any time, and the Zoom link in the email
- **What changes:** Settings → "Join button appears" has **Any time after booking** (joinOpensMin = ANY_TIME_MIN,
  src/lib/call-window.ts). With it, a family has the link and a live Join button from booking until the end; the 5–30
  minute choices still work as before. A video session's email button is the meeting link itself ("Join on Zoom"),
  with the app's /call/<id> link underneath. Her link is saved as she pastes it (#237's Zoom check is taken out).
- **A new link in Settings** moves every upcoming video call that used the old one (or none) to it, and the family
  gets an email with the new Join button. A link she set on one session stays.
- **Tests edited:** accounts.test.ts (the email's button), scheduling.test.ts and video-call-started.test.ts (Any time).
  No locked test changes: the join-window holdouts still hold for the 15-minute setting they use.
- **Why, and who approved:** Javaris, 2026-12-12, from Mrs. Elliott's test: "no link in the email for the student to
  join the Zoom … allow users to join even if they're before the scheduled time. No greyed-out button."

## 2026-12-12: Video calls end to end (Zoom), for a child's own sign-in too
- **What changes:** a child's sign-in (K2) now has its own video calls: a Join card on their Home (accounts.myVideoCalls)
  and scheduling.joinCall. Mrs. Elliott can add an optional email to a child's sign-in (accounts.setStudentEmail), and a
  family's session news is emailed to it as well as to the parent. A video session's email button is /call/<sessionId>:
  signed out, it signs in and comes back (src/proxy.ts → returnTo), then opens the meeting by a redirect. When Mrs.
  Elliott opens the call first, the parent gets SESSION_CALL_STARTED. Join call opens the call in the same tab when the
  phone blocks the new window (iPhone). The privacy page says a child's email is optional and added only on request.
- **Tests edited:** accounts.test.ts (the child's MAY list: myVideoCalls and joinCall) and p-sec (the new read). No
  locked spec changes.
- **Why, and who approved:** Javaris, 2026-12-12: a student invited to a video call got no email and no alert, and
  Zoom didn't open. He chose: invites to the child and the parent; the email's button goes through the app to Zoom.

## 2026-12-09: K2, sign-ins Mrs. Elliott makes
- **What changes:** she adds a family and the app makes each person's username and password (src/server/accounts.ts). A
  child can have their own sign-in (role STUDENT): homework, their book and their stars, nothing else. She can open any
  family's account and do what they can (src/lib/acting.ts), which relaxes S40: a parent's page opens for her while she's in
  their account. An email is optional on an account. Sign-in takes an email or a username.
- **Locked tests edited:** a1-auth-screens and tests/holdout/A1.spec.ts (the label is Email or username), p-sec (the new
  exports, and the one migration that says DROP NOT NULL), live-adapter and s24-sign-out (the new module's stub),
  p1-app-shell (Add family is the Families page's main button). Type-only:
  invite-links, s19, s23, s23b and s36, where a demo parent's email could now be empty.
- **Why, and who approved:** Javaris, 2026-12-09, for the client: parents don't sign up, and she can override anything.

## 2026-12-09: R4 and R5 checks as built, S42 grades
- **R4:** check 1 says @3xl/app for the answers drawer's area tag (the drawer sits outside the page container). Check 3
  keeps FamilyPage's gap-2 and the Families child rows' py-1.5, which r3-design pins. Check 5's sizes are in rem (the
  root font is 15px), with the Figures gap 0.75rem on a phone and 1rem at 1280.
- **R5:** check 5 excepts the p2a-design classes that check 2 changed. Check 6's sizes are in rem.
- **S42:** check 2's grades go to 7, as grade 7 is live (#226).
- **Why, and who approved:** the amend lines on #223 and #224; Axis. Nothing a person sees changes.

## 2026-12-09: Locations picked inside Add session
- **What changes:** Add session shows every location as a button, right under In person, with Other location last. A place
  typed there can be kept on the list, so nobody has to go to Settings. The app offers In-home, and the places in
  MEETING_PLACES (Vercel only), before any are saved. An address is optional when Mrs. Elliott books a home visit.
- **Emails:** the invisible filler after the preview line is gone; spam filters read it as hiding something.
- **Locked test edited:** tests/e2e/places.spec.ts (it picked the place from a dropdown).
- **Why, and who approved:** Javaris, 2026-12-09, for the client: the location list was too complicated to reach.

## 2026-12-09: K1, the kids look
- **What changes:** colour, depth and motion across the app, the landing page and sign-in: an animated opening, a blue
  sidebar with the logo, chunky buttons and cards, floating numbers and the Brainy mascot. docs/DESIGN.md → Kids look
  has the spec, and it replaces the flat rules (no gradients, press doesn't move, white sidebar, no logo in the app).
- **Locked tests edited:** tests/r1-design.test.ts (the two sidebar tests), tests/p2b-design.test.ts (avatar tints),
  tests/e2e/p1-app-shell.spec.ts (blue sidebar, white selection, gold counts), l3-landing-polish and l4-landing-c (the
  header logo is 56px, was 32px), tests/holdout/R1.spec.ts (the logo is in the app; it was banned there) and
  tests/e2e/p2b-screens.spec.ts (avatars are one of five soft tints). Two waits that depended on timing now wait for what
  they mean: j2-open-signup (the Waiting heading, since the drawer says the same words) and tests/holdout/R2.spec.ts (a
  parent with no children gets the Add your child step).
  playwright.config.ts asks for less motion, so the opening doesn't play in front of other tests.
- **Why:** Mrs. Elliott finds the app too bland for children and wants a wow on first open, more motion and a bigger
  logo in the app.
- **Approved:** Javaris, 2026-12-09, who asked OSA to build it directly. Test edits need a lead's review in the PR.

## 2026-12-09: The landing page loses its sample progress card
- **What changes:** the dark "Progress · Ella, grade 3" card, labelled "Sample screen with demo data", comes off the landing
  page. The list of what the app does takes its place beside the heading.
- **Locked tests edited:** l4-landing-c and tests/holdout/L4.spec.ts (the card is gone, where they read its words) and
  s38-landing-copy and tests/holdout/S38.spec.ts (the card's "From Mrs. Elliott" label went with it).
- **Why, and who approved:** Javaris, 2026-12-09 ("take the Ella card off the landing page").

## 2026-12-09: Session news by email
- **New:** session news is emailed as well as shown in the app (src/lib/notify.ts, sessionEmail in src/lib/email.ts): a
  parent when a session is booked, confirmed, moved, cancelled or turned down, and the reminder; Mrs. Elliott when a parent
  asks for one or cancels one. Only where Resend is set up. No locked test changes.
- **Why, and who approved:** Javaris, 2026-12-09, for the client: a family waited for a session email that the app never sent.

## 2026-12-09: Mrs. Elliott's places to meet
- **New:** she adds and removes her own meeting places in Settings (scheduling.addLocation, removeLocation; docs/CONTRACT.md),
  and can book a session at another location she types in. Real places stay out of the repo. No locked test changes.
- **Fixed:** a family that chose Our home was never shown any open times; two libraries both read "Library".
- **Why, and who approved:** Javaris, 2026-12-09, for the client: the Location list was empty on the live site.

## 2026-12-09: Grade 7
- **What changes:** a child can be in grade 7 (it stopped at 6): adding a child, inviting a family, the sign-up and
  contact forms, and the grades on a resource or a skill. Grade 7 takes FAST. It has no book and no area levels yet.
- **Locked tests edited:** the words K-6 become K-7 in l1-landing, l2-request-invite, l3-landing-polish, j3-landing-signup
  and l4-landing-c; grades 3-6 becomes 3-7 in p2b-screens; the grade list in j2-open-signup ends at 7; the too-high grade becomes 8 in l2-request-invite.test.ts and
  s36-open-signup.test.ts, and areas.test.ts reads K-7.
- **Why, and who approved:** Javaris, 2026-12-09, for the client: she has two 7th graders to invite.

## 2026-12-06: R5, p2a-design follows Home's new Latest progress spacing
- **Locked test edited:** tests/p2a-design.test.ts, "page grids start from one shrinkable column": Home's Latest
  progress grid must read `gap-y-4 px-4 py-5` (was `gap-y-3 px-4 py-4`). The rest of the assertion (one shrinkable
  phone column, two columns from @3xl/page) is unchanged.
- **Why:** R5 check 2 (the spacing pass) changes exactly those classes, so the old pin retired them. R5 amend 1 (#223).
- **Approved:** Javaris (spacing pass, 2026-12-06, via OSA); test edit by Axis.

## 2026-12-06: S40, Vienne's account opens only her pages
- **New check:** plan/features.json S40. The proxy (redirectFor in src/proxy.ts) sends a signed-in ADMIN from /parent and
  every path under /parent/ to /admin/today. Before, only the (parent) layout did, once the page had started rendering.
- **Why:** Vienne's account is admin-only. tests/e2e/auth.spec.ts already expects her to land on /admin/today, so no
  locked test changes.
- **Approved:** Javaris, 2026-12-06 (via OSA).

## 2026-12-02: S37 holdout waits for Tom's "Add your child" step, not the app's page title
- **Locked test edited:** tests/holdout/S37.spec.ts, "a PREVIEW parent, the other parent and a parent without the book
  never read her first name": for Tom, each page waits for the network to settle and then for the "Add your child"
  heading. Grace and Keisha still wait for the page's own title inside `main`.
- **Why:** since #212, a PREVIEW parent with no children (Tom) gets the full-screen step in place of the app once his
  family loads. The old wait only passed if it ran before that, so main's push run on d756a99 failed it twice.
  The check itself is unchanged: no screen Tom can reach shows her first name.
- Approved by: Axis (lead test fix for a red main), 2026-12-02.

## 2026-12-02: S24 sign-in-again test checks a heading that's always there
- **Locked test edited:** tests/e2e/s24-sign-out.spec.ts, "signing out mid-read, then signing in again in the same tab":
  after signing back in, `main` must contain "Your day" (was /Today/).
- **Why:** since the redesign, "Today" shows on admin Today only on the Up next card when the next session is today.
  Late in the evening (main's push run at 23:49 ET, #216) the next session is tomorrow, so the test failed by the clock.
  "Your day" is the section title, shown at any hour. What the test checks (the screen loads after signing in again) is unchanged.
- Approved by: Axis (lead test fix for a red main), 2026-12-02.

## 2026-12-01: A polished invite email
- **What a parent sees:** the invite email is branded and reads as professional:
  - subject "Mrs. Elliott invited you to Mentoring Minds" (was "Your invitation to Mentoring Minds"), also on the mail-app fallback;
  - its own inbox preview line ("Your private link for Mateo and Lucia. It works once, until December 15.");
  - the logo, a "Create your account" button, the expiry in a callout, a copy-me link and a short footer.
- **Same as before:** the link, its expiry, who it's from and where replies go.
- **Locked test edited:** tests/integration/invite-links.test.ts, the Resend call's expected subject. Why: the new subject.
- **New:** tests/invite-email.test.ts covers the subject, preview line, logo, button, footer and escaping.
- Approved by: Javaris, 2026-12-01 ("Polish").

## 2026-12-01: Comic Neue headings (the client's comic look, free stand-in for Anime Ace)
- **Look:** every heading that was Fraunces is now Comic Neue Bold (SIL OFL, `@fontsource/comic-neue`):
  - page titles, big numbers, the landing and auth headlines, the wordmark and the next session's time.
  - It's light comic lettering in capitals (CSS `text-transform` only), per the client ("lighten it up, like Anime Ace, too dark"; then "1st one", the all-capitals look).
  - Inter stays for everything else. The landing display line height is 1.12.
- **Why not Anime Ace 2.0:** its license (in the font's own file, and on FontSpace and DaFont) is personal and
  non-profit comics only, with a fee for commercial use. Comic Neue ships until a Blambot webfont license is bought;
  then only `--font-serif` and the import change. #214, which carried the Anime Ace file, was closed and its branch
  deleted.
- **Tests:**
  - tests/fraunces-design.test.ts becomes tests/heading-font-design.test.ts. It checks for Comic Neue, that Fraunces is gone, and that no Anime Ace file is in the repo.
  - Locked tests/e2e/l4-landing-c.spec.ts: the hero h1 and section titles are Comic Neue. Weight 700 and tight tracking stay.
- Approved by: Javaris, 2026-12-01 ("use it").

## 2026-12-01: Fraunces headings
- **Look:** page titles, big numbers, the landing and auth headlines, the wordmark and the next session's time are
  set in Fraunces; everything else stays Inter (docs/DESIGN.md → Type). Wording and layouts don't change.
- **Locked test edited:** tests/e2e/l4-landing-c.spec.ts, "Fraunces headings on Inter body text…": the hero h1 and
  the section titles are now checked for Fraunces (was Inter), and the body for Inter. Weight 700 and the tight
  tracking checks stay. Why: the font change itself.
- **New:** tests/fraunces-design.test.ts. tests/r1-design.test.ts is unchanged: its Inter checks still hold.
- **Polish pass (look only, same wording and labels):** the serif headlines' tracking is looser (display and
  headline -0.02em, price -0.03em; Inter's tighter values packed Fraunces' letters); "per hour" after "$50" stays
  Inter; the auth screens' form title is Fraunces too; Settings → Weekly hours puts "Add hours" under each day's windows so a window's remove button stays on
  its line; the Messages panel fills the screen on desktop (it stopped short).
- **Empty states (a new account, as on production):**
  - Messages says "No messages yet" instead of a blank column.
  - Assignments → All assignments says "No assignments yet" with New assignment, instead of a bare table head.
  - Content says "No students in this grade yet" instead of "0 of 0 students have it".
  - A figure's label wraps rather than being cut off.
- Approved by: Javaris, 2026-12-01.

## 2026-12-01: Invite links replace typed codes; sign-ups without a link wait for approval (part 2)
- **What changed:**
  - Vienne's invite gives a link (`/join/<token>`, 14 days, one use, only a hash stored) to email or text.
  - A parent who signs up from it is ACTIVE with the planned children.
  - A sign-up without a link is PREVIEW ("Needs approval"). They add their children, see a waiting card, and are in once Vienne taps **Approve** (one ACCOUNT_APPROVED notice).
  - Old typed codes still work. Optional email goes through Resend (RESEND_API_KEY + EMAIL_FROM).
  - Any parent with no children gets the full-screen Add your child step, PREVIEW included.
  - The locked pages say "This opens once Mrs. Elliott approves your account."
  - Families: "Invite codes"/"Waiting for a code" become "Invites"/"Waiting for approval"; the PREVIEW badge says "Needs approval".
- **Locked tests edited, and why:**
  - tests/e2e/auth.spec.ts: a new account starts PREVIEW (was ACTIVE, J2).
  - tests/e2e/w2-families-invites.spec.ts: the invite walk now goes invite → link → sign up from the link → in (the drawer no longer shows a code).
  - tests/e2e/j2-open-signup.spec.ts:
    - A no-code sign-up waits for approval.
    - Vienne's alert reads "<name> is waiting for your approval".
    - She approves, then the session request runs.
    - Code invites are made in the database (the app no longer shows codes).
  - tests/e2e/s9-paused-messages.spec.ts: the preview parent has a child and sees the waiting card and the new locked line.
  - tests/integration/s36-open-signup.test.ts:
    - §1: email and Google sign-ups are PREVIEW.
    - The NOT_ACTIVE message is "Mrs. Elliott approves new families first. You can do this once she does."
    - §2: addMyChildren leaves PREVIEW alone, with the new alert wording and a link to the family page.
  - tests/integration/s14-signup-password.test.ts: the new account is PREVIEW.
  - tests/integration/s30-joined-alert.test.ts: ACCOUNT_APPROVED joins COVERED, with a test that it names no child.
  - tests/integration/s9-paused-messages.test.ts: the NOT_ACTIVE message.
  - tests/env-check.test.ts: Resend keys come in pairs; .env.example has commented placeholders.
  - tests/proxy.test.ts: /join/<token> opens for everyone.
  - Holdouts J2, L1, L2, P1, P2a, R1, S6, S8, S9, S10, W0, W8:
    - The demo PREVIEW parent (Tom) has no children, so he now gets the full-screen step.
    - Where a test means "a preview parent in the locked app", it first gives him a child (`waitingForApproval` in tests/e2e/support/ui.ts) and looks for the waiting card instead of the visible code form.
    - J2's old-PREVIEW-card test now checks the full-screen step, then the waiting card.
  - W2: a sign-up is PREVIEW.
  - S23: the tab is "Invites".
- **New:** tests/integration/invite-links.test.ts, tests/e2e/invite-links.spec.ts.
- Approved by: Javaris, 2026-12-01.

## 2026-12-01: Contact email and footer line (part 1)
- **What changed:**
  - Mrs. Elliott's email, mentoringminds3@gmail.com, is the one contact detail on the public pages:
    - "Prefer email?" on the landing panel.
    - Both footers, with "Learn in person and online · $50 an hour".
    - Sign-in's Forgot line (subject "Please reset my Mentoring Minds password").
    - Privacy → How to delete it.
  - docs/DESIGN.md → Contact and footer line.
- **Locked tests edited, and why:**
  - tests/e2e/l1-landing.spec.ts:
    - The no-contact check allows exactly that address as mailto links, and still no phone, tel: or other email.
    - The footer test checks the line and the link on / and /privacy.
  - tests/e2e/a1-auth-screens.spec.ts: the FORGOT text and its mailto href.
  - Holdout L1: /privacy may carry only that email.
  - Holdout L3: mailto: only to that email. The page's inline data escapes quotes, so a link also ends at a backslash.
- Approved by: Javaris, 2026-12-01.

## 2026-11-29: P2c check 4 as built; S39 (a flake's lead ticket)
- **P2c check 4:**
  - It now says what the merged @phone test checks: a family with a long name and email, and scrollWidth ≤ clientWidth on documentElement, body and the app's page scroller, plus a one-column grid.
  - Why: the page scrolls inside the app's own scroller, so documentElement alone stays 390/390 even when the cards overflow. Fantem's amend on #206.
  - No test changes. Approved: Axis.
- **S39 (new):**
  - The Request a session drawer keeps a chosen time when the open times reload and still offer it.
  - Why: main's j2-open-signup.spec.ts:95 timed out once on a disabled 'Send request' (run 46302999841, attempt 1), and the rerun passed. A late reload of the Video times cleared the time the test had just picked. w6, s10 and the W6 holdout pick the same way, and a parent who taps quickly hits it too.
  - The fix goes in the drawer, so no locked test changes. Approved: Axis (flaky-test rule).

## 2026-11-29: P2c lead edit (r3-design follows P2c)
- **tests/r3-design.test.ts:**
  - The families grid it pins now reads `grid grid-cols-1 gap-4 …`.
  - The rounded-full allowlist adds the Done column's not-finished initials (`data-pending`), which are an avatar.
  - Why: P2c check 3 (one column on a phone) and check 2 (no opacity on unfinished avatars). Density and corners are otherwise unchanged. Lead edit by Axis.

## 2026-11-29: S38 lead edits on #205 (L1, L3, L4 holdouts)
- **Holdouts**, string only:
  - L1:68, L3:12, L4:10: the hero h1 becomes "Math tutoring that closes the gap and builds real confidence".
  - L3:29: the subhead becomes "One-on-one and small-group sessions using Florida B.E.S.T. standards and F.A.S.T. test prep.".
  - L3:49: the page still names her, now as "Mrs. Elliott" (the sample card), not "Vienne Elliott".
- **Amend from #205:** S38 check 8's lead edits include the L1 and L4 holdouts as well as L3. Builders can't edit tests/holdout/, so L3's place in S38's touches is a lead's.
- **With S37 (#204):** the same holdout lines get S37's "&" h1. Whichever PR merges second takes S38's wording (above).
- **S37 merged into S38 ahead of time (Axis):** the hero h1, the subhead, 'Ways to learn with confidence' and the request line take S38's wording. 'Questions? Message Mrs. Elliott' and the rest of S37 stay. tests/e2e/s37-name.spec.ts's HERO takes S38's h1 (a string-only lead edit).
- Why: S38, a client request from Vienne. Approved by Javaris, 2026-11-29. Lead edits by Axis.
## 2026-11-29: s7-session-guard makes its own session
- **tests/integration/s7-session-guard.test.ts:** each test makes its own confirmed Grace session, 5 days out, instead of taking the seed's first one at least 48 hours away. Same assertions.
  - Why: the seed books Noah on Tuesdays. From Sunday 15:00 UTC, the nearer Tuesday is under 48 hours away, so only one qualifying session is left. The second cancel test then found none (P2025) and failed every code PR's queue run until Monday.
  - Approved by Axis (lead fix to a locked test; time-dependent, not a product change).

## 2026-11-29: P2c adds the Families phone overflow
- **P2c, new check 3:** Vienne's Families page is one column on a phone and doesn't scroll sideways at 390px with Large text. A @phone test checks it. Why: Rigg found an 8px overflow after the P2b holdouts. It's look-only, in the admin polish ticket. Approved by Axis (OSA told, no objection).

## 2026-11-29: S38 (Vienne's landing copy)
- **New ticket S38:** six copy changes on the landing page, in Vienne's exact wording:
  - Services title: "Ways to learn with confidence".
  - Hero h1: "Math tutoring that closes the gap and builds real confidence", with "and" and no full stop. This replaces S37's h1 wording.
  - Subhead: "One-on-one and small-group sessions using Florida B.E.S.T. standards and F.A.S.T. test prep.".
  - Rates card: "Acceptable methods of payment".
  - Request line: "Send a request and we’ll reply within 48 hours.".
  - Sample card: "From Mrs. Elliott".
  - Why: a client request from Vienne (her marked-up screenshots, via Javaris). Approved by Javaris, 2026-11-29 (via OSA).
- **Test edits for S38:** in locked tests outside the holdouts, only the strings it renames change. The L3 holdout is a lead edit. Lead-authorized by Axis.
- **Not folded into S37:** S37's lane had already claimed its checks, so S38 follows it. It's ready the moment S37 merges.

## 2026-11-27: L2, L3, L4 holdouts follow J3's landing words

- **tests/holdout/L2.spec.ts, L4.spec.ts:** the form is "Questions? Message Vienne" and its button is "Send message".
- **tests/holdout/L3.spec.ts:** the hero's "Get started" goes to `/sign-in?mode=new`, then the test returns to `/`
  for Sign in. That replaces the old "Request an invite" link that scrolled to the form.
- **J3 amend accepted:** check 5 also allows the panel heading swap ("Ready to get started?" → "Questions? Message
  Vienne") in the L1, L3 and L4 specs, because check 3 changes that heading.
- Why: J3 (open sign-up, approved by Javaris). Lead edits on #186, because lanes can't write holdouts. By Axis.
## 2026-11-29: S37 lead edits on #204 ("Mrs. Elliott" in the locked specs and holdouts)
- **Locked w* specs**, string only:
  - w1:48 "Entered by Mrs. Elliott".
  - w2:38 "Check it with Mrs. Elliott.".
  - w5:84 "Mrs. Elliott will check your written answer".
  - w6:32 "Anything Mrs. Elliott should know? (optional)".
- **Holdouts**, string only:
  - L1, L3, L4: the hero h1 becomes S37's "Math tutoring that closes the gap & builds real confidence.". S38 changes it again.
  - L2 (spec and test), L3, R2, S8, S9, S10, W0, W2 (spec and test), W6: each "Vienne" a page or a refusal shows becomes "Mrs. Elliott".
  - J2, J3, L2 and L4's form name (Zero) and P2a:109's "Noah with Mrs. Elliott" (Axis): the same rename, for holdouts that came with main.
- Test titles, comments and test data stay. S6's negative /Vienne/ regex stays, and now guards the rename.
- Why: S37, a client request from Vienne herself. Approved by Javaris, 2026-11-29. Lead edits by Axis.

## 2026-11-29: S37 adds "1 day" and settles the hero's buttons; new ticket P2c
- **S37, new check 5:** the FAST countdown says "1 day", not "1 days", on parent Home and Vienne's Today. Why: OSA found it while reviewing the screenshots for #190 and #191. Approved by OSA. It's a copy fix inside S37's own copy ticket.
- **S37 check 4:** J3's second hero button drops the price and reads "See rates", and the new line reads "Learn in person and online · $50 an hour", so $50 isn't said twice. Approved by Javaris, 2026-11-29 (via OSA).
- **S37 deps dropped (J2, J3, P1, P2a, P2b):** it's ready now and builds against today's main. Its spec reads each page's whole visible text, the Add your child step included, so a "Vienne" that J2 or J3 brings fails it. Approved by Javaris, 2026-11-29 (via OSA).
- **S37 widened: no first name anywhere.** Vienne's own admin screens follow too.
  - Today greets 'Mrs. Elliott' in full, not a first-name cut.
  - The sidebar name, Thread, 'Entered by' and her avatar initials ('ME') follow.
  - The admin refusals follow, and the spec walks every admin page.
  - Why: the client's own request. Approved by Javaris, 2026-11-29 (via OSA).
- **S37, auth panel:** 'Welcome back.' shows only when signing in. Create account and the Add your child step say 'Welcome.'. Why: OSA's nit. Approved by OSA.
- **New ticket P2c:** in dark, the admin Assignments list's Done column avatars stop overlapping, and unfinished ones keep 4.5:1 contrast instead of 45% opacity. Look only. It waits for S37, which now also edits admin screens. Why: OSA's nit from #191's screenshots. Approved by OSA.

## 2026-11-27: r3-design follows P2b's selected day

- **tests/r3-design.test.ts line 159:** Today's selected weekday label is `text-primary-foreground` on the accent
  (was `text-ink-muted` on navy). The assertion that it's a `text-caption` (500) label stays. Why: P2b nit 3
  (OSA's review, under Javaris's polish approval). P2b's amend is accepted. A lead edit on #191, by Axis.
## 2026-11-29: S37 (families see "Mrs. Elliott"; new landing hero copy)
- **New ticket S37:**
  - Every family-facing "Vienne" or "Vienne Elliott" becomes "Mrs. Elliott": the landing page, sign-in and sign-up, the parent app, and the server text families get. Vienne's own admin screens may stay.
  - The demo seed's admin and family-facing demo text follow.
  - The landing hero's h1 becomes "Math tutoring that closes the gap & builds real confidence.", with the highlight kept on "real confidence".
  - A line at the bottom of the hero says "Learn in person and online" and "$50 an hour".
  - Why: a client request from Vienne herself, relayed by Javaris. The wording is hers, used exactly. Approved by Javaris, 2026-11-29 (via OSA).
- **Test edits for S37:**
  - Locked tests outside the holdouts, auth.spec and the w* specs included: only a string S37 renamed may change, and the builder lists each edit in its report. Lead-authorized by Axis.
  - Holdouts stay lead edits on S37's PR.
  - Approved by Javaris, 2026-11-29.

## 2026-11-28: J2 amends and lead edits (open sign-up in the app)
- **J2 check 3:** an old PREVIEW row gets the Add your child step as a card at the top of its locked view, not
  A1's split layout. Why: the split layout over the locked shell adds a second `<h1>` and breaks the R1, A1, L1
  and S10 holdouts that read that shell. Check 4 ("keeps today's locked view, with the step on top") is unchanged.
  Amend from #194; approved by Axis.
- **J2 touches** add `tests/integration/s36-open-signup.test.ts` and `tests/e2e/change-password.spec.ts`. Why:
  S36 pinned the state before the switch (PREVIEW), and change-password signs in a parent with no children, who
  now gets the step. Amend from #194; approved by Axis.
- **Lead edits on #194 (Zero):**
  - `tests/e2e/auth.spec.ts:62` expects `'ACTIVE'`.
  - `tests/holdout/W2.spec.ts` expects `['ACTIVE', 0]`.
  - `tests/holdout/S14.spec.ts` signs out with the step's own 'Sign out' button.
  - `tests/e2e/change-password.spec.ts` gives its parent a demo child (Pablo, grade 4).
  - `tests/integration/s36-open-signup.test.ts` §1 expects ACTIVE.

  Why: new sign-ups are ACTIVE (Javaris, 2026-11-27, via OSA). J2 check 5 now lists these edits instead of the
  w2-families-invites edit, which wasn't needed (that spec passes unchanged). Approved by Zero and Axis.

## 2026-11-27: S36 lead edits (limits table, sign-up status, "Question from")

- **docs/DEPLOY.md → Limits:** S36's six limits are added (uploads at 80). The "Sign-up" and "Messages, session
  requests and uploads" bullets under "No limit in the app yet" are removed, because those limits now exist.
- **"Question from <name>":** the L2 alert's new title (S36 §5) replaces "Invite request from" in
  `tests/integration/l2-request-invite.test.ts` (lines 80, 94, 103, 105), `tests/e2e/l2-request-invite.spec.ts` (line 45)
  and holdout `tests/holdout/L2.test.ts` (line 65). Lines 359–362 build their own rows and stay.
- **tests/integration/s30-joined-alert.test.ts:** `FAMILY_JOINED` joins `COVERED`, with one test that makes a family
  through `addMyChildren` and checks the alert names no child.
- **S36 amend accepted:** checks 2 and 4 should have listed these files. The switch to ACTIVE at sign-up (and so
  `auth.spec.ts` line 62 and s14 line 70) moves to J2 (Zero's proposal). Why: S36 (open sign-up, approved by
  Javaris). Lead edits on #187. By Axis.
## 2026-11-27: the switch to ACTIVE moves from S36 to J2

- **S36** ships without the switch: the default and createAccount stay PREVIEW, and its migration only adds
  `SignupAttempt`. Everything else in it (addMyChildren, FAMILY_JOINED, the limits, uploads at 80, "Question from")
  is safe on its own, so Javaris can migrate it right away.
- **J2** takes the switch (the default-ACTIVE migration, createAccount ACTIVE, s14 line 70) and becomes **held for
  Zero**. It's the PR that removes the code-only path, so the switch and the Add your child step land together.
  `w2-families-invites.spec.ts`, `auth.spec.ts` line 62 and the W2 holdout change with it, as lead edits on J2's PR
  (builders can't edit w* specs or holdouts).
- Why: with S36 alone, a new ACTIVE parent had no code form and no way to add a child (Zero's review of #187).
  Same behaviour Javaris approved, with a safer order. By Zero and Axis.

## 2026-11-27: P2a and P2b no longer wait on P1's reopen

- **P2a, P2b:** deps `P1` removed. P1's tokens and components are on main (#178), and its reopen touches only the
  shell and globals.css, so the two passes don't need to wait for it. No check changes. By Axis.

## 2026-11-27: P1 reopened for the dark-mode tab; kit refuses unknown ids

- **P1, new check (reopen 1):** in dark mode the selected page-header tab must reach AA (≥ 4.5:1) through a token
  with a dark value, with light mode unchanged. Its touches drop `src/ui/components/ui/` (P2b owns `Display.jsx`).
  Why: Rigg's P1 holdout (#183) measured 3.47:1. It's docs/DESIGN.md's own rule (AA holds in dark), so no new
  approval is needed.
- **Kit:** `kit/plan.py set` and `reopen` refuse an id that isn't in `plan/features.json`. `reopen --help` had made
  a feature called "--help", which has since been removed from the lane state. By Axis.

## 2026-11-27: S36 uploads are 80 a day for parents, not 40

- **S36, check 6:** `MAX_UPLOADS_PER_DAY` is 80 for parents (two full tests of photos, with room for a retake), not
  the 40 in the open sign-up entry below. Vienne stays uncounted. s17's assertion becomes ≥ 80. Why: one long test
  needs up to 40 photos. Approved by Javaris (via OSA).
- **Correction to the open sign-up entry below:** its "Uploads" bullet landed in the middle of the "What" bullet.
  The sentence after it ("The landing page's steps, its Get started links and the "Questions? Message Vienne"
  form follow. Approved by Javaris (via OSA).") belongs to "What", not to "Uploads". Both were approved by Javaris.

## 2026-11-27: open sign-up, no invite code needed (S36, J2, J3)

- **What:** new parents are ACTIVE at sign-up (email or Google) and add their own children (first name and grade
  K–6). The invite code is optional: entered, it links them to the family Vienne made. Vienne is told "New
  family joined: <parent>, <n> children", with no child names. Booking stays a request Vienne confirms or
  declines, and she can still pause a family. New limits: `SIGNUPS_PER_IP_PER_HOUR` (5), `SIGNUPS_PER_HOUR` (30),
  `MAX_CHILDREN_AT_SIGNUP` (6), `OPEN_REQUESTS_PER_FAMILY` (5) and `MESSAGES_PER_DAY` (50), because any stranger can
  now act as a family (Zero's spec, `plan/specs/S36.md`).
- **Uploads:** a parent can upload at most 40 files a day (`MAX_UPLOADS_PER_DAY` was 200). Vienne isn't counted.
  Javaris took OSA's recommendation (2026-11-27).
  The landing page's steps, its Get started links and the "Questions? Message Vienne" form follow.
  Approved by Javaris (via OSA).
- **Tickets:** S36 (server, migration and limits, held for Zero, from his spec), J2 (sign-up and the Add your
  child step), J3 (landing and the privacy line). S36 and J3 run in parallel, and J2 follows S36 and A1.
- **PREVIEW stays for old rows only.** The UserStatus default becomes ACTIVE, and the migration changes no
  existing row. The server's PREVIEW checks, and the locked view old PREVIEW rows see, stay as they are. A new
  parent never sees an invite-code gate, so the gates go for everyone who signs up from now on, without rewriting
  the many locked tests that use the seeded preview parents. An old PREVIEW parent gets the Add your child step,
  which makes them ACTIVE.
- **Locked tests that change (only as the tickets' checks list):** a new sign-up expects ACTIVE (`auth.spec.ts`
  line 62, `s14-signup-password.test.ts` line 70, holdout `W2.spec.ts`). The landing specs and holdouts swap in the new words
  (steps, Get started, the form's name and button). A1's spec swaps the Request an invite link for "Questions?
  Message Vienne". A lead makes the holdout edits on the ticket's PR.
## 2026-11-27: P2b gets OSA's five P1 review nits

- **P2b, new check 2:** stat sublines wrap to 2 lines (no ellipsis), Families' stat cards get their own icons,
  Today's selected day uses the accent rather than navy, the Up next card's left border goes, and avatars become
  soft blue tints. Its test check covers each one. `src/ui/components/ui/Display.jsx` (Figures, Avatar) joins
  P2b's touches, so P2a stays clear of it. Why: OSA's screenshot review of P1 (#178) against the approved
  mockup, under Javaris's polish approval.
- **P2a, new check 2:** parent Home must not scroll sideways at 390px (the SkillMeter rows, found in P1's report).

## 2026-11-27: L4 spec allows A1's auth panel to use the landing tokens

- **tests/e2e/l4-landing-c.spec.ts (a lead edit on #176):** the "landing tokens used only by the landing page"
  check now also allows `src/components/auth/AuthScreen.tsx`, and its no-hex-colors check covers that file too.
  Why: A1's check 1 (and docs/DESIGN.md → Auth screens) puts the landing tokens on the auth panel, and the plan
  missed this locked test. By Axis; A1 is approved by Javaris.
## 2026-11-27: D5, auto-promote with a migration guard

- **D5 changed:** a merge to main goes live by itself once its production build is ready ("Auto-assign Custom
  Production Domains" back on). Before, each merge built a Staged deployment that waited for a Promote. Why:
  Javaris wants merges live without a manual promote. Approved: Javaris (via OSA).
- **The guard:** a production build now **fails** when `prisma migrate status` shows a migration production
  lacks, or can't reach the database (`scripts/vercel-build.mjs`). That build never goes live, and the site
  stays on the last good deployment. Javaris still runs every production migration, then redeploys. Production
  builds still never migrate. Approved: Javaris (via OSA).
## 2026-11-27: P2 split into P2a (parent) and P2b (admin)

- **P2** is superseded by **P2a** (the parent screens and their drawers, plus the shared SessionParts, Thread and
  FastResults) and **P2b** (Vienne's screens and her drawers). Same checks and no shared touches, so two builders
  run them at once as soon as P1 merges. Why: speed. Asked by OSA, under Javaris's polish approval.

## 2026-11-27: A1, P1, P2, the polish pass (sign-in, the app shell, each screen)

- **New tickets:** A1 (auth screens per `docs/design/sign-in.html`), P1 (the app shell per
  `docs/design/app-today.html`) and P2 (a per-screen pass after P1). Why: Javaris approved the polish mockups, and
  the app should match the landing page's brighter style. Approved by Javaris (via OSA).
- **docs/DESIGN.md:** new App polish and Auth screens sections. They replace the navy band, the navy rail and
  phone nav, the 6px/8px corners (now 10px/16px) and the accent (now `#1F5EFF`). They also allow 700, but only
  through the `text-page` and `text-figure` tokens (page titles are now 24px on a phone and 28px on a desktop). The
  auth screens get the landing page's exceptions (700 titles, the graph-paper panel and the highlight).
- **Locked tests P1 may change, and only as its check 5 lists:** in `tests/r1-design.test.ts`, the token sizes,
  weights, radii and sidebar contrast pairs, plus its two shell tests (band, rail). In
  `tests/e2e/r2-parent-look.spec.ts`, the band locator becomes the page header, with the caps and overlap checks
  kept. The holdouts `R1.spec.ts` (title sizes) and `R3.spec.ts` (the same locator) get the matching edits from a
  lead on P1's PR, because lanes can't write holdouts.
- **Unchanged on purpose:** every label, role and name the tests read. On sign-in, the mockup's "Create your
  account" stays the existing "Create an account" button.

## 2026-11-27: L5, service photos on the landing page

- **L5 (new):** the four service cards on `/` show a photo across the top instead of the line icon. The photos are
  in `public/landing/services/`. They're illustrative scenes cropped from Vienne's Tutoring Services flyer, not
  her students or families, so the "demo data only" rule holds. Why: Vienne wants people, not symbols. Approved
  by Javaris (via OSA).
- **Locked tests L5 may change, and only these lines:** the L4 spec's service-tile svg check, and the L1 and L3
  specs' "only image is the logo" checks, which now allow the logo plus exactly those 4 photos.
- **docs/DESIGN.md:** "No photos anywhere" becomes "the only photos are the four service photos". The Landing C
  icon line now points to the new Service photos (L5) section.

## 2026-11-27: L2 check 6 as built; #158 never merged

- **L2, check 6:** reworded to what #162 built and the holdout needs. Every answered request uses one slot: a
  stored request, or, for an unstored repeat, an attempt linked to the request it repeats, which cascades with
  it. Both are counted under the same lock. Production refuses the same requests either way. Why: Soap's amend
  on #162, accepted by Zero.
- **Correction:** the "L4 lead edits" entry above says "#158's `test.slow()` is harmless". #158 was closed without
  merging, because the L2 holdout's failure was the `openAlerts` helper (fixed on #160), not time, so no
  `test.slow()` is on main.

## 2026-11-27: L4's header under 480px (lead amend)

- **L4 (#160), lead amend on f/L4:** under 480px the landing header shows only the logo, the name and **Sign in**.
  Services, Rates and Get started are hidden, because the hero already has the call to action. The name has
  `min-width: 0` with an ellipsis, and the header stays on one row. Nothing else changes.
  `tests/holdout/L3.spec.ts`'s 320px test now clicks the hero's "Request an invite" and expects the form of that
  name, since Landing C has no "Get started" in the page body (lead edit).
- Why: holdout `tests/holdout/L3.spec.ts` (320px: Sign in must clear the name) failed on #160, because the
  header's nav overlapped the name. L4 had used its two attempts. Approved: Javaris (2026-11-27, via OSA),
  option A, a lead amend.

## 2026-11-27: L4 lead edits on #160; the L2 holdout's real cause

- **L4, check 3 (Fantem's amend):** the sample card's child is "Ella, grade 3", a name that's in no family's data,
  not even the demo seed's. It replaces the mockup's Mateo, so the five holdouts that ban seed names on `/` (L1,
  L3, R3, W8 ×2) hold as written. An earlier pick, Emma, turned out to be a planned student in the demo seed;
  Zero caught it.
- **Lead edits to holdouts:** `tests/holdout/L1.spec.ts` and `tests/holdout/L3.spec.ts` read Landing C's hero and
  subhead instead of L3's.
- **The L2 holdout's failure was not a timeout:**
  - Since R1, the Alerts rail button's accessible name starts with its unread count ("1 Alerts"), and
    `openAlerts` in `tests/e2e/support/ui.ts` matched only `^Alerts`, so the test failed whenever the parent had
    an unread alert.
  - The helper now allows the count in front. #158's `test.slow()` is harmless, but it wasn't the fix.
- Why: L4's report and OSA's mockup approval, with Javaris waiting to launch. Approved: Axis (lead), OSA (L4's look),
  Zero (review).

## 2026-11-27: L2 reopened, the limits count every request

- **L2 (check 6, new):** the per-IP and overall limits count every request that passes validation, repeats of
  an earlier email included. They're recorded in a new `InviteAttempt` table (hashed IP and time only, deleted
  after a day). Stored requests and their alerts don't change. The pause alert says "20 … in the last hour",
  since it trips at the limit.
- **docs/DEPLOY.md → Limits:** the two rows say how requests are counted.
- Why: Rigg's L2 holdout (`plan/holdouts/L2.test.ts`) shows checks 4 and 5 can't both hold while repeats go
  uncounted. Details are in the test. Approved: Zero (lead; L2 is held for Zero).
## 2026-11-27: Landing C (L4 rewritten)

- **L4 becomes "Landing C":** the page Javaris picked from OSA's mockups, "Bright and clear".
  - The mockup is committed as `docs/design/landing-c.html`, and L4 matches it section by section.
  - On top of it: Inter, weight 700 for titles, line icons on the trust and service tiles, and the 32px logo mark
    in the header. On phones, 2 trust tiles per row, 1 service per row and full-width buttons.
  - The progress card is labelled as demo data, and L2's real form sits in the dark panel, restyled.
  - L4 may update the L1 and L3 specs where C replaces what they check. L2's spec must still pass.
  - It ends blocked, so OSA can compare it to the mockup before it queues.
- **docs/DESIGN.md:** a Landing C section, replacing L3's. Only the landing page may use 700, 24–32px corners,
  the graph-paper and highlight patterns, and its own pastel tokens. The app keeps its rules.
- **L2:** its touches drop `src/components/landing/`, because its redo is server-only, so L4 can run now.
- Why: Javaris picked direction C (2026-11-27, via OSA). Approved: Javaris.
## 2026-11-27: S35 reopened, not found only when final; a refused id is not found

- **S35 (needs_checks, new check 3):**
  - The "couldn't find" message waits until every read the page depends on has come back, so a slow connection
    never shows it for a real assignment.
  - An id the server refuses as INVALID (garbled or too long) gets the same message and link as NOT_FOUND, with
    no console error.
  - S35 may change src/ui/api/live-hooks.js only to stop logging INVALID and NOT_FOUND reads.
  - Why: Rigg's S35 holdout (`plan/holdouts/S35.spec.ts`). Approved: Axis (lead).

## 2026-11-27: /privacy accuracy updates; L3 amend; L4 landing copy; R1 check 4 says text-field

- **/privacy (accuracy, not new policy):**
  - The invite-request item also names the child's grade, and the hashed internet address used only to stop
    spam. Both are deleted after 90 days (L2 stores both).
  - "Who else handles it" adds the phone's notification service (Apple or Google), which delivers alerts when
    notifications are on, since push is being turned on.
  - Why: Zero's review of #148. These are accuracy updates under Javaris's approval of the wording
    (2026-11-27, via OSA).
- **L3 amend (#151, Soap):** check 4 also lets L3 drop `|Elliott` from the L1 spec's no-bio regex, because the
  approved subhead names Vienne Elliott. Her full name is already public in the README and DEPLOY. The email,
  phone and photo checks stay. Approved: Axis (lead).
- **L4 (new, not held, after L3), "Landing copy":**
  - The payment methods are capitalized, with no leading "the" ("Step Up For Students scholarship").
  - On desktop, the Rates panel sits beside "In person or online"; on phones they stack.
  - L4 may update the payment strings in the L1 and L3 specs.
  - Why: OSA's taste note on L3 (#151). It doesn't block launch.
- **R1 check 4:** the scale's token list says `text-field`, not `text-input`, to match check 2's rename. This
  is Fantem's amend on #147, accepted by Zero.

## 2026-11-27: /privacy wording approved

- **L1's /privacy page:** Javaris approved the wording with two edits.
  - The account item names the phone number (User.phone). Google shares only name and email.
  - The invite-request item lists name, email, phone and message.
  - A new section after "Who sees it", titled "Who else handles it", says it's never sold or shared, and only
    Vercel, Neon and Google (with Google sign-in) handle it.

  It's a lead edit of the approved copy, outside any ticket. The L1 spec's headings and phrases still hold.
  Approved: Javaris (2026-11-27, via OSA).

## 2026-11-27: S35, unknown ids say so; band height with tabs; docs tidy

- **S35 (new, not held):** a detail page opened with an unknown id, or a parent opening another family's
  assignment, shows "We couldn’t find that …" with a link back, instead of loading forever. Why: Rigg's
  holdout batch (#144) found `/parent/learning/<unknown id>` stuck on the skeleton. Nothing leaked. Approved:
  Axis (lead).
- **L2 amends (#145, Fantem; accepted by Zero):**
  - Check 6: REQUEST_KEEP_DAYS is mirrored in src/lib/jobs.ts, because the daily job can't import from a
    'use server' file, and a test keeps the two equal. DEPLOY → Limits says so.
  - Touches add src/server/notifications.ts (the feed omits inviteRequestId), s21's ALLOWED list and the s33
    migration test.
- **docs/DESIGN.md:** a band with tabs may be about 150px. The ~120px figure is for bands without tabs. Why:
  R3's band measured 149px with tabs, and Rigg's holdout caps only bands without tabs (#144).
- **Docs only:**
  - WIRING drops the commented `'ai'` line and the answer-key photo bullet, which S33 removed (Rigg's nit,
    via Zero).
  - PRODUCTION_SETUP Part 7 step 3 now expects the landing page at `PROD_URL`, since L1.

## 2026-11-27: R1 reopened, fields are 15px on phones

- **R1 (needs_checks, then ready after R2 and L1 merge):** new check 2.
  - At 390px every field computes 16px, and at 1280px 14px.
  - The type token becomes `text-field`, renamed everywhere, because `text-input` collided with
    `--color-input`. Tailwind set only a gray color and no size, so iOS zoomed on focus.
  - The design source test now fails on any type token that shares a name with a color token.
- **docs/DESIGN.md:** the field token is renamed and the rule is written down. Other tickets' checks say
  `text-field`.
- Why: Rigg's R1 holdout (#140, `plan/holdouts/R1.spec.ts`). The old source test only read class names.
  Approved: Axis (lead), Zero reviews.

## 2026-11-27: L3 landing polish; holdouts S6 and S29 let / be the landing page

- **L3 (new, not held, after L2):** a landing polish pass.
  - The hero becomes 'K–6' with an en dash, at a new text-display size (30/40px), with a subhead naming Vienne,
    on a light-gray band.
  - A 44px logo, and a Sign in link at top right.
  - Rates become one bordered panel with $50 large.
  - Numbered how-it-works steps, 'In person or online' on a gray band, and no <hr>.
  - L3 may change only the hero string in tests/e2e/l1-landing.spec.ts.
  - Why: OSA's taste review of L1 (#136), under Javaris's landing approval. Approved: OSA.
- **Lead edit to holdouts (on #136, commit 6c3d58c):**
  - `tests/holdout/S6.spec.ts` (its signed-out route list and its after-sign-out list) and
    `tests/holdout/S29.spec.ts` no longer include `/`.
  - Why: L1 makes `/` the public landing page, as already done for `auth.spec.ts`. Builders can't edit
    holdouts. Approved: Axis (lead).

## 2026-11-27: R2, R3 and L1 take OSA's taste review of R1

- **docs/DESIGN.md:**
  - No 700 weight: 600 for headings, 500 for labels.
  - The band holds only back, title, subtitle and actions, about 120px. Stat rows and child chips sit below it,
    and on phone Home the band ends above the chips.
  - Date tiles are light gray with navy text, and child chips are 6px.
- **R2:**
  - The same, on the parent screens.
  - It now also owns the shared components (ui/, shell/, SessionParts, Thread, FastResults) for these fixes,
    since R1 is done.
  - Its spec measures the band.
- **R3:** the weights, and the stat rows moved out of the band on Vienne's screens.
- **L1:** the sign-in card has 8px corners.
- Why: OSA's review of R1 (#133) from production screenshots; R1 merges as is. Approved: OSA (taste review,
  under Javaris's restyle approval of 2026-11-27).

## 2026-11-27: the restyle and the landing page (R1–R3, L1, L2)

- **docs/DESIGN.md (new)** is the spec for how the app looks:
  - Inter instead of Fredoka and Nunito, and a smaller named type scale (body 14px on desktop, 15px on phone;
    page titles about 24px).
  - 6–8px corners, no pills, flat solid buttons with no gradients or glows.
  - One blue accent on navy, white and grays, with neutral level badges.
  - No brain line-art in the header, and a slimmer band.
  - A text wordmark in the app; the brain logo only on the landing page and sign-in.
  - Stars off the parent Home and Progress stats.

  **AGENTS.md rule 10** changes from "don't change the look while wiring" to "the look follows docs/DESIGN.md".
  Layouts, wording and every label a test reads stay.
- **R1 (held for Zero; after S33):** tokens, the Inter font, and the shared components and shell.
- **R2, R3 and L1 (after R1, in parallel):**
  - R2 restyles the parent screens, including the phone Home with the next session in view.
  - R3 restyles Vienne's screens, after S33 too.
  - L1 is the public landing page at / for signed-out visitors, on https://mentoringmindsacademy.org with
    canonical, Open Graph and a text-only next/og image. It also adds a plain-language /privacy page, linked
    from the footer and sign-in, a restyled sign-in, and the installed app now starts at /sign-in.
- **L2 (held for Zero; after L1 and S33), from Zero's spec:** a "Request an invite" form that reaches Vienne's
  alerts.
  - It's the one guardless export (p-sec PUBLIC, plus a sentence in AGENTS rule 1).
  - It has a honeypot, and the same { received: true } answer every time.
  - Limits: REQUESTS_PER_IP_PER_HOUR 3 (hashed IP), REQUESTS_PER_HOUR 20, DUPLICATE_EMAIL_HOURS 24.
  - Requests are deleted after REQUEST_KEEP_DAYS 90.
  - There's an add-only InviteRequest table, and no account is created.
- **P-ops check 8 (new):** the domain and its redirects, from Atlas's #130.
- **S34 is dropped (#127 closed):** its rates and services move to the landing page.
- **Lead edit to a locked test:** `tests/e2e/auth.spec.ts`'s "signed out, every screen goes to sign-in" no
  longer lists `/`, which becomes the landing page. L1's spec checks `/` instead.
- Why: Javaris wants a professional look and a public page before launch. Approved: Javaris (2026-11-27, via OSA).

## 2026-11-27: S33, no AI for launch

- **S33 (new, held for Zero):** the voice session-note draft ("Talk about it") and the answer-key photo read
  ("Set up from photos") are removed, not hidden. That covers the UI, src/server/ai.ts, src/lib/ai/, the Claude
  SDK, the AiDraft table and its enums, the VOICE and PHOTO values (NoteSource and KeySource are recreated without
  them; the source columns stay, always TYPED), AGENTS.md rule 9 and the microphone permission in next.config.ts. Typing is the only way to
  write a note or an answer key. Why: Javaris doesn't want AI at launch. Production is empty and not migrated
  yet, so the drop migration loses nothing. Approved: Javaris (2026-11-27, via OSA).
- **Retired:** W7 checks 4–6, S20 and S22 (the AI helpers, the AI daily cap and the photo size limit), and
  AI_DAILY_LIMIT in P-sec check 4. P-ops check 5 now asks for the Vercel and Neon caps and no
  `ANTHROPIC_API_KEY`, instead of a Claude Console limit.
- **Lead edits to locked tests**, so main stays green before S33 lands:
  - deleted `tests/holdout/S20.test.ts`, `tests/holdout/S22.test.ts`, `tests/holdout/S22.spec.ts` and
    `tests/e2e/s22-answer-key-photo.spec.ts`;
  - removed the AI cases from `tests/holdout/W7.test.ts`, `tests/holdout/WC.test.ts` (the `discardDraft`
    refusals and the draft in the snapshot) and `tests/e2e/w7-reports-dashboard-ai.spec.ts` (both AI tests,
    and `ai` from its `requires`).
  S33's new tests check that the controls are gone and typing still works.
- **Docs:** PRODUCTION_SETUP no longer asks for a Claude key (Part 5) or a Claude Console limit (Part 8).
  DEPLOY and COSTS drop the Claude rows, and Before launch tracks S33. DEPLOY's `AI_DAILY_LIMIT` row under Limits
  stays until S33, because `p-sec.test.ts` reads it while the constant exists.

## 2026-11-26: S23 closed, delete runbook by id

- **S23 (closed):** marked `superseded` in the plan. S23b replaced its name and email matching with ids, and S23b
  is merged and checked. Why: OSA's handoff asked for it to be closed. Approved: Axis (lead), Zero reviews.
- **DEPLOY, Deleting a family or a child:** the "Not available yet" note is gone, and step 5 now says what S23b
  does: only the code the parent used is touched, codes they never used stay (Vienne revokes an active one), and
  alerts go by their link, never by name. Why: S23b merged. Docs only, no check changes.

## 2026-11-26: S30, the joined alert stops naming children

- **S30 (new, held for Zero):** an alert linked only to a family never names a child. The joined alert says
  "Invite code used. 2 children added." Why: Rigg (#112) found that deleting one child left the family's joined
  alert naming that child. Removing it by name would break S23b's ids-only rule, so the alert stops naming
  children. Approved: Zero (decision), Axis.
  MESSAGE_RECEIVED is family-only too. Its body, the family's own words, is exempt, and its title names only
  the parent (Zero's review).
- **Accepted, no ticket:** what a family wrote themselves, such as a message that mentions a child, stays after
  that child alone is deleted. It goes when the family is deleted, as S23b intends. Approved: Zero, Axis.
- **S31 (new, not held):** any `?error=` code on /sign-in gets a plain message. An inherited name such as
  `constructor` or `__proto__` returned a 500. From Rigg's #119 note. Approved: Axis, Zero.
- **S32 (new, held for Zero):** the locations file refuses control characters before anything is saved. A NUL
  passed validation, then the database refused it after the day-one data was already written. From Rigg's #119
  note. Approved: Axis, Zero.
## 2026-11-26: S28 reopened, two cases

- **S28 check 1:** a path whose folder or file name starts with two dots (`..places/…`) inside the checkout
  is still inside, and is refused. **Check 3:** a refusal never prints anything the file holds, field names
  and unknown keys included. It names only the entry number and the problem. **Check 4** adds the holdout
  `plan/holdouts/S28.test.ts`. Why: Rigg's holdout reopened S28 on both cases. The second could print a real
  place into a log. Approved: Axis; Zero reviews.

## 2026-11-26: AGENTS.md keeps Next's agent-rules block; S29

- **AGENTS.md:** commits the `nextjs-agent-rules` block that `next dev` 16.4 appends on every start. It tells
  agents to read `node_modules/next/dist/docs/`, as CLAUDE.md already does. Committing it keeps the main checkout
  clean, so lane pulls never stop on a dirty AGENTS.md. Turning it off instead would mean a config option in
  next.config.ts, which isn't the plan's file. Why: OSA found the main checkout dirtied by it. Approved: Axis;
  Zero reviews.
- **S29 (new, not held):** the sign-in screen hydrates without a mismatch. First it reproduces the warning in a
  clean browser, on dev and on a production build, and fixes it only if it shows. Why: OSA's dev screenshots
  showed a mismatch on /sign-in. Approved: Axis.
## 2026-11-26: two S27 holdout cases retired by S23b

- **`tests/holdout/S27.spec.ts`, first two cases (lead edit):** now `test.skip`, with a comment. They assert
  that Vienne's family page has no Delete button, while S23b check 7 brings Delete family and Delete child back.
  They failed S23b (#107) in the merge queue. The third case (other people never reach her family page) stays.
  Why: S23b replaces S27, which was only an interim. Approved: Javaris (S23b and S27, 2026-11-26); Zero made the
  edit; Axis reviews.

## 2026-11-26: S28, locations at seed time; an S23 holdout case retired

- **S28 (new, held for Zero):** the production seed adds no demo location. It reads the real ones from a JSON
  file outside the repo, named by `SEED_LOCATIONS_FILE`, with entries `{ name, kind, address? }`. It validates
  them first and refuses an empty list. A re-run skips names that are already there and never overwrites
  them. The demo seed keeps its demo locations. Why: the P-review hold on the production seed. Real places
  must never be in the repo, docs, tests or messages. **Approved by Javaris, 2026-11-26.**
- **Lead edit, `tests/holdout/S23.test.ts`:** its revoked-code case ("an earlier code Vienne revoked for the
  same parent" loses the deleted child) is retired. It contradicts S23b checks 3 and 6, which Javaris
  approved: a code nobody redeemed stays as it is. S23b's check 8 says so. Why: Fantem flagged the conflict
  while building S23b. Approved: Axis, as a lead.

## 2026-11-26: S23b, delete by id only; S27 hides Delete until then

- **S23b (new, held for Zero):** deleting a family or a child matches only by id. That means the parent's and
  child's ids, `Invite.usedById`, a student id stored on each planned entry at redemption, and an add-only id
  link on alerts. Nothing is matched by name, email or text pattern. The checks list what each delete removes,
  and they name three holdout cases: the underscore email, lower-case names, and same-first-name alerts.
  Unredeemed codes stay, and a lower-case name on one stays too, which retires the second case of
  `plan/holdouts/S23.test.ts`. Why: S23 was reopened twice. Round 2 found that an email match acting as a
  wildcard let a family delete remove another family's code. The name and email matching came from the S23
  checks I wrote in #93, and that was the plan's error. Zero wrote the data rules.
  The code that creates an alert passes its child or family id, so the touches add those files (Zero's review).
  **Approved by Javaris, 2026-11-26.**
- **S27 (new, not held):** hides Delete family and Delete child on main until S23b lands. It runs ahead of
  S23b. **Approved by Javaris, 2026-11-26.**
- **Lead edit to locked tests:** the four S23 browser tests (two in `tests/e2e/s23-delete-on-request.spec.ts`,
  two in Rigg's `tests/holdout/S23.spec.ts`) are now `test.fixme`, with a comment, because the buttons they
  click are hidden. S23b removes only those `.fixme`s. Approved: Axis, as a lead (RULES: changing a merged
  test needs a lead).
- **S23:** stays parked. S23b replaces it.
- **DEPLOY:** the runbook says delete isn't available until S23b, and the Before launch item blocks the
  production seed on S23b.

## 2026-11-26: amend lines

- **S26 check 1 (#94's amend):** a push other than a message is tagged by its type, its href and its title, not
  only its type and href. Why: every session request opens `/admin/schedule`, and two families' work on one
  assignment opens the same page. With type and href alone, one family's push would still replace another's.
  The title names the family or child. Approved after the fact: Axis; Zero reviewed #94.
- **S26 reopened, check 1 rewritten:** the tag names the record a push is about (the thread, or the type and the
  submission, session, report or invite id, passed by the caller), never the title. Check 3 adds the holdout
  `plan/holdouts/S26.test.ts`. The touches add the callers (`assignments`, `scheduling`, `reports`, `invites`,
  `messages`, `jobs`). Why: Rigg's holdout reopened S26 because two families' children called Mateo produce the
  same title, so type, href and title still collide. This replaces the amend above. Approved: Axis; Zero reviews.

## 2026-11-26: S23 reopened, invite codes; reopen notices go to both leads

- **S23 check 1:** names the family's invite codes. They are the codes the parent used, the codes addressed to
  the parent's email (any case), and unused codes with no email whose parent name is the parent's full name, in
  any state. Deleting a family deletes them. Deleting a child takes the child out of every one of them.
  **Check 3** adds Invite codes to "every screen". **Check 4** adds the holdout `plan/holdouts/S23.test.ts`.
  Why: Rigg's holdout reopened S23. A deleted child stayed listed on an earlier, revoked code for the same
  parent, and OSA asked for a decision on expired, unused and email-less codes. Unused codes with no email
  are matched by name, because nothing else ties them to the account, and a wrong match only costs Vienne a
  new code. DEPLOY's runbook says what happens to the codes.
- **Kit:** `plan.py reopen` tells `leads`, not only the feature's held lead, because the checks are Axis's.
  This is Zero's nit on #90.

Approved: Axis; Zero reviews.

## 2026-11-26: follow-ups after P-review, and reopens wait for their checks

- **S24 (new), signing out never shows or logs an error:** from Rigg's flake in the S10 batch (the S6 holdout
  logs a failed read at sign-out). RULES gives a flake a lead ticket. Not held.
- **S25 (new), the file routes refuse a must-change password:** from S21's report. `/api/files/[id]` and
  `/api/files/blob` check only the session, so S21's rule stops at server functions. Held for Zero, after S23.
- **S26 (new), push tags by subject:** from Rigg's S16 note. One tag per type means a second family's message
  replaces the first one on Vienne's phone. Held for Zero.
- **Kit, reopen waits for its checks:** `plan.py reopen` now sets `needs_checks`, which no lane claims, and
  tells the feature's lead. The lead writes the failing case into its checks, then runs `plan.py set <id> ready`.
  A redo's build prompt names its holdout in `plan/holdouts/`. Why: S19 and then S17 were rebuilt before their
  failing case was in the checks (OSA's suggestion). Kit tests cover it.
- **DEPLOY, S23 runbook:** a new section, **Deleting a family or a child on request**. The Before launch item
  points to it.

Approved: Axis; Zero reviews.

## 2026-11-26: S17 reopened, the rejected-upload case

- **S17 check 3:** every reservation counts toward the day, including one whose bytes `finishUpload` rejects
  (INVALID) and one never finished. Removing a rejected upload never gives the slot back. Check 4 adds the
  holdout `plan/holdouts/S17.test.ts`, and a hint names the cause and one way to fix it. Why: Rigg's holdout
  reopened S17 because `finishUpload` deletes a rejected file's row and the cap counts rows, so a parent at the
  cap could keep reserving by sending files that fail the check. The case goes into the checks before attempt 2
  is built. Approved: Axis; Zero reviews.

## 2026-11-26: P-review: report, S15–S23, Javaris's decisions

- **P-review (OSA):** the report is `plan/reports/P-review.md`. Approved: OSA's review; Axis committed it.
- **S15 (launch blocker), S16, S17, S18, S19, S20, S21, S22 (new, held zero):** the review's findings 1, 3, 4, 5, 6,
  8, 10 and 9: the family library's DTO, push links, file clean-up and an upload cap, practice visibility, the
  admin seed, the AI cap counting failures, `mustChangePassword` on the server, and a large answer-key photo.
  Why: P-review. Approved: Axis; Zero reviews.
- **S23 (new, held zero):** Vienne can delete a family or a child on request, with their records and files,
  and asks twice. Why and approved: Javaris, 2026-11-26.
- **Not tickets, Javaris 2026-11-26:** locations wait for his decision, and the production seed is on hold until
  then. Preview accounts keep seeing locations and open times. The Firewall rate limit comes after launch, an
  accepted risk. DEPLOY → Before launch lists all three.
- **S13 check 4 (amend in S13's report), and S15 check 3 the same way:** the contract exception goes in
  `ALLOWED_MISSING`, because the real DTO drops keys the frozen mock has. It isn't an extra key like `.url`.
  Approved: Axis; Zero reviews.
- **S15 touches and check 1, S18 deps (Zero, on #72):** S15 also covers `assignments.listForStudent`, which sends
  families the raw Resource row, so it touches `src/server/assignments.ts`, and S18 waits for it. Approved: Zero.
- **S10 check 1 (amend in S10's report, after the fact):** the paused screen comes on the next *refused* read or
  write. Sessions isn't refused, on purpose (`listSessions` never sends a paused family the video link), so
  there it's the next refused write. Approved: Zero (no S ticket); Axis.

## 2026-11-26: docs after S6, S12 touches

- **Docs after S6 (#57):** README, AGENTS, WIRING, `tests/e2e/README.md` and DEPLOY no longer describe
  `DEMO_MODE` or the in-browser demo. Local work signs in with the demo accounts after `npm run db:seed:demo`.
  DEPLOY's environment table and Before launch item say the app ignores the variable, instead of "the server
  refuses to start with it", which S6 made untrue. README's status and layout describe the app after W8.
  Approved: Axis; Zero reviews.
- **S12 (#58), touches:** add `tests/engines.test.ts`. It fails if `engines.node` stops matching the Node
  major in CI. Why: the amend line in S12's report. Approved after the fact: Axis; Zero reviews.

## 2026-11-26: P-sec's "only a guard before parse()" reads the guard list from guards.ts

- **P-sec, `tests/integration/p-sec.test.ts`:** the check that only a guard runs before `parse()` takes the guard
  names from `src/lib/guards.ts`, not a fixed list of three. Why: S9's new `requireCanMessage` is a guard, and the
  fixed list failed S9 in the merge queue (#56). Nothing else in the test changes. Approved: Zero (the test's
  author); Axis reviews.

## 2026-11-26: the guard skips PRs already in the merge queue

- **Kit, `kit/watch.py`:** a green held PR that's already in the merge queue no longer wakes a lead. Why: a
  queued PR's `autoMergeRequest` is null, so #39 and #40 pinged Axis while they waited on the queue's own CI.
  The queue is read with one GraphQL query (`gh pr list` can't show it). It also skips a PR that conflicts
  with main: its green check is stale and it waits on its author's merge, not a lead (Zero, on #46).
  Approved: Axis; Zero reviews.

## 2026-11-26: S13 and S14 from the P-sec audit

- **S13 (new, held zero):** `content.getFileForUser` checks the account before the lookup and returns a file
  DTO, not the `FileAsset` row. Why: finding S-sec1 (P-sec, #54): a raw row breaks AGENTS rule 3, and NOT_FOUND
  before NOT_ACTIVE let a locked account probe file ids. Approved: Axis; Zero reviews.
- **S14 (new, after S6, held zero):** sign-up caps the password at `MAX_PASSWORD` (200, one constant in
  `src/lib/auth-rules.ts`), as sign-in and change-password do. Why: finding S-sec2 (P-sec, #54):
  a longer one made an account that could never sign in by password. Approved: Axis; Zero reviews.

## 2026-11-26: D5, production migrations are manual (P-ops)

- **Deploy (`scripts/vercel-build.mjs`, `docs/DEPLOY.md` → Releasing, `docs/PRODUCTION_SETUP.md`):** production
  builds no longer run `prisma migrate deploy`. They run `prisma migrate status` and warn. Previews still
  migrate their own database. Auto-assignment of production domains is off, so merges build Staged
  deployments, and Javaris migrates production and then promotes. Why: RULES.md (production migrations are
  Javaris's); finding S-ops1. Approved: Javaris (D5, via OSA).

## 2026-11-26: Javaris's decisions (S6, S9, D5) and new S10, S11, S12

- **S6 (new, held zero):** retire `DEMO_MODE`. Sign-in is always on, and dev signs in with the demo accounts
  after `npm run db:seed:demo`. Why: since W8 removed `src/mock`, demo mode is a persona with no data (Zero's
  spec). Approved: Javaris, 2026-11-26.
- **S9 (new, held zero):** a paused parent can open Messages and message Vienne. Everything else stays locked,
  and preview parents are unchanged. Why: the paused wording says "Message Vienne to turn it back on", and
  `getThread` and `sendMessage` refused them (P-product audit). Approved: Javaris, 2026-11-26.
- **P-ops, D5:** production migrations are manual. Production builds don't migrate, merges build Staged
  deployments, and Javaris migrates and then promotes. Atlas implements it in the P-ops audit. P-ops gets a
  check for it and touches `scripts/vercel-build.mjs`, `tests/vercel-build.test.ts` and
  `docs/PRODUCTION_SETUP.md`. Why: RULES (production migrate is Javaris's); finding S-ops1. Approved: Javaris,
  2026-11-26.
- **`.claude/settings.json` (#52):** leads can read their worktrees in `.wt/`. Logged with #52. Approved:
  Javaris, 2026-11-26.
- **S10 (new, after S6 and S9):** a parent paused while signed in sees the paused screen on the next
  navigation, without a reload. Why: Rigg's FYI on S8 (#50). Approved: Axis; Zero reviews.
- **S11 (new, held zero):** the demo seed refuses a database that doesn't look like dev, test or preview,
  unless `--force`. Why: finding S-ops2 (P-ops, #42); dev uses the demo seed after S6. Approved: Axis; Zero
  reviews.
- **S12 (new, held zero):** `engines.node` is pinned to `22.x`, the version CI tests on. Why: finding S-ops3
  (P-ops, #42). Approved: Axis; Zero reviews.

## 2026-11-26: leads can read their worktrees in `.wt/`

- **Kit, `.claude/settings.json`:** the `Read(./.wt/**)` deny is narrowed to the `.env` files, `node_modules`
  and `.next` inside each worktree, the same things the main checkout denies. Why: RULES say leads work in
  `.wt/`, but the deny (which beats any allow) blocked reading, diffing and editing there, and P-sec and both
  lead seats were stuck on it. Approved: Javaris (via OSA), 2026-11-26; Zero reviews.

## 2026-11-26: S8 from the P-product audit

- **S8 (new, after P-product, lanes):** preview and paused parents get their screen on every parent route, not
  an endless loading skeleton or an uncaught page error. It's done when the two `test.fixme`s in
  `tests/e2e/p-product.spec.ts` pass. Why: the P-product audit (#43). Home never finishes loading for either
  parent, and a preview parent's shell throws "Enter your invite code to unlock this." outside the page's error
  boundary (also Rigg's #23 FYI). No server guard changes. Approved: Axis; Zero reviews.

## 2026-11-26: S1 touches, new S7 and C1, after-the-fact edits in WC, W8 and S5b, AGENTS after W8

- **S1, touches and check 4:** add `src/server/families.ts`. `getFamily` sends a parent who isn't ACTIVE
  `meetingUrl` as null too. Why: Rigg's S1 holdout (#37) found a PAUSED parent getting the video link from
  `getFamily`, which the parent shell calls. The S1 rebuild (fantem) was told before its PR. Approved: Axis; Zero
  reviews.
- **S7 (new, after S1):** `cancelSession` guards first and gives the same `FORBIDDEN` for a missing session id as
  for another family's, as S2–S4 do. Why: Rigg's FYI on #37 (ids could be probed: NOT_FOUND vs FORBIDDEN).
  Approved: Axis; Zero reviews.
- **C1 (new, after S1 and S7):** comments in `src/server`, `src/lib` and the page files stop naming the deleted
  `src/mock`, and `tests/live-adapter.test.ts` stops mocking `../src/mock/core`. No behaviour change. Why: Zero,
  after W8. Approved: Zero.
- **WC (#29), outside its narrowed touches:** fixed one gap in `src/server/ai.ts`: `discardDraft` returns the
  draft, is admin-only, and selects its fields explicitly. It was built under WC's old touches (all of
  `src/server/`). Approved after the fact: Zero.
- **W8 (#36):** deleted the retired `tests/integration/w2-families-invites.test.ts`, outside W8's touches.
  **S5b (#35):** a one-line edit to `tests/integration/jobs-ai.test.ts`,
  outside its touches. Approved after the fact: Zero.
- **AGENTS.md:** State of the repo, the contract command and the Where table describe the app after W8 (every
  area live, the frozen mock in `tests/contract/mock/`, the seed in `prisma/demo/`). Why: agents read it first,
  and it still said the screens ran on the mock. Approved: Axis; Zero reviews.

## 2026-11-26: production-readiness phase after W8

- **Production-readiness phase (new P-sec, P-product, P-ops, P-review):** after W8, an audit in three parts,
  each run by its owner and not a lane (`"role": "audit"`, `"owner"`). P-sec (Zero): guards and `parse()` on
  every export, leak sweep, file access, the named limits, migrations, `npm audit --omit=dev`. P-product (Axis):
  every screen live on a production build with a clean console, PREVIEW and PAUSED parents, phone uploads, the
  DEPLOY Before launch list. P-ops (Atlas): env check, cron and `CRON_SECRET` (plus whether to move
  `vercel.json` from legacy `crons` to Vercel Schedules), private Blob, a Neon restore, spend caps, a rollback
  rehearsed on a preview. P-review (OSA) reviews independently after all three. An audit writes tests, docs and
  its report; a finding that needs app code becomes an S ticket. Production setup waits until W8, and Javaris
  does the clicks. Why: Javaris's decision, via OSA. Approved: Javaris.
- **Kit, `kit/plan.py`:** the checker takes only lane builds (`role` build) for holdouts, so an audit or ops
  ticket marked merged isn't handed to Rigg. Approved: Axis; Zero reviews.

## 2026-11-26: S1 widened, new S5b, same FORBIDDEN for S3 and S4, WC narrowed, W6 and W7 outside touches

- **S1, checks 4 and 5 (new):** `listSessions` sends `meetingUrl` as null to a family whose status isn't ACTIVE
  (its sessions are still listed). `joinCall` calls `requireActive` before any lookup, and gives the same
  `FORBIDDEN` for a missing session id as for another family's. Why: Rigg's W6 holdout review (#23), confirmed
  by Zero. A paused parent could get the video link inside the join window, and `joinCall` looked the session
  up before its guard. Approved: Zero.
- **S5b (new lead ticket, after S5):** `redeemInvite` reads the account's failure count again inside the
  advisory lock, and a right code is checked against `GLOBAL_REDEEM_FAILURES_PER_HOUR` under the same lock.
  The daily `cleanUp` deletes `RedeemFailure` rows older than a day. Why: parallel tries from one account
  undercount `MAX_FAILURES` (Zero, older than S5). S5's global check runs outside the lock, so a burst could
  let a right code through past the limit (Rigg's S5 review). No limit changes. Approved: Zero.
- **S3, check 2:** another family's submission id gets the same `FORBIDDEN` (not `NOT_FOUND`) as a missing one.
  Why: `tests/integration/permissions.test.ts` (locked) expects `FORBIDDEN`, as in S2. From the amend on #22;
  the plan text now matches what merged. Approved: Zero.
- **S4, checks 1 and 2:** `getReport` calls `requireActive` first. A missing report id and another family's
  report (draft or published) get the same `FORBIDDEN`. A family's own report that isn't published yet still gets
  `NOT_FOUND`, and so does Vienne for a missing id. Why: Rigg's W7 holdout (#26, merged) and
  `permissions.test.ts` lock `FORBIDDEN` for another family's report, so the old `NOT_FOUND` wording couldn't pass.
  Soap was told before S4's PR. Approved: Axis; Zero reviews.
- **WC, touches and check 4:** touches are `tests/contract/`, `src/ui/api/live.js` and the report, not all of
  `src/server/`, and WC is no longer held. A gap a new case finds is marked `it.skip` with a `// GAP:` line
  and listed in the report, and a lead adds an S ticket for the server fix. Why: `src/server/` overlapped every
  S ticket, so no lane could claim WC (OSA). Approved: Axis; Zero reviews.
- **W6 r1 (#25), outside W6's touches:** `src/ui/lib/format.js` and the scheduling screens show dates and times in
  Settings.timezone (Miami), not the device's zone, plus `tests/format-zone.test.ts`. The plan's W6 touches now
  list them. Why: W6 check 8 (Rigg's holdout, #23) can't pass from `src/server` alone. `format.js` writes in the
  zone by hand, matching the schema default; it has to read it if the timezone ever becomes editable. Approved
  after the fact: Axis.
- **W7 (#24), `tests/integration/w2-families-invites.test.ts` (merged):** two switch tests now assert every area
  is live, since from W7 none is left on the mock. Guard tests unchanged. Approved after the fact: Zero.
- **Kit, `kit/watch.py`:** a green held PR wakes the seat in its `owner:<seat>` label first, then the plan's
  `held`, then `HELD_OWNER`. Why: Zero was woken for #12, #14 and #17, which Axis had already claimed.
  Approved: Axis; Zero reviews.

## 2026-11-26: W3 spec amend, W4 browser, holdout specs, lane drafts

- **S2, check 2:** a family gets the same `FORBIDDEN` (not `NOT_FOUND`) for another family's result id as
  for a missing one. Why: `tests/integration/permissions.test.ts` (locked) expects `FORBIDDEN`, and one
  uniform answer still hides which results exist. Vienne keeps `NOT_FOUND` for a missing id. From the amend on
  #15. Approved: Zero.

- **W3, `tests/e2e/w3-messages-notifications.spec.ts` (locked):** test 1's two lookups in Vienne's thread are
  scoped to the thread (`getByRole('log', { name: 'Messages' })`), not all of `main`. Why: on desktop the inbox
  row beside the open thread previews the same message, so the lookup matched 2 elements (strict mode). PR #11's
  CI shows it at line 23, flaky and passing only on retry. Same behaviour checked, narrower locator. From
  Soap's amend on #11. Approved: Axis.
- **W4, `playwright.config.ts`:** without `E2E_CHROME_PATH`, the browser tests run full Chromium
  (`channel: 'chromium'`), not the headless shell. Why: the shell has no PDF viewer and downloads PDFs, so W4
  check 4 (a worksheet opens in a new tab) can't pass. It merged in #10 outside W4's touches; approved after the
  fact: Axis.
- **Holdouts, `playwright.config.ts`:** the `holdout` project matches `**/*.spec.ts` only. Why: it also loaded
  the vitest files in `tests/holdout/`, which broke the whole browser run (0 tests listed). Found by Rigg on #14.
  Approved: Axis.
- **RULES, Ownership; `kit/lane.py`:** lanes never open drafts, and the lane marks its PR ready before queuing.
  A lane PR that mustn't merge yet ends `status: blocked` and says why. Why: Rigg's #14 opened as a draft, so
  auto-merge failed. Approved: Axis; Zero reviews.

## 2026-11-26: W2 real sign-ups, red builder PRs

- **W2, WIRING Step 2:** while areas are on the mock, a signed-in user the mock doesn't know gets every area
  from the real backend (`src/ui/api/index.js` export line, decided per call). Why: W2's PR #9 failed in CI
  because Rosa, a real sign-up, lands on parent Home, which mounts `RequestSessionDrawer` and reads
  `scheduling.listLocations` from the mock, and the mock throws "Please sign in." for her. The spec is right; the
  plan had a gap. Approved: Axis; Zero reviews.
- **W2 attempt 1 doesn't count.** Its failure came from the plan gap, and its local green from lanes sharing e2e
  port 3200 and the test databases. W2 is reopened from main once the lane isolation and this plan merge.
  Approved: Axis (W2's owner, per OSA).
- **Kit:** `kit/plan.py refresh` tells OSA and the feature's `held` lead when a builder's PR is red in CI, once
  per head commit. Why: PR #9 sat in `review` with nobody told. Approved: Axis; Zero reviews.

## 2026-11-26: S5 lock rows, WC touches, held PRs

- **S5:** a refusal while locked (global or per-account) adds no `RedeemFailure` row, and
  `RedeemFailure.userId` references `User` with `onDelete: Cascade`. Why: without the first, one locked account
  keeps the global count up and holds every family out; without the second, deleting a user fails. Needed before
  W2 merges, since S5 is claimable after that. Approved: Zero.
- **WC:** touches add `src/ui/api/live.js` (its READS check edits that line). Approved: Zero.
- **Every feature:** a `held` field names the lead who merges it when its touches hit `PROTECT_MERGE`, and
  `kit/plan.py lint` enforces it. Why: WA's PR was held for Zero without warning. Approved: Axis; Zero reviews.
- **RULES, Ownership:** a held PR merges only when its author marks it final (leads' PRs open as drafts), at the
  reviewed head. Why: PR #1 merged before its author's last push. Approved: Axis; Zero reviews.

## 2026-11-26: server fixes S1–S5 (plan/features.json)

From OSA's wiring review, specified by Zero. Each one waits for its area's wiring ticket so its touches never
overlap a build in progress.

- **S1:** `scheduling.listTimeOff` is admin-only; a parent gets `FORBIDDEN`. Why: it returned raw rows with
  Vienne's reasons to any signed-in family. Approved: Zero.
- **S2:** a FAST edit keeps `enteredById`/`enteredAt`, so a result Ana entered still says "Entered by Ana" after
  Vienne edits it, and Ana can still edit it. `deleteResult` guards first. Approved: Zero.
- **S3, S4:** `saveAnswerDraft`, `submitAnswerSheet`, `markPracticeDone` and `getReport` guard before any lookup,
  and another family's id gets the same `NOT_FOUND` as a missing one. Approved: Zero.
- **S5, new limit:** `GLOBAL_REDEEM_FAILURES_PER_HOUR = 30` (`src/server/invites.ts`). Past it, every redeem
  returns `LOCKED`: "Too many tries right now. Try again in an hour, or ask Vienne to check the code." Vienne
  gets one alert. Failures are logged in a new `RedeemFailure` table. Why: with ~1.05M codes, free accounts and only
  a per-account lock, 1,000 accounts could try 3M+ codes in a code's 14 days. `MAX_FAILURES`, `LOCK_MS` and the
  MM-XXXX shape don't change. Approved: Zero.

## 2026-11-26: plan revised after review (plan/features.json: W0, WA, W1–W7, WC, W8)

Folds in Zero's touches review and OSA's wiring review (both 2026-11-26). PR #1 merged the first version; these
changes replace it. Approved: Axis (plan); Zero reviews and merges the plan PR.

- **W0 switches `dashboard` on; W6 is `scheduling` only; W7 is `reports`, `ai`.** Why: `dashboard` is read-only,
  and every parent page and the shell's badges read it. The w2 spec (a new sign-up the mock doesn't know) and the
  w4 spec ("We have it" reads `hasBookAt`) fail without it, and the w6 spec requires it. With it live, the w0 spec
  also runs, so W0 proves itself without a merged W0+W1 ticket, and W1–W4 stay parallel.
- **WIRING Step 1:** the shell takes the user from AppRoot, not the mock's `auth()`. Text size and change password
  go through `live.families` while `families` is on the mock. Why: OSA found `ShellContext.jsx` reads the mock's
  `auth()` (null for real sign-ups), and `AccountMenu.jsx` saved text size to the mock.
- **Step 2 form:** `src/ui/api/index.js` has one area per line under a `// Wn` header. Why: every ticket edits it,
  and one line per area with a header between tickets merges cleanly in parallel (tested on three branches).
- **New WA (adapter):** reads and writes return a plain error (`NETWORK`, `STALE`) instead of an unhandled
  rejection. `useQuery` keeps the last data when a refetch fails. `uploadFile` keeps the caller's mimeType.
  Why: OSA found `live.js` asRead/asWrite have no try/catch, and `live-hooks.js` throws away data on any refetch
  error, which blanks the app (a paused parent hits it every time).
- **New WC (contract writes):** adds mock-vs-real cases for 13 writes the screens call, stops skipping null and
  empty fields, and takes `runDailyReminders` out of READS. It runs after W7 so its `src/server` fixes never
  collide with a ticket in flight.
- **W3:** the push button is hidden silently without a VAPID key, and Sign out removes this device's push
  subscription (shared family phones). **W4, W5:** files open with `window.open` straight in the tap handler
  (iPhone blocks a popup opened after an await). **W6:** reschedule dropped from the click-through, since no
  screen calls `rescheduleSession`.
- **W8:** "delete `src/mock`" moves what's still used instead of losing it: B.E.S.T. data to `src/ui/api/best.js`,
  the demo seed to `prisma/demo/` (same ids), and a frozen copy of the mock to `tests/contract/mock/`, so
  `npm run test:contract` keeps checking the shapes the screens were built on.
- **Kit:** `SHARED_TOUCHES` (`src/ui/api/index.js`) no longer blocks a parallel claim. `PROTECT_MERGE` adds
  `src/server/*`, `src/lib/*` and `src/app/api/*`, so every endpoint change waits for Zero (Zero's request).

## 2026-11-26: first plan (plan/features.json, W0–W8)

- **W6, W7:** `dashboard` goes live in W6, not W7. Why: `w6-scheduling.spec.ts` requires `dashboard` (confirm
  from Today, Join call from Home), and W7's spec requires `scheduling`, so the old split couldn't pass in order.
  W7 is now `reports`, `ai`. WIRING table updated. Approved: Axis (plan), Zero reviews in the plan PR.
- **W0, Step 2:** W0 writes `src/ui/api/index.js` with every area on its own commented line under a `// Wn`
  header, and ships with none live. Why: every ticket edits this file; one line per area, with a header between
  tickets, lets parallel tickets merge cleanly. The w0 spec skips with none live, so W0 is proven with one area
  uncommented locally. Approved: Axis, Zero reviews.
- **W8:** "delete `src/mock`" moves what's still used instead of losing it: B.E.S.T. data to `src/ui/api/best.js`,
  the demo seed to `prisma/demo/` (same ids), and a frozen copy of the mock to `tests/contract/mock/` so
  `npm run test:contract` keeps checking the shapes the screens were built on. Approved: Axis, Zero reviews.
- **Kit:** `SHARED_TOUCHES` in `kit/project.env` (`src/ui/api/index.js`) no longer blocks a parallel claim, so
  W1–W4 can run on three lanes at once. Approved: Axis, Zero reviews.
