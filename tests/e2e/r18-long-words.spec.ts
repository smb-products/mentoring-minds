import type { Locator, Page } from '@playwright/test';
import type { e2eDb } from './support/db';
import { expect, freshData, test } from './support/fixtures';
import { main } from './support/ui';

/**
 * R18: a long unbroken message (a pasted link) wraps inside its bubble. Nothing on Messages scrolls sideways on a
 * phone, for Vienne or a parent, in the messages they send and the ones they receive. Ordinary messages look as before.
 * The fixture fails any test that logs a console error.
 */
freshData();

type Db = ReturnType<typeof e2eDb>;
type Person = 'vienne' | 'ana';

const LINK = 'https://example.com/worksheets/'.padEnd(120, 'fractions0123456789');
const WORD = 'm'.repeat(120);
const ORDINARY = 'Thank you! Lucia finished the fractions page, and Mateo has two questions about homework for Monday.';

const composer = (page: Page) => main(page).getByRole('textbox', { name: 'Message' });
const log = (page: Page) => main(page).getByRole('log', { name: 'Messages' });

/** Opens Ana's thread as Vienne or as Ana, holding one ordinary message and `received`, all from the other person. */
async function open(page: Page, db: Db, as: (who: Person) => Promise<Page>, who: Person, viewport: { width: number; height: number }, received: string[] = []) {
  const { id } = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_ana' } });
  await db.message.deleteMany({ where: { conversationId: id } });
  const now = Date.now();
  const other = who === 'vienne' ? 'u_ana' : 'u_admin';
  await db.message.createMany({
    data: [ORDINARY, ...received].map((body, i) => ({ conversationId: id, senderId: other, body, createdAt: new Date(now - (10 - i) * 60_000) })),
  });
  await page.setViewportSize(viewport);
  await as(who);
  await page.goto(who === 'vienne' ? `/admin/messages/${id}` : '/parent/messages');
  await expect(log(page).getByText(ORDINARY, { exact: true })).toBeVisible();
}

const sideways = (l: Locator) => l.evaluate((el) => el.scrollWidth - el.clientWidth);

/** Neither the document nor the thread scrolls sideways, and every bubble is inside the thread. */
async function expectInside(page: Page, bodies: string[]) {
  expect(await sideways(page.locator('html')), 'the document scrolls sideways').toBeLessThanOrEqual(0);
  expect(await sideways(log(page)), 'the thread scrolls sideways').toBeLessThanOrEqual(0);
  const thread = (await log(page).boundingBox())!;
  for (const body of bodies) {
    for (const bubble of await log(page).getByText(body, { exact: true }).all()) {
      const b = (await bubble.boundingBox())!;
      const what = `the bubble "${body.slice(0, 12)}…"`;
      expect(b.x, `${what} starts inside the thread`).toBeGreaterThanOrEqual(thread.x);
      expect(b.x + b.width, `${what} ends inside the thread`).toBeLessThanOrEqual(thread.x + thread.width);
      expect(await sideways(bubble), `${what} holds its text`).toBeLessThanOrEqual(0);
    }
  }
}

for (const who of ['vienne', 'ana'] as const) {
  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 640 }]) {
    const at = `${who} at ${viewport.width}×${viewport.height}`;

    test(`${at}: a 120-character link and word, sent and received, wrap inside their bubbles`, async ({ page, as, db }) => {
      await open(page, db, as, who, viewport, [LINK, WORD]);
      await expect(log(page).getByText(WORD, { exact: true })).toHaveCount(1);
      await expectInside(page, [ORDINARY, LINK, WORD]);

      for (const body of [LINK, WORD]) {
        await composer(page).fill(body);
        expect(await sideways(composer(page)), 'the composer scrolls sideways').toBeLessThanOrEqual(0);
        await expectInside(page, []);
        await main(page).getByRole('button', { name: 'Send', exact: true }).click();
        await expect(composer(page)).toHaveValue('');
        await expect(log(page).getByText(body, { exact: true }), 'one received, one sent').toHaveCount(2);
        await expectInside(page, [ORDINARY, LINK, WORD]);
      }

      // Wrapped for the eye only: the link is still one piece, with nothing added where the line turns.
      for (const bubble of await log(page).getByText(LINK, { exact: true }).all()) {
        expect(await bubble.evaluate((el) => (el as HTMLElement).innerText)).toBe(LINK);
      }
    });

    test(`${at}: an ordinary message keeps its size and its line breaks`, async ({ page, as, db }) => {
      await open(page, db, as, who, viewport);
      const bubble = log(page).getByText(ORDINARY, { exact: true });
      // The box of the bubble and of every line in it, as it is (`wrap` empty) or with the old wrapping.
      const look = (wrap: string) =>
        bubble.evaluate((el, wrap) => {
          (el as HTMLElement).style.overflowWrap = wrap;
          const range = document.createRange();
          range.selectNodeContents(el);
          return [el.getBoundingClientRect(), ...range.getClientRects()].map((r) => [r.x, r.y, r.width, r.height].map(Math.round));
        }, wrap);
      // The page may still be settling into place, so this retries.
      await expect(async () => {
        const before = await look('normal');
        const now = await look('');
        expect(now.length, 'it has more than one line').toBeGreaterThan(2);
        expect(now).toEqual(before);
      }).toPass({ timeout: 8_000 });
    });
  }
}
