import { expect, freshData, test } from './support/fixtures';
import { expectToast, main } from './support/ui';

/** Mrs. Elliott's own places to meet (Settings), and a session somewhere that isn't on the list. */
freshData();

test('she adds a place in Settings, books a session there, and one at another location', async ({ page, as, db }) => {
  await as('vienne');
  await page.goto('/admin/settings');
  await main(page).getByLabel('Name of the place').fill('Pine Street Library');
  await main(page).getByRole('button', { name: 'Add location' }).click();
  await expectToast(page, 'Location added');
  await expect(main(page).getByText('Pine Street Library', { exact: true })).toBeVisible();
  await expect(main(page).getByRole('button', { name: 'Remove Pine Street Library' })).toBeVisible();

  const book = async (pick: (dialog: ReturnType<typeof page.getByRole>) => Promise<unknown>, day: string) => {
    await page.goto('/admin/schedule');
    await page.getByRole('button', { name: 'Add session' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Add session' });
    await dialog.getByLabel('Student').selectOption('s_mateo');
    await dialog.getByLabel('Date').fill(day);
    await dialog.getByLabel('Start time').fill('06:05');
    await pick(dialog);
    await dialog.getByRole('button', { name: 'Add session' }).click();
    await expectToast(page, 'Session added');
  };
  const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

  // The choices are right there in the panel: no list to open, and no trip to Settings.
  const place = (d: ReturnType<typeof page.getByRole>, name: string) => d.getByRole('radiogroup', { name: 'Location' }).getByRole('radio', { name, exact: true });
  await book(async (d) => {
    await place(d, 'Pine Street Library').click();
    await expect(place(d, 'Pine Street Library')).toBeChecked();
  }, day(50));
  await book(async (d) => {
    await place(d, 'Other location').click();
    await expect(d.getByRole('button', { name: 'Add session' })).toBeDisabled();
    await expect(d.getByLabel('Where')).toBeFocused(); // and scrolled to, on a phone
    await d.getByLabel('Where').fill('Riverside Park');
    await d.getByRole('checkbox', { name: 'Keep it on my list of locations' }).uncheck();
  }, day(51));
  await book(async (d) => {
    await place(d, 'Other location').click();
    await d.getByLabel('Where').fill('Hilltop Library');
  }, day(52));
  // Kept: it's one of the choices now.
  await book((d) => place(d, 'Hilltop Library').click(), day(53));
  await book((d) => place(d, 'Student’s Home').click(), day(54));
  expect(await db.session.count({ where: { studentId: 's_mateo', location: { name: 'Pine Street Library' } } })).toBe(1);
  expect(await db.session.count({ where: { studentId: 's_mateo', location: { name: 'Hilltop Library' } } })).toBe(2);
  expect(await db.location.count({ where: { name: { in: ['Hilltop Library', 'Riverside Park'] } } })).toBe(1);
  expect(await db.session.count({ where: { studentId: 's_mateo', locationId: null, address: 'Riverside Park' } })).toBe(1);

  // The session says where it is, for her and for the family.
  const s = await db.session.findFirstOrThrow({ where: { studentId: 's_mateo', location: { name: 'Hilltop Library' } } });
  await db.session.update({ where: { id: s.id }, data: { startsAt: new Date(Date.now() + 2 * 86400000), endsAt: new Date(Date.now() + 2 * 86400000 + 45 * 60000) } });
  await page.context().clearCookies();
  await as('ana');
  await page.goto('/parent/sessions');
  await expect(main(page).getByText('Hilltop Library').first()).toBeVisible();
});

test('a parent picks Our home and sees times to choose from', async ({ page, as }) => {
  await as('ana');
  await page.goto('/parent/sessions');
  await page.getByRole('button', { name: 'Request a session' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: /Our home/ }).click();
  await expect(dialog.getByRole('radiogroup', { name: 'Day' }).getByRole('radio').first()).toBeVisible();
  await expect(dialog.getByLabel('Your address')).toBeVisible();
});
