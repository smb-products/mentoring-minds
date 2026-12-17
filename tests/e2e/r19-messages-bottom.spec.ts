import type { Locator, Page } from '@playwright/test';
import type { e2eDb } from './support/db';
import { expect, freshData, test } from './support/fixtures';
import { main } from './support/ui';

/**
 * R19: on a phone the composer sits at the bottom of the screen, above the home bar's room (the safe-area inset) and
 * nothing else, for Vienne and a parent, at every text size. The page doesn't scroll, only the thread does. Every
 * other page, and Messages on a tablet, keeps its bottom padding.
 * The fixture fails any test that logs a console error.
 */
freshData();

type Db = ReturnType<typeof e2eDb>;
type Who = 'vienne' | 'ana';
type TextSize = 'NORMAL' | 'LARGE' | 'XLARGE';

const USER = { vienne: 'u_admin', ana: 'u_ana' } as const;
const log = (page: Page) => main(page).getByRole('log', { name: 'Messages' });
const composer = (page: Page) => main(page).getByRole('textbox', { name: 'Message' });
const form = (page: Page) => main(page).locator('form').filter({ has: page.locator('#composer') });
/** pb-10, at 15px to the rem. */
const PADDING = 37.5;
/** The box every page sits in, with the padding under it. */
const pageBox = (page: Page) => main(page).locator('.kid-page');
const paddingUnder = (l: Locator) => l.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));

/** Ana's thread, 30 messages long, with `last` as the newest. */
async function longThread(db: Db, last: string) {
  const { id } = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_ana' } });
  await db.message.deleteMany({ where: { conversationId: id } });
  const now = Date.now();
  await db.message.createMany({
    data: Array.from({ length: 30 }, (_, i) => ({
      conversationId: id,
      senderId: i % 3 ? 'u_ana' : 'u_admin',
      body: i === 29 ? last : `Message ${i + 1}: see you at the library on Monday.`,
      createdAt: new Date(now - (30 - i) * 60_000),
    })),
  });
  return id;
}

async function open(page: Page, db: Db, as: (who: Who) => Promise<Page>, who: Who, width: number, height: number, size: TextSize) {
  const last = `The newest one (${who} ${width}×${height} ${size})`;
  const id = await longThread(db, last);
  await db.user.update({ where: { id: USER[who] }, data: { textSize: size } });
  await page.setViewportSize({ width, height });
  await as(who);
  await page.goto(who === 'vienne' ? `/admin/messages/${id}` : '/parent/messages');
  await expect(page.locator('#mm-root'), 'the text size reached the page').toHaveAttribute('data-text', size);
  await expect(log(page).getByText(last, { exact: true })).toBeInViewport();
  await expect(composer(page)).toBeVisible();
}

/** The composer ends within 1px of the screen's bottom, less the home bar's room, and the page can't be scrolled. */
async function expectAtBottom(page: Page, inset = 0) {
  const bottom = page.viewportSize()!.height - inset;
  // The page rises into place (kids.css), so this waits for it to settle.
  await expect(async () => {
    const b = (await form(page).boundingBox())!;
    expect(Math.abs(b.y + b.height - bottom), `the composer ends at ${b.y + b.height}, not ${bottom}`).toBeLessThanOrEqual(1);
  }).toPass({ timeout: 8_000 });
  const scrolled = await log(page).evaluate((el) => {
    const moved: string[] = [];
    for (let node = el.parentElement; node; node = node.parentElement) {
      const before = node.scrollTop;
      node.scrollTop = before + 500;
      const by = node.scrollTop - before;
      node.scrollTop = before;
      // A clipped box (overflow hidden) can't be scrolled by hand.
      if (by > 0 && !/hidden|clip/.test(getComputedStyle(node).overflowY)) moved.push(`${node.tagName} by ${by}`);
    }
    return moved;
  });
  expect(scrolled, 'only the thread scrolls').toEqual([]);
}

/** A phone with a home bar: the bottom safe-area inset, which Chrome can pretend to have. */
async function homeBar(page: Page, bottom: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom, bottomMax: bottom } });
}

const PHONES = [[390, 844], [390, 664], [320, 640]] as const;
const SIZES = ['NORMAL', 'LARGE', 'XLARGE'] as const;

for (const who of ['vienne', 'ana'] as const) {
  for (const [width, height] of PHONES) {
    for (const size of SIZES) {
      test(`${who} at ${width}×${height} (${size} text): the composer is at the bottom of the screen and only the thread scrolls`, async ({ page, as, db }) => {
        await open(page, db, as, who, width, height, size);
        await expectAtBottom(page);
        await log(page).evaluate((el) => (el.scrollTop = 0));
        await log(page).hover();
        await page.mouse.wheel(0, 300);
        await expect.poll(() => log(page).evaluate((el) => el.scrollTop), 'the thread scrolls inside').toBeGreaterThan(100);
        await expectAtBottom(page);
      });
    }
  }

  for (const size of SIZES) {
    test(`${who} on a phone with a home bar (${size} text): the composer ends above it, on the page’s own background`, async ({ page, as, db }) => {
      await homeBar(page, 34);
      await open(page, db, as, who, 390, 844, size);
      await expectAtBottom(page, 34);
      const under = await page.evaluate(() =>
        [5, 100, 195, 290, 385].flatMap((x) =>
          [814, 827, 841].map((y) => {
            const el = document.elementFromPoint(x, y)!;
            return el.matches('main, .kid-page') ? 'the page' : el.outerHTML.slice(0, 80);
          }),
        ),
      );
      expect([...new Set(under)], 'what’s under the composer').toEqual(['the page']);
    });
  }
}

test('it’s back at the bottom after a phone turns to its side and back', async ({ page, as, db }) => {
  await open(page, db, as, 'vienne', 390, 844, 'LARGE');
  await expectAtBottom(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(() => paddingUnder(pageBox(page)), 'on its side it keeps the padding').toBe(PADDING);
  expect(await main(page).evaluate((el) => el.scrollHeight - el.clientHeight), 'on its side the page doesn’t scroll').toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectAtBottom(page);
});

test('the other pages, the inbox and a tablet’s Messages keep their bottom padding', async ({ page, as, db }) => {
  await open(page, db, as, 'vienne', 390, 844, 'NORMAL');
  for (const url of ['/admin/today', '/admin/messages', '/admin/families']) {
    await page.goto(url);
    await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
    expect(await paddingUnder(pageBox(page)), url).toBe(PADDING);
  }
  await open(page, db, as, 'vienne', 820, 1180, 'NORMAL');
  expect(await paddingUnder(pageBox(page)), 'a tablet').toBe(PADDING);
  const b = (await form(page).boundingBox())!;
  expect(1180 - b.y - b.height, 'the card ends above the padding').toBeGreaterThanOrEqual(PADDING);
});
