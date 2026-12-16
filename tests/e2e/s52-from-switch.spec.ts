import type { Page } from '@playwright/test';
import { expect, requires, test } from './support/fixtures';
import type { e2eDb } from './support/db';
import { main } from './support/ui';

/** S52: New assignment's From switch stacks on a phone, and the note's placeholder fits a hand-in. */
requires('assignments', 'content', 'families');

type Db = ReturnType<typeof e2eDb>;
const SIZES = ['NORMAL', 'LARGE', 'XLARGE'] as const;
const CHOICES = ['The book', 'A link or resource', 'From a photo'];

const setTextSize = (db: Db, textSize: (typeof SIZES)[number]) => db.user.update({ where: { id: 'u_admin' }, data: { textSize } });
const group = (page: Page) => page.getByRole('radiogroup', { name: 'Assignment type' });
const choice = (page: Page, name: string) => group(page).getByRole('radio', { name, exact: true });

/** The three choices as drawn, in order. `height` is the CSS height, before the text size's zoom. */
const drawn = (page: Page) =>
  group(page)
    .getByRole('radio')
    .evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        const box = el.parentElement!.getBoundingClientRect();
        return {
          name: el.textContent,
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          right: r.right,
          boxLeft: box.left,
          boxRight: box.right,
          height: Number.parseFloat(getComputedStyle(el).height),
          scroll: el.scrollWidth,
          client: el.clientWidth,
        };
      }),
    );

/** Every label is whole: nothing overflows its button, and no button is outside the switch. */
async function whole(page: Page) {
  const all = await drawn(page);
  expect(all.map((c) => c.name)).toEqual(CHOICES);
  for (const c of all) {
    expect(c.scroll, `${c.name} is cut`).toBeLessThanOrEqual(c.client);
    expect(c.left, `${c.name} starts outside the switch`).toBeGreaterThanOrEqual(c.boxLeft - 0.5);
    expect(c.right, `${c.name} ends outside the switch`).toBeLessThanOrEqual(c.boxRight + 0.5);
  }
  return all;
}

/** Choosing each one marks it and shows its own fields. */
async function eachShowsItsFields(page: Page) {
  const note = page.getByLabel('Note for the family (optional)');
  const only = async (name: string) => {
    for (const c of CHOICES) await expect(choice(page, c)).toHaveAttribute('aria-checked', String(c === name));
  };

  await choice(page, 'From a photo').click();
  await only('From a photo');
  await expect(main(page).getByText('Pages', { exact: true })).toBeVisible();
  await expect(page.getByLabel('From question')).toHaveCount(0);
  await expect(note).toHaveAttribute('placeholder', 'Do these pages on paper, then hand in a photo of your work.');

  await choice(page, 'A link or resource').click();
  await only('A link or resource');
  await expect(page.getByLabel('Link (optional)')).toBeVisible();
  await expect(page.getByLabel('Or from your library')).toBeVisible();
  await expect(main(page).getByText('Pages', { exact: true })).toHaveCount(0);
  await expect(note).toHaveAttribute('placeholder', 'Open the link, do the work, then tap Mark done.');

  await choice(page, 'The book').click();
  await only('The book');
  await expect(page.getByLabel('From question')).toBeVisible();
  await expect(page.getByLabel('Link (optional)')).toHaveCount(0);
  await expect(note).toHaveAttribute('placeholder', 'Do these in your book, then fill in your answers here.');
}

test.afterEach(async ({ db }) => {
  await setTextSize(db, 'NORMAL');
});

for (const size of SIZES) {
  test(`at 390, ${size} text: the three choices are whole and stacked, 44px each @phone`, async ({ page, as, db }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setTextSize(db, size);
    await as('vienne');
    await page.goto('/admin/assignments/new');
    await expect(page.locator('.app-root').first()).toHaveAttribute('data-text', size);
    await expect(choice(page, 'The book')).toHaveAttribute('aria-checked', 'true');

    const all = await whole(page);
    for (const [i, c] of all.entries()) {
      expect(c.height, `${c.name} height`).toBeGreaterThanOrEqual(44);
      expect(c.right - c.left, `${c.name} fills its row`).toBeGreaterThan((c.boxRight - c.boxLeft) * 0.95);
      if (i) expect(c.top, `${c.name} is below ${all[i - 1].name}`).toBeGreaterThanOrEqual(all[i - 1].bottom - 0.5);
    }
    await eachShowsItsFields(page);
  });
}

test('at 1280: the three choices are whole and on one row', async ({ page, as }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await as('vienne');
  await page.goto('/admin/assignments/new');
  await expect(choice(page, 'The book')).toBeVisible();
  const all = await whole(page);
  for (const [i, c] of all.entries()) {
    expect(Math.abs(c.top - all[0].top), `${c.name} is on the first row`).toBeLessThan(1);
    if (i) expect(c.left, `${c.name} is after ${all[i - 1].name}`).toBeGreaterThanOrEqual(all[i - 1].right - 0.5);
  }
  await eachShowsItsFields(page);
});

test('the note’s placeholder says hand in only while Needs hand-in is ticked', async ({ page, as }) => {
  const HAND_IN = 'Open the worksheet, do it on paper, then hand in a photo of your work.';
  const DONE = 'Open the link, do the work, then tap Mark done.';
  await as('vienne');
  await page.goto('/admin/assignments/new');
  const note = page.getByLabel('Note for the family (optional)');
  const handIn = page.getByRole('checkbox', { name: /Needs hand-in/ });
  const tick = () => page.locator('label', { hasText: 'Needs hand-in' }).click();

  await choice(page, 'A link or resource').click();
  await expect(note).toHaveAttribute('placeholder', DONE);
  await page.getByLabel('Or from your library').selectOption({ label: 'Fraction strips worksheet' });
  await expect(handIn).not.toBeChecked();
  await expect(note).toHaveAttribute('placeholder', DONE);

  await tick();
  await expect(handIn).toBeChecked();
  await expect(note).toHaveAttribute('placeholder', HAND_IN);
  await tick();
  await expect(handIn).not.toBeChecked();
  await expect(note).toHaveAttribute('placeholder', DONE);

  // Ticked, then a pasted link: there's nothing to hand in any more.
  await tick();
  await expect(note).toHaveAttribute('placeholder', HAND_IN);
  await page.getByLabel('Link (optional)').fill('https://example.com/fractions');
  await expect(handIn).toHaveCount(0);
  await expect(note).toHaveAttribute('placeholder', DONE);
});
