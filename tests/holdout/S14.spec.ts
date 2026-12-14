/** S14 holdouts: on the invite link's form (the only way to make an account since 2026-12-09), an over-long password is explained and makes no account; the longest one keeps working. */
import type { Page } from '@playwright/test';
import { codeHint, hashCode, hashLink, makeCode, makeLinkToken } from '../../src/lib/codes-core';
import { e2eDb } from '../e2e/support/db';
import { expect, freshData, test } from '../e2e/support/fixtures';

freshData();

async function signUp(page: Page, email: string, password: string) {
  const token = makeLinkToken();
  const code = makeCode();
  await e2eDb().invite.create({
    data: { codeHash: hashCode(code), codeHint: codeHint(code), linkHash: hashLink(token), parentName: 'Rosa Diaz', plannedStudents: [], expiresAt: new Date(Date.now() + 14 * 86400000) },
  });
  await page.goto(`/join/${token}`);
  await page.getByLabel('Your name').fill('Rosa Diaz');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Choose a password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
}

async function signIn(page: Page, email: string, password: string) {
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('201 characters: told it is too long, no account, still signed out @phone', async ({ page, db }) => {
  const email = `s14-long-${Date.now()}@example.com`;
  await signUp(page, email, 'p'.repeat(201));
  await expect(page.locator('form p[role=alert]')).toHaveText('That password is too long');
  await expect(page).toHaveURL(/\/join\//);
  expect(await db.user.count({ where: { email } })).toBe(0);
  await page.goto('/parent/home');
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('exactly 200 characters: signs up, signs out and signs in again; one character more does not', async ({ page }) => {
  const email = `s14-max-${Date.now()}@example.com`;
  const password = `Aa1 ${'m'.repeat(195)}!`;
  expect(password).toHaveLength(200);
  await signUp(page, email, password);
  await page.waitForURL('**/parent/home');
  // No children yet, so the Add your child step shows (J2): sign out with its own button.
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.waitForURL('**/sign-in');
  await signIn(page, email, `${password}x`);
  await expect(page.locator('form p[role=alert]')).toContainText('That email and password don’t match');
  await expect(page).toHaveURL(/\/sign-in$/);
  await signIn(page, email, password);
  await page.waitForURL('**/parent/home');
});
