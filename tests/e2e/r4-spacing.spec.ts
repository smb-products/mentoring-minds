import type { Locator, Page } from '@playwright/test';
import type { e2eDb } from './support/db';
import { expect, freshData, test } from './support/fixtures';
import { main } from './support/ui';

/**
 * R4: the spacing pass on Vienne's screens and the shared pieces. Vienne's account has Large text (the seed
 * gives her textSize LARGE, in production too), and at 390px wide that broke four places: the Resource page's
 * Details card ran off the screen, student names on the Assignment page wrapped, the phone message thread ran
 * under the bottom navigation, and the Assignment page's area tags showed when they should hide. At 1280 the
 * shared pieces get more room: the drawer footer, the AreaBars rows and the Figures grid.
 * The fixture fails any test that logs a console error.
 */
freshData();

type Db = ReturnType<typeof e2eDb>;
type TextSize = 'NORMAL' | 'LARGE' | 'XLARGE';
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

async function textSize(db: Db, size: TextSize) {
  await db.user.update({ where: { id: 'u_admin' }, data: { textSize: size } });
}

async function settle(page: Page, url: string, size: TextSize = 'LARGE') {
  await page.goto(url);
  await expect(page.locator('[aria-busy="true"]'), `${url} never finished loading`).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('#mm-root'), 'the text size reached the page').toHaveAttribute('data-text', size);
}

/**
 * Computed CSS lengths in rem. The app's root font is 15px (globals.css), so Tailwind's steps are rem-based:
 * gap-3 is 0.75rem (the check's "12px"), gap-4 / py-4 / space-y-4 are 1rem (its "16px").
 */
const inRem = (locator: Locator, props: string[]) =>
  locator.evaluate((el, props) => {
    const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const style = getComputedStyle(el);
    return props.map((p) => parseFloat(style.getPropertyValue(p)) / root);
  }, props);

async function box(locator: Locator) {
  const b = await locator.boundingBox();
  expect(b, 'element has no box').not.toBeNull();
  return b!;
}

/** How many lines a text node (or an element's first text node) takes: distinct line tops of its rects. */
const lines = (locator: Locator) =>
  locator.evaluate((el) => {
    const node = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim()) ?? el;
    const range = document.createRange();
    range.selectNodeContents(node);
    const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
    return tops.size;
  });

/** Nothing on the page scrolls sideways: the document, the body and the page's scrolling box. */
async function noSidewaysScroll(page: Page, url: string) {
  const widths = await page.evaluate(() => {
    const h1 = document.querySelector('main h1') ?? document.querySelector('h1');
    let scroller = h1?.parentElement ?? null;
    while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
    return [document.documentElement, document.body, scroller].filter(Boolean).map((el) => ({ scroll: el!.scrollWidth, client: el!.clientWidth }));
  });
  for (const w of widths) expect(w.scroll, `${url} scrolls sideways`).toBeLessThanOrEqual(w.client);
}

/** A graded book submission with answers, so the Assignment page has scores, stars and an Answers drawer. */
async function gradedBookWork(db: Db) {
  const subs = await db.submission.findMany({ where: { status: 'GRADED', assignment: { kind: 'BOOK' } }, orderBy: { id: 'asc' } });
  const sub = subs.find((s) => Array.isArray(s.answers) && s.answers.length > 0);
  expect(sub, 'the demo data has a graded book submission with answers').toBeTruthy();
  return sub!;
}

/** 11:00 AM in Vienne's time zone today, as a UTC Date. */
function elevenToday() {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()).split('-').map(Number);
  for (const utcHour of [15, 16]) {
    const at = new Date(Date.UTC(y, m - 1, d, utcHour));
    const hour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(at);
    if (Number(hour) === 11) return at;
  }
  throw new Error('could not place 11:00 AM in New York');
}

test.describe('at 390px with Large text', () => {
  test.use({ viewport: PHONE });
  test.beforeEach(async ({ db }) => textSize(db, 'LARGE'));

  test('the Resource page: the Details card stays inside the screen and nothing scrolls sideways', async ({ page, as, db }) => {
    const resource = await db.resource.findFirstOrThrow({ where: { deletedAt: null }, orderBy: { id: 'asc' } });
    await as('vienne');
    const url = `/admin/content/${resource.id}`;
    await settle(page, url);

    const details = main(page).locator('section', { has: page.getByRole('heading', { name: 'Details', exact: true }) });
    await expect(details).toBeVisible();
    const card = await box(details);
    expect(card.x, 'the Details card starts off the screen').toBeGreaterThanOrEqual(0);
    expect(card.x + card.width, 'the Details card runs past the right edge').toBeLessThanOrEqual(PHONE.width);

    // The Type options stay inside the card: they scroll or wrap there.
    const type = await box(details.getByRole('radiogroup', { name: 'Type' }));
    expect(type.x + type.width, 'the Type options run out of the card').toBeLessThanOrEqual(card.x + card.width + 0.5);
    await noSidewaysScroll(page, url);
  });

  test('the Assignment page: each student name and "Sent … ago" is one line, and the area tags are hidden', async ({ page, as, db }) => {
    const sub = await gradedBookWork(db);
    const subs = await db.submission.findMany({ where: { assignmentId: sub.assignmentId }, include: { student: true } });
    await as('vienne');
    const url = `/admin/assignments/${sub.assignmentId}`;
    await settle(page, url);

    const students = main(page).locator('section', { has: page.getByRole('heading', { name: 'Students', exact: true }) });
    for (const s of subs) {
      const name = students.getByText(`${s.student.firstName} ${s.student.lastName}`, { exact: true });
      await expect(name).toBeVisible();
      expect(await lines(name), `${s.student.firstName}'s name wraps`).toBe(1);
    }
    const sent = students.getByText(/^Sent .+ ago/);
    expect(await sent.count(), 'someone has handed work in').toBeGreaterThan(0);
    for (const p of await sent.all()) expect(await lines(p), `"${await p.textContent()}" wraps`).toBe(1);
    await noSidewaysScroll(page, url);

    await students.getByRole('button', { name: 'Answers' }).first().click();
    const drawer = page.getByRole('dialog', { name: /’s answers$/ });
    await expect(drawer).toBeVisible();
    const tags = drawer.locator('li [title]');
    expect(await tags.count(), 'the answers have area tags').toBeGreaterThan(0);
    for (const tag of await tags.all()) await expect(tag).toBeHidden();
  });

  for (const size of ['NORMAL', 'LARGE', 'XLARGE'] as const) {
    test(`the phone message thread: the reply box and Send end on the screen (${size} text)`, async ({ page, as, db }) => {
      await textSize(db, size);
      const conversation = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_ana' } });
      await as('vienne');
      await settle(page, `/admin/messages/${conversation.id}`, size);

      const reply = page.getByRole('textbox', { name: 'Message' });
      const send = page.getByRole('button', { name: 'Send' });
      await expect(reply).toBeVisible();
      await expect(send).toBeVisible();
      // R11: no bottom bar on a phone, so they end at or above the bottom of the screen.
      const bottom = page.viewportSize()!.height;
      for (const [what, el] of [['reply box', reply], ['Send', send]] as const) {
        const b = await box(el);
        expect(b.y + b.height, `the ${what} runs off the bottom of the screen`).toBeLessThanOrEqual(bottom + 0.5);
        expect(b.y, `the ${what} is above the screen`).toBeGreaterThanOrEqual(0);
      }
    });
  }

  test("a session row's time is one line", async ({ page, as, db }) => {
    const student = await db.student.findFirstOrThrow({ where: { parentId: 'u_ana' }, orderBy: { id: 'asc' } });
    const startsAt = elevenToday();
    await db.session.create({
      data: { studentId: student.id, subjectId: 'sub_math', mode: 'VIDEO', requestedById: 'u_ana', startsAt, endsAt: new Date(+startsAt + 3_600_000), durationMin: 60, status: 'CONFIRMED', confirmedAt: new Date() },
    });
    await as('vienne');
    await settle(page, '/admin/today');

    const times = main(page).getByText('11:00 AM', { exact: true });
    expect(await times.count(), 'the 11:00 AM session shows').toBeGreaterThan(0);
    for (const t of await times.all()) if (await t.isVisible()) expect(await lines(t), '"11:00 AM" wraps').toBe(1);
  });
});

test.describe('at 1280px', () => {
  test.use({ viewport: DESKTOP });
  test.beforeEach(async ({ db }) => textSize(db, 'LARGE'));

  test('the Figures grid and the drawer footer get more room', async ({ page, as }) => {
    await as('vienne');
    await settle(page, '/admin/families');

    const figures = main(page).getByRole('region', { name: 'Key numbers' });
    await expect(figures).toBeVisible();
    // gap-3 on a phone, @3xl/page:gap-4 here, as before (amend: the check's 12px is the phone gap).
    expect(await inRem(figures, ['row-gap', 'column-gap'])).toEqual([1, 1]);

    await page.getByRole('button', { name: 'Invite family' }).first().click();
    const drawer = page.getByRole('dialog', { name: 'Invite a family' });
    await expect(drawer).toBeVisible();
    const footer = drawer.getByRole('button', { name: 'Cancel' }).locator('..');
    expect(await inRem(footer, ['padding-top', 'padding-bottom'])).toEqual([1, 1]);
    const header = drawer.getByRole('heading', { name: 'Invite a family' }).locator('../..');
    expect(await inRem(header, ['padding-top', 'padding-bottom'])).toEqual([1.25, 1]);
  });

  test('the AreaBars rows are 16px apart, and the Answers drawer shows area tags', async ({ page, as, db }) => {
    const sub = await gradedBookWork(db);
    await as('vienne');
    await settle(page, `/admin/assignments/${sub.assignmentId}`);

    const rows = main(page).locator('section', { has: page.getByRole('heading', { name: 'By area', exact: true }) }).locator('ul > li');
    expect(await rows.count(), 'the By area card has two or more rows').toBeGreaterThan(1);
    // space-y-4 puts the margin on one side of each pair; add both sides.
    const [below] = await inRem(rows.nth(0), ['margin-bottom']);
    const [above] = await inRem(rows.nth(1), ['margin-top']);
    expect(below + above).toBe(1);
    expect(await inRem(rows.first().getByRole('img'), ['margin-top'])).toEqual([0.5]);

    await main(page).getByRole('button', { name: 'Answers' }).first().click();
    const drawer = page.getByRole('dialog', { name: /’s answers$/ });
    await expect(drawer.locator('li [title]').first()).toBeVisible();
  });
});

test.describe('the Figures grid on a phone', () => {
  test.use({ viewport: PHONE });

  test('is 12px apart', async ({ page, as, db }) => {
    await textSize(db, 'LARGE');
    await as('vienne');
    await settle(page, '/admin/families');
    const figures = main(page).getByRole('region', { name: 'Key numbers' });
    expect(await inRem(figures, ['row-gap', 'column-gap'])).toEqual([0.75, 0.75]);
  });
});
