import type { Page } from '@playwright/test';
import { DEMO_PASSWORD } from '../../prisma/data';
import { codeHint, hashCode, makeCode } from '../../src/lib/codes-core';
import { expect, freshData, openAs, test, USERS } from '../e2e/support/fixtures';
import { main } from '../e2e/support/ui';
import type { e2eDb } from '../e2e/support/db';

/**
 * J2 holdout: the wrong person. A code typed on a failed sign-up must not follow the next person on the same tab,
 * a used code opens nothing for a second family, an old PREVIEW row's own step unlocks only its own family, and
 * a paused parent gets neither the step nor a code form.
 * (This file makes three email sign-ups that count, plus one refused: one visitor is allowed five an hour.)
 */
freshData();

const PASSWORD = 'family-password-1';
const NOT_VALID = 'That code isn’t valid. Check it with Mrs. Elliott.';
const OTHER_FAMILIES = /\b(Mateo|Lucia|Noah|Sofia|Jordan|Mendoza|Reyes|Brooks)\b|Grace Kim|MM-(?!4D8F)[A-Z0-9]{4}\b|meet\.google|zoom\.us/; // MM-4D8F is the code form's printed example
const step = (page: Page) => page.getByRole('heading', { name: 'Add your child' });
const firstName = (page: Page) => page.getByLabel('Child’s first name');

async function fillSignUp(page: Page, name: string, email: string, code?: string) {
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  if (code !== undefined) await page.getByLabel('Invite code (optional)').fill(code);
  await page.getByRole('button', { name: 'Create account' }).click();
}

async function signInAs(page: Page, email: string) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/parent/home');
}

/**
 * An invite with a typed code, as invites were before links (2026-12-01): the app no longer shows codes, so it's
 * made here, hashed the way the server hashes it.
 */
async function inviteFamily(db: ReturnType<typeof e2eDb>, parentName: string, child: string) {
  const code = makeCode();
  await db.invite.create({
    data: { codeHash: hashCode(code), codeHint: codeHint(code), parentName, plannedStudents: [{ firstName: child, lastName: '', grade: 2 }], expiresAt: new Date(Date.now() + 14 * 86400000) },
  });
  return code;
}

const waiting = (page: Page) => page.locator('[data-waiting-for-approval]');

test('a code typed on a failed sign-up is dropped, works for its own family, and then opens nothing for another', async ({ page, db }) => {
  const code = await inviteFamily(db, 'Helen Park', 'Orion');
  const usedAt = async () => (await db.invite.findFirstOrThrow({ where: { parentName: 'Helen Park' } })).usedAt;
  // Another childless parent who will use this tab next.
  const ana = await db.user.findUniqueOrThrow({ where: { email: USERS.ana } });
  await db.user.create({ data: { email: 'second.parent@example.com', name: 'Second Parent', role: 'PARENT', status: 'ACTIVE', passwordHash: ana.passwordHash } });

  // The email is taken, so no account is made. The same tab then signs in as someone else.
  await page.goto('/sign-in?mode=new');
  await fillSignUp(page, 'Helen Park', USERS.ana, code);
  await expect(page.getByText('There’s already an account with that email. Sign in instead.')).toBeVisible();
  expect(page.url()).not.toContain(code);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click(); // "Already have an account? Sign in"
  await expect(page.getByRole('button', { name: 'Create account', exact: true })).toHaveCount(0);
  await signInAs(page, 'second.parent@example.com');
  await expect(step(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(step(page)).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Orion');
  expect(await usedAt()).toBeNull();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.waitForURL('**/sign-in');

  // The family it was made for types it in lower case, with spaces around it.
  await page.goto('/sign-in?mode=new');
  await fillSignUp(page, 'Helen Park', 'helen.park@example.com', `  ${code.toLowerCase()} `);
  await page.waitForURL('**/parent/home');
  await expect(main(page)).toContainText('Orion');
  await expect(step(page)).toHaveCount(0);
  await expect(waiting(page)).toHaveCount(0);
  expect(await usedAt()).not.toBeNull();

  // A second family enters the used code on its own step.
  await page.context().clearCookies();
  await page.goto('/sign-in?mode=new');
  await fillSignUp(page, 'Other Family', 'other.family@example.com');
  await expect(step(page)).toBeVisible();
  await page.getByLabel('Invite code', { exact: true }).fill(code);
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByText(NOT_VALID)).toBeVisible();
  await expect(step(page)).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/Orion|Helen/);
  expect(await db.student.count({ where: { parent: { email: 'other.family@example.com' } } })).toBe(0);

  // A name of only spaces, or no grade, can't be sent.
  const go = page.getByRole('button', { name: 'Continue' });
  await expect(go).toBeDisabled();
  await firstName(page).fill('Wren');
  await expect(go).toBeDisabled(); // no grade yet
  await firstName(page).fill('   ');
  await page.getByLabel('Grade').selectOption('3');
  await expect(go).toBeDisabled();
  await firstName(page).fill('Wren');

  // Two tabs: the second Continue adds nothing, and both wait for approval (2026-12-01).
  const second = await page.context().newPage();
  await second.goto('/parent/home');
  await firstName(second).fill('Duplicate');
  await second.getByLabel('Grade').selectOption('1');
  await go.click();
  await expect(step(page)).toHaveCount(0);
  await expect(waiting(page)).toBeVisible();
  await second.getByRole('button', { name: 'Continue' }).click();
  await expect(step(second)).toHaveCount(0);
  await expect(waiting(second)).toBeVisible();
  const kids = await db.student.findMany({ where: { parent: { email: 'other.family@example.com' } } });
  expect(kids.map((k) => k.firstName)).toEqual(['Wren']);
});

test('a PREVIEW parent with no children gets the full-screen step, then waits for approval with only their own family (2026-12-01)', async ({ page, as, db }) => {
  await as('tom');
  await page.goto('/parent/home');
  await expect(step(page)).toBeVisible();
  // The split auth layout, with its own code form and no app around it.
  await expect(page.locator('[data-auth-panel]')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Account/ })).toHaveCount(0);
  await expect(page.getByLabel('Invite code', { exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Unlock' })).toHaveCount(1);
  expect(await page.locator('body').innerText()).not.toMatch(OTHER_FAMILIES);

  await firstName(page).fill('Robin');
  await page.getByLabel('Grade').selectOption('0');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(step(page)).toHaveCount(0);
  await expect(waiting(page)).toBeVisible();
  for (const path of ['/parent/home', '/parent/sessions', '/parent/learning', '/parent/messages']) {
    await page.goto(path);
    await expect(page.locator('main'), path).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(waiting(page), path).toBeVisible();
    expect(await page.locator('body').innerText(), path).not.toMatch(OTHER_FAMILIES);
  }
  const tom = await db.user.findUniqueOrThrow({ where: { email: USERS.tom }, include: { students: true } });
  expect([tom.status, tom.students.map((s) => [s.firstName, s.grade])]).toEqual(['PREVIEW', [['Robin', 0]]]);
});

test('a paused parent with no children, Vienne and a signed-out visitor never get the step', async ({ page, db, browser }) => {
  const ana = await db.user.findUniqueOrThrow({ where: { email: USERS.ana } });
  await db.user.create({ data: { email: 'paused.parent@example.com', name: 'Paused Parent', role: 'PARENT', status: 'PAUSED', passwordHash: ana.passwordHash } });

  await page.goto('/parent/home');
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(step(page)).toHaveCount(0);

  await signInAs(page, 'paused.parent@example.com');
  await expect(page.getByText('Your account is paused. Message Mrs. Elliott to turn it back on.').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(step(page)).toHaveCount(0);
  await expect(firstName(page)).toHaveCount(0);
  await expect(page.getByLabel('Invite code', { exact: true })).toHaveCount(0);

  const vienne = await openAs(browser, 'vienne');
  try {
    await vienne.page.goto('/admin/today');
    await expect(main(vienne.page)).toBeVisible();
    await vienne.page.waitForLoadState('networkidle');
    await expect(step(vienne.page)).toHaveCount(0);
    expect(vienne.errors).toEqual([]);
  } finally {
    await vienne.close();
  }
});
