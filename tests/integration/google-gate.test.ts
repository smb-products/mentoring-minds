/**
 * Parents don't sign up (Javaris, 2026-12-09). Google signs in someone who has an account, and makes one only for a
 * parent who came from Mrs. Elliott's invite link (src/lib/google-gate.ts).
 */
import { beforeEach, expect, it, vi } from 'vitest';
import { db, freshDemo } from './helpers';
import { signInProblem } from '@/app/(auth)/sign-in/errors';
import { codeHint, hashCode, hashLink, makeCode, makeLinkToken } from '@/lib/codes';
import { mayUseGoogle } from '@/lib/google-gate';

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined), set: (k: string, v: string) => jar.set(k, v), delete: (k: string) => jar.delete(k) }),
}));

freshDemo();
beforeEach(() => jar.clear());

const stranger = { provider: 'google', providerAccountId: 'g-stranger' };
async function link(data: { revokedAt?: Date; usedAt?: Date; expiresAt?: Date } = {}) {
  const token = makeLinkToken();
  const code = makeCode();
  await db.invite.create({ data: { codeHash: hashCode(code), codeHint: codeHint(code), linkHash: hashLink(token), parentName: 'New Parent', plannedStudents: [], expiresAt: new Date(Date.now() + 86400000), ...data } });
  return token;
}

it('a stranger’s Google account is refused, and told who to ask', async () => {
  expect(await mayUseGoogle(stranger, 'a.stranger@example.com')).toBe(false);
  expect(await mayUseGoogle(stranger, null)).toBe(false);
  expect(signInProblem('NoAccount')).toBe('There’s no account for that Google address yet. Mrs. Elliott makes your sign-in, so ask her for yours.');
});

it('someone with an account gets in: by their email, or a Google account already linked', async () => {
  expect(await mayUseGoogle(stranger, 'Ana.Mendoza@example.com')).toBe(true);
  await db.account.create({ data: { userId: 'u_ana', type: 'oidc', provider: 'google', providerAccountId: 'g-ana' } });
  expect(await mayUseGoogle({ provider: 'google', providerAccountId: 'g-ana' }, 'ana.other@example.com')).toBe(true);
});

it('a parent from a working invite link gets in; a used, cancelled, expired or made-up one doesn’t', async () => {
  jar.set('mm-join', await link());
  expect(await mayUseGoogle(stranger, 'a.stranger@example.com')).toBe(true);
  const past = new Date(Date.now() - 1000);
  for (const dead of [{ usedAt: past }, { revokedAt: past }, { expiresAt: past }]) {
    jar.set('mm-join', await link(dead));
    expect(await mayUseGoogle(stranger, 'a.stranger@example.com'), JSON.stringify(dead)).toBe(false);
  }
  jar.set('mm-join', makeLinkToken());
  expect(await mayUseGoogle(stranger, 'a.stranger@example.com')).toBe(false);
});
