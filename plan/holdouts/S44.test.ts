/**
 * S44 holdouts, through the signIn callback Google sign-in really calls: a child's sign-in is refused and left
 * as it was, a parent is let in, and two addresses that only look alike are told apart.
 * Demo addresses only (example.com).
 */
import { describe, expect, it, vi } from 'vitest';
import { as, db, freshDemo, ok } from '../../tests/integration/helpers';
import * as accounts from '@/server/accounts';

type SignIn = (p: { account: unknown; profile: unknown }) => Promise<boolean | string>;
const authConfig = vi.hoisted(() => ({ current: null as null | { callbacks: { signIn: SignIn } } }));
vi.mock('next-auth', () => ({
  default: (config: never) => {
    authConfig.current = config;
    return { handlers: {}, auth: async () => null, signIn: async () => undefined, signOut: async () => undefined };
  },
  AuthError: class AuthError extends Error {},
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined }) }));

async function google(email: string, sub: string, verified = true) {
  await vi.importActual<typeof import('@/lib/auth')>('@/lib/auth');
  return authConfig.current!.callbacks.signIn({ account: { provider: 'google', providerAccountId: sub }, profile: { email, email_verified: verified } });
}
const REFUSED = '/sign-in?error=OAuthAccountNotLinked';

freshDemo();

async function childWithEmail(studentId: string, email: string) {
  as('u_admin');
  ok(await accounts.createStudentLogin({ studentId }));
  const id = (await db.student.findUniqueOrThrow({ where: { id: studentId } })).loginId!;
  await db.user.update({ where: { id }, data: { email } });
  return id;
}

describe('S44 holdouts', () => {
  it('Google on a child’s address goes back to sign-in and the child’s account is untouched; a parent gets in', async () => {
    const child = await childWithEmail('s_mateo', 's44h.mateo@example.com');
    const before = await db.user.findUniqueOrThrow({ where: { id: child } });
    expect(await google('S44H.Mateo@Example.com', 's44h-1')).toBe(REFUSED);
    expect(await google('s44h.mateo@example.com', 's44h-2', false)).toBe(false);
    expect(await db.user.findUniqueOrThrow({ where: { id: child } })).toEqual(before);
    expect(await db.account.count({ where: { userId: child } })).toBe(0);
    const ana = await db.user.findUniqueOrThrow({ where: { id: 'u_ana' } });
    expect(await google(ana.email!, 's44h-3')).toBe(true);
  });

  it('a child’s address with an underscore is refused even when a parent’s address looks like it', async () => {
    await db.user.update({ where: { id: 'u_grace' }, data: { email: 's44hxkid@example.com' } });
    await childWithEmail('s_lucia', 's44h_kid@example.com');
    expect(await google('s44h_kid@example.com', 's44h-4')).toBe(REFUSED);
  });

  it('a parent’s address with an underscore gets in even when a child’s address looks like it', async () => {
    await childWithEmail('s_noah', 's44hzdad@example.com');
    await db.user.update({ where: { id: 'u_daniel' }, data: { email: 's44h_dad@example.com' } });
    expect(await google('s44h_dad@example.com', 's44h-5')).toBe(true);
  });
});
