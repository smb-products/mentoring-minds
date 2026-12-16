import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { DEMO_PASSWORD } from '../../prisma/data';
import { expect, freshData, openAs, signIn, test } from '../e2e/support/fixtures';
import type { e2eDb } from '../e2e/support/db';
import { chooseChild, main, waitingForApproval } from '../e2e/support/ui';

/** S47 holdouts: a hand-in stays in its own family, bad files never go up, and nothing picked follows to another child. */
freshData();

const png = fs.readFileSync(path.join(process.cwd(), 'tests/e2e/files/page.png'));
const photo = (name: string) => ({ name, mimeType: 'image/png', buffer: png });

type Db = ReturnType<typeof e2eDb>;

async function assignment(db: Db, title: string, studentIds: string[]) {
  const a = await db.assignment.create({
    data: { title, kind: 'PHOTO', subjectId: 'sub_math', pages: [{ fileId: 'fa_hundred' }], submissions: { create: studentIds.map((studentId) => ({ studentId })) } },
    include: { submissions: true },
  });
  return (studentId: string) => a.submissions.find((s) => s.studentId === studentId)!.id;
}

const tiles = (page: Page) => main(page).locator('ol > li');
const choose = (page: Page) => page.getByLabel('Choose photos or files');
const handIn = (page: Page) => main(page).getByRole('button', { name: 'Hand it in' });
const missing = (page: Page) => main(page).getByText('We couldn’t find that assignment.', { exact: false });

test('one family’s hand-in is closed to the other parent, a waiting parent and someone signed out', async ({ page, db, browser }) => {
  const sub = await assignment(db, 'Holdout shared sheet', ['s_noah', 's_mateo']);
  await signIn(page, 'grace');
  await page.goto(`/parent/learning/${sub('s_noah')}`);
  await choose(page).setInputFiles([photo('noah.png')]);
  await handIn(page).click();
  await expect(main(page).getByRole('heading', { name: 'Handed in' })).toBeVisible();
  const [{ fileId }] = (await db.submission.findUniqueOrThrow({ where: { id: sub('s_noah') } })).photos as { fileId: string }[];
  const file = `/api/files/${fileId}`;

  const ana = await openAs(browser, 'ana');
  await ana.page.goto(`/parent/learning/${sub('s_noah')}`);
  await expect(missing(ana.page)).toBeVisible();
  await expect(handIn(ana.page)).toHaveCount(0);
  expect(await ana.page.content()).not.toContain(fileId);
  expect((await ana.page.request.get(file)).status()).toBe(403);
  // Her own child's page of the same assignment shows nothing of Noah's.
  await ana.page.goto(`/parent/learning/${sub('s_mateo')}`);
  await expect(handIn(ana.page)).toBeDisabled();
  await expect(tiles(ana.page)).toHaveCount(0);
  await expect(main(ana.page).getByRole('heading', { name: 'Handed in' })).toHaveCount(0);
  expect(await ana.page.content()).not.toContain(fileId);
  expect(ana.errors).toEqual([]);
  await ana.close();

  await waitingForApproval(db);
  const tom = await openAs(browser, 'tom');
  await tom.page.goto(`/parent/learning/${sub('s_noah')}`);
  await tom.page.waitForLoadState('networkidle');
  await expect(tom.page.getByText('Holdout shared sheet')).toHaveCount(0);
  await expect(handIn(tom.page)).toHaveCount(0);
  expect((await tom.page.request.get(file)).status()).toBe(403);
  await tom.close();

  const out = await browser.newContext();
  const stranger = await out.newPage();
  await stranger.goto(`/parent/learning/${sub('s_noah')}`);
  await expect(stranger).toHaveURL(/\/sign-in/);
  expect((await stranger.request.get(file)).status()).toBe(401);
  await out.close();
});

test('a child’s own sign-in can’t open a brother’s hand-in', async ({ page, db, browser }) => {
  const sub = await assignment(db, 'Holdout brother sheet', ['s_mateo']);
  await signIn(page, 'ana');
  await page.goto(`/parent/learning/${sub('s_mateo')}`);
  await choose(page).setInputFiles([photo('mateo.png')]);
  await handIn(page).click();
  await expect(main(page).getByRole('heading', { name: 'Handed in' })).toBeVisible();
  const [{ fileId }] = (await db.submission.findUniqueOrThrow({ where: { id: sub('s_mateo') } })).photos as { fileId: string }[];

  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { id: 'u_ana' } });
  const login = await db.user.create({ data: { name: 'Lucia Mendoza', username: 'holdout.lucia', passwordHash, role: 'STUDENT', status: 'ACTIVE' } });
  await db.student.update({ where: { id: 's_lucia' }, data: { loginId: login.id } });
  const context = await browser.newContext();
  const lucia = await context.newPage();
  await lucia.goto('/sign-in');
  await lucia.locator('input[name=email]').fill('holdout.lucia');
  await lucia.locator('input[name=password]').fill(DEMO_PASSWORD);
  await lucia.getByRole('button', { name: 'Sign in', exact: true }).click();
  await lucia.waitForURL('**/student/home');
  await lucia.goto(`/student/learning/${sub('s_mateo')}`);
  await expect(missing(lucia)).toBeVisible();
  await expect(handIn(lucia)).toHaveCount(0);
  expect(await lucia.content()).not.toContain(fileId);
  expect((await lucia.request.get(`/api/files/${fileId}`)).status()).toBe(403);
  await context.close();
});

test('bad files never go up, ten is the most, and the picked photos don’t follow to a sister’s page', async ({ page, as, db }) => {
  const sub = await assignment(db, 'Holdout two children', ['s_mateo', 's_lucia']);
  await as('ana');
  await page.goto('/parent/learning');
  await chooseChild(page, 'Mateo');
  await main(page).getByRole('button', { name: /Holdout two children/ }).click();
  await page.waitForURL(`**/parent/learning/${sub('s_mateo')}`);
  await expect(handIn(page)).toBeDisabled();

  await choose(page).setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('answers') });
  await expect(tiles(page)).toHaveCount(0);
  await expect(handIn(page)).toBeDisabled();

  await choose(page).setInputFiles([photo('good.png'), { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') }]);
  await expect(tiles(page).nth(1)).toContainText('Use a JPG or PNG photo');
  await expect(main(page).getByText('Fix or remove the photo that didn’t upload')).toBeVisible();
  await expect(handIn(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Remove photo 2' }).click();
  await expect(handIn(page)).toBeEnabled();

  await choose(page).setInputFiles(Array.from({ length: 12 }, (_, i) => photo(`p${i}.png`)));
  await expect(tiles(page)).toHaveCount(10);
  await expect(main(page).getByText('That’s the most photos (10)')).toBeVisible();
  await expect(choose(page)).toBeDisabled();
  await expect(handIn(page)).toBeEnabled({ timeout: 30_000 });

  // Without handing in: over to Lucia's copy through the app.
  await main(page).getByRole('link', { name: 'Learning' }).click();
  await chooseChild(page, 'Lucia');
  await main(page).getByRole('button', { name: /Holdout two children/ }).click();
  await page.waitForURL(`**/parent/learning/${sub('s_lucia')}`);
  await expect(choose(page)).toBeEnabled();
  await expect(tiles(page)).toHaveCount(0);
  await expect(handIn(page)).toBeDisabled();

  const rows = await db.submission.findMany({ where: { id: { in: [sub('s_mateo'), sub('s_lucia')] } } });
  expect(rows.map((r) => r.status)).toEqual(['ASSIGNED', 'ASSIGNED']);
});
