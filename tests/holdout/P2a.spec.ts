/**
 * P2a holdouts: the restyled parent screens hold for the parents the P2a spec doesn't open (two children, no
 * book, a preview account) and with nothing to show; a video link stays out of the session drawer before the
 * join window; and the shared message thread reads in light and dark on both sides.
 */
import type { Locator, Page } from '@playwright/test';
import { MEETING_URL } from '../../prisma/demo/seed';
import type { e2eDb } from '../../tests/e2e/support/db';
import { expect, freshData, openAs, test } from '../../tests/e2e/support/fixtures';
import { chooseChild, main, openAccount, waitingForApproval } from '../../tests/e2e/support/ui';

freshData();

const SCREENS = ['/parent/home', '/parent/sessions', '/parent/learning', '/parent/progress', '/parent/messages'];

async function settle(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('[aria-busy="true"]'), url).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
}

/** What scrolls sideways: the document, or the page's own vertical scroller. */
const sideways = (page: Page) =>
  page.evaluate(() => {
    let scroller = document.querySelector('main h1')?.parentElement ?? null;
    while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
    return [document.documentElement, document.body, scroller].filter((el) => el && el.scrollWidth > el.clientWidth).map((el) => `${el!.tagName} ${el!.scrollWidth} > ${el!.clientWidth}`);
  });

/** Cards that aren't the 16px card, and navy blocks, in the page content. */
const offStyle = (page: Page) =>
  main(page).evaluate((root) => {
    const bad: string[] = [];
    for (const el of root.querySelectorAll('*')) {
      const s = getComputedStyle(el);
      if (el.matches('section.bg-card.border') && s.borderTopLeftRadius !== '16px') bad.push(`corners ${s.borderTopLeftRadius}: ${el.textContent?.slice(0, 40)}`);
      const m = s.backgroundColor.match(/^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/);
      if (m && Number(m[4] ?? 1) >= 0.5 && 0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3] < 60) bad.push(`navy ${s.backgroundColor}: ${String(el.className).slice(0, 60)}`);
    }
    return bad;
  });

/** Everything of one family goes: nothing booked, no homework, no report, no results, no messages. */
async function nothingYet(db: ReturnType<typeof e2eDb>, parentId: string) {
  const mine = { student: { parentId } };
  await db.session.deleteMany({ where: mine });
  await db.redoItem.deleteMany({ where: mine });
  await db.submission.deleteMany({ where: mine });
  await db.progressReport.deleteMany({ where: mine });
  await db.fastResult.deleteMany({ where: mine });
  await db.message.deleteMany({ where: { conversation: { parentId } } });
  await db.notification.deleteMany({ where: { userId: parentId } });
}

test('two children, no book, preview, and nothing yet: each parent screen fits 390px, in the new style, with only that family; signed out sees none', async ({ browser, page, db }) => {
  test.setTimeout(300_000);
  await waitingForApproval(db); // Tom: a preview parent with a child, so the locked app (2026-12-01; with none, the Add your child step)
  await db.student.updateMany({ data: { adminNotes: 'HOLDOUT-ADMIN-NOTE' } });
  await nothingYet(db, 'u_daniel');

  for (const [who, others] of [
    ['ana', /Grace Kim|\bNoah\b|\bSofia\b|\bJordan\b|Tom Hughes/],
    ['keisha', /Grace Kim|\bNoah\b|\bSofia\b|\bMateo\b|\bLucia\b|Ana Mendoza|Tom Hughes/],
    ['tom', /Grace Kim|\bNoah\b|\bSofia\b|\bMateo\b|\bJordan\b|Ana Mendoza/],
    ['daniel', /Grace Kim|\bNoah\b|\bMateo\b|\bJordan\b|Ana Mendoza|Tom Hughes/],
  ] as const) {
    const s = await openAs(browser, who, { viewport: { width: 390, height: 844 } });
    for (const url of SCREENS) {
      await settle(s.page, url);
      expect.soft(await sideways(s.page), `${who} ${url} scrolls sideways`).toEqual([]);
      expect.soft(await offStyle(s.page), `${who} ${url}`).toEqual([]);
      const html = await s.page.content();
      expect.soft(html, `${who} ${url}`).not.toMatch(others);
      expect.soft(html, `${who} ${url}`).not.toContain('HOLDOUT-ADMIN-NOTE');
      expect.soft(html, `${who} ${url}`).not.toContain(MEETING_URL);
    }
    if (who === 'ana') {
      await settle(s.page, '/parent/home');
      await chooseChild(s.page, 'Lucia');
      await s.page.waitForLoadState('networkidle');
      expect(await sideways(s.page), 'Lucia’s Home').toEqual([]);
    }
    expect(s.errors).toEqual([]);
    await s.close();
  }

  for (const url of SCREENS) {
    await page.goto(url);
    await expect(page, url).toHaveURL(/\/sign-in$/);
    expect(await page.content()).not.toMatch(/\bNoah\b|\bMateo\b|HOLDOUT-/);
  }
});

test('before the join window, Grace’s session drawer shows when Join opens and the video link reaches neither the page nor a response; Ana never sees it', async ({ browser, db }) => {
  const start = new Date(Date.now() + 3 * 86_400_000);
  await db.session.updateMany({ where: { studentId: 's_noah', status: 'CONFIRMED' }, data: { status: 'CANCELLED' } });
  const any = await db.session.findFirstOrThrow({ where: { studentId: 's_noah' } });
  await db.session.create({
    data: { studentId: 's_noah', subjectId: any.subjectId, requestedById: 'u_grace', mode: 'VIDEO', status: 'CONFIRMED', meetingUrl: MEETING_URL, startsAt: start, endsAt: new Date(start.getTime() + 45 * 60_000), durationMin: 45 },
  });

  for (const who of ['grace', 'ana'] as const) {
    const s = await openAs(browser, who, { viewport: { width: 390, height: 844 } });
    const bodies: Promise<string>[] = [];
    s.page.on('response', (r) => bodies.push(r.text().catch(() => '')));
    await settle(s.page, '/parent/home');
    if (who === 'grace') {
      await main(s.page).getByRole('button', { name: /Next session/ }).click();
      const drawer = s.page.getByRole('dialog', { name: 'Noah with Mrs. Elliott' });
      await expect(drawer.getByRole('button', { name: /^Join opens at/ })).toBeDisabled();
      expect(await drawer.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await settle(s.page, '/parent/sessions');
    if (who === 'ana') await expect(main(s.page).getByText(/\bNoah\b/)).toHaveCount(0);
    expect((await Promise.all(bodies)).join('\n'), who).not.toContain(MEETING_URL);
    expect(await s.page.content(), who).not.toContain(MEETING_URL);
    expect(s.errors).toEqual([]);
    await s.close();
  }
});

/** The lowest text contrast in each message bubble against what is painted behind it. */
const bubbleContrast = (log: Locator) =>
  log.evaluate((el) => {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
    const lum = (layers: string[]) => {
      for (const c of ['#fff', ...layers]) {
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, 1, 1);
      }
      const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    return [...el.querySelectorAll('li > div')].map((node) => {
      const layers: string[] = [];
      for (let at: Element | null = node; at; at = at.parentElement) layers.unshift(getComputedStyle(at).backgroundColor);
      const [hi, lo] = [lum(layers), lum([...layers, getComputedStyle(node).color])].sort((a, b) => b - a);
      return { mine: node.parentElement!.classList.contains('items-end'), ratio: (hi + 0.05) / (lo + 0.05) };
    });
  });

test('the shared message thread reads at 4.5:1 for both sides, on a parent’s and Vienne’s screen, in light and dark', async ({ browser, db }) => {
  test.setTimeout(120_000);
  const conv = await db.conversation.findUniqueOrThrow({ where: { parentId: 'u_grace' } });
  await db.message.createMany({
    data: ['u_admin', 'u_grace'].map((senderId, i) => ({ conversationId: conv.id, senderId, body: `HOLDOUT bubble ${i}`, createdAt: new Date(Date.now() - 60_000 + i * 1000) })),
  });
  await db.conversation.update({ where: { id: conv.id }, data: { lastMessageAt: new Date() } });

  for (const [who, url] of [['grace', '/parent/messages'], ['vienne', '/admin/messages']] as const) {
    const s = await openAs(browser, who);
    for (const theme of ['Dark', 'Light']) {
      await settle(s.page, url);
      const panel = await openAccount(s.page);
      await panel.getByRole('radio', { name: theme }).click();
      await s.page.keyboard.press('Escape');
      await settle(s.page, url);
      if (who === 'vienne') await main(s.page).getByRole('link', { name: /Grace Kim/ }).first().click();
      const log = main(s.page).getByRole('log', { name: 'Messages' });
      await expect(log.getByText('HOLDOUT bubble 1')).toBeVisible();
      await expect.poll(() => s.page.locator('html').evaluate((el) => el.classList.contains('dark'))).toBe(theme === 'Dark');
      await s.page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
      const bubbles = await bubbleContrast(log);
      expect(new Set(bubbles.map((b) => b.mine)).size, 'both sides').toBe(2);
      expect(bubbles.filter((b) => b.ratio < 4.5), `${who} ${theme}`).toEqual([]);
    }
    expect(s.errors).toEqual([]);
    await s.close();
  }
});
