/**
 * R14 holdouts: the two users the ticket's spec doesn't sign in (Vienne and a child), the narrow phone where wider arrows
 * have least room, and a photo that didn't upload. Demo data only.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { DEMO_PASSWORD } from '../../prisma/data';
import { expect, freshData, openAs, test } from '../../tests/e2e/support/fixtures';
import { main } from '../../tests/e2e/support/ui';

freshData();

const png = fs.readFileSync(path.join(process.cwd(), 'tests/e2e/files/page.png'));
const photo = (name: string) => ({ name, mimeType: 'image/png', buffer: png });
const three = [photo('one.png'), photo('two.png'), photo('three.png')];

/** Every one of these controls is at least 44×44px on screen. */
async function big(controls: Locator, label: string) {
  await expect(controls.first()).toBeVisible();
  for (const control of await controls.all()) {
    const box = (await control.boundingBox())!;
    const name = `${label}: ${(await control.getAttribute('aria-label')) ?? (await control.textContent())}`;
    // boundingBox is in zoomed px; a hair under 44 is rounding.
    expect(box.width, `${name} width`).toBeGreaterThanOrEqual(43.9);
    expect(box.height, `${name} height`).toBeGreaterThanOrEqual(43.9);
  }
}

/** Each picker button is inside its own photo's column, on the screen, and isn't covered by another control. */
async function reachable(page: Page) {
  const problems = await main(page).locator('ol > li').evaluateAll((tiles) =>
    tiles.flatMap((li, i) =>
      [...li.querySelectorAll('button')].flatMap((b) => {
        b.scrollIntoView({ block: 'center' });
        const box = b.getBoundingClientRect();
        const own = li.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        const name = `photo ${i + 1} ${b.getAttribute('aria-label') ?? b.textContent}`;
        const out: string[] = [];
        if (box.left < own.left - 0.5 || box.right > own.right + 0.5) out.push(`${name} sticks out of its column (${Math.round(box.left)}–${Math.round(box.right)} in ${Math.round(own.left)}–${Math.round(own.right)})`);
        if (!hit || !(b === hit || b.contains(hit))) out.push(`${name} is covered`);
        return out;
      }),
    ),
  );
  // Soft, so the rest (tabs, taps, a failed photo) is still checked when the layout is off.
  expect.soft(problems).toEqual([]);
  // From an iPhone's width up, 'Page 2' beside its two arrows stays on one line, as before the arrows grew.
  if (page.viewportSize()!.width >= 375) {
    const wrapped = await main(page).locator('ol > li > div:last-child > span:first-child').evaluateAll((labels) =>
      // One client rect per line of text.
      labels.filter((l) => {
        const text = document.createRange();
        text.selectNodeContents(l);
        return new Set([...text.getClientRects()].map((r) => Math.round(r.top))).size > 1;
      }).map((l) => l.textContent),
    );
    expect.soft(wrapped, 'labels broken onto two lines').toEqual([]);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no sideways scroll').toBe(true);
}

test('Vienne, by touch: her page photos’ buttons and page tabs are 44px, and the arrows still work', async ({ browser }) => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 740 }, { width: 820, height: 1180 }]) {
    const vienne = await openAs(browser, 'vienne', { viewport, hasTouch: true, isMobile: true });
    const page = vienne.page;
    await page.goto('/admin/assignments/new');
    await page.getByRole('radio', { name: 'From a photo' }).click();
    await page.getByLabel('Choose photos').setInputFiles(three);
    await expect(main(page).getByText('3 pages ready').first()).toBeVisible();
    await big(main(page).getByRole('button', { name: /^(Remove page|Move page)/ }), `${viewport.width}`);
    await reachable(page);

    const images = main(page).locator('ol > li img');
    const before = await images.evaluateAll((els) => els.map((e) => e.getAttribute('src')));
    await main(page).getByRole('button', { name: 'Move page 2 earlier' }).tap();
    await expect(images.first()).toHaveAttribute('src', before[1]!);
    await main(page).getByRole('button', { name: 'Remove page 3' }).tap();
    await expect(images).toHaveCount(2);

    for (const route of ['/admin/assignments', '/admin/schedule', '/admin/content', '/admin/families']) {
      await page.goto(route);
      await big(page.getByRole('tablist').first().getByRole('tab'), `${route} at ${viewport.width}`);
    }
    expect(vienne.errors).toEqual([]);
    await vienne.close();
  }
});

test('a child at Large text on a narrow phone: tabs and photo buttons are 44px, and a failed photo can be removed', async ({ browser, db }) => {
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { id: 'u_ana' } });
  const login = await db.user.create({ data: { name: 'Mateo Mendoza', username: 'holdout.mateo', passwordHash, role: 'STUDENT', status: 'ACTIVE', textSize: 'LARGE' } });
  await db.student.update({ where: { id: 's_mateo' }, data: { loginId: login.id } });
  const assignment = await db.assignment.create({
    data: { title: 'Holdout paper sheet', kind: 'PHOTO', subjectId: 'sub_math', pages: [{ fileId: 'fa_hundred' }], submissions: { create: [{ studentId: 's_mateo' }] } },
    include: { submissions: true },
  });

  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, timezoneId: 'America/New_York', locale: 'en-US' });
  const page = await context.newPage();
  await page.goto('/sign-in');
  await page.getByLabel('Email or username').fill('holdout.mateo');
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/student/home');

  await page.goto('/student/learning');
  await expect(page.locator('#mm-root')).toHaveAttribute('data-text', 'LARGE');
  await big(page.getByRole('tablist', { name: 'Learning views' }).getByRole('tab'), 'child');

  await page.goto(`/student/learning/${assignment.submissions[0].id}`);
  await page.getByLabel('Choose photos or files').setInputFiles(three);
  await expect(main(page).getByRole('button', { name: 'Hand it in' })).toBeEnabled();
  await big(main(page).getByRole('button', { name: /^(Remove photo|Move photo)/ }), 'child');
  await reachable(page);

  // One more that fails to go up: its Remove is as big, and Hand it in comes back once it's gone.
  await page.route('**/api/files/upload/**', (route) => route.fulfill({ status: 500, body: '' }));
  await page.getByLabel('Choose photos or files').setInputFiles([photo('four.png')]);
  await expect(main(page).getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(main(page).getByRole('button', { name: 'Hand it in' })).toBeDisabled();
  const remove = main(page).getByRole('button', { name: 'Remove photo 4' });
  await big(remove, 'failed');
  // It was so before R14 too: at Large text on a 360px phone the upload's message covers the whole tile, Remove included.
  await remove.tap({ timeout: 5000 });
  await expect(main(page).locator('ol > li')).toHaveCount(3);
  await expect(main(page).getByRole('button', { name: 'Hand it in' })).toBeEnabled();
  await context.close();
});
