import type { Page } from '@playwright/test';
import { expect, freshData, test } from '../e2e/support/fixtures';
import { main, waitingForApproval } from '../e2e/support/ui';

/** R19 holdouts: the composer at the bottom for an empty thread too, and nobody else gets a thread. */
freshData();

const PHONE = { width: 390, height: 664 };
/** pb-10, at 15px to the rem. */
const PADDING = 37.5;
const SECRET = 'R19 holdout: only Ana may read this';

const form = (page: Page) => main(page).locator('form').filter({ has: page.locator('#composer') });
const paddingUnder = (page: Page) => main(page).locator('.kid-page').evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));

async function atBottom(page: Page) {
  await expect(async () => {
    const b = (await form(page).boundingBox())!;
    expect(Math.abs(b.y + b.height - PHONE.height), `the composer ends at ${b.y + b.height}`).toBeLessThanOrEqual(1);
  }).toPass({ timeout: 8_000 });
}

test('Grace’s empty thread: composer at the bottom, also grown to several lines, nothing of Ana’s, and Home keeps its padding', async ({ page, as, db }) => {
  const [ana, grace] = await Promise.all(['u_ana', 'u_grace'].map((parentId) => db.conversation.findUniqueOrThrow({ where: { parentId } })));
  await db.message.create({ data: { conversationId: ana.id, senderId: 'u_admin', body: SECRET } });
  await db.message.deleteMany({ where: { conversationId: grace.id } });
  await page.setViewportSize(PHONE);
  await as('grace');
  await page.goto('/parent/messages');
  await expect(main(page).getByText('No messages yet. Say hello.')).toBeVisible();
  await expect(page.getByText(SECRET)).toHaveCount(0);
  await atBottom(page);

  const box = main(page).getByRole('textbox', { name: 'Message' });
  const send = main(page).getByRole('button', { name: 'Send' });
  await box.fill('   \n  ');
  await expect(send).toBeDisabled();
  await box.press('Enter');
  expect(await db.message.count({ where: { conversationId: grace.id } })).toBe(0);
  const short = (await box.boundingBox())!.height;
  await box.fill('one\ntwo\nthree\nfour\nfive\nsix');
  expect((await box.boundingBox())!.height).toBeGreaterThan(short);
  await atBottom(page);
  await send.click();
  await expect(box).toHaveValue('');
  await expect(main(page).getByRole('log', { name: 'Messages' }).getByText('six')).toBeInViewport();
  await atBottom(page);

  // Without a reload: the page box is the same one the thread was in.
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('dialog', { name: 'Menu', exact: true }).getByRole('link', { name: /^Home\b/ }).click();
  await page.waitForURL('**/parent/home');
  await expect(form(page)).toHaveCount(0);
  await expect.poll(() => paddingUnder(page)).toBe(PADDING);
});

test('a parent still waiting gets no thread and keeps the padding; signed out goes to sign-in', async ({ page, as, db, browser }) => {
  await waitingForApproval(db);
  const { id } = await db.conversation.findUniqueOrThrow({ where: { parentId: 'u_ana' } });
  await db.message.create({ data: { conversationId: id, senderId: 'u_admin', body: SECRET } });
  await page.setViewportSize(PHONE);
  await as('tom');
  await page.goto('/parent/messages');
  await expect(main(page).getByText('This opens once Mrs. Elliott approves your account.')).toBeVisible();
  await expect(form(page)).toHaveCount(0);
  await expect(page.getByText(SECRET)).toHaveCount(0);
  expect(await paddingUnder(page)).toBe(PADDING);

  const out = await browser.newContext({ viewport: PHONE });
  const anon = await out.newPage();
  for (const url of ['/parent/messages', `/admin/messages/${id}`]) {
    await anon.goto(url);
    await anon.waitForURL('**/sign-in**');
    await expect(anon.getByText(SECRET)).toHaveCount(0);
    await expect(anon.locator('#composer')).toHaveCount(0);
  }
  await out.close();
});
