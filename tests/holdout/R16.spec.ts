import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { DEMO_PASSWORD } from '../../prisma/data';
import { expect, freshData, test } from '../e2e/support/fixtures';
import { main, openAccount, openAlerts, waitingForApproval } from '../e2e/support/ui';

/** R16 holdouts: one kept page never carries a reply to the wrong family, and the short rail holds for everyone. */
freshData();

const PHONE = { width: 390, height: 844 };
const SIDEWAYS = { width: 844, height: 390 };
const png = fs.readFileSync(path.join(process.cwd(), 'tests/e2e/files/page.png'));
const rail = (page: Page) => page.getByRole('complementary', { name: 'Main navigation' });

test('a reply half typed to Ana doesn’t follow Vienne into Grace’s thread after turning', async ({ page, as, db }) => {
  const [ana, grace] = await Promise.all(['u_ana', 'u_grace'].map((parentId) => db.conversation.findFirstOrThrow({ where: { parentId } })));
  await page.setViewportSize(PHONE);
  await as('vienne');
  await page.goto(`/admin/messages/${ana.id}`);
  const reply = main(page).getByRole('textbox', { name: 'Message' });
  await reply.fill('For Ana only');
  await page.setViewportSize(SIDEWAYS);
  await expect(rail(page)).toHaveAttribute('data-compact', '');
  await expect(reply).toHaveValue('For Ana only');
  await main(page).locator(`a[href="/admin/messages/${grace.id}"]`).click();
  await page.waitForURL(`**/${grace.id}`);
  await expect(main(page).locator(`a[href="/admin/messages/${grace.id}"]`)).toHaveAttribute('aria-current', 'page');
  await expect(reply).toHaveValue('');
  await page.setViewportSize(PHONE);
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();
  await expect(reply).toHaveValue('');
});

test('a child on an iPad mini turns it and keeps the chosen photo', async ({ page, db }) => {
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { id: 'u_ana' } });
  const login = await db.user.create({ data: { name: 'Mateo Mendoza', username: 'mateo.r16h', passwordHash, role: 'STUDENT', status: 'ACTIVE' } });
  await db.student.update({ where: { id: 's_mateo' }, data: { loginId: login.id } });
  const a = await db.assignment.create({
    data: { title: 'R16 holdout paper', kind: 'PHOTO', subjectId: 'sub_math', pages: [{ fileId: 'fa_hundred' }], submissions: { create: [{ studentId: 's_mateo' }] } },
    include: { submissions: true },
  });
  await page.setViewportSize({ width: 744, height: 1133 });
  await page.goto('/sign-in');
  await page.getByLabel('Email or username').fill('mateo.r16h');
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/student/home');
  await page.goto(`/student/learning/${a.submissions[0].id}`);
  await page.getByLabel('Choose photos or files').setInputFiles([{ name: 'kid.png', mimeType: 'image/png', buffer: png }]);
  const tiles = main(page).locator('ol > li');
  await expect(main(page).getByRole('button', { name: 'Hand it in' })).toBeEnabled();
  for (const viewport of [{ width: 1133, height: 744 }, { width: 744, height: 1133 }]) {
    await page.setViewportSize(viewport);
    await expect(rail(page)).toHaveCount(viewport.width > 768 ? 1 : 0);
    await expect(tiles).toHaveCount(1);
    await expect(main(page).getByRole('button', { name: 'Hand it in' })).toBeEnabled();
  }
});

test('a parent still waiting, on a sideways phone, can reach Account, Sign out and Alerts', async ({ page, as, db }) => {
  await waitingForApproval(db);
  await page.setViewportSize(SIDEWAYS);
  await as('tom');
  await page.goto('/parent/home');
  await expect(rail(page)).toHaveAttribute('data-compact', '');
  for (const link of await rail(page).getByRole('link').all()) {
    await link.scrollIntoViewIfNeeded();
    await expect(link).toBeInViewport({ ratio: 0.99 });
  }
  const account = await openAccount(page);
  const signOut = account.getByRole('button', { name: /sign out/i });
  await signOut.scrollIntoViewIfNeeded();
  await expect(signOut).toBeInViewport({ ratio: 1 });
  // Nothing in the panel sits above the screen where no scroll can bring it back.
  for (const control of await account.locator('button, a[href]').all()) {
    await control.scrollIntoViewIfNeeded();
    await expect(control).toBeInViewport({ ratio: 0.9 });
  }
  await page.keyboard.press('Escape');
  const alerts = await openAlerts(page);
  const b = (await alerts.boundingBox())!;
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.y + b.height).toBeLessThanOrEqual(SIDEWAYS.height);
});
