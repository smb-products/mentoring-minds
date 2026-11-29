/**
 * P2c holdouts: the Done column stays readable for every kind of unfinished work (redo, nobody finished, more than
 * four children, nobody at all), on a desktop and a phone; Families stays one column with no sideways scroll on a
 * 390px phone at Vienne's Large text with crowded cards, and with nothing to show. P2b.spec.ts already covers
 * parents, a preview parent and signed-out visitors being refused both pages.
 */
import type { Locator, Page } from '@playwright/test';
import { expect, freshData, openAs, test, USERS } from '../../tests/e2e/support/fixtures';
import { main, openAccount } from '../../tests/e2e/support/ui';

freshData();

const MIXED = 'Holdout P2c five children';
const NOBODY_DONE = 'Holdout P2c nobody finished';
const NO_CHILDREN = 'Holdout P2c nobody assigned';

async function settle(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('[aria-busy="true"]'), url).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
}

async function theme(page: Page, name: 'Light' | 'Dark') {
  const panel = await openAccount(page);
  await panel.getByRole('radio', { name }).click();
  await expect.poll(() => page.locator('html').evaluate((el) => el.classList.contains('dark'))).toBe(name === 'Dark');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
}

/** The initials' contrast against the card behind the avatar and against the avatar's own fill, and its opacity. */
const read = (avatar: Locator) =>
  avatar.evaluate((node) => {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
    const lum = (layers: string[]) => {
      for (const c of ['#fff', ...layers]) {
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, 1, 1);
      }
      const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const behind: string[] = [];
    for (let at = node.parentElement; at; at = at.parentElement) behind.unshift(getComputedStyle(at).backgroundColor);
    const own = [...behind, getComputedStyle(node).backgroundColor];
    const color = getComputedStyle(node).color;
    let opacity = 1;
    for (let at: Element | null = node; at; at = at.parentElement) opacity *= Number(getComputedStyle(at).opacity);
    return { onCard: ratio(lum(behind), lum([...behind, color])), onFill: ratio(lum(own), lum([...own, color])), opacity };
  });

/** What scrolls sideways: the document, the body or the app's own scroller around the page. */
const sideways = (page: Page) =>
  page.evaluate(() => {
    let scroller = document.querySelector('main h1')?.parentElement ?? null;
    while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
    if (!scroller) return ['no page scroller found'];
    return [document.documentElement, document.body, scroller].filter((el) => el.scrollWidth > el.clientWidth).map((el) => `${el.tagName} ${el.scrollWidth} > ${el.clientWidth}`);
  });

test('Done column: redo, not-started and five-child rows stay apart and readable, in light and dark, desktop and phone', async ({ browser, db }) => {
  test.setTimeout(150_000);
  const due = new Date(Date.now() + 7 * 86_400_000);
  const finished = { status: 'GRADED' as const, score: 8, maxScore: 10, submittedAt: new Date(), gradedAt: new Date() };
  const kids = ['s_mateo', 's_lucia', 's_noah', 's_sofia', 's_jordan'];
  await db.assignment.create({
    data: { title: MIXED, kind: 'PRACTICE', dueAt: due, submissions: { create: kids.map((studentId, i) => (i < 2 ? { studentId, ...finished } : { studentId, status: i === 2 ? ('RETURNED' as const) : ('ASSIGNED' as const) })) } },
  });
  await db.assignment.create({ data: { title: NOBODY_DONE, kind: 'PRACTICE', dueAt: due, submissions: { create: [{ studentId: 's_noah', status: 'RETURNED' }, { studentId: 's_sofia' }] } } });
  await db.assignment.create({ data: { title: NO_CHILDREN, kind: 'PRACTICE', dueAt: due } });

  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const s = await openAs(browser, 'vienne', { viewport });
    await settle(s.page, '/admin/assignments');
    for (const mode of ['Dark', 'Light'] as const) {
      await theme(s.page, mode);
      await main(s.page).getByRole('tab', { name: /^All assignments/ }).click();
      for (const [title, count, shown, pending] of [[MIXED, '2/5', 4, 2], [NOBODY_DONE, '0/2', 2, 2], [NO_CHILDREN, '0/0', 0, 0]] as const) {
        const where = `${mode} ${viewport.width} ${title}`;
        const row = main(s.page).locator('li', { hasText: title });
        await expect(row.getByText(count, { exact: true }), where).toBeVisible();
        await row.scrollIntoViewIfNeeded();
        await s.page.mouse.move(0, 0);
        const avatars = row.getByText(/^[A-Z]{2}$/);
        await expect(avatars, where).toHaveCount(shown);
        const boxes = await Promise.all((await avatars.all()).map(async (a) => (await a.boundingBox())!));
        boxes.sort((a, b) => a.x - b.x);
        for (let i = 1; i < boxes.length; i++) expect(boxes[i].x, `${where}: avatars ${i} and ${i + 1} overlap`).toBeGreaterThanOrEqual(boxes[i - 1].x + boxes[i - 1].width);
        // The count sits clear of the last avatar.
        if (boxes.length) {
          const n = (await row.getByText(count, { exact: true }).boundingBox())!;
          const last = boxes[boxes.length - 1];
          expect(n.x, `${where}: the count covers an avatar`).toBeGreaterThanOrEqual(last.x + last.width);
        }
        // Unfinished avatars are the dashed ones; every avatar, finished or not, reads at full strength.
        let dashed = 0;
        for (const a of await avatars.all()) {
          const r = await read(a);
          const isDashed = await a.evaluate((el) => getComputedStyle(el).borderTopStyle === 'dashed');
          if (isDashed) dashed++;
          const label = `${where} ${await a.textContent()}`;
          expect(r.opacity, `${label} is faded`).toBe(1);
          expect(r.onFill, `${label} on its fill`).toBeGreaterThanOrEqual(4.5);
          if (isDashed) expect(r.onCard, `${label} against the card`).toBeGreaterThanOrEqual(4.5);
        }
        expect(dashed, `${where}: unfinished avatars among those shown`).toBeLessThanOrEqual(5 - 2);
        if (title !== MIXED) expect(dashed, where).toBe(pending);
        else expect(dashed, `${where}: unfinished avatars among those shown`).toBeGreaterThanOrEqual(pending);
      }
      expect(await sideways(s.page), `${mode} Assignments at ${viewport.width}`).toEqual([]);
    }
    expect(s.errors).toEqual([]);
    await s.close();
  }
});

test('Families at 390px, Large text: the fullest cards, a search with no match and no families at all never scroll sideways', async ({ browser, db }) => {
  test.setTimeout(150_000);
  expect((await db.user.findUniqueOrThrow({ where: { email: USERS.vienne } })).textSize).toBe('LARGE');
  const long = 'Maria-Fernanda de los Santos Villanueva-Echeverria';
  for (const [i, status] of (['ACTIVE', 'PAUSED', 'PREVIEW'] as const).entries()) {
    await db.user.create({
      data: {
        name: i === 2 ? 'Bartholomew Wolfeschlegelsteinhausen' : `${long} ${i}`,
        email: `holdout.p2c.${i}.averylongmailboxnamewithoutanybreaks@subdomain.example.com`,
        role: 'PARENT',
        status,
        // A child with a long name, with the "No book yet" mark on the same line; no phone, so the card shows the email.
        students: status === 'PREVIEW' ? undefined : { create: [{ firstName: 'Maximiliano-Sebastian', lastName: 'Villanueva', grade: 3 }, { firstName: 'Wilhelmina', lastName: 'Villanueva', grade: 0 }] },
      },
    });
  }

  const s = await openAs(browser, 'vienne', { viewport: { width: 390, height: 844 } });
  const cards = main(s.page).locator('[role="link"]');

  /** Anything a card shows that runs past the card's own edge (text cut by an ellipsis stays inside its box). */
  const spill = () =>
    cards.evaluateAll((els) =>
      els.flatMap((card) => {
        const edge = card.getBoundingClientRect();
        return [...card.querySelectorAll('*')].flatMap((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 1 && (r.right > edge.right + 0.5 || r.left < edge.left - 0.5) ? [`${el.tagName} "${el.textContent?.slice(0, 40)}" ${Math.round(r.right)} > ${Math.round(edge.right)}`] : [];
        });
      }),
    );

  for (const mode of ['Light', 'Dark'] as const) {
    await settle(s.page, '/admin/families');
    await theme(s.page, mode);
    await expect(s.page.locator('.app-root')).toHaveAttribute('data-text', 'LARGE');
    await expect(main(s.page).getByText(`${long} 0`)).toBeVisible();
    expect(await sideways(s.page), `${mode} full cards`).toEqual([]);
    // One column: every card starts at the same left edge, one under the other.
    const boxes = await Promise.all((await cards.all()).map(async (c) => (await c.boundingBox())!));
    expect(boxes.length).toBeGreaterThan(3);
    expect(new Set(boxes.map((b) => Math.round(b.x))).size, `${mode}: more than one column`).toBe(1);
    for (const b of boxes) expect(b.x + b.width, `${mode}: a card runs off the screen`).toBeLessThanOrEqual(390);
    expect.soft(await spill(), `${mode}: card contents past the card's edge`).toEqual([]);

    // Wrong input: a long search that matches nobody.
    const search = main(s.page).getByRole('textbox', { name: 'Search families' });
    await search.fill(`<script>${'zzzz'.repeat(60)}</script>`);
    await expect(main(s.page).getByText('No families match')).toBeVisible();
    expect(await sideways(s.page), `${mode} no match`).toEqual([]);
    await search.fill('');
    await expect(cards.first()).toBeVisible();
  }

  // The empty state.
  await db.user.updateMany({ where: { role: 'PARENT' }, data: { role: 'ADMIN' } });
  for (const mode of ['Dark', 'Light'] as const) {
    await settle(s.page, '/admin/families');
    await theme(s.page, mode);
    await expect(main(s.page).getByText('No families yet')).toBeVisible();
    expect(await sideways(s.page), `${mode} no families`).toEqual([]);
  }
  expect(s.errors).toEqual([]);
  await s.close();
});
