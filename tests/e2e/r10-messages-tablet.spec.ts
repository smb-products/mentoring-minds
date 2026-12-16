import type { Locator, Page } from '@playwright/test';
import type { e2eDb } from './support/db';
import { expect, freshData, test } from './support/fixtures';
import { main } from './support/ui';

/**
 * R10: Messages on a tablet. Beside the compact rail (R9) the inbox column is 15rem below @4xl/page, so the open
 * thread gets at least 22rem, at Normal and at Vienne's Large text (what the seed gives her). A desktop's column
 * stays 18rem, and 21rem from @5xl/page. The fixture fails any test that logs a console error.
 */
freshData();

type TextSize = 'NORMAL' | 'LARGE';
const TABLETS = [
  { width: 820, height: 1180 },
  { width: 768, height: 1024 },
];

/** An element's width in rem, in its own CSS px: offsetWidth leaves the text-size zoom out. */
const widthInRem = (l: Locator) =>
  l.evaluate((el) => (el as HTMLElement).offsetWidth / parseFloat(getComputedStyle(document.documentElement).fontSize));

/** Ana's thread, open at this text size: the inbox column and the thread pane beside it. */
async function openThread(page: Page, db: ReturnType<typeof e2eDb>, size: TextSize) {
  await db.user.update({ where: { id: 'u_admin' }, data: { textSize: size } });
  const { id } = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_ana' } });
  await page.goto(`/admin/messages/${id}`);
  await expect(page.locator('#mm-root'), 'the text size reached the page').toHaveAttribute('data-text', size);
  const thread = main(page).getByRole('log', { name: 'Messages' }).locator('..');
  await expect(thread).toBeVisible();
  const list = thread.locator('xpath=preceding-sibling::div');
  await expect(list.locator(`a[href="/admin/messages/${id}"]`)).toHaveAttribute('aria-current', 'page');
  return { list, thread };
}

async function expectInside(inner: Locator, outer: Locator, what: string) {
  await expect(inner, what).toBeVisible();
  const [i, o] = [(await inner.boundingBox())!, (await outer.boundingBox())!];
  expect(i.x, `${what} starts inside the thread`).toBeGreaterThanOrEqual(o.x);
  expect(i.x + i.width, `${what} ends inside the thread`).toBeLessThanOrEqual(o.x + o.width);
  expect(i.y, `${what} is below the thread's top`).toBeGreaterThanOrEqual(o.y);
  expect(i.y + i.height, `${what} is above the thread's end`).toBeLessThanOrEqual(o.y + o.height);
}

for (const size of ['LARGE', 'NORMAL'] as const) {
  for (const viewport of TABLETS) {
    test(`at ${viewport.width}×${viewport.height} the open thread is at least 22rem wide (${size} text)`, async ({ page, as, db }) => {
      await page.setViewportSize(viewport);
      await as('vienne');
      const { list, thread } = await openThread(page, db, size);

      expect(await widthInRem(list), 'the inbox column').toBeCloseTo(15, 1);
      expect(await widthInRem(thread), 'the open thread').toBeGreaterThanOrEqual(22);
      // The pane itself is on the screen, so "inside the thread" isn't just "inside a clipped box".
      const pane = (await thread.boundingBox())!;
      expect(pane.x + pane.width, 'the thread ends on the screen').toBeLessThanOrEqual(viewport.width);
      await expectInside(thread.getByRole('textbox', { name: 'Message' }), thread, 'the reply box');
      await expectInside(thread.getByRole('button', { name: 'Send', exact: true }), thread, 'Send');
    });
  }
}

// The smallest desktop too: with the full sidebar its page is narrower than a tablet's, and its column doesn't change.
for (const [width, height, size, rem] of [[1280, 800, 'LARGE', 18], [1280, 800, 'NORMAL', 21], [1024, 768, 'LARGE', 18]] as const) {
  test(`at ${width}×${height} the inbox column is ${rem}rem, as before (${size} text)`, async ({ page, as, db }) => {
    await page.setViewportSize({ width, height });
    await as('vienne');
    const { list } = await openThread(page, db, size);
    expect(await widthInRem(list)).toBeCloseTo(rem, 1);
  });
}
