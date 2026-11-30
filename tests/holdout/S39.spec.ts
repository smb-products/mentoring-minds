/**
 * S39 holdout: a chosen time survives a reload only while the new list still offers it. A time another
 * family took, or a day with nothing left, clears the choice; a kept time sends what is on screen now;
 * and a time chosen for one child isn't carried to her sibling.
 */
import type { Locator, Page } from '@playwright/test';
import { expect, requires, test } from '../e2e/support/fixtures';

requires('families', 'scheduling');

const MIAMI = 'America/New_York';
const plain = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The instant behind "day 14, 3:00 PM" as the drawer shows it (unique within four weeks). */
function instantFor(dayOfMonth: string, time: string) {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: MIAMI, day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const step = 15 * 60_000;
  for (let t = Math.ceil(Date.now() / step) * step; t < Date.now() + 29 * 86_400_000; t += step) {
    const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    if (p.day === dayOfMonth && `${p.hour}:${p.minute} ${p.dayPeriod}` === plain(time)) return new Date(t);
  }
  throw new Error(`no instant for day ${dayOfMonth} at ${time}`);
}

/** Does `act`, then waits for the open times it reloads to land. */
async function reload(page: Page, act: () => Promise<void>) {
  const landed = page.waitForResponse((res) => {
    const body = res.request().postData() ?? '';
    return res.request().method() === 'POST' && body.includes('durationMin') && body.includes('"from"');
  });
  await act();
  await (await landed).finished();
  await page.waitForLoadState('networkidle');
}

async function openVideo(page: Page) {
  await page.goto('/parent/sessions');
  await page.getByRole('button', { name: 'Request a session' }).first().click();
  const drawer = page.getByRole('dialog', { name: /Request a session/ });
  await expect(drawer.getByRole('radiogroup', { name: 'Day' }).getByRole('radio').nth(1)).toBeVisible();
  await reload(page, () => drawer.getByRole('radiogroup', { name: 'How' }).getByRole('radio', { name: 'Video call' }).click());
  return drawer;
}

const dayRadios = (drawer: Locator) => drawer.getByRole('radiogroup', { name: 'Day' }).getByRole('radio');
const timeRadios = (drawer: Locator) => drawer.getByRole('radiogroup', { name: /times$/ }).getByRole('radio');

/** Picks the second day and its first time. */
async function pick(drawer: Locator) {
  const day = dayRadios(drawer).nth(1);
  await day.click();
  const dayOfMonth = (await day.locator('span').nth(1).textContent())!.trim();
  const time = timeRadios(drawer).first();
  const label = (await time.textContent())!.trim();
  await time.click();
  await expect(time).toHaveAttribute('aria-checked', 'true');
  return { dayOfMonth, label, startsAt: instantFor(dayOfMonth, label) };
}

async function expectNoChoice(drawer: Locator) {
  await expect(drawer.getByText('Choose a time to continue')).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Send request' })).toBeDisabled();
  await expect(drawer.getByRole('radiogroup', { name: /times$/ }).getByRole('radio', { checked: true })).toHaveCount(0);
}

test('a time another family took before the reload is dropped, and the day stays', async ({ page, as, db }) => {
  await as('grace');
  const drawer = await openVideo(page);
  const chosen = await pick(drawer);

  const mateo = await db.student.findFirstOrThrow({ where: { parentId: 'u_ana', firstName: 'Mateo' } });
  const taken = await db.session.create({
    data: {
      studentId: mateo.id, subjectId: 'sub_math', mode: 'VIDEO', requestedById: 'u_ana', status: 'CONFIRMED',
      startsAt: chosen.startsAt, endsAt: new Date(chosen.startsAt.getTime() + 15 * 60_000), durationMin: 15, parentNote: 'HOLDOUT-ANA-ONLY',
    },
  });
  try {
    await reload(page, () => drawer.getByRole('radio', { name: '30 min' }).click());
    await expect(drawer.getByRole('radio', { name: chosen.label, exact: true })).toHaveCount(0);
    await expectNoChoice(drawer);
    const day = dayRadios(drawer).filter({ has: page.getByText(chosen.dayOfMonth, { exact: true }) });
    await expect(day).toHaveAttribute('aria-checked', 'true');
    await expect(drawer).not.toContainText(/Mateo|Mendoza|HOLDOUT-ANA-ONLY/);
  } finally {
    await db.session.delete({ where: { id: taken.id } });
  }
  // Once cleared, the choice doesn't come back by itself when the time frees up again.
  await reload(page, () => drawer.getByRole('radio', { name: '45 min' }).click());
  await expect(drawer.getByRole('radio', { name: chosen.label, exact: true })).toBeVisible();
  await expectNoChoice(drawer);
});

test('a chosen day with nothing left falls back to the first day; no times at all shows the empty state', async ({ page, as, db }) => {
  await as('grace');
  const drawer = await openVideo(page);
  const chosen = await pick(drawer);
  const made: string[] = [];
  const block = async (startsAt: Date, endsAt: Date) => made.push((await db.timeOff.create({ data: { startsAt, endsAt, reason: 'HOLDOUT-OFF-REASON' } })).id);
  try {
    // The chosen time is that day's first, so blocking from it to 12 hours on empties the rest of the day.
    await block(chosen.startsAt, new Date(chosen.startsAt.getTime() + 12 * 3_600_000));
    await reload(page, () => drawer.getByRole('radio', { name: '30 min' }).click());
    await expect(dayRadios(drawer).filter({ has: page.getByText(chosen.dayOfMonth, { exact: true }) })).toHaveCount(0);
    await expect(dayRadios(drawer).first()).toHaveAttribute('aria-checked', 'true');
    await expectNoChoice(drawer);

    await timeRadios(drawer).first().click();
    await expect(drawer.getByRole('button', { name: 'Send request' })).toBeEnabled();
    await block(new Date(), new Date(Date.now() + 40 * 86_400_000));
    await reload(page, () => drawer.getByRole('radio', { name: '45 min' }).click());
    await expect(drawer.getByText('No open times in the next four weeks')).toBeVisible();
    await expectNoChoice(drawer);
    await expect(drawer).not.toContainText('HOLDOUT-OFF-REASON');
  } finally {
    await db.timeOff.deleteMany({ where: { id: { in: made } } });
  }
});

test('a kept time is sent with the new length, and a sibling starts with no time chosen', async ({ page, as, db }) => {
  await as('ana');
  await page.goto('/parent/sessions');
  const drawer = await openVideo(page);
  const title = plain((await drawer.getByRole('heading').first().textContent())!);
  const child = title.replace('Request a session for ', '');
  const chosen = await pick(drawer);

  await reload(page, () => drawer.getByRole('radio', { name: '30 min' }).click());
  await expect(drawer.getByRole('radio', { name: chosen.label, exact: true })).toHaveAttribute('aria-checked', 'true');
  await expect(drawer.getByText(`at ${chosen.label}`)).toBeVisible();
  await expect(drawer.getByText('30 minutes, video call')).toBeVisible();
  await drawer.getByLabel('Anything Mrs. Elliott should know? (optional)').fill('HOLDOUT-S39-KEPT');
  await drawer.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('dialog', { name: 'Request sent' })).toBeVisible();

  const saved = await db.session.findMany({ where: { parentNote: 'HOLDOUT-S39-KEPT' }, include: { student: true } });
  expect(saved.map((s) => [s.startsAt.toISOString(), s.durationMin, s.mode, s.student.parentId, s.student.firstName])).toEqual([
    [chosen.startsAt.toISOString(), 30, 'VIDEO', 'u_ana', child],
  ]);

  // Pick again for the same child, close, and open the drawer: nothing is carried over.
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Request a session' }).first().click();
  const again = page.getByRole('dialog', { name: /Request a session/ });
  await expect(timeRadios(again).first()).toBeVisible();
  await expectNoChoice(again);
  await pick(again);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const other = child === 'Mateo' ? 'Lucia' : 'Mateo';
  const switcher = page.getByRole('radio', { name: new RegExp(`^${other}`) }).or(page.getByRole('button', { name: new RegExp(`^${other}`) })).or(page.getByRole('tab', { name: new RegExp(`^${other}`) }));
  await switcher.first().click();
  await page.getByRole('button', { name: 'Request a session' }).first().click();
  const sibling = page.getByRole('dialog', { name: `Request a session for ${other}` });
  await expect(timeRadios(sibling).first()).toBeVisible();
  await expectNoChoice(sibling);
});
