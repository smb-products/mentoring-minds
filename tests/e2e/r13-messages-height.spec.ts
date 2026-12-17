import type { Locator, Page } from '@playwright/test';
import type { e2eDb } from './support/db';
import { expect, freshData, test } from './support/fixtures';
import { main } from './support/ui';

/**
 * R13: Messages fills the screen and no more. The page doesn't scroll, the thread scrolls inside, and the composer
 * and Send are in view on first load with the newest message above them, at every text size. The composer grows with
 * what's typed, up to about 4 lines, and an on-screen keyboard doesn't hide it.
 * The fixture fails any test that logs a console error.
 */
freshData();

type Db = ReturnType<typeof e2eDb>;
type TextSize = 'NORMAL' | 'LARGE' | 'XLARGE';
type Size = { width: number; height: number };

const composer = (page: Page) => main(page).getByRole('textbox', { name: 'Message' });
const send = (page: Page) => main(page).getByRole('button', { name: 'Send', exact: true });
const log = (page: Page) => main(page).getByRole('log', { name: 'Messages' });

async function box(l: Locator, what: string) {
  const b = await l.boundingBox();
  expect(b, `${what} has no box`).not.toBeNull();
  return b!;
}

/** Ana's thread, now 30 messages long, with `last` as the newest. */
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

/** Opens the thread as Vienne, or as Ana, with a fresh long thread at this screen and text size. */
async function open(page: Page, db: Db, as: (who: 'vienne' | 'ana') => Promise<Page>, who: 'vienne' | 'ana', viewport: Size, size: TextSize) {
  const last = `The newest one (${who} ${viewport.width}×${viewport.height} ${size})`;
  const id = await longThread(db, last);
  await db.user.update({ where: { id: who === 'vienne' ? 'u_admin' : 'u_ana' }, data: { textSize: size } });
  await page.setViewportSize(viewport);
  await as(who);
  await page.goto(who === 'vienne' ? `/admin/messages/${id}` : '/parent/messages');
  await expect(page.locator('#mm-root'), 'the text size reached the page').toHaveAttribute('data-text', size);
  await expect(log(page).getByText(last, { exact: true })).toBeVisible();
  return last;
}

/** How far the document and the page's own scroll areas around the thread can scroll. The thread's doesn't count. */
const pageScroll = (page: Page) =>
  log(page).evaluate((el) => {
    let most = document.documentElement.scrollHeight - window.innerHeight;
    for (let node = el.parentElement; node; node = node.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(node).overflowY)) most = Math.max(most, node.scrollHeight - node.clientHeight);
    }
    return most;
  });

/** The composer and Send are fully on the screen, the newest message is in view above them, and the page is still. */
async function expectFits(page: Page, last: string, bottom = page.viewportSize()!.height) {
  // The page rises into place for half a second (kids.css), so this waits for it to settle.
  await expect(async () => {
    expect(await pageScroll(page), 'the page scrolls').toBeLessThanOrEqual(1);
    const thread = await box(log(page), 'the thread');
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    const phone = page.viewportSize()!.width < 768 && bottom === page.viewportSize()!.height && (await nav.isVisible());
    const end = phone ? (await box(nav, 'the bottom navigation')).y : bottom;
    for (const [what, el] of [['the composer', composer(page)], ['Send', send(page)]] as const) {
      const b = await box(el, what);
      expect(b.x, `${what} starts on the screen`).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, `${what} ends on the screen`).toBeLessThanOrEqual(page.viewportSize()!.width);
      expect(b.y, `${what} is below the thread`).toBeGreaterThanOrEqual(thread.y + thread.height);
      expect(b.y + b.height, `${what} is above the fold`).toBeLessThanOrEqual(end + 0.5);
    }
    const newest = await box(log(page).getByText(last, { exact: true }), 'the newest message');
    expect(newest.y, 'the newest message starts inside the thread').toBeGreaterThanOrEqual(thread.y - 0.5);
    expect(newest.y + newest.height, 'the newest message ends inside the thread').toBeLessThanOrEqual(thread.y + thread.height + 0.5);
  }).toPass({ timeout: 8_000 });
}

const SCREENS: [who: 'vienne' | 'ana', width: number, height: number, size: TextSize][] = [
  // Vienne's Large text, as seeded, on her tablet both ways up, a smaller one and a desktop.
  ['vienne', 820, 1180, 'LARGE'],
  ['vienne', 1180, 820, 'LARGE'],
  ['vienne', 768, 1024, 'LARGE'],
  ['vienne', 1280, 800, 'LARGE'],
  ['vienne', 820, 1180, 'NORMAL'],
  ['vienne', 820, 1180, 'XLARGE'],
  ['vienne', 1180, 820, 'XLARGE'],
  ['vienne', 390, 844, 'LARGE'],
  ['vienne', 390, 664, 'XLARGE'],
  ['ana', 390, 844, 'NORMAL'],
  ['ana', 820, 1180, 'NORMAL'],
  ['ana', 390, 844, 'XLARGE'],
  ['ana', 1280, 800, 'LARGE'],
  // A phone on its side.
  ['vienne', 844, 390, 'LARGE'],
  ['ana', 844, 390, 'NORMAL'],
];

for (const [who, width, height, size] of SCREENS) {
  test(`${who} at ${width}×${height} (${size} text): the composer, Send and the newest message are in view, and only the thread scrolls`, async ({ page, as, db }) => {
    const last = await open(page, db, as, who, { width, height }, size);
    await expectFits(page, last);
    const inner = await log(page).evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(inner, 'the thread scrolls inside').toBeGreaterThan(0);
  });
}

test('it still fits when the tablet turns', async ({ page, as, db }) => {
  const last = await open(page, db, as, 'vienne', { width: 820, height: 1180 }, 'LARGE');
  await expectFits(page, last);
  await page.setViewportSize({ width: 1180, height: 820 });
  await expectFits(page, last);
  await page.setViewportSize({ width: 820, height: 1180 });
  await expectFits(page, last);
});

test('a paused parent: the notice takes its room from the thread, not from the composer', async ({ page, as, db }) => {
  await db.user.update({ where: { id: 'u_ana' }, data: { status: 'PAUSED' } });
  try {
    const last = await open(page, db, as, 'ana', { width: 390, height: 844 }, 'NORMAL');
    await expect(page.getByRole('status').filter({ hasText: 'Your account is paused.' })).toBeVisible();
    await expectFits(page, last);
  } finally {
    await db.user.update({ where: { id: 'u_ana' }, data: { status: 'ACTIVE' } });
  }
});

/** Types 2 lines, then 6, then 12, then sends: the composer grows to its cap, whole and in view, and shrinks back. */
async function growAndSend(page: Page, last: string) {
  const field = composer(page);
  const height = async () => (await box(field, 'the composer')).height;
  const cut = () => field.evaluate((el) => el.scrollHeight - el.clientHeight);
  const thread = async () => (await box(log(page), 'the thread')).height;
  await expectFits(page, last);
  const [one, roomy] = [await height(), await thread()];

  await field.click();
  await page.keyboard.type('Line 1');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('Line 2');
  await expect(field).toHaveValue('Line 1\nLine 2');
  const two = await height();
  expect(two, 'two lines are taller than one').toBeGreaterThan(one + 10);
  expect(await cut(), 'two lines show whole').toBeLessThanOrEqual(1);
  expect(await thread(), 'the thread makes room').toBeLessThan(roomy - 10);
  await expectFits(page, last);

  for (let n = 3; n <= 6; n++) {
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type(`Line ${n}`);
  }
  const six = await height();
  expect(six, 'six lines are taller than two').toBeGreaterThan(two + 10);
  await expectFits(page, last);
  const line = await field.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight) * (el.getBoundingClientRect().height / (el as HTMLElement).offsetHeight));
  expect((six - one) / line, 'it stops at about 4 lines').toBeGreaterThan(2.5);
  expect((six - one) / line, 'it stops at about 4 lines').toBeLessThan(3.5);
  expect(await cut(), 'the rest scrolls inside').toBeGreaterThan(10);

  await field.fill(Array.from({ length: 12 }, (_, i) => `Line ${i + 1}`).join('\n'));
  expect(await height(), 'it has reached its cap').toBeCloseTo(six, 0);

  await field.fill('Line 1\nLine 2');
  await field.press('Enter');
  await expect(field).toHaveValue('');
  await expect(log(page).getByText('Line 1\nLine 2')).toBeVisible();
  expect(await height(), 'after Send it is one line again').toBeCloseTo(one, 0);
}

test('at 768 the composer grows with 2 lines and 6 lines, never cut, and is one line again after Send', async ({ page, as, db }) => {
  await growAndSend(page, await open(page, db, as, 'vienne', { width: 768, height: 1024 }, 'LARGE'));
});

test('it grows the same in a browser without field-sizing (an older iPad)', async ({ page, as, db }) => {
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS) as (...a: string[]) => boolean;
    CSS.supports = ((...a: string[]) => a[0] !== 'field-sizing' && supports(...a)) as typeof CSS.supports;
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'textarea { field-sizing: fixed !important; }';
      document.head.append(style);
    });
  });
  await growAndSend(page, await open(page, db, as, 'vienne', { width: 768, height: 1024 }, 'LARGE'));
});

test('reading older messages: typing a second line doesn’t jump back to the newest', async ({ page, as, db }) => {
  const last = await open(page, db, as, 'vienne', { width: 820, height: 1180 }, 'LARGE');
  await expectFits(page, last);
  await log(page).hover();
  await page.mouse.wheel(0, -600);
  await expect.poll(() => log(page).evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeGreaterThan(300);
  const before = await log(page).evaluate((el) => el.scrollTop);
  await composer(page).fill('One\nTwo\nThree');
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect(await log(page).evaluate((el) => el.scrollTop)).toBeCloseTo(before, -1);
});

/** Playwright has no on-screen keyboard, so this reports one the way phones do: only visualViewport gets shorter. */
const keyboard = (page: Page, height: number) =>
  page.evaluate((height) => {
    Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => window.innerHeight - height });
    window.visualViewport!.dispatchEvent(new Event('resize'));
  }, height);

for (const [who, size] of [['ana', 'NORMAL'], ['vienne', 'LARGE']] as const) {
  test(`on a phone the keyboard doesn’t hide the composer (${who}, ${size} text)`, async ({ page, as, db }) => {
    const last = await open(page, db, as, who, { width: 390, height: 844 }, size);
    await expectFits(page, last);
    const before = await box(composer(page), 'the composer');
    await composer(page).click();
    await keyboard(page, 336);
    await expectFits(page, last, 844 - 336);
    await composer(page).fill('Line 1\nLine 2');
    await expectFits(page, last, 844 - 336);
    await composer(page).fill('');
    await keyboard(page, 0);
    await expectFits(page, last);
    expect((await box(composer(page), 'the composer')).y, 'it goes back down with the keyboard').toBeCloseTo(before.y, 0);
  });
}
