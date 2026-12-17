import { execFileSync, spawnSync } from 'node:child_process';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import type { e2eDb } from './support/db';
import { expect, requires, test } from './support/fixtures';
import { main } from './support/ui';

/**
 * S58: the app serves pdf.js's decoders and fonts itself, so a scan saved as JPEG 2000 or JBIG2 shows in the marking
 * view. The two demo scans are tiny and written by hand: a margin, then one image (JPEG 2000: all grey; JBIG2: black
 * with a white square in the middle). An image that isn't decoded leaves its place white.
 */
requires('assignments');

type Db = ReturnType<typeof e2eDb>;
const FOLDERS = ['wasm', 'standard_fonts'];
const EVAL = /\beval\(|new Function\(/;

/** A family of its own, one child, and a handed-in photo homework that is one PDF. */
async function handIn(db: Db, bytes: Buffer) {
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const parent = await db.user.create({ data: { email: `s58-${tag}@example.com`, name: 'Rosa Benitez', role: 'PARENT', status: 'ACTIVE', emailVerified: new Date() } });
  const child = await db.student.create({ data: { parentId: parent.id, firstName: 'Pablo', lastName: 'Benitez', grade: 4, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } } });
  const storageKey = `files/s58_${tag}`;
  await mkdir('uploads/files', { recursive: true });
  await writeFile(`uploads/${storageKey}`, bytes);
  const pdf = await db.fileAsset.create({ data: { storageKey, filename: 'scan.pdf', mimeType: 'application/pdf', sizeBytes: bytes.length, uploadedById: parent.id, uploadedAt: new Date() } });
  const assignment = await db.assignment.create({ data: { title: `Page 12 ${tag}`, kind: 'PHOTO', subjectId: 'sub_math', pages: [{ fileId: 'fa_hundred' }], dueAt: new Date(Date.now() + 3 * 86_400_000) } });
  await db.submission.create({ data: { assignmentId: assignment.id, studentId: child.id, status: 'SUBMITTED', submittedAt: new Date(), submittedById: parent.id, photos: [{ number: 1, fileId: pdf.id }] } });
  return { assignment, pdf };
}

const scan = (name: string) => readFile(`tests/e2e/files/${name}`);
const view = (page: Page) => page.getByRole('dialog', { name: 'Check Pablo’s work' });
const drawing = (page: Page) => page.locator('[data-page] [data-pdf-page] canvas');

async function open(page: Page, assignmentId: string) {
  await page.goto(`/admin/assignments/${assignmentId}`);
  await main(page).getByRole('button', { name: 'Check', exact: true }).click();
  await expect(view(page)).toBeVisible();
}

/** How bright the drawn page is (0–255) at spots given as 0–1 of its width and height. */
const brightness = (page: Page, spots: [number, number][]) =>
  drawing(page).evaluate((c: HTMLCanvasElement, at) => at.map(([x, y]) => c.getContext('2d')!.getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data[0]), spots);

test('an install copies the decoders and fonts to public/pdfjs, and git ignores them', async () => {
  for (const name of FOLDERS) {
    const copied = (await readdir(`public/pdfjs/${name}`)).sort();
    expect(copied.length).toBeGreaterThan(0);
    expect(copied).toEqual((await readdir(`node_modules/pdfjs-dist/${name}`)).sort());
    for (const file of copied) expect((await readFile(`public/pdfjs/${name}/${file}`)).equals(await readFile(`node_modules/pdfjs-dist/${name}/${file}`)), file).toBe(true);
  }
  expect(execFileSync('git', ['status', '--porcelain', '--untracked-files=all', '--', 'public/pdfjs'], { encoding: 'utf8' })).toBe('');
  expect(execFileSync('git', ['ls-files', '--', 'public/pdfjs'], { encoding: 'utf8' })).toBe('');
  const { scripts } = JSON.parse(await readFile('package.json', 'utf8'));
  expect(scripts.postinstall).toBe('prisma generate && node scripts/copy-pdfjs.mjs');
});

test('the copy script fails the install when pdfjs-dist has no such folder', async ({}, info) => {
  // The script on its own, in a folder with no node_modules beside it.
  const script = info.outputPath('scripts', 'copy-pdfjs.mjs');
  await mkdir(info.outputPath('scripts'), { recursive: true });
  await copyFile('scripts/copy-pdfjs.mjs', script);
  const run = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  expect(run.status).toBe(1);
  expect(run.stderr).toContain('pdfjs-dist has no wasm or standard_fonts folder');
});

test('a JPEG 2000 scan is drawn, its decoder comes from the app once the view opens, and no pdf.js file has eval', async ({ page, as, db }) => {
  const { assignment } = await handIn(db, await scan('scan-jpeg2000.pdf'));
  const assets: { url: string; status: number }[] = [];
  const scripts = new Set<string>();
  page.on('response', (r) => {
    const { pathname } = new URL(r.url());
    if (pathname.startsWith('/pdfjs/')) assets.push({ url: r.url(), status: r.status() });
    if (/^\/_next\/static\/.*\.m?js$/.test(pathname)) scripts.add(pathname);
  });
  await as('vienne');
  await page.goto(`/admin/assignments/${assignment.id}`);
  await expect(main(page).getByRole('button', { name: 'Check', exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(assets).toEqual([]);
  const already = new Set(scripts);

  await main(page).getByRole('button', { name: 'Check', exact: true }).click();
  await expect(drawing(page)).toBeVisible();
  const [margin, middle, corner] = await brightness(page, [[0.02, 0.02], [0.5, 0.5], [0.15, 0.15]]);
  expect(margin).toBe(255);
  for (const grey of [middle, corner]) {
    expect(grey).toBeGreaterThan(100);
    expect(grey).toBeLessThan(160);
  }
  const origin = new URL(page.url()).origin;
  expect(assets.map((a) => new URL(a.url).pathname)).toContain('/pdfjs/wasm/openjpeg.wasm');
  for (const a of assets) expect(a).toEqual({ url: expect.stringMatching(`^${origin}/pdfjs/`), status: 200 });
  expect((await page.request.get('/pdfjs/standard_fonts/LiberationSans-Regular.ttf', { maxRedirects: 0 })).status()).toBe(200);

  // Everything the view loaded, as built: pdf.js itself and its worker are among them.
  const loaded = [...scripts].filter((path) => !already.has(path));
  const files = await Promise.all(loaded.map(async (path) => ({ path, code: await readFile(path.replace('/_next/', '.next/'), 'utf8') })));
  expect(files.filter((f) => f.path.includes('pdf.worker'))).toHaveLength(1);
  expect(files.filter((f) => !f.path.includes('pdf.worker') && f.code.includes('GlobalWorkerOptions')).length).toBeGreaterThan(0);
  expect(files.filter((f) => EVAL.test(f.code)).map((f) => f.path)).toEqual([]);
});

test('a JBIG2 scan is drawn', async ({ page, as, db }) => {
  const { assignment } = await handIn(db, await scan('scan-jbig2.pdf'));
  await as('vienne');
  await open(page, assignment.id);
  await expect(drawing(page)).toBeVisible();
  const [margin, middle, corner] = await brightness(page, [[0.02, 0.02], [0.5, 0.5], [0.15, 0.15]]);
  expect(margin).toBe(255);
  expect(middle).toBe(255);
  expect(corner).toBeLessThan(40);
});

test('a scan that can’t be decoded says so and links to the original, instead of a blank page', async ({ page, as, db }) => {
  const whole = (await scan('scan-jpeg2000.pdf')).toString('latin1');
  const broken = whole.replace('\nFF4F\n', '\n0000\n');
  expect(broken).not.toBe(whole);
  const { assignment, pdf } = await handIn(db, Buffer.from(broken, 'latin1'));
  await as('vienne');
  await open(page, assignment.id);
  const message = view(page).getByText('This page can’t be shown here. Open the original.', { exact: true });
  await expect(message).toBeVisible();
  await expect(drawing(page)).toHaveCount(0);
  const original = message.getByRole('link', { name: 'Open the original' });
  await expect(original).toHaveAttribute('href', `/api/files/${pdf.id}`);
  const [tab] = await Promise.all([page.waitForEvent('popup'), original.click()]);
  await tab.waitForURL(`**/api/files/${pdf.id}`);
});
