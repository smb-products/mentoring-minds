import fs from 'node:fs';
import path from 'node:path';
import { expect, freshData, openAs, test } from '../../tests/e2e/support/fixtures';
import { main, waitingForApproval } from '../../tests/e2e/support/ui';

/** R11 holdouts: what's on the page stays when a phone turns, and the menu shows nobody else's counts. */
freshData();

const PHONE = { width: 390, height: 844 };
const SIDEWAYS = { width: 844, height: 390 };
const png = fs.readFileSync(path.join(process.cwd(), 'tests/e2e/files/page.png'));
const photo = { name: 'holdout.png', mimeType: 'image/png', buffer: png };

test('turning a phone keeps a typed reply and a chosen photo', async ({ page, as, db }) => {
  await page.setViewportSize(PHONE);
  await as('vienne');
  const composer = main(page).getByRole('textbox', { name: 'Message' });
  const { id } = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_ana' } });
  await page.goto(`/admin/messages/${id}`);
  await composer.fill('Half a reply, not sent');
  await page.setViewportSize(SIDEWAYS);
  await expect(page.getByRole('button', { name: 'Open menu' })).toHaveCount(0);
  await expect.soft(composer, 'the typed reply, sideways').toHaveValue('Half a reply, not sent');
  await page.setViewportSize(PHONE);
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();
  await expect.soft(composer, 'the typed reply, upright again').toHaveValue('Half a reply, not sent');

  await page.goto('/admin/assignments/new');
  await page.getByRole('radio', { name: 'From a photo' }).click();
  await page.getByLabel('Choose photos').setInputFiles([photo]);
  const tiles = main(page).locator('ol > li');
  await expect(tiles).toHaveCount(1);
  await page.setViewportSize(SIDEWAYS);
  await expect(page.getByRole('button', { name: 'Open menu' })).toHaveCount(0);
  await page.setViewportSize(PHONE);
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();
  await expect(tiles, 'the chosen photo after turning').toHaveCount(1);
});

test('the menu counts only your own unread; a waiting parent and someone signed out get nothing of another family', async ({ browser, db }) => {
  const conv = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_grace' } });
  await db.conversation.updateMany({ data: { parentLastReadAt: new Date(Date.now() + 1000) } });
  await db.notification.deleteMany({});
  // Unread for Grace, and for nobody else.
  await db.message.create({ data: { conversationId: conv.id, senderId: 'u_admin', body: 'Holdout: for Grace only', createdAt: new Date(Date.now() + 5000) } });
  await db.conversation.update({ where: { id: conv.id }, data: { lastMessageAt: new Date(Date.now() + 5000) } });
  await db.notification.create({ data: { userId: 'u_grace', audience: 'PARENT', type: 'MESSAGE', title: 'Holdout Grace alert', href: '/parent/messages' } });
  await waitingForApproval(db);

  for (const who of ['ana', 'tom'] as const) {
    const s = await openAs(browser, who, { viewport: PHONE });
    await s.page.goto('/parent/home');
    await s.page.waitForLoadState('networkidle');
    await s.page.getByRole('button', { name: 'Open menu' }).click();
    const menu = s.page.getByRole('dialog', { name: 'Menu', exact: true });
    await s.page.waitForLoadState('networkidle');
    await expect(menu.getByRole('link', { name: /^Messages/ })).toHaveText('Messages');
    await expect(menu.getByRole('button', { name: /Alerts/ })).toHaveText('Alerts');
    await expect(menu.locator('a[href^="/admin"], a[href^="/student"]')).toHaveCount(0);
    await menu.getByRole('button', { name: /Alerts/ }).click();
    const alerts = s.page.getByRole('dialog', { name: 'Notifications' });
    await expect(alerts).toBeVisible();
    await s.page.waitForLoadState('networkidle');
    await expect(alerts.getByText('Holdout Grace alert')).toHaveCount(0);
    expect(s.errors).toEqual([]);
    await s.close();
  }

  const out = await browser.newContext({ viewport: PHONE });
  const stranger = await out.newPage();
  await stranger.goto('/parent/home');
  await expect(stranger).toHaveURL(/\/sign-in/);
  await expect(stranger.getByRole('button', { name: 'Open menu' })).toHaveCount(0);
  await expect(stranger.getByRole('dialog', { name: 'Menu' })).toHaveCount(0);
  await out.close();
});
