import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect, freshData, openAs, signInNewParent, test } from './support/fixtures';
import { main } from './support/ui';

/**
 * R6 (P-ui D1–D7, D10, T2–T5, T8–T10, P4, P5): fields and dropdowns. One placeholder colour, a 3:1 border at rest,
 * one focus ring, a disabled look, number and date fields that suit a tablet, autofill in the card's colours,
 * the global focus outline following each element's own corners, thin scrollbars, Add session's custom box,
 * the composer in the field style, a two-line Short description, and one recipe for the auth and family fields.
 */
freshData();

const IPAD_AIR = { width: 820, height: 1180 };

/** A colour as the browser computes it, from a throwaway element styled with `style` (or a class Tailwind built). */
async function probe(page: Page, { className = '', style = '' }: { className?: string; style?: string }, prop: 'color' | 'backgroundColor' | 'borderTopColor') {
  return page.evaluate(
    ({ className, style, prop }) => {
      const el = document.createElement('div');
      el.className = className;
      el.setAttribute('style', style);
      document.querySelector('.app-root')!.appendChild(el);
      const value = getComputedStyle(el)[prop];
      el.remove();
      return value;
    },
    { className, style, prop },
  );
}

const css = (locator: Locator, prop: string, pseudo?: string) =>
  locator.evaluate((el, [prop, pseudo]) => getComputedStyle(el, pseudo || null).getPropertyValue(prop), [prop, pseudo ?? ''] as const);

/** Every style rule on the page, through document.styleSheets (inside @layer and @media too). */
async function styleRules(page: Page) {
  return page.evaluate(() => {
    const out: { selector: string; text: string }[] = [];
    const walk = (rules: CSSRuleList) => {
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSStyleRule) out.push({ selector: rule.selectorText, text: rule.style.cssText });
        if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules) walk((rule as CSSGroupingRule).cssRules);
      }
    };
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        walk(sheet.cssRules);
      } catch {
        /* a cross-origin sheet: not ours */
      }
    }
    return out;
  });
}

test('New assignment: placeholder, border, one focus ring, number field, disabled select', async ({ page, as }) => {
  await as('vienne');
  await page.goto('/admin/assignments/new');
  await page.mouse.move(0, 0);

  // D1: the placeholder is the new --placeholder token (neutral-500, #6c7380).
  const note = page.getByLabel('Note for the family (optional)');
  await expect(note).toBeVisible();
  expect(await css(note, 'color', '::placeholder')).toBe('rgb(108, 115, 128)');
  // D2: the resting border is input/80.
  expect(await css(note, 'border-top-color')).toBe(await probe(page, { className: 'border border-input/80' }, 'borderTopColor'));

  // D3: one ring: a box-shadow, no outline.
  await page.getByLabel('Grade', { exact: true }).selectOption({ label: 'Grade 5' });
  await page.getByLabel('Test', { exact: true }).selectOption({ label: 'Test 1' });
  const from = page.getByLabel('From question');
  await from.click();
  await expect(from).toBeFocused();
  expect(await css(from, 'outline-style')).toBe('none');
  await expect.poll(() => css(from, 'box-shadow')).toMatch(/rgba?\(.*\) 0px 0px 0px 3px/);
  expect(await css(from, 'border-top-color')).toBe(await probe(page, { style: 'color: var(--ring)' }, 'color'));

  // T4, T5: the number keyboard, and no spinner arrows.
  await expect(from).toHaveAttribute('inputmode', 'numeric');
  expect(await css(from, 'appearance')).toBe('textfield');
  const rules = await styleRules(page);
  // The build may split a selector list with vendor pseudo-elements into one rule each.
  for (const pseudo of ['::-webkit-inner-spin-button', '::-webkit-outer-spin-button']) {
    const spin = rules.filter((r) => r.selector.includes(pseudo)).map((r) => r.text).join(' ');
    expect(spin, `${pseudo} is hidden`).toMatch(/appearance: none/);
    expect(spin, pseudo).toMatch(/margin: 0(px)?/);
  }

  // D4: with a link pasted, the library select looks disabled, and its chevron dims.
  await page.getByRole('radio', { name: 'A link or resource' }).click();
  await page.getByLabel('Link (optional)').fill('https://example.com/fractions');
  const library = page.getByLabel('Or from your library');
  await expect(library).toBeDisabled();
  await expect.poll(() => css(library, 'background-color')).toBe(await probe(page, { style: 'color: var(--muted)' }, 'color'));
  expect(await css(library, 'cursor')).toBe('not-allowed');
  expect(await css(library.locator('xpath=following-sibling::*[local-name()="svg"]'), 'opacity')).toBe('0.5');
});

test('globals.css: autofill, the date picker icon, tap highlight, the focus outline and scrollbars', async ({ page, as }) => {
  await as('vienne');
  await page.goto('/admin/families');
  await expect(main(page).getByRole('heading').first()).toBeVisible();
  const rules = await styleRules(page);

  // D5: autofill keeps the card's fill and the text colour.
  // The build may split the selector list (vendor pseudo-classes) into one rule each: each one must carry it all.
  for (const state of ['', ':hover', ':focus']) {
    const selector = `input:-webkit-autofill${state}`;
    const text = rules.filter((r) => r.selector.split(',').some((s) => s.trim() === selector)).map((r) => r.text).join(' ');
    expect(text, selector).toMatch(/box-shadow: [^;]*1000px[^;]*var\(--card\)[^;]*inset/);
    expect(text, selector).toMatch(/-webkit-text-fill-color: var\(--foreground\)/);
    expect(text, selector).toMatch(/caret-color: var\(--foreground\)/);
  }

  // D6: the date and time picker icon.
  // (Tailwind's preflight has its own rule for it too, so read them all.)
  const picker = rules.filter((r) => /::-webkit-calendar-picker-indicator$/.test(r.selector.trim())).map((r) => r.text).join(' ');
  expect(picker).toMatch(/opacity: 0\.55/);
  expect(picker).toMatch(/cursor: pointer/);
  expect(rules.find((r) => /::-webkit-calendar-picker-indicator:hover/.test(r.selector))?.text).toMatch(/opacity: 1/);

  // D3: the global :focus-visible keeps its 2px outline and offset, and sets no corners.
  const focus = rules.find((r) => r.selector.trim() === ':focus-visible');
  expect(focus?.text).toMatch(/outline: 2px solid var\(--ring\)/);
  expect(focus?.text).toMatch(/outline-offset: 2px/);
  expect(focus?.text).not.toMatch(/border-radius/);

  // T2: no tap flash.
  const button = main(page).getByRole('button').first();
  expect(await css(button, '-webkit-tap-highlight-color')).toBe('rgba(0, 0, 0, 0)');
  expect(await css(main(page).getByRole('link').first(), '-webkit-tap-highlight-color')).toBe('rgba(0, 0, 0, 0)');

  // D10: the page body scrolls with a thin scrollbar; the sidebar keeps none.
  const body = main(page).locator('xpath=ancestor-or-self::*[contains(concat(" ", normalize-space(@class), " "), " overflow-y-auto ")][1]');
  const scroller = (await body.count()) ? body : main(page).locator('.overflow-y-auto').first();
  expect(await css(scroller, 'scrollbar-width')).toBe('thin');
  expect(await css(scroller, 'scrollbar-color')).not.toBe('auto');
  const rail = page.getByRole('complementary', { name: 'Main navigation' }).locator('nav').first();
  expect(await css(rail, 'scrollbar-width')).toBe('none');
});

test('a focused card or avatar keeps its own corners', async ({ page, as }) => {
  await as('vienne');
  await page.goto('/admin/families');
  const card = main(page).locator('a.rounded-lg, button.rounded-lg').first();
  await expect(card).toBeVisible();
  const before = await css(card, 'border-top-left-radius');
  expect(before).toBe('16px');
  // Focus it by keyboard, so it matches :focus-visible.
  await card.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(card).toBeFocused();
  expect(await card.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
  expect(await css(card, 'border-top-left-radius')).toBe(before);
  expect(await css(card, 'outline-style')).toBe('solid');

  const round = page.locator('button.rounded-full, a.rounded-full').first();
  if (await round.count()) {
    const r = await css(round, 'border-top-left-radius');
    await round.focus();
    expect(await css(round, 'border-top-left-radius')).toBe(r);
  }
});

test('Add session: "Keep it on my list of locations" is the app’s box, by click and Space', async ({ page, as }) => {
  await as('vienne');
  await page.goto('/admin/schedule');
  await page.getByRole('button', { name: 'Add session' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add session' });
  await dialog.getByRole('radiogroup', { name: 'Location' }).getByRole('radio', { name: 'Other location', exact: true }).click();
  const keep = dialog.getByRole('checkbox', { name: 'Keep it on my list of locations' });
  const box = dialog.locator('label', { hasText: 'Keep it on my list of locations' }).locator('[data-checkbox]');
  await expect(box).toBeVisible();
  // CheckRow's box: 18px, 4px corners (CSS px; Vienne's text size may zoom the screen).
  expect([await css(box, 'width'), await css(box, 'height'), await css(box, 'border-top-left-radius')]).toEqual(['18px', '18px', '4px']);
  // The native box is there for the screen reader, the keyboard and the click, but not drawn: it's invisible,
  // laid over the drawn box (amend: not sr-only, so places.spec's uncheck() still reaches it).
  expect(await css(keep, 'opacity')).toBe('0');
  // The drawer slides in, and the two boxes are measured one after the other, so wait until it has settled (T2).
  await expect.poll(async () => {
    const [k, b] = [await keep.boundingBox(), await box.boundingBox()];
    return Math.abs(k!.x - b!.x) + Math.abs(k!.y - b!.y) + Math.abs(k!.width - b!.width);
  }).toBeLessThan(1);
  await expect(keep).toBeChecked();
  const on = await css(box, 'background-color');

  // A click on the drawn box.
  const at = (await box.boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await expect(keep).not.toBeChecked();
  // The box fades its colour (transition-colors), and a read in the same frame as the change still gets the old
  // one, so wait for it (T2).
  await expect.poll(() => css(box, 'background-color')).not.toBe(on);

  // Space, from the keyboard: the ring shows on the box.
  await dialog.getByLabel('Where').focus();
  await page.keyboard.press('Tab');
  await expect(keep).toBeFocused();
  expect(await css(box, 'outline-style')).toBe('solid');
  await page.keyboard.press('Space');
  await expect(keep).toBeChecked();

  // The drawer's body scrolls with the thin scrollbar too (D10).
  expect(await css(dialog.locator('.kid-drawer-body'), 'scrollbar-width')).toBe('thin');
});

test('the composer has the field style: a card’s fill', async ({ page, as, db }) => {
  const conversation = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_ana' } });
  await as('vienne');
  await page.goto(`/admin/messages/${conversation.id}`);
  const composer = page.getByRole('textbox', { name: 'Message' });
  await expect(composer).toBeVisible();
  await page.mouse.move(0, 0);
  const card = await probe(page, { style: 'color: var(--card)' }, 'color');
  expect(await css(composer, 'background-color')).toBe(card);
  expect(await css(composer, 'color', '::placeholder')).toBe('rgb(108, 115, 128)');
  expect(await css(composer, 'resize')).toBe('none');
  expect(await css(composer, 'border-top-color')).toBe(await probe(page, { className: 'border border-input/80' }, 'borderTopColor'));
  await composer.click();
  expect(await css(composer, 'outline-style')).toBe('none');
  await expect.poll(() => css(composer, 'box-shadow')).toMatch(/0px 0px 0px 3px/);
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
});

test('the Resource page’s Short description is a two-line textarea', async ({ page, as, db }) => {
  const resource = await db.resource.findFirstOrThrow({ where: { deletedAt: null }, orderBy: { id: 'asc' } });
  await as('vienne');
  await page.goto(`/admin/content/${resource.id}`);
  const description = main(page).getByLabel('Short description');
  await expect(description).toBeVisible();
  expect(await description.evaluate((el) => el.tagName)).toBe('TEXTAREA');
  await expect(description).toHaveAttribute('rows', '2');
});

test('by touch: Segmented is 44px and a textarea has no resize grip; a mouse keeps today’s', async ({ browser, page, as }) => {
  const touch = await openAs(browser, 'vienne', { viewport: IPAD_AIR, hasTouch: true, isMobile: true });
  await touch.page.goto('/admin/assignments/new');
  const radio = touch.page.getByRole('radio', { name: 'The book' });
  await expect(radio).toBeVisible();
  expect(Number.parseFloat(await css(radio, 'height')), 'Segmented by touch').toBeGreaterThanOrEqual(44);
  expect(await css(touch.page.getByLabel('Note for the family (optional)'), 'resize')).toBe('none');
  expect(touch.errors).toEqual([]);
  await touch.close();

  await as('vienne');
  await page.goto('/admin/assignments/new');
  expect(await css(page.getByRole('radio', { name: 'The book' }), 'height'), 'Segmented with a mouse').toBe('34px');
  expect(await css(page.getByLabel('Note for the family (optional)'), 'resize')).toBe('vertical');
});

test('a waiting parent at 390: the Grade select has no browser arrow and shows the app’s chevron', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInNewParent(page, 'Rosa Ferrer', `rosa.r6.${Date.now()}@example.com`);
  const grade = page.getByLabel('Grade');
  await expect(grade).toBeVisible();
  expect(await css(grade, 'appearance')).toBe('none');
  const chevron = grade.locator('xpath=following-sibling::*[local-name()="svg"]');
  await expect(chevron).toBeVisible();
  const [g, c] = [await grade.boundingBox(), await chevron.boundingBox()];
  expect(c!.x + c!.width, 'the chevron sits inside the select').toBeLessThanOrEqual(g!.x + g!.width);
  expect(c!.x).toBeGreaterThan(g!.x + g!.width / 2);
  // The recipe: h-12 (3rem: 45px on the 15px root), 10px corners.
  expect(await css(grade, 'height')).toBe('45px');
  expect(await css(grade, 'border-top-left-radius')).toBe('10px');
  expect(await css(page.getByLabel('Child’s first name'), 'border-top-left-radius')).toBe('10px');
});

test('source: the four forms use the field recipe, with no rounded-[12px] and no bare select', () => {
  const read = (p: string) => readFileSync(path.join(process.cwd(), p), 'utf8');
  const forms = [
    'src/app/(auth)/join/[token]/JoinForm.tsx',
    'src/components/family/AddChildrenForm.tsx',
    'src/components/family/InviteCodeForm.tsx',
    'src/components/family/ChangePasswordForm.tsx',
  ];
  for (const f of forms) {
    const src = read(f);
    expect(src, f).not.toContain('rounded-[12px]');
    expect(src, f).toMatch(/from '@\/components\/auth\/field'/);
    // Every select takes the select recipe (no bare native select with the browser's arrow).
    for (const select of src.split('<select').slice(1)) expect(select.slice(0, select.indexOf('</select>')), f).toMatch(/className=\{authSelect\}/);
  }
  const recipe = read('src/components/auth/field.ts');
  for (const cls of ['h-12', 'rounded-md', 'placeholder:text-placeholder', 'border-input/80', 'hover:border-input', 'focus-visible:ring-3', 'disabled:bg-muted', 'appearance-none']) {
    expect(recipe, cls).toContain(cls);
  }
});
