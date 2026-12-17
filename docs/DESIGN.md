# Design: how the app looks

The look for launch, approved by Javaris on 2026-11-27. Tickets R1–R3 restyle the app to it, and L1 builds the
landing page with it. This file is the spec. If it disagrees with a screen, the screen is wrong.

**Polish (A1, P1, P2), approved by Javaris on 2026-11-27:** the app shell and the sign-in screens move to the
landing page's brighter style. The mockups are `docs/design/app-today.html` (the shell, on Vienne's Today) and
`docs/design/sign-in.html`. Where this file says navy rail, navy band, 6px and 8px corners, or never 700, the
**App polish** section below wins.

**Kids look (K1), asked for by Mrs. Elliott and approved by Javaris on 2026-12-09:** the app was too bland for
children, so it gets colour, depth and motion. Where this file says flat, no gradients, nothing playful, press doesn't
move, a white sidebar, or no logo in the app, the **Kids look** section below wins. Layouts and wording still hold.

**Direction:** clean and modern, with the restraint of a banking or health app. Calm navy, white and grays, one
blue accent, and flat surfaces. Nothing glossy or playful.

**What doesn't change:** layouts, wording, and every label, role and name a test reads. Only the look changes.
If a test breaks, the change is wrong, not the test.

## Type

- **Two fonts:** **Comic Neue** (bold, `@fontsource/comic-neue`, SIL OFL) for headings, and **Inter** (variable,
  `@fontsource-variable/inter`) for everything else. Both self-hosted. The client asked for Anime Ace 2.0 on every
  heading (2026-12-01). Its license (personal and non-profit comics only; a fee for commercial use) doesn't cover this
  business site, so Comic Neue, a light comic lettering face, stands in until a Blambot webfont license is bought.
  Then only `--font-serif` and the import change. It replaced Fraunces.
  - Comic Neue (`font-serif`, `--font-serif`; bold only, `font-synthesis: none`, in capitals like Anime Ace, by CSS only, so the text itself is unchanged): the `text-page`, `text-figure`,
    `text-display`, `text-headline` and `text-price` tokens (set in `globals.css`, so screens don't add a class), the
    app's "Mentoring Minds" wordmark, the auth panel's headline and form title, and the next session's day and time
    on the parent's Home.
  - Inter: body text, labels, buttons, fields, badges, card and section titles (`text-heading`, `text-title`).
    The answer sheet's keypad and answer box stay Inter (`font-sans`): kids read those digits.
  - Fredoka and Nunito Sans stay gone, along with the `font-display` class. Numbers use `tabular-nums` where they
    line up (times, scores, counts).
- **A named scale**, as tokens in `src/app/globals.css` (`@theme`). Screens use these names, never `text-[Npx]`.
  No type token shares its name with a color token, or `text-<name>` would set the color instead:

| Token | Phone | Desktop (≥ 768px) | Weight | For |
|---|---|---|---|---|
| `text-caption` | 12px | 12px | 500 | Badges, table heads, small meta |
| `text-small` | 13px | 13px | 400–500 | Secondary lines, hints, timestamps |
| `text-body` | 15px | 14px | 400 | Body text, list rows, buttons |
| `text-field` | 16px | 14px | 400 | Inputs, selects and textareas. Phones stay at 16px, because iOS zooms the page on focus below that. It's not called `text-input`: Tailwind reads that as the `--color-input` color and sets no size (R1's holdout) |
| `text-heading` | 15px | 15px | 600 | Section and card titles |
| `text-title` | 18px | 18px | 600 | Drawer, sheet and dialog titles |
| `text-page` | 24px | 28px | 700 | Page titles (the `PageHeader` h1), on the light page (P1) |
| `text-figure` | 22px | 24px | 700 | Big numbers in a stat row, and the landing page's rate (P1) |
| `text-display` | 30px | 40px | 600 | The landing page's hero headline only (L3) |

- Line height is 1.45 for body and 1.25 for headings. Headings have −0.01em tracking and nothing else.
- Weights are 400, 500 and 600, never `font-bold` or 800 (`font-extrabold`). The one 700 in the app comes from the
  `text-page` and `text-figure` tokens (`--text-*--font-weight`), never a class (P1). Use 600 for headings and
  card titles, and 500 for labels such as "Open hours", "Next session", "Sessions so far", legends and day
  headers. Names and times are 500 or 400.
- Text size in Settings (`data-text` zoom: Large, Extra large) stays, on top of this scale.

## Color

- **Navy** (`--mm-brand-900/950`) for the rail, the header band and the phone nav. **White** cards on a light
  gray page. **Grays** (`--mm-neutral-*`) for text, borders and quiet surfaces.
- **One accent: blue** (`--primary`, `--mm-brand-600`). It's for primary buttons, links, focus rings, the
  selected tab and the selected nav item, and nothing decorative.
- **Status colors** (good, warning, serious, critical) are only for status: a badge, an error or an overdue
  date. They appear as a small dot or a soft tint with dark text, never a filled block.
- **Gold** (`--reward`) appears only on the stars beside a child's homework.
- **Level badges are neutral:** gray text on a light gray tint, like every other badge. The level number says
  enough. Skill meters use the accent blue.
- Dark mode keeps working: every token has its dark value, and AA contrast holds (4.5:1 for text, 3:1 for
  borders of controls).

## Shape and depth

_P1 sets the corners to 16px and 10px (App polish). The rest holds._

- **Corners:** 8px for cards, panels, drawers and dialogs, and 6px for buttons, inputs, selects, tabs, chips
  and badges. Only avatars, status dots and the notification count are round.
- **No pills:** inputs, buttons, tabs and segmented controls are rectangles with 6px corners.
- **Flat:** no gradients, glows, gloss, inset highlights or 3D press shadows. This covers `surface`, `band`,
  `glass`, `chrome-*`, `press-*` and `rail`, which become flat fills or go. A card is white with a 1px
  `--border` and at most a 1px, low-opacity shadow. Drawers and dialogs may use one soft shadow.
- **Buttons:**
  - Primary is solid `--primary` with white text.
  - Secondary is white with a 1px border.
  - Ghost is text only.
  - Destructive is solid `--destructive`.
  - Hover darkens a little, and press doesn't move.

## The shell

_From R1–R3. P1 replaces its navy band, navy rail and phone nav with App polish below. The structure rules
still hold: the header holds only back, title, subtitle and actions, and nothing overlaps it._

- **Header band:** flat navy, with no brain line-art (`Masthead.jsx`'s `BRAIN_*` art goes). It holds only the
  back link, the title (`text-page`), the subtitle and the actions, so it's about 120px tall on desktop.
  A page with tabs in its band (some of Vienne's screens) adds the tab row on top of that, about 150px
  (Rigg's R3 holdout, #144).
  - Stat rows (`Figures`) and the child chips sit on the gray page below it, and nothing overlaps the band.
  - On phone Home the band ends above the child chips, and the Next session card is fully in view without
    scrolling.
- **Date tiles** (the next session's date on parent Home) are light gray with navy text, not a navy block.
- **Child chips** are 6px rectangles, like every other chip.
- **Logo:** in the app (rail, phone nav), a simple text wordmark "Mentoring Minds" in Inter 600. The brain
  logo (`LogoMark`, `/logo-*.png`) appears only on the landing page and sign-in.
- **Rail and phone nav:** flat navy. The selected item gets a lighter navy fill and white text, and the others
  are `--sidebar-foreground`. Icons are 18px with a 1.75 stroke.

## Content changes Javaris asked for

- **Stars leave the stats:** the "Stars earned" figure goes from parent Home and from Progress. Stars stay
  only beside the child's homework (the stars on each graded assignment). The server still returns
  `starsTotal`; no contract shape changes.
- No bio anywhere for now. The only photos are the four on the landing page's service cards (L5).

## App polish (P1, P2)

Match `docs/design/app-today.html`. Only the look changes: every screen keeps its layout, wording, and the labels,
roles and names the tests read. The mockup's demo Today content isn't a spec for Today's words.
- **Accent:** `#1F5EFF`, the landing page's blue (`--mm-brand-600`, so `--primary`). Links, primary buttons, focus
  rings, the selected nav item and the selected tab. White text on it stays AA.
- **Corners:** 16px on cards, panels, drawers and dialogs (`--radius-lg`, `-xl`, `-2xl`, `--radius-panel`), and
  10px on buttons, inputs, selects, tabs, chips, badges and nav items (`--radius-md`). Screens keep using the
  token classes. Round stays only for avatars, status dots and counts.
- **Sidebar (desktop):** white with a 1px right border, about 232px wide. Each item is an 18px icon (1.75 stroke)
  and its label in one row. The selected item is soft blue (`#EEF3FF`) with blue text and 600 weight. Counts are
  small round badges after the label: solid blue for messages and requests, amber tint for work to check. The text
  wordmark "Mentoring Minds" sits at the top (no brain logo in the app). Settings and the signed-in person sit at
  the bottom: an avatar with initials, the name and the role ("Admin" or "Parent"). That's the Account control, and
  its accessible name still starts with "Account".
- **Phone nav:** the same light style, white with a top border, and the selected item soft blue.
- **No header band:** the page title (`text-page`, 700) and its subtitle sit on the light page (`#F7F9FC`, the
  `--background`), with the page's actions on the right and the back link above. Nothing is navy in the shell.
  Tabs sit under the title on the page.
- **Stat cards (`Figures`):** white cards (1px border, 16px corners), each with a 40px tinted icon square (12px
  corners) in a fixed order of tints: blue, amber, green, violet. The label is `text-small`, the number
  `text-figure`, and the hint `text-caption`. The "Key numbers" region and the "needs attention" cue stay.
- **Cards, badges, buttons (P2):** every screen uses the shared card, badge and button, so the pass is classes only:
  no navy remnants (`bg-ink`, `text-ink-*`, the band), no one-off radii, and status still a soft tint or a dot.
- **Dark mode:** every new token has a dark value, and AA holds.

## Kids look (K1)

All of it lives in `src/app/kids.css` (tokens and `kid-*` classes) and `src/components/kids/`. `globals.css` keeps the
scale, corners and colours above. It's decoration: nothing a person reads or taps depends on it, decorative parts are
`aria-hidden`, and floating glyphs come from CSS so they never join the page's text.
- **The opening:** numbers rush at the screen, fall into the middle and burst into the logo, which flies to the logo on
  the page while the page opens around it. About 5 seconds the first time on a device, about 1 second on each later
  visit, and never again inside a visit. On `/`, `/sign-in` and the app. A tap or any key skips it.
  `opening-script.ts` runs before the first paint so the page never flashes first, and its cover lifts by itself if the
  rest fails to load.
- **Less motion:** with `prefers-reduced-motion` there's no opening and nothing moves. The browser tests run that way
  (`playwright.config.ts`), except `tests/e2e/kids-look.spec.ts`.
- **Sidebar:** a floating blue panel (232px), the logo at 116px with the name under it, a coloured icon tile per link
  (`color` in `src/ui/config/nav.js`), gold counts, and a white account card. The selected link is a white pill with
  blue text. The pill is the link's own background, so it always ends where the link does. On a short screen the logo
  shrinks and the links scroll, so Alerts and Account stay in view.
- **Compact rail (tablet, 768–1023px wide; Javaris, 2026-12-13):** the same blue panel, about 83px (5.5rem on the 15px root; it grows with the text size) wide.
  Each link is its coloured icon tile with its own label under it at caption size, and its gold count on the tile's
  corner. The logo is the 56px disc without the name. Alerts and Account are icons (the account is its avatar), and
  their names stay for screen readers. The selected link is the same white pill. From 1024px the full sidebar
  returns.
- **Phone in landscape (R20, 2026-12-16; OSA's screenshots):** a screen under 500px tall and at least 560px wide. The
  compact rail, about 101px wide, puts the logo (a 40px disc), the links and Settings two across in 44px rows, with
  Alerts beside Account, so every link fits at every text size. There's no room for the names there: they stay for
  screen readers. The phone's menu (under 768px wide) is two across too, about 390px wide, and keeps the names. On a
  screen too short even for that, the links scroll by whole rows, and a fade at the edge shows there's more.
- **Phone (Javaris, 2026-12-16, option A):** the logo (56px) and name in the top row, with a menu button at top-left.
  There's no bottom bar: the menu button slides the full sidebar in from the left (the same links, colour tiles, gold
  counts, Alerts and Account) over a scrim. It closes when a link is picked, on a scrim tap and on Escape, and traps
  focus while open. With less motion it appears without sliding.
- **Marking up handed-in work (Javaris, 2026-12-16):** checking a hand-in is one full-screen view where she marks up
  and grades: the page as large as the screen allows, a page strip with Previous/Next, one compact floating toolbar
  (44px tools, three colours: red by default, blue and black, plus a yellow highlighter) and the grading panel (a side
  column in landscape, a bottom sheet in portrait). Her marks are a separate layer; the child's page is never changed.
  The saved state is calm: a small 'Saved' with a check, and a dot on each marked page. Tablet first.
- **Buttons and cards:** a chunky bottom edge. Buttons and tappable cards rise on hover and sink on press. Ghost
  buttons stay flat. A stat card's edge is its icon's colour.
- **Pages:** pale blue with soft colour in the corners and numbers drifting behind. Content springs in.
- **Pop-outs:** popovers and toasts spring open, and a drawer's contents rise in.
- **Handing in homework:** Brainy, stars that spin in, and one shower of numbers.
- **Avatars:** one of five pale tints by name, each at 4.5:1 or better.
- **Brainy:** the mascot drawn from the brain logo, on the landing hero, sign-in, the sidebar and the hand-in screen.
- **Landing and sign-in:** the logo at 56px in the header (40px under 480px wide), 168px in the hero, 88px on sign-in.
  The graph-paper hero and the highlight stay the landing page's only gradients.

## Auth screens (A1)

Match `docs/design/sign-in.html` on `/sign-in` (sign in and create account) and on the forced new-password screen.
The auth screens may use the landing page's exceptions: 700 titles, the graph-paper panel and the highlight,
both inline CSS gradients from the landing page's patterns.
- **Desktop:** split in two. On the left is a graph-paper panel with the brain logo and "Mentoring Minds
  Academy", the headline "Welcome back. Your child’s math, all in one place." with the highlight on "all in one
  place", three feature rows (Book and manage sessions; Homework and Vienne’s feedback; Progress and F.A.S.T.
  scores) with 20px line icons, and "← Back to mentoringmindsacademy.org" linking to `/`. The form is on the
  right, at most 380px wide.
- **Phone:** stacked, with the panel's logo and headline above the form and the feature rows left out.
- **Form:** visible labels above the fields that stay put while typing (no placeholder-only fields). The
  password has a Show/Hide toggle (`aria-pressed`) whose name never contains "password". Then "Forgot your
  password? Email Mrs. Elliott at mentoringminds3@gmail.com and she’ll reset it." (see Contact and footer line), "New family with an invite code?" with the existing
  Create an account button, "No code yet? Request an invite" linking to `/#request-invite`, and Privacy.
  Fields stay `text-field`.

## Landing page (L1)

The public page at `/` for signed-out visitors. Signed-in users still go straight to their home. It uses the
same tokens. It has the brain logo, a white background and navy text, and blue only on its buttons and links.
The sections, in order:
1. **Hero:** "Math tutoring for grades K-7 in Miami-Dade, with F.A.S.T. test prep", with **Get started** and
   **Sign in**.
2. **Services:**
   - 1-on-1 Tutoring: "Individual support for students who need extra help in a subject."
   - Small Groups: "Students practice and learn alongside their peers."
   - In-Home Tutoring: "For special circumstances."
   - Online Tutoring: "For special circumstances."
3. **Rates:**
   - $50 per hour.
   - Payment: cash, Zelle, Cash App, Apple Pay, and the Step Up For Students scholarship, which links to
     `https://www.stepupforstudents.org` in a new tab (`rel="noopener noreferrer"`).
4. **How it works:** three short steps.
5. **In person or online:** no place names.
6. **Request an invite:** the form from L2.

7. **Footer:** Privacy, Sign in, "© Mentoring Minds Academy", and the footer line (see Contact and footer line).

**Layout:** generous whitespace, content at most about 1080px wide, and phone first (one column on a phone).
The services are a quiet 2×2 grid, one column on phones. Each service gets one 18px line icon (lucide, 1.75
stroke): plain text, no cards and no shadows. There are no photos.

**Address and metadata:** the site is `https://mentoringmindsacademy.org`.
- `metadataBase` and the canonical URL use it.
- The title is "Mentoring Minds Academy: math tutoring K-7".
- The Open Graph image is text only, made with `next/og` in the brand colors: navy background, white Inter
  text, and one blue rule.

### Landing polish (L3)

From OSA's taste review of L1 (#136). The page should read like a business, not a docs page.
- **Hero:**
  - The headline is "Math tutoring for grades K–7 in Miami-Dade, with F.A.S.T. test prep", with an en dash in
    K–7, at `text-display`.
  - Under it is one subhead line: "One-on-one and small-group math tutoring with Vienne Elliott."
  - The hero sits on a full-width light-gray band (`--secondary`, flat, no gradient), and its content is
    balanced so the right half isn't empty.
- **Header:** the brain logo at about 44px, so the mark is legible, and a **Sign in** link at top right.
- **Rates:** one quiet bordered panel (1px `--border`, 8px corners, no shadow), with "$50" at `text-figure`
  and "per hour" at `text-small` beside it. The payment methods are a plain list, Step Up For Students linked
  as before.
- **Rhythm:** sections don't all repeat h2, text and a rule, and there are no `<hr>` dividers.
  - Services stay a 2×2 grid.
  - How it works shows numbered steps 1–3, each number in a light circle. These step markers may be round.
  - "In person or online" sits on a full-width light-gray band.
- **Width:** still about 1080px at most, with wide side gutters. No photos.

### Landing C (L4)

Javaris picked direction C, "Bright and clear", on 2026-11-27. The source of truth is the mockup,
`docs/design/landing-c.html`: match it section by section. **The landing page only** may break the app's rules
in these ways, and the app keeps its rules:
- **Type:** weight 700 for the hero and section titles, with the mockup's tight tracking. Inter, not the
  mockup's Plus Jakarta Sans.
- **Corners:** 24–32px on its panels and tiles, as in the mockup.
- **Patterns:** the graph-paper hero and the yellow highlight on "real confidence" are CSS gradients used as
  patterns. They're the only gradients allowed.
- **Colors:** the mockup's blue accent and its pastel tile colors become named landing tokens in
  `globals.css` (`--landing-*`), which only the landing page uses.

On top of the mockup:
- **Header:** the brain logo mark at 32px next to "Mentoring Minds Academy".
- **Icons:** the four trust tiles get 20px line icons (graduation cap, book, clipboard-check, badge-dollar)
  instead of letter badges. Each service card gets a photo instead of an icon (L5, below).
- **Kept as in the mockup:** the graph-paper hero with the highlight, and the pastel service tiles. (The sample
  progress card came off on 2026-12-09.) Also the pricing card with Step Up For Students
  linked to `https://www.stepupforstudents.org`, the three steps, and the dark "Ready to get started?" panel,
  which holds the real L2 form restyled, with its fields, labels and messages unchanged.
- **Phone:** hero padding 48px, trust tiles 2 per row, services 1 per row, and buttons full width.
- **"About Vienne":** stays out until Javaris sends the content.

### Service photos (L5)

Javaris, for Vienne, on 2026-11-27: "people, not symbols". Each of the four service cards shows a photo instead of
its line icon. They're illustrative scenes cropped from her Tutoring Services flyer, not her students or families,
in `public/landing/services/`.
- The photo spans the card's top at 2:1, `object-fit: cover`, clipped to the card's 24px top corners. The title and
  line follow on the pastel body, unchanged.
- `next/image`, statically imported (so it's served from `/_next/static`, which the proxy lets through signed
  out), with `sizes` for the 4/2/1-across grid, lazy-loaded.
- Alt text describes the scene, never a name or a place.
- These are the only photos in the app or on the page. Anything else stays photo-free.

### Open sign-up (J2, J3), closed on 2026-12-09

Javaris decided on 2026-11-27 that no invite code is needed to join.
**Closed on 2026-12-09 (Javaris, for the client):** Mrs. Elliott makes every sign-in, so /sign-in only signs in and says
"New family? Mrs. Elliott makes your sign-in." On the landing page, **Get started** goes to the "Questions? Message
Mrs. Elliott" form, and "How it works" reads 1 Message Mrs. Elliott, 2 Get your sign-in, 3 Book your first session.
Invite links (/join) still work. What follows is how it was:
- **Landing:** "How it works" reads 1 Create your account, 2 Add your child, 3 Book your first session. The header's
  and the hero's **Get started** go to `/sign-in?mode=new`. The dark panel's form becomes **"Questions? Message
  Vienne"** (same fields, "Send message"), with "Ready to start? Create your account" under it.
- **Sign-up:** an optional "Invite code (optional)" field. A parent with no children sees an **Add your child**
  step in the auth layout (first name and grade, one or more rows) with the existing invite-code form under "Have an
  invite code?".
- ~~New parents are ACTIVE~~. Replaced on 2026-12-01 by Invite links and approval below.

### Contact and footer line (2026-12-01)

Client request, approved by Javaris on 2026-12-01. Mrs. Elliott's public email, `mentoringminds3@gmail.com`
(`CONTACT_EMAIL` in `src/components/landing/site.ts`), is the only contact detail on the public pages: no phone,
no other email, no address. Links to it use `mailtoTutor(subject)`.
- **Landing:** the "Questions? Message Mrs. Elliott" panel adds "Prefer email? mentoringminds3@gmail.com" under
  "Send a request and we’ll reply within 48 hours."
- **Footers** (landing and `/privacy`): a line under the links, "Learn in person and online · $50 an hour"
  (`FOOTER_LINE`), then the email link.
- **Sign-in:** "Forgot your password? Email Mrs. Elliott at mentoringminds3@gmail.com and she’ll reset it.", the
  link's subject "Please reset my Mentoring Minds password".
- **Privacy → How to delete it:** "Ask Mrs. Elliott (in Messages, or at mentoringminds3@gmail.com), and she deletes…".

### Invite links and approval (2026-12-01)

Approved by Javaris on 2026-12-01. Invite links replace typed codes.
- **Invite drawer (Families):** parent name, email, "Mobile (optional)" (hint "Where Text it sends the link.")
  and the children. The button is **Create invite link**. Afterwards the link shows in a select-all box with
  **Email it** (Resend when it's set up, otherwise a mailto), **Text it** (`sms:`) and **Copy link**.
- **Invites tab:** "Send a new link" (the old link and code stop working) and "Cancel invite". No code is shown.
- **/join/<token>:** the auth layout ("Welcome."). The parent creates an account from the link (or signs in, or
  uses Google) and is ACTIVE with the children Mrs. Elliott planned. A spent link says "This link doesn’t work
  anymore" with the email.
- **Without a link:** a sign-up is PREVIEW ("Needs approval"). They add their children, then see a "You’re almost
  in" card until Mrs. Elliott presses **Approve** on their family page. An old invite code still works from the card.

## Privacy page (L1)

`/privacy` is plain language, with no legal boilerplate. It's linked from the landing footer and sign-in, and
Google's consent screen links to it too. It says:
- **What the app stores:** accounts (name, email; Google sign-in shares only those), children's first names and
  grades, sessions and Vienne's notes, homework and its photos, messages, FAST scores, and invite requests.
- **Who sees it:** Vienne, and each family only its own.
- **Where it lives:** Vercel and Neon, in the US.
- **How long:** invite requests are deleted after `REQUEST_KEEP_DAYS` (90).
- **How to delete:** a family or child is deleted on request (S23b). Backups clear within the restore window.

Javaris reviews the wording before launch.

## Checking it

Each restyle ticket adds a small source test for the files it owns:
- no `text-[Npx]`, `font-display`, `font-extrabold` or `rounded-full` on controls;
- no gradient, `chrome-*`, `glass`, `press-*` or `band` utility;
- only the scale's type tokens.

The browser suite then proves nothing a person reads or taps moved.
