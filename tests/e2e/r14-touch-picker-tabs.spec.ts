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

/** Round 2: the buttons of a photo stay in its own column, and its label is whole, on one line. */
async function tileProblems(page: Page) {
  return main(page).locator('ol > li').evaluateAll((tiles) =>
    tiles.flatMap((li, i) => {
      const own = li.getBoundingClientRect();
      const out: string[] = [];
      for (const b of li.querySelectorAll('button')) {
        const box = b.getBoundingClientRect();
        const name = b.getAttribute('aria-label') ?? b.textContent;
        if (box.left < own.left - 0.5 || box.right > own.right + 0.5) out.push(`${name} sticks out of its column`);
        if (b.offsetWidth < 44 || b.offsetHeight < 44) out.push(`${name} is ${b.offsetWidth}×${b.offsetHeight}`);
      }
      const label = li.querySelector<HTMLElement>(`span[title="Photo ${i + 1}"]`);
      if (!label) return [...out, `photo ${i + 1} has no label`];
      const text = document.createRange();
      text.selectNodeContents(label);
      if (new Set([...text.getClientRects()].map((r) => Math.round(r.top))).size !== 1) out.push(`${label.title} breaks onto two lines`);
      if (label.scrollWidth > label.clientWidth) out.push(`${label.title} is cut off`);
      return out;
    }),
  );
}

test.afterEach(async ({ db }) => {
  await db.user.update({ where: { id: 'u_ana' }, data: { textSize: 'NORMAL' } });
});

for (const textSize of ['NORMAL', 'LARGE', 'XLARGE'] as const) {
  test(`by touch on a phone at ${textSize} text, the picker fits its columns and a photo that didn't upload can be removed`, async ({ browser, db }) => {
    await db.user.update({ where: { id: 'u_ana' }, data: { textSize } });
    const submissionId = await paperHomework(db);
    for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 740 }]) {
      const touch = await openAs(browser, 'ana', { viewport, hasTouch: true, isMobile: true });
      const page = touch.page;
      const at = `${viewport.width}px`;
      await page.goto(`/parent/learning/${submissionId}`);
      await expect(page.locator('#mm-root')).toHaveAttribute('data-text', textSize);
      const choose = page.getByLabel('Choose photos or files');
      const handIn = main(page).getByRole('button', { name: 'Hand it in' });
      await choose.setInputFiles([photo('one.png'), photo('two.png'), photo('three.png')]);
      await expect(handIn).toBeEnabled();
      expect(await tileProblems(page), at).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${at}: no sideways scroll`).toBe(true);

      await page.route('**/api/files/upload/**', (route) => route.fulfill({ status: 500, body: '' }));
      await choose.setInputFiles([photo('four.png')]);
      const tile = main(page).locator('ol > li').nth(3);
      const again = tile.getByRole('button', { name: 'Try again' });
      const remove = tile.getByRole('button', { name: 'Remove photo 4' });
      await expect(again).toBeVisible();
      await expect(handIn).toBeDisabled();
      expect(await tileProblems(page), `${at}, one failed`).toEqual([]);
      // The whole message shows: below Remove, inside the photo's frame.
      const message = (await tile.locator('p').boundingBox())!;
      const frame = (await tile.locator('> div').first().boundingBox())!;
      const removeBox = (await remove.boundingBox())!;
      const againBox = (await again.boundingBox())!;
      expect(message.y, `${at}: message starts below Remove`).toBeGreaterThanOrEqual(removeBox.y + removeBox.height - 0.5);
      expect(againBox.y, `${at}: Try again is below the message`).toBeGreaterThanOrEqual(message.y + message.height - 0.5);
      expect(againBox.y + againBox.height, `${at}: Try again is inside the photo`).toBeLessThanOrEqual(frame.y + frame.height + 0.5);

      await again.tap();
      await expect(again).toBeVisible();
      await remove.tap();
      await expect(main(page).locator('ol > li')).toHaveCount(3);
      await expect(handIn).toBeEnabled();
      expect(touch.errors).toEqual([]);
      await touch.close();
    }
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
