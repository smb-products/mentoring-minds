import type { Page } from '@playwright/test';
import type { e2eDb } from './support/db';
import { expect, freshData, test } from './support/fixtures';
import { main } from './support/ui';

/**
 * R17: Vienne's Today fits a phone at every text size. Long names and titles are cut with their full text in a title
 * (or wrap), buttons wrap to a new line, and no card is wider than its column.
 * The fixture fails any test that logs a console error.
 */
freshData();

type Db = ReturnType<typeof e2eDb>;
type TextSize = 'NORMAL' | 'LARGE' | 'XLARGE';

const FIRST = 'Maximiliana-Guadalupe';
const LAST = 'Fernandez-Villavicencio Montemayor';
const CHILD = `${FIRST} ${LAST}`;
const PARENT = `Wilhelmina ${LAST}`;
const TITLE = 'Multiplication and division word problems, practice pages 112 to 118';
const ADDRESS = '12345 Southwest Ponce de Leon Boulevard, Apartment 1204, Coral Gables';
const LONG = { first: FIRST, last: LAST, parent: PARENT, title: TITLE, address: ADDRESS, note: 'Could we start with fractions, please? The test is on Friday.' };

/** Nothing to break at, each as long as its form allows. */
const unbroken = (word: string, length: number) => word.repeat(length).slice(0, length);
const UNBROKEN: typeof LONG = {
  first: unbroken('Maximiliana', 40),
  last: unbroken('Montemayor', 40),
  parent: unbroken('Wilhelmina', 80),
  title: unbroken('Multiplication', 120),
  address: unbroken('Boulevard', 200),
  note: `Please see https://example.com/${unbroken('worksheet', 120)}`,
};

/** A family with a long name: a request, a hand-in to grade, a session on now, one later this week, and no book yet. */
async function longFamily(db: Db, who = LONG) {
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const parent = await db.user.create({ data: { email: `r17-${tag}@example.com`, name: who.parent, role: 'PARENT', status: 'ACTIVE', emailVerified: new Date() } });
  const child = await db.student.create({
    data: { parentId: parent.id, firstName: who.first, lastName: who.last, grade: 3, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } },
  });
  const now = Date.now();
  const session = (inHours: number, status: 'REQUESTED' | 'CONFIRMED' | 'COMPLETED' | 'NO_SHOW') => {
    const startsAt = new Date(now + inHours * 3_600_000);
    return {
      studentId: child.id, subjectId: 'sub_math', mode: 'IN_PERSON' as const, locationId: 'loc_home', address: who.address, requestedById: parent.id,
      startsAt, endsAt: new Date(+startsAt + 3_600_000), durationMin: 60, status,
      ...(status === 'REQUESTED' ? { parentNote: who.note } : { confirmedAt: new Date() }),
    };
  };
  // Only this family's sessions, so every list on Today shows the long names.
  await db.session.updateMany({ where: { status: { in: ['CONFIRMED', 'REQUESTED', 'COMPLETED', 'NO_SHOW'] } }, data: { status: 'CANCELLED' } });
  // Near midnight in Miami some of these fall on another day, and the rest still show.
  await db.session.create({ data: session(-2, 'COMPLETED') });
  await db.session.create({ data: session(-1, 'NO_SHOW') });
  await db.session.create({ data: session(1, 'CONFIRMED') });
  await db.session.create({ data: session(0, 'CONFIRMED') });
  await db.session.create({ data: session(48, 'CONFIRMED') });
  await db.session.create({ data: session(96, 'REQUESTED') });

  const assignment = await db.assignment.create({
    data: { title: who.title, kind: 'PRACTICE', subjectId: 'sub_math', needsHandIn: true, resourceId: 'res_hundred_chart', dueAt: new Date(now + 3 * 86_400_000) },
  });
  await db.submission.create({
    data: { assignmentId: assignment.id, studentId: child.id, status: 'SUBMITTED', submittedAt: new Date(), submittedById: parent.id, photos: [{ number: 1, fileId: 'fa_lucia_work' }] },
  });
}

/** Nothing booked, asked for or handed in. */
async function emptyToday(db: Db) {
  await db.session.updateMany({ data: { status: 'CANCELLED' } });
  await db.submission.updateMany({ where: { status: 'SUBMITTED' }, data: { status: 'GRADED' } });
}

const card = (page: Page, title: string) => main(page).locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const figures = (page: Page) => main(page).getByRole('region', { name: 'Key numbers' });

/** Whatever on Today is too wide: the document, the scrolling column, a card past the screen, or something past its card. */
const tooWide = (page: Page) =>
  main(page).evaluate((el) => {
    const out: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth) out.push(`document: ${doc.scrollWidth} in ${doc.clientWidth}`);
    const columns = [el, ...el.querySelectorAll<HTMLElement>('*')].filter((n) => /auto|scroll/.test(getComputedStyle(n).overflowY));
    if (!columns.length) out.push('no scrolling column found');
    for (const c of columns) if (c.scrollWidth > c.clientWidth) out.push(`column: ${c.scrollWidth} in ${c.clientWidth}`);

    const name = (n: Element) => `<${n.tagName.toLowerCase()}> "${(n.textContent ?? '').trim().slice(0, 40)}"`;
    const cards = [...el.querySelectorAll('section, [role=region] > *')];
    if (cards.length < 8) out.push(`only ${cards.length} cards`);
    for (const c of cards) {
      const edge = c.getBoundingClientRect();
      if (edge.left < -0.5 || edge.right > window.innerWidth + 0.5) out.push(`card ${name(c)}: ${edge.left} to ${edge.right} of ${window.innerWidth}`);
      for (const n of c.querySelectorAll('*')) {
        // Text for screen readers only, and what a truncated line cuts off, aren't seen.
        if (n.closest('.sr-only') || n.parentElement?.closest('.truncate')) continue;
        const r = n.getBoundingClientRect();
        if (r.width && (r.right > edge.right + 0.5 || r.left < edge.left - 0.5)) out.push(`${name(n)}: ${r.left} to ${r.right}, card ${edge.left} to ${edge.right}`);
      }
      // The words themselves: a long one can run out of a box that fits.
      const words = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
      for (let t = words.nextNode(); t; t = words.nextNode()) {
        if (!t.textContent?.trim() || t.parentElement?.closest('.sr-only, .truncate')) continue;
        const range = document.createRange();
        range.selectNodeContents(t);
        for (const r of range.getClientRects()) {
          if (r.width && (r.right > edge.right + 0.5 || r.left < edge.left - 0.5)) out.push(`text "${t.textContent.slice(0, 40)}": ${r.left} to ${r.right}, card ${edge.left} to ${edge.right}`);
        }
      }
    }
    // A line that's cut off has its full text in a title, on itself or around it.
    for (const n of el.querySelectorAll<HTMLElement>('.truncate')) {
      if (n.scrollWidth <= n.clientWidth) continue;
      const title = n.closest('[title]')?.getAttribute('title') ?? '';
      if (!title.includes((n.textContent ?? '').trim())) out.push(`cut off with no title: ${name(n)}`);
    }
    return out;
  });

const SCREENS: [width: number, height: number, size: TextSize][] = [
  [390, 844, 'NORMAL'],
  [390, 844, 'LARGE'],
  [390, 844, 'XLARGE'],
  [320, 640, 'LARGE'],
];

for (const [width, height, size] of SCREENS) {
  test(`at ${width}×${height} in ${size} text, nothing on Today is wider than its column`, async ({ page, as, db }) => {
    await longFamily(db);
    await db.user.update({ where: { id: 'u_admin' }, data: { textSize: size } });
    await page.setViewportSize({ width, height });
    await as('vienne');
    await page.goto('/admin/today');
    await expect(page.locator('#mm-root'), 'the text size reached the page').toHaveAttribute('data-text', size);

    const requests = card(page, 'Requests');
    const grade = card(page, 'To grade');
    await expect(requests.getByText(CHILD, { exact: true })).toBeVisible();
    await expect(grade.getByText(TITLE, { exact: true }).first()).toBeVisible();
    await expect.poll(() => tooWide(page), { message: 'too wide on Today' }).toEqual([]);

    // The request's buttons are whole, inside the card, and still work.
    const edge = (await requests.boundingBox())!;
    for (const name of ['Decline', 'Confirm']) {
      const b = (await requests.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(b.x, `${name} starts inside the card`).toBeGreaterThanOrEqual(edge.x);
      expect(b.x + b.width, `${name} ends inside the card`).toBeLessThanOrEqual(edge.x + edge.width);
    }
    await requests.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(requests.getByText('No requests waiting')).toBeVisible();
  });

  test(`at ${width}×${height} in ${size} text, unbroken words as long as the forms allow stay inside their cards`, async ({ page, as, db }) => {
    await emptyToday(db);
    await longFamily(db, UNBROKEN);
    await db.user.update({ where: { id: 'u_admin' }, data: { textSize: size } });
    await page.setViewportSize({ width, height });
    await as('vienne');
    await page.goto('/admin/today');
    await expect(page.locator('#mm-root'), 'the text size reached the page').toHaveAttribute('data-text', size);

    // Who asked, their note and the child to check wrap, so they read in full.
    const requests = card(page, 'Requests');
    await expect(requests.getByText(`by ${UNBROKEN.parent}`)).toBeVisible();
    await expect(requests.getByText(UNBROKEN.note)).toBeVisible();
    await expect(figures(page).getByText(UNBROKEN.first, { exact: true })).toBeVisible();
    await expect.poll(() => tooWide(page), { message: 'too wide on Today' }).toEqual([]);
  });

  test(`at ${width}×${height} in ${size} text, an ordinary longer first name stays inside To check, and an empty Today fits`, async ({ page, as, db }) => {
    await emptyToday(db);
    await longFamily(db, { ...LONG, first: 'Oluwadamilare', last: 'Adeyemi', parent: 'Funmi Adeyemi' });
    await db.user.update({ where: { id: 'u_admin' }, data: { textSize: size } });
    await page.setViewportSize({ width, height });
    await as('vienne');
    await page.goto('/admin/today');
    await expect(page.locator('#mm-root'), 'the text size reached the page').toHaveAttribute('data-text', size);
    await expect(figures(page).getByText('Oluwadamilare', { exact: true })).toBeVisible();
    await expect.poll(() => tooWide(page), { message: 'too wide on Today' }).toEqual([]);

    await emptyToday(db);
    await page.reload();
    for (const text of ['No requests waiting', 'All caught up', 'Nothing booked today']) await expect(main(page).getByText(text).first()).toBeVisible();
    await expect.poll(() => tooWide(page), { message: 'too wide on an empty Today' }).toEqual([]);
  });
}
