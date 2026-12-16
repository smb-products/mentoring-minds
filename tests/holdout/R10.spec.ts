import type { Page } from '@playwright/test';
import { expect, freshData, openAs, test } from '../e2e/support/fixtures';
import { main, waitingForApproval } from '../e2e/support/ui';

/** R10 holdouts: the tablet's empty and wrong-address states, a long unbroken message, and who can open a thread. */
freshData();

const tablet = { width: 820, height: 1180 };
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('on a tablet: no thread open, a wrong address, and a long unbroken message all leave the page in shape', async ({ page, as, db }) => {
  await page.setViewportSize(tablet);
  await as('vienne');
  await page.goto('/admin/messages');
  await expect(main(page).getByText('Choose a conversation')).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);

  await page.goto('/admin/messages/not-a-conversation');
  await expect(main(page).getByText('We couldn’t find that conversation.', { exact: false })).toBeVisible();
  await expect(main(page).getByRole('textbox', { name: 'Message' })).toHaveCount(0);
  await expect(main(page).getByRole('link', { name: 'Back to Messages' })).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);

  const { id } = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_ana' } });
  await db.message.create({ data: { conversationId: id, senderId: 'u_ana', body: `https://example.com/${'x'.repeat(300)}` } });
  await page.goto(`/admin/messages/${id}`);
  const log = main(page).getByRole('log', { name: 'Messages' });
  await expect(log).toContainText('https://example.com/xxxx');
  const pane = (await log.locator('..').boundingBox())!;
  expect(pane.x + pane.width).toBeLessThanOrEqual(tablet.width);
  const send = (await main(page).getByRole('button', { name: 'Send', exact: true }).boundingBox())!;
  expect(send.x + send.width).toBeLessThanOrEqual(pane.x + pane.width);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test('another family’s thread doesn’t open for a parent, a waiting parent or someone signed out', async ({ browser, db }) => {
  const { id } = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_grace' } });
  const secret = 'Holdout: only Grace and Mrs. Elliott';
  await db.message.create({ data: { conversationId: id, senderId: 'u_grace', body: secret } });
  await waitingForApproval(db);

  for (const who of ['ana', 'tom'] as const) {
    const s = await openAs(browser, who, { viewport: tablet });
    await s.page.goto(`/admin/messages/${id}`);
    await s.page.waitForLoadState('networkidle');
    await expect(s.page).not.toHaveURL(/\/admin\//);
    await expect(s.page.getByText(secret)).toHaveCount(0);
    await s.close();
  }
  const out = await browser.newContext({ viewport: tablet });
  const stranger = await out.newPage();
  await stranger.goto(`/admin/messages/${id}`);
  await expect(stranger).toHaveURL(/\/sign-in/);
  await expect(stranger.getByText(secret)).toHaveCount(0);
  await out.close();
});
