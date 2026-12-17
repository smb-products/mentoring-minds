import fs from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import type { e2eDb } from './support/db';
import { expect, freshData, openAs, test } from './support/fixtures';
import { main } from './support/ui';

/**
 * R14: on a touch screen the photo picker's Remove and arrows, and Learning's tabs, are at least 44×44px
 * (R7 did the small buttons, R12 the default Button). A mouse keeps today's sizes.
 */
freshData();

const TOUCH = [
  { width: 390, height: 844 },
  { width: 820, height: 1180 },
];
const png = fs.readFileSync(path.join(process.cwd(), 'tests/e2e/files/page.png'));
const photo = (name: string) => ({ name, mimeType: 'image/png', buffer: png });

/** Homework on paper for Ana's Mateo, not handed in yet. */
async function paperHomework(db: ReturnType<typeof e2eDb>) {
  const assignment = await db.assignment.create({
    data: {
      title: 'Fractions on paper',
      instructions: 'Show your work.',
      kind: 'PHOTO',
      subjectId: 'sub_math',
      pages: [{ fileId: 'fa_hundred' }],
      submissions: { create: [{ studentId: 's_mateo' }] },
    },
    include: { submissions: true },
  });
  return assignment.submissions[0].id;
}

/** A control's size in CSS px. */
async function size(control: Locator) {
  await expect(control).toBeVisible();
  return control.evaluate((el) => {
    const { width, height } = getComputedStyle(el);
    return { width: Number.parseFloat(width), height: Number.parseFloat(height) };
  });
}

/** The hand-in with two photos added: both Removes, and the one arrow each photo has. */
async function pickerSizes(page: Page, submissionId: string) {
  await page.goto(`/parent/learning/${submissionId}`);
  await page.getByLabel('Choose photos or files').setInputFiles([photo('one.png'), photo('two.png')]);
  await expect(main(page).getByRole('button', { name: 'Hand it in' })).toBeEnabled();
  const sizes: Record<string, { width: number; height: number }> = {};
  for (const name of ['Remove photo 1', 'Remove photo 2', 'Move photo 1 later', 'Move photo 2 earlier']) {
    sizes[name] = await size(main(page).getByRole('button', { name, exact: true }));
  }
  return sizes;
}

async function tabSizes(page: Page) {
  await page.goto('/parent/learning');
  const tabs = page.getByRole('tablist', { name: 'Learning views' }).getByRole('tab');
  await expect(tabs).toHaveText([/^To do/, /^Redo/, 'Finished', 'Library']);
  return Promise.all((await tabs.all()).map(size));
}

for (const viewport of TOUCH) {
  test(`by touch at ${viewport.width}×${viewport.height}, the photo picker's Remove and arrows are at least 44×44px`, async ({ browser, db }) => {
    const submissionId = await paperHomework(db);
    const touch = await openAs(browser, 'ana', { viewport, hasTouch: true, isMobile: true });
    for (const [name, { width, height }] of Object.entries(await pickerSizes(touch.page, submissionId))) {
      expect(width, `${name}: width`).toBeGreaterThanOrEqual(44);
      expect(height, `${name}: height`).toBeGreaterThanOrEqual(44);
    }
    expect(touch.errors).toEqual([]);
    await touch.close();
  });

  test(`by touch at ${viewport.width}×${viewport.height}, Learning's tabs are at least 44×44px`, async ({ browser }) => {
    const touch = await openAs(browser, 'ana', { viewport, hasTouch: true, isMobile: true });
    for (const [i, { width, height }] of (await tabSizes(touch.page)).entries()) {
      expect(width, `tab ${i + 1}: width`).toBeGreaterThanOrEqual(44);
      expect(height, `tab ${i + 1}: height`).toBeGreaterThanOrEqual(44);
    }
    expect(touch.errors).toEqual([]);
    await touch.close();
  });
}

test('with a mouse at 1280×800 the picker’s buttons and the tabs keep today’s height', async ({ page, as, db }) => {
  const submissionId = await paperHomework(db);
  await as('ana');
  // size-11 and min-h-10 on the 15px root.
  const sizes = await pickerSizes(page, submissionId);
  for (const name of ['Remove photo 1', 'Remove photo 2']) expect(sizes[name], name).toEqual({ width: 41.25, height: 41.25 });
  for (const name of ['Move photo 1 later', 'Move photo 2 earlier']) expect(sizes[name].height, name).toBe(37.5);
  // h-10.
  for (const { height } of await tabSizes(page)) expect(height).toBe(37.5);
});
