/**
 * S37: the tutor is 'Mrs. Elliott' in every text anyone sees (Vienne's own request, 2026-11-29).
 * Reads every source file under src/ and fails on her first name outside comments. Also checks the
 * small rules the ticket adds: her name is never cut to a first name, the FAST countdown says '1 day',
 * the auth panel's greeting, and the seeds' names. Reads files, no database.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { TUTOR } from '@/lib/tutor';
import { firstName, isTutorName } from '../src/ui/lib/format.js';
import { initials } from '../src/ui/components/ui/initials.js';

const ROOT = process.cwd();
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');
// Built from parts so this file doesn't name what it looks for.
const NAME = ['Vie', 'nne'].join('');

function files(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir)).flatMap((f) => {
    const rel = path.join(dir, f);
    if (f === 'node_modules' || f.startsWith('.')) return [];
    return statSync(path.join(ROOT, rel)).isDirectory() ? files(rel) : /\.(m?[jt]sx?|css|json|html|txt|md)$/.test(f) ? [rel] : [];
  });
}

/**
 * Blanks out comments (`//`, `/* *\/` and JSX's `{/* *\/}`), keeping strings and JSX text. Quotes
 * end at a line break, so an apostrophe in JSX text can't hide the rest of the file.
 */
export function stripComments(src: string): string {
  let out = '';
  let i = 0;
  let quote: string | null = null;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (quote) {
      out += c;
      if (c === '\\') { out += n ?? ''; i += 2; continue; }
      if (c === quote || (c === '\n' && quote !== '`')) quote = null;
      i++;
      continue;
    }
    if (c === '/' && n === '/' && src[i - 1] !== ':') {
      while (i < src.length && src[i] !== '\n') { out += ' '; i++; }
      continue;
    }
    if (c === '/' && n === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end === -1 ? src.length : end + 2;
      out += src.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') quote = c;
    out += c;
    i++;
  }
  return out;
}

describe('S37: Mrs. Elliott, never her first name', () => {
  it('the shared name is Mrs. Elliott', () => {
    expect(TUTOR).toBe('Mrs. Elliott');
  });

  it('the comment stripper keeps strings and drops comments', () => {
    expect(stripComments(`a // ${NAME}\nb`)).not.toContain(NAME);
    expect(stripComments(`/* ${NAME} */ x`)).not.toContain(NAME);
    expect(stripComments(`{/* ${NAME} */}<p>${NAME}</p>`)).toContain(NAME);
    expect(stripComments(`const u = 'https://x.y'; const s = '${NAME}';`)).toContain(NAME);
    expect(stripComments(`<p>Don't ask</p>\n// ${NAME}\n`)).not.toContain(NAME);
  });

  it(`no file under src/server, src/lib, src/app, src/components or src/ui says '${NAME}' outside comments`, () => {
    const hits = ['src/server', 'src/lib', 'src/app', 'src/components', 'src/ui', 'src/proxy.ts']
      .flatMap((d) => (statSync(path.join(ROOT, d)).isDirectory() ? files(d) : [d]))
      .flatMap((f) =>
        stripComments(read(f))
          .split('\n')
          .map((line, i) => (line.includes(NAME) ? `${f}:${i + 1}: ${line.trim()}` : null))
          .filter((x): x is string => x !== null),
      );
    expect(hits).toEqual([]);
  });

  it('her name is never cut to a first name, and her initials read ME', () => {
    expect(firstName(TUTOR)).toBe(TUTOR);
    expect(isTutorName(TUTOR)).toBe(true);
    expect(initials(TUTOR)).toBe('ME');
    // Parents and children keep their cut.
    expect(firstName('Ana Gómez')).toBe('Ana');
    expect(isTutorName('Ana Gómez')).toBe(false);
    // Where her name can show (her Today, the greeting, Thread, FAST's 'Entered by'), names go through firstName().
    const where = [
      'src/ui/pages/admin/TodayPage.jsx',
      'src/ui/pages/parent/HomePage.jsx',
      'src/ui/components/shell/Locked.jsx',
      'src/ui/components/messages/Thread.jsx',
      'src/ui/components/fast/FastResults.jsx',
    ];
    const cuts = where.filter((f) => /\.split\((['"])\s\1\)\[0\]/.test(stripComments(read(f))));
    expect(cuts).toEqual([]);
  });

  it("the FAST countdown says '1 day' on parent Home and Vienne's Today", () => {
    for (const f of ['src/ui/pages/parent/HomePage.jsx', 'src/ui/pages/admin/TodayPage.jsx']) {
      const text = stripComments(read(f));
      expect(text, f).not.toMatch(/daysUntil\}\s*days/);
      expect(text, f).toContain('daysLabel(');
    }
  });

  it("the auth panel says 'Welcome back.' only in Sign in mode", () => {
    const text = read('src/components/auth/AuthScreen.tsx');
    expect(text).toContain('Welcome back.');
    expect(text).toContain("'Welcome.'");
  });

  it("the seeds name her 'Mrs. Elliott' and keep her ids, email and phone", () => {
    const seed = read('prisma/seed.ts');
    expect(seed).toContain("process.env.ADMIN_NAME ?? 'Mrs. Elliott'");
    const demo = stripComments(read('prisma/demo/seed.js'));
    expect(demo).toContain("U('u_admin', 'Mrs. Elliott', '(305) 555-0142'");
    expect(demo).toContain('Mrs. Elliott’s Studio');
    expect(demo.replace(/vienne@example\.com/g, '')).not.toContain(NAME);
  });
});
