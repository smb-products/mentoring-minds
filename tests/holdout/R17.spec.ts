/**
 * R17 holdouts: Vienne's Today on a phone with what its spec didn't have (a video call on now, three children to check,
 * a child waiting on the book, FAST with no dates and with dates far off), and nobody but Vienne sees any of it.
 */
import type { Page } from '@playwright/test';
import type { e2eDb } from '../e2e/support/db';
import { expect, freshData, signInNewParent, test } from '../e2e/support/fixtures';
import { main } from '../e2e/support/ui';

freshData();

type Db = ReturnType<typeof e2eDb>;

const long = (word: string, length = 40) => word.repeat(length).slice(0, length);
const LAST = long('Villavicencio');
const PARENT = long('Wilhelmina', 80);
const KIDS = [long('Maximiliana'), long('Bartholomew'), long('Anastasia')];
const CALL = 'https://meet.example.com/r17-private-room';

/** Three children with long unbroken names: each has work to check; one is on a video call now and asks for another. */
async function bigFamily(db: Db) {
  const now = Date.now();
  await db.session.updateMany({ data: { status: 'CANCELLED' } });
  await db.submission.updateMany({ where: { status: 'SUBMITTED' }, data: { status: 'GRADED' } });
  const parent = await db.user.create({ data: { email: `r17h-${now}-${Math.random().toString(36).slice(2, 7)}@example.com`, name: PARENT, role: 'PARENT', status: 'ACTIVE', emailVerified: new Date() } });
  const assignment = await db.assignment.create({
    data: { title: long('Multiplication', 120), kind: 'PRACTICE', subjectId: 'sub_math', needsHandIn: true, resourceId: 'res_hundred_chart', dueAt: new Date(now + 3 * 86_400_000) },
  });
  const ids: string[] = [];
  for (const firstName of KIDS) {
    const child = await db.student.create({ data: { parentId: parent.id, firstName, lastName: LAST, grade: 3, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } } });
    ids.push(child.id);
    await db.submission.create({
      data: { assignmentId: assignment.id, studentId: child.id, status: 'SUBMITTED', submittedAt: new Date(), submittedById: parent.id, photos: [{ number: 1, fileId: 'fa_lucia_work' }] },
    });
  }
  const video = (minutes: number, status: 'CONFIRMED' | 'REQUESTED') => {
    const startsAt = new Date(now + minutes * 60_000);
    return {
      studentId: ids[0], subjectId: 'sub_math', mode: 'VIDEO' as const, requestedById: parent.id, startsAt, endsAt: new Date(+startsAt + 3_600_000), durationMin: 60, status,
      ...(status === 'CONFIRMED' ? { confirmedAt: new Date(), meetingUrl: CALL } : {}),
    };
  };
  // On now: started 5 minutes ago, unless that is still yesterday in Miami (Today lists only today's sessions there),
  // then starting in a minute; the call opens joinOpensMin (15) before its start, so either way it's Join call (T4).
  const miami = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(t));
  await db.session.create({ data: video(miami(now - 5 * 60_000) === miami(now) ? -5 : 1, 'CONFIRMED') });
  await db.session.create({ data: video(72 * 60, 'REQUESTED') });
}

/** What on Today runs sideways: the page, its column, or words past the card they're in. */
const tooWide = (page: Page) =>
  main(page).evaluate((el) => {
    const out: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth) out.push(`document: ${doc.scrollWidth} in ${doc.clientWidth}`);
    for (const c of [el, ...el.querySelectorAll<HTMLElement>('*')]) {
      if (/auto|scroll/.test(getComputedStyle(c).overflowY) && c.scrollWidth > c.clientWidth) out.push(`column: ${c.scrollWidth} in ${c.clientWidth}`);
    }
    for (const card of el.querySelectorAll('section, [role=region] > *')) {
      const edge = card.getBoundingClientRect();
      if (edge.right > window.innerWidth + 0.5) out.push(`card past the screen: ${edge.right}`);
      const words = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      for (let t = words.nextNode(); t; t = words.nextNode()) {
        if (!t.textContent?.trim() || t.parentElement?.closest('.sr-only, .truncate')) continue;
        const range = document.createRange();
        range.selectNodeContents(t);
        for (const r of range.getClientRects()) {
          if (r.width && (r.right > edge.right + 0.5 || r.left < edge.left - 0.5)) out.push(`"${t.textContent.slice(0, 40)}": ${r.left} to ${r.right}, card ${edge.left} to ${edge.right}`);
        }
      }
    }
    return out;
  });

for (const [width, height, size] of [[390, 844, 'XLARGE'], [320, 640, 'LARGE']] as const) {
  test(`at ${width}×${height} in ${size}, a video call on now, three to check and FAST near or unset all fit`, async ({ page, as, db }) => {
    await bigFamily(db);
    await db.user.update({ where: { id: 'u_admin' }, data: { textSize: size } });
    const { fastWindows } = await db.settings.findFirstOrThrow();
    await db.settings.updateMany({ data: { fastWindows: [] } });
    await page.setViewportSize({ width, height });
    await as('vienne');
    await page.goto('/admin/today');
    await expect(page.locator('#mm-root')).toHaveAttribute('data-text', size);
    await expect(main(page).getByRole('button', { name: 'Join call' })).toBeVisible();
    await expect(main(page).getByText('Add testing dates in Settings')).toBeVisible();
    for (const kid of KIDS) await expect(main(page).getByText(kid).first()).toBeVisible();
    await expect.poll(() => tooWide(page), { message: 'too wide on Today' }).toEqual([]);

    // Testing dates far off: the longest count of days the figure shows.
    const day = 86_400_000;
    await db.settings.updateMany({ data: { fastWindows: [{ window: 'PM3', schoolYear: '2026–27', startsAt: new Date(Date.now() + 300 * day).toISOString(), endsAt: new Date(Date.now() + 320 * day).toISOString() }] } });
    await page.reload();
    await expect(main(page).getByText('FAST PM3')).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Join call' })).toBeVisible();
    await expect.poll(() => tooWide(page), { message: 'too wide with FAST dates' }).toEqual([]);
    await db.settings.updateMany({ data: { fastWindows: fastWindows as object[] } });
  });
}

test('Ana, Grace, a preview parent and a signed-out visitor get none of the names on Vienne’s Today', async ({ browser, db }) => {
  await bigFamily(db);
  for (const who of ['ana', 'grace', 'preview', 'signed out'] as const) {
    const context = await browser.newContext({ timezoneId: 'America/New_York', viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const bodies: Promise<string>[] = [];
    page.on('response', (r) => bodies.push(r.text().catch(() => '')));
    if (who === 'preview') await signInNewParent(page, 'Paula Preview', `r17h-preview-${Date.now()}@example.com`);
    if (who === 'ana' || who === 'grace') {
      await page.goto('/sign-in');
      await page.locator('input[name=email]').fill(who === 'ana' ? 'ana.mendoza@example.com' : 'grace.kim@example.com');
      const { DEMO_PASSWORD } = await import('../../prisma/data');
      await page.locator('input[name=password]').fill(DEMO_PASSWORD);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.waitForURL('**/parent/home');
    }
    await page.goto('/admin/today');
    await page.waitForURL((url) => !url.pathname.startsWith('/admin'));
    await page.waitForLoadState('networkidle');
    const seen = (await page.content()) + (await Promise.all(bodies)).join('\n');
    for (const secret of [...KIDS, PARENT, LAST, CALL]) expect(seen.includes(secret), `${who} got ${secret.slice(0, 20)}`).toBe(false);
    await context.close();
  }
});
