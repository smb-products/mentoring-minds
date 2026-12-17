import type { Page } from '@playwright/test';
import { expect, freshData, test } from '../e2e/support/fixtures';
import { main } from '../e2e/support/ui';

/** R13 holdouts: an empty thread and wrong input still fit, and a draft never follows Vienne to another family. */
freshData();

const composer = (page: Page) => main(page).getByRole('textbox', { name: 'Message' });
const send = (page: Page) => main(page).getByRole('button', { name: 'Send', exact: true });
const log = (page: Page) => main(page).getByRole('log', { name: 'Messages' });

async function fits(page: Page) {
  const { width, height } = page.viewportSize()!;
  await expect(async () => {
    for (const el of [composer(page), send(page)]) {
      const b = (await el.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(width);
      expect(b.y + b.height).toBeLessThanOrEqual(height);
    }
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'the page scrolls sideways').toBeLessThanOrEqual(0);
  }).toPass();
}

test('an empty thread fits, blanks aren’t sent, and a long unbroken message stays inside', async ({ page, as, db }) => {
  const { id } = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_grace' } });
  await db.message.deleteMany({ where: { conversationId: id } });
  await page.setViewportSize({ width: 390, height: 844 });
  await as('grace');
  await page.goto('/parent/messages');
  await expect(log(page)).toContainText('No messages yet. Say hello.');
  await fits(page);

  await composer(page).fill('   ');
  await expect(send(page)).toBeDisabled();
  await composer(page).press('Enter');
  await composer(page).press('Shift+Enter');
  await composer(page).press('Enter');
  await fits(page);
  expect(await db.message.count({ where: { conversationId: id } })).toBe(0);

  await composer(page).fill(`https://example.com/${'x'.repeat(400)}`);
  await fits(page);
  await composer(page).press('Enter');
  await expect(composer(page)).toHaveValue('');
  await expect(log(page)).toContainText('https://example.com/xxxx');
  await fits(page);
});

test('a reply half typed to one family isn’t in the box for the next', async ({ page, as, db }) => {
  const ana = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_ana' } });
  const grace = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_grace' } });
  await page.setViewportSize({ width: 1180, height: 820 });
  await as('vienne');
  await page.goto(`/admin/messages/${ana.id}`);
  await composer(page).fill('Only for Ana\nsecond line');
  await main(page).locator(`a[href="/admin/messages/${grace.id}"]`).click();
  await page.waitForURL(`**/admin/messages/${grace.id}`);
  await expect(composer(page)).toHaveValue('');
  await expect(send(page)).toBeDisabled();
});
