status: done
owner: axis (role audit, no lane, no holdouts)
asked: Javaris via OSA, 2026-12-13. The last polish pass: exactly 10 improvements on desktop (1280), 10 on tablet
(768–1024, portrait and landscape) and 5 on phone (390), fields and dropdowns first, each with its fix. docs/DESIGN.md
stays the authority. What fits it becomes R tickets for the lanes (look only, labels and wording unchanged, no touches
shared with S46–S49); what would change it is a one-line decision for Javaris.
tickets: R6 (fields, dropdowns and the global CSS), R7 (touch and tablet), R8 (page fixes). They run in parallel, with no
shared touches between them or with S46–S49. One decision for Javaris (below).

## How it was checked
- A production build (`npm run build:e2e`), demo data in its own database, signed in as Vienne, Ana (a parent) and a
  child's own sign-in (Lucia). Every screen at 390×844, 768×1024 (portrait), 1024×768 (landscape) and 1280×800, plus the
  forms' drawers, a focused field, a disabled select and dark mode: 239 screenshots in
  `~/.avel/assets/ui-audit-2026-12-13/` (`<width>-<who>-<screen>.png`, and `-end` for the bottom of a long page). Not
  committed: they're screenshots of demo data and too large for the repo.
- Code read: `src/ui/components/ui/Form.jsx`, `Button.jsx`, `Overlay.jsx`, `src/app/globals.css`, `src/app/kids.css`,
  `useLayoutMode.js`, every field outside Form.jsx (auth, family, landing forms), and the pages named below.
- Skills: ui-ux-pro-max, and better-ui (the hover-on-touch, tap-highlight, scroll-containment and "same detail done two
  ways" rules come from it). bencium-innovative-ux-designer was read and installed, but its own description rules it out
  for this job ("not for routine UI fixes … or applying an existing design system"): it invents a new visual language,
  which would compete with DESIGN.md. It contributed nothing here.
- **Not verified in a browser:** autofill colours (a test can't trigger browser autofill), Safari/WebKit date fields
  (Chromium only on this host) and Windows scrollbars (headless Linux draws none). Those three fixes are written from
  the code and the platforms' known behaviour, and their tickets check them by computed style.

## Desktop (1280): 10
| # | Where | What's wrong | Fix | Ticket |
|---|---|---|---|---|
| D1 | Every field (Form.jsx `control`; auth, family and landing inputs) | Placeholders are `--subtle-foreground` (neutral-600, 7.8:1 on white), nearly as dark as typed text. On New assignment, "Do these in your book…" reads as a filled-in note. | New `--placeholder` token: neutral-500 (#6c7380, 4.8:1) light, neutral-400 dark. `placeholder:text-placeholder` on every field. | R6 |
| D2 | Every field | The resting border `border-input/70` is about 2.8:1 on white, under DESIGN.md's 3:1 for control borders. | `border-input/80` at rest (about 3.3:1), `border-input` on hover, as now. Same in the auth and family recipes. | R6 |
| D3 | Every field, and `:focus-visible` in globals.css | Focus draws two rings: the border turns blue and the global 2px outline sits 2px outside it. The global rule also sets `border-radius: 10px`, so a focused 16px card squares off and a round avatar button turns into a rounded square. | Fields: one ring, `focus-visible:border-ring` plus `focus-visible:ring-3 ring-ring/25` with no outline. Global `:focus-visible`: drop the `border-radius` (outlines follow the element's own corners). | R6 |
| D4 | Every field | A disabled field looks enabled, with only greyer text (#244's "Or from your library" select when a link is pasted). | `disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:border-input/40`. The Select chevron dims with it. | R6 |
| D5 | Sign-in, join, invite and change-password fields | Browser autofill paints its own fill (pale blue or yellow), and in dark mode a light box with dark text. | In globals.css base: `input:-webkit-autofill` gets `-webkit-box-shadow: 0 0 0 1000px var(--card) inset`, `-webkit-text-fill-color: var(--foreground)` and `caret-color: var(--foreground)`. Not verified (see above). | R6 |
| D6 | Date and time fields (New assignment Due, Settings FAST dates, Schedule time off, Add session) | The browser's black calendar and clock glyphs don't match the app's 1.75-stroke icons, and nothing shows they're clickable. | `::-webkit-calendar-picker-indicator`: opacity 0.55, `cursor: pointer`, opacity 1 on hover; in dark mode `color-scheme: dark` already inverts it. Keep the native picker: it's the best one on phones. | R6 |
| D7 | Add session drawer, "Keep it on my list of locations" | A native browser checkbox (`accent-primary`), while every other checkbox is CheckRow's custom box: the same control done two ways. | Use the same 18px box as CheckRow (border-input/80, 4px corners, primary fill and check when on) with the native input `sr-only` and its focus ring on the box. | R6 |
| D8 | Content, the four stat cards | Answer keys ready, Have the book, Library and Skills all show the same bar-chart icon (Figures' default), so the icons carry no meaning. | Give each its own icon: KeyRound, BookCheck, Library, ListChecks. | R8 |
| D9 | Schedule, the week's day strip | Seven fixed-width tiles sit left, leaving about 40% of the row empty at 1024 and 1280. | From `@3xl/page`, the strip is `grid grid-cols-7` across the full width. Phones keep the scrolling strip. | R8 |
| D10 | The page, drawers, the alerts panel (Windows and Linux desktops) | Default grey scrollbars, light even in dark mode in some browsers. | `scrollbar-width: thin; scrollbar-color: color-mix(in oklch, var(--foreground) 22%, transparent) transparent` on the app's scroll areas (the page body, `.kid-drawer-body`, the alerts list, the answer sheet). The sidebar keeps `scrollbar-none`. Not verified (see above). | R6 |

## Tablet (768–1024, portrait and landscape): 10
| # | Where | What's wrong | Fix | Ticket |
|---|---|---|---|---|
| T1 | kids.css: `.kid-btn:hover`, `.kid-iconbtn:hover`, `.kid-lift:hover`, `.kid-chip:hover`, and the icon wiggle | Plain CSS hover, not under `@media (hover: hover)`. On an iPad a tapped button, card or chip stays raised and its icon wiggles until something else is tapped. It reads as stuck. **High.** | Wrap every kids.css hover rule in `@media (hover: hover)`. Press (`:active`) stays for touch. | R7 |
| T2 | Every button, link and tappable card | iOS and Android flash a grey tap highlight on top of the button's own press, so a tap shows two presses. | `-webkit-tap-highlight-color: transparent` on `a, button, [role=button], label, summary` in globals.css base. | R6 |
| T3 | Button `xs`/`sm`, IconButton, Chip, Segmented `sm` | From 768px wide (`@3xl/app`), these drop to 28–36px, under the 44px touch target, on every tablet, portrait or landscape. | Size by pointer, not width: `pointer-coarse:h-[44px]` (IconButton `pointer-coarse:size-[44px]`; the root font is 15px, so `h-11` is 41.25px), keeping the desktop sizes for a mouse. Button and IconButton in R7; Chip and Segmented (Form.jsx) in R6. | R6, R7 |
| T4 | Number fields (From and To question, Settings' numbers) | On an iPad they open the full keyboard. | Input passes `inputMode="numeric"` (or `"decimal"` when the caller sets `step` below 1) for `type="number"`, unless the caller sets its own. | R6 |
| T5 | Number fields | Native spinner arrows: tiny, useless by touch, and off-style everywhere. | Hide them: `::-webkit-inner-spin-button, ::-webkit-outer-spin-button { appearance: none; margin: 0 }` and `appearance: textfield` for Firefox. | R6 |
| T6 | Alerts panel list, the answer sheet's three scroll areas | No `overscroll-behavior`, so on a tablet scrolling past their end drags the page behind (the drawer body already has `overscroll-contain`). | `overscroll-contain` on NotificationsPanel's list and AnswerSheet's scroll areas. | R7 |
| T7 | The shell at exactly 768px | In the same browser at 768×1024, Vienne got the phone layout (bottom nav, bottom-sheet drawers) and Ana and Lucia the sidebar. `useLayoutMode` measured the container in CSS px, and Vienne's demo text size is Large (zoom 1.125 on `.app-root`), so 768 read as 683, the phone. (Corrected 2026-12-13 by R7's amend; the audit first guessed a scrollbar.) | Measure the on-screen width: the border box times the CSS zoom, so 768 and up is always tablet for every role and text size. | R7 |
| T8 | Message composer (Thread.jsx) | The reply box is the one field not built from Form.jsx: it has the page's tinted fill (`bg-background`) instead of the card's, and no hover border, so on a tablet it reads as disabled next to the white quick-reply chips. | The composer takes Form.jsx's field style (card fill, D1–D3's border, placeholder and focus) and keeps its own height rules, `resize-none` and Send. | R6 |
| T9 | Textareas (Form.jsx) | A desktop resize grip shows on touch tablets, where it can't really be dragged. The box already grows with its text (`field-sizing: content`). | `pointer-coarse:resize-none`. A mouse keeps the grip. | R6 |
| T10 | Date and time fields in Safari (iPad, and iPhone) | With `appearance-none`, WebKit centres the value and the box can sit shorter than the 40px fields beside it. | `[&::-webkit-date-and-time-value]:text-left` and `min-h-10` on date and time Inputs. Not verified (see above). | R6 |

## Phone (390): 5
| # | Where | What's wrong | Fix | Ticket |
|---|---|---|---|---|
| P1 | Request a session, the Time step (Rigg, 2026-12-13) | At Large text the four-across time buttons wrap ("3:00" over "PM"). | `whitespace-nowrap` on the time, and the grid `grid-cols-[repeat(auto-fill,minmax(5.75rem,1fr))]`, so it goes three across when four don't fit. | R8 |
| P2 | Settings, a day's hours row | Two 128px time selects, "to" and the remove button don't fit 390, so the X drops onto its own line under them. | The row is `grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto]` with full-width selects, so the X stays on the row. | R8 |
| P3 | Families, the Show filter | Four options in a sideways-scrolling Segmented with a hidden scrollbar: "Needs the book" is cut off and nothing says there's more. | Below `@xl/page` the filter wraps to two rows of buttons (same radiogroup, roles and labels), so all four show. | R8 |
| P4 | Resource page, Short description | A one-line field: anything past about 30 characters is hidden while she types it. | A Textarea with `rows={2}` (it grows with its text). Same label, value and save. | R6 |
| P5 | Add-children form (a new family's first step) and the other auth and family fields | Its Grade select is a bare native select with the browser's arrow. The auth and family fields use three more recipes (`rounded-[12px]`, a one-off radius; h-11 or h-12; no hover or focus border). | One `authField` recipe in `src/components/auth/field.ts` (h-12 for the auth screens, `rounded-md`, D1–D5's border, placeholder and focus). Selects get `appearance-none` and the app's ChevronDown, as Form.jsx's Select does. SignInForm.tsx moves to it in a follow-up once K3 (#233) has merged, because K3 rewrites it. | R6 |

## Decision for Javaris (changes DESIGN.md)
- **Tablet in portrait:** on an iPad (768–834 wide) every role gets the full 232px sidebar, leaving about 500–560px for the
  page, so the tablet gets the phone's single column with less room. Recommendation: **yes**, from 768 to 1023px wide the
  sidebar becomes a compact rail (about 88px: each link's coloured icon tile with a short label under it, Account and
  Alerts as icons), and the full sidebar stays from 1024. DESIGN.md's Kids look → Sidebar gains that one line. It would
  be its own R ticket after R7 (it touches Rail.jsx and AppShell.jsx).

## Left as they are (checked, fine against DESIGN.md)
- The native option list of a select. It's the best picker on phones, and the closed select is already styled.
- File inputs: every one is hidden behind the app's own button or drop area (ResourcePage, AnswerSheet). S46's
  PhotoPicker follows the same rule.
- Text selection colour, and the focus colour itself (the accent blue, per DESIGN.md).
- Disabled buttons (opacity 0.45, no pointer events) read clearly in light and dark.
