import type { Page } from '@playwright/test';
import type { e2eDb } from '../../tests/e2e/support/db';
import { expect, freshData, openAs, test } from '../../tests/e2e/support/fixtures';
import { main } from '../../tests/e2e/support/ui';

/**
 * R17 holdouts: names, a title and an address with no space to break at (as long as the forms allow) don't push Today
 * sideways, nor does an empty Today, and a family never gets the page.
 */
freshData();

type Db = ReturnType<typeof e2eDb>;
const FIRST = 'Bartholomewmaximiliannicodemusalexander'; // the forms take 40
const LAST = 'Wolfeschlegelsteinhausenbergerdorffson';
const TITLE = 'Multiplicationanddivisionwordproblemspracticepagesonehundredtwelve';
const SCREENS = [
  [390, 844, 'XLARGE'],
  [320, 640, 'LARGE'],
] as const;

async function quiet(db: Db) {
  await db.session.updateMany({ where: { status: { in: ['CONFIRMED', 'REQUESTED', 'COMPLETED', 'NO_SHOW'] } }, data: { status: 'CANCELLED' } });
  await db.submission.updateMany({ where: { status: 'SUBMITTED' }, data: { status: 'GRADED' } });
}

/** Text or controls that show past their card or the screen, and any sideways scroll. */
const tooWide = (page: Page) =>
  main(page).evaluate((el) => {
    const out: string[] = [];
    for (const c of [document.documentElement, el, ...el.querySelectorAll<HTMLElement>('*')]) {
      const scrolls = c === document.documentElement || /auto|scroll/.test(getComputedStyle(c).overflowY);
      if (scrolls && c.scrollWidth > c.clientWidth) out.push(`scrolls sideways: ${c.scrollWidth} in ${c.clientWidth}`);
    }
    for (const card of el.querySelectorAll('section, [role=region] > *')) {
      const edge = card.getBoundingClientRect();
      const check = (r: DOMRect, what: string) => {
        if (r.width && (r.left < Math.max(edge.left, 0) - 0.5 || r.right > Math.min(edge.right, window.innerWidth) + 0.5)) out.push(`${what}: ${r.left} to ${r.right}, card ${edge.left} to ${edge.right}`);
      };
      check(edge, 'card');
      for (const b of card.querySelectorAll('button, a')) check(b.getBoundingClientRect(), `control "${b.textContent?.slice(0, 30)}"`);
      const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        if (!node.textContent?.trim() || node.parentElement?.closest('.sr-only, .truncate')) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) check(r, `text "${node.textContent.slice(0, 30)}"`);
      }
    }
    return out;
  });

async function today(page: Page, db: Db, size: 'LARGE' | 'XLARGE') {
  await db.user.update({ where: { id: 'u_admin' }, data: { textSize: size } });
  await page.goto('/admin/today');
  await expect(page.locator('#mm-root')).toHaveAttribute('data-text', size);
}

for (const [width, height, size] of SCREENS) {
  // Empty first: the long family below stays in the database.
  test(`an empty Today fits at ${width} in ${size}`, async ({ page, as, db }) => {
    await quiet(db);
    await page.setViewportSize({ width, height });
    await as('vienne');
    await today(page, db, size);
    for (const text of ['No requests waiting', 'All caught up', 'Nothing booked today']) await expect(main(page).getByText(text).first()).toBeVisible();
    await expect.poll(() => tooWide(page)).toEqual([]);
  });

  test(`unbroken long names, title and address fit at ${width} in ${size}`, async ({ page, as, db }) => {
    await quiet(db);
    const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const parent = await db.user.create({ data: { email: `hr17-${tag}@example.com`, name: `${FIRST}${LAST}`, role: 'PARENT', status: 'ACTIVE', emailVerified: new Date() } });
    const child = await db.student.create({ data: { parentId: parent.id, firstName: FIRST, lastName: LAST, grade: 3, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } } });
    for (const [hours, status] of [[-1, 'CONFIRMED'], [0, 'CONFIRMED'], [48, 'CONFIRMED'], [96, 'REQUESTED']] as const) {
      const startsAt = new Date(Date.now() + hours * 3_600_000);
      await db.session.create({
        data: { studentId: child.id, subjectId: 'sub_math', mode: 'IN_PERSON', locationId: 'loc_home', address: `12345${LAST}Boulevard`, requestedById: parent.id, startsAt, endsAt: new Date(+startsAt + 3_600_000), durationMin: 60, status, ...(status === 'CONFIRMED' ? { confirmedAt: new Date() } : {}) },
      });
    }
    const assignment = await db.assignment.create({ data: { title: TITLE, kind: 'PRACTICE', subjectId: 'sub_math', needsHandIn: true, resourceId: 'res_hundred_chart', dueAt: new Date(Date.now() + 3 * 86_400_000) } });
    await db.submission.create({ data: { assignmentId: assignment.id, studentId: child.id, status: 'SUBMITTED', submittedAt: new Date(), submittedById: parent.id, photos: [{ number: 1, fileId: 'fa_lucia_work' }] } });

    await page.setViewportSize({ width, height });
    await as('vienne');
    await today(page, db, size);
    await expect(main(page).getByRole('button', { name: 'Confirm', exact: true })).toBeVisible();
    await expect(main(page).getByText(TITLE).first()).toBeVisible();
    await expect.poll(() => tooWide(page)).toEqual([]);
  });
}

test('an ordinary longer first name stays inside the To check figure at 390 in XLARGE', async ({ page, as, db }) => {
  await quiet(db);
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const parent = await db.user.create({ data: { email: `hr17-${tag}@example.com`, name: 'Funmi Adeyemi', role: 'PARENT', status: 'ACTIVE', emailVerified: new Date() } });
  const child = await db.student.create({ data: { parentId: parent.id, firstName: 'Oluwadamilare', lastName: 'Adeyemi', grade: 3, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } } });
  const assignment = await db.assignment.create({ data: { title: 'Fractions', kind: 'PRACTICE', subjectId: 'sub_math', needsHandIn: true, resourceId: 'res_hundred_chart', dueAt: new Date(Date.now() + 3 * 86_400_000) } });
  await db.submission.create({ data: { assignmentId: assignment.id, studentId: child.id, status: 'SUBMITTED', submittedAt: new Date(), submittedById: parent.id, photos: [{ number: 1, fileId: 'fa_lucia_work' }] } });

  await page.setViewportSize({ width: 390, height: 844 });
  await as('vienne');
  await today(page, db, 'XLARGE');
  await expect(main(page).getByText('Oluwadamilare', { exact: true })).toBeVisible();
  await expect.poll(() => tooWide(page)).toEqual([]);
});

test('a parent, a PREVIEW parent and someone signed out never get Today', async ({ browser }) => {
  for (const who of ['ana', 'tom'] as const) {
    const other = await openAs(browser, who);
    await other.page.goto('/admin/today');
    await other.page.waitForURL((u) => !u.pathname.startsWith('/admin'));
    await expect(other.page.getByText('Families waiting on your answer.')).toHaveCount(0);
    await other.close();
  }
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/admin/today');
  await page.waitForURL('**/sign-in**');
  await context.close();
});
