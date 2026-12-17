import type { Locator, Page } from '@playwright/test';
import { expect, freshData, test } from '../e2e/support/fixtures';
import { main } from '../e2e/support/ui';

/**
 * R18 holdouts: a long pasted link stays inside on tablets, at the largest text and in Vienne's inbox, and wrapping it
 * shows it to nobody new.
 */
freshData();

const LINK = `https://example.com/private/${'ana0123456789'.repeat(20)}`;
const LINES = `First line\n\n${'w'.repeat(300)}\nLast line`;

const log = (page: Page) => main(page).getByRole('log', { name: 'Messages' });
const sideways = (l: Locator) => l.evaluate((el) => el.scrollWidth - el.clientWidth);

async function expectInside(page: Page) {
  await expect(async () => {
    expect(await sideways(page.locator('html')), 'the document scrolls sideways').toBeLessThanOrEqual(0);
    expect(await sideways(log(page)), 'the thread scrolls sideways').toBeLessThanOrEqual(0);
    const thread = (await log(page).boundingBox())!;
    for (const text of [LINK, 'First line']) {
      const b = (await log(page).getByText(text).first().boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(thread.x);
      expect(b.x + b.width).toBeLessThanOrEqual(thread.x + thread.width + 0.5);
    }
  }).toPass({ timeout: 8_000 });
}

test('tablets, the largest text and the inbox hold a long link and a many-line message', async ({ page, as, db }) => {
  const { id } = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_ana' } });
  await db.message.createMany({
    data: [LINES, LINK].map((body, i) => ({ conversationId: id, senderId: 'u_ana', body, createdAt: new Date(Date.now() - (2 - i) * 1000) })),
  });
  await db.user.update({ where: { id: 'u_admin' }, data: { textSize: 'XLARGE' } });
  await as('vienne');

  for (const viewport of [{ width: 768, height: 1024 }, { width: 1180, height: 820 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`/admin/messages/${id}`);
    await expect(log(page).getByText(LINK, { exact: true })).toBeVisible();
    await expectInside(page);
    // Line breaks and the blank line survive the wrapping, and nothing is added inside the link or the long word.
    expect(await log(page).getByText('First line').evaluate((el) => (el as HTMLElement).innerText)).toBe(LINES);
  }

  // The phone inbox previews the link as the last message.
  await page.goto('/admin/messages');
  const row = main(page).locator(`a[href="/admin/messages/${id}"]`);
  await expect(row).toContainText('https://example.com/private/');
  expect(await sideways(page.locator('html')), 'the inbox scrolls sideways').toBeLessThanOrEqual(0);
  const box = (await row.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await db.user.update({ where: { id: 'u_admin' }, data: { textSize: 'NORMAL' } });
});

test('Ana’s long link reaches Ana only: not Grace, a preview parent or someone signed out', async ({ page, context, as, db }) => {
  const { id } = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_ana' } });
  await db.message.create({ data: { conversationId: id, senderId: 'u_admin', body: LINK } });
  await page.setViewportSize({ width: 320, height: 640 });
  const gone = () => expect(page.locator('body')).not.toContainText('example.com/private');

  await page.goto('/parent/messages');
  await page.waitForURL('**/sign-in**');
  await gone();

  await as('grace');
  await page.goto('/parent/messages');
  await expect(log(page)).toBeVisible();
  await gone();

  await context.clearCookies();
  await as('tom');
  await page.goto('/parent/messages');
  await expect(page.getByRole('heading', { name: 'Add your child' })).toBeVisible();
  await expect(log(page)).toHaveCount(0);
  await gone();
  expect(await sideways(page.locator('html'))).toBeLessThanOrEqual(0);
});
