/**
 * S44 and S41 reopens (Rigg's holdouts, 2026-12-13): Prisma's case-insensitive `equals` is ILIKE on Postgres, where
 * `_` and `%` match any character, and two accounts can differ only in case. Each lookup compares exactly, any case:
 * googleMaySignIn (S44), updateParent's taken-email check (S41) and addLocation's same-name check.
 * Demo addresses only (example.com).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { as, db, fails, freshDemo, ok } from './helpers';
import { googleMaySignIn } from '@/lib/auth-rules';
import * as accounts from '@/server/accounts';
import * as families from '@/server/families';
import * as scheduling from '@/server/scheduling';

freshDemo();

/** A child's own sign-in holding this email (set directly, as setStudentEmail would). */
async function childWithEmail(studentId: string, email: string) {
  const s = await db.student.findUniqueOrThrow({ where: { id: studentId } });
  if (!s.loginId) {
    as('u_admin');
    ok(await accounts.createStudentLogin({ studentId }));
  }
  const loginId = (await db.student.findUniqueOrThrow({ where: { id: studentId } })).loginId!;
  await db.user.update({ where: { id: loginId }, data: { email } });
}

describe('look-alike text is told apart', () => {
  it('googleMaySignIn: an underscore or a percent sign is just a character', async () => {
    await db.user.update({ where: { id: 'u_grace' }, data: { email: 'lk1xkid@example.com' } });
    await childWithEmail('s_lucia', 'lk1_kid@example.com');
    expect(await googleMaySignIn('lk1_kid@example.com', 'g-lk-1')).toBe(false); // the child's, though a parent's looks like it
    await childWithEmail('s_noah', 'lk2zdad@example.com');
    await db.user.update({ where: { id: 'u_daniel' }, data: { email: 'lk2_dad@example.com' } });
    expect(await googleMaySignIn('lk2_dad@example.com', 'g-lk-2')).toBe(true); // the parent's, though a child's looks like it
    expect(await googleMaySignIn('lk2%dad@example.com', 'g-lk-3')).toBe(true); // nobody's
  });

  it('googleMaySignIn: two accounts that differ only in case, one a child’s, are refused', async () => {
    await childWithEmail('s_mateo', 'lk3.case@example.com');
    await db.user.update({ where: { id: 'u_ana' }, data: { email: 'LK3.Case@example.com' } });
    expect(await googleMaySignIn('Lk3.case@Example.com', 'g-lk-4')).toBe(false);
  });

  it('updateParent: an address no account has is free, though another looks like it', async () => {
    as('u_admin');
    ok(await families.updateParent({ parentId: 'u_marcus', email: 'lk4xmom@example.com' }));
    expect(ok(await families.updateParent({ parentId: 'u_hannah', email: 'lk4_mom@example.com' }))?.email).toBe('lk4_mom@example.com');
    fails(await families.updateParent({ parentId: 'u_hannah', email: 'LK4XMOM@example.com' }), 'CONFLICT', /already uses that email/);
  });

  it('addLocation: a place whose name only looks like another one is added', async () => {
    as('u_admin');
    ok(await scheduling.addLocation({ name: 'Lk Hall X1', kind: 'LIBRARY' }));
    ok(await scheduling.addLocation({ name: 'Lk Hall _1', kind: 'LIBRARY' }));
    ok(await scheduling.addLocation({ name: 'Lk Hall %', kind: 'LIBRARY' }));
    fails(await scheduling.addLocation({ name: 'lk hall x1', kind: 'LIBRARY' }), 'INVALID', /already on your list/);
  });

  it('every case-insensitive match in src goes through sameText (src/lib/same-text.ts)', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.(ts|tsx|js|jsx)$/.test(e.name) ? [join(dir, e.name)] : []));
    const offenders = files('src').filter((f) => !f.endsWith(join('lib', 'same-text.ts')) && /mode:\s*['"]insensitive['"]/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
