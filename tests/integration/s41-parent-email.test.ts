/**
 * S41: Vienne can change a parent's email (families.updateParent takes email). A new address is unproven:
 * it isn't verified and the parent's Google sign-ins go, so the old address's Google account can't get back
 * in. The password and open sessions stay. Demo addresses only (example.com).
 */
import { describe, expect, it, vi } from 'vitest';
import type { JWT } from '@auth/core/jwt';
import { as, db, fails, freshDemo, ok, valuesOf } from './helpers';
import { DEMO_PASSWORD } from '../../prisma/data';
import { MAX_EMAIL, refreshToken, secureLinkedAccount } from '@/lib/auth-rules';
import * as families from '@/server/families';

/** The Auth.js config lib/auth.ts builds, so the real password check runs (setup.ts mocks lib/auth), as in S14. */
const authConfig = vi.hoisted(() => ({ current: null as null | { providers: { id: string; options?: { authorize?: (raw: unknown) => Promise<unknown> } }[] } }));
vi.mock('next-auth', () => ({
  default: (config: never) => {
    authConfig.current = config;
    return { handlers: {}, auth: async () => null, signIn: async () => undefined, signOut: async () => undefined };
  },
  AuthError: class AuthError extends Error {},
}));
const authorize = async () => {
  await vi.importActual<typeof import('@/lib/auth')>('@/lib/auth');
  const fn = authConfig.current?.providers.find((p) => p.id === 'credentials')?.options?.authorize;
  expect(fn, 'the Credentials provider in lib/auth.ts').toBeTypeOf('function');
  return fn!;
};

freshDemo();

const user = (id: string) => db.user.findUniqueOrThrow({ where: { id } });
const google = (userId: string, sub: string) => db.account.create({ data: { userId, type: 'oidc', provider: 'google', providerAccountId: sub } });
const SECRET_FIELDS = ['passwordHash', 'emailVerified', 'accounts', 'providerAccountId', 'sessionVersion'];

describe('S41: updateParent takes email', () => {
  it('trims and lowercases it, returns userSummary with the new email; name and phone as today', async () => {
    as('u_admin');
    const r = ok(await families.updateParent({ parentId: 'u_ana', email: '  Ana.NEW@Example.com ', name: 'Ana M.', phone: '(305) 555-0001' }));
    expect(r).toEqual({ id: 'u_ana', name: 'Ana M.', email: 'ana.new@example.com', phone: '(305) 555-0001', role: 'PARENT', status: 'ACTIVE', image: null });
    expect(await user('u_ana')).toMatchObject({ email: 'ana.new@example.com', name: 'Ana M.', phone: '(305) 555-0001' });
    for (const k of SECRET_FIELDS) expect(valuesOf(r, k), k).toEqual([]);
    // Name and phone alone behave as before: email untouched.
    expect(ok(await families.updateParent({ parentId: 'u_ana', name: 'Ana Mendoza', phone: null }))).toMatchObject({ name: 'Ana Mendoza', phone: null, email: 'ana.new@example.com' });
  });

  it('a bad address or one over MAX_EMAIL is INVALID, without echoing the input, and nothing changes', async () => {
    expect(MAX_EMAIL).toBe(254);
    as('u_admin');
    const before = await user('u_grace');
    for (const bad of ['not-an-email', 'grace@', '', '   ', 'two words@example.com']) {
      const r = await families.updateParent({ parentId: 'u_grace', email: bad, name: 'Changed' });
      fails(r, 'INVALID', /^Check the email address$/);
    }
    const long = `${'g'.repeat(MAX_EMAIL - '@example.com'.length + 1)}@example.com`;
    expect(long).toHaveLength(MAX_EMAIL + 1);
    const r = await families.updateParent({ parentId: 'u_grace', email: long });
    fails(r, 'INVALID', /^Keep the email address under 254 characters$/);
    expect(JSON.stringify(r)).not.toContain('ggggg');
    fails(await families.updateParent({ parentId: 'u_grace', email: 42 as never }), 'INVALID', /^Check the email address$/);
    expect(await user('u_grace')).toEqual(before);
    // Exactly MAX_EMAIL is fine.
    const max = `${'g'.repeat(MAX_EMAIL - '@example.com'.length)}@example.com`;
    expect(ok(await families.updateParent({ parentId: 'u_grace', email: max }))?.email).toBe(max);
  });

  it('an email another account has (any role, any case, Vienne’s too) is CONFLICT and nothing changes', async () => {
    as('u_admin');
    await db.user.create({ data: { id: 'u_s41_kid', name: 'Kid Login', role: 'STUDENT', username: 's41kid', email: 's41.kid@example.com' } });
    const before = await user('u_marcus');
    for (const taken of ['vienne@example.com', 'VIENNE@example.com', 'daniel.reyes@example.com', 'Daniel.Reyes@EXAMPLE.com', 's41.kid@example.com']) {
      fails(await families.updateParent({ parentId: 'u_marcus', email: taken, name: 'Changed', phone: '1' }), 'CONFLICT', /^Another account already uses that email\.$/);
    }
    expect(await user('u_marcus')).toEqual(before);
  });

  it('the parent’s own current email, in any case, is ok and changes nothing', async () => {
    as('u_admin');
    await google('u_fatima', 's41-fatima');
    const before = await user('u_fatima');
    const r = ok(await families.updateParent({ parentId: 'u_fatima', email: ' FATIMA.ALI@example.com ' }));
    expect(r?.email).toBe('fatima.ali@example.com');
    expect(await user('u_fatima')).toEqual(before); // still verified, same updatedAt
    expect(await db.account.count({ where: { userId: 'u_fatima' } })).toBe(1);
  });

  it('two saves at once giving two parents the same new email store it once; the other is CONFLICT, not a 500', async () => {
    as('u_admin');
    const email = 's41.race@example.com';
    const err = vi.spyOn(console, 'error');
    const results = await Promise.all([families.updateParent({ parentId: 'u_hannah', email }), families.updateParent({ parentId: 'u_david', email })]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const lost = results.find((r) => !r.ok)!;
    fails(lost, 'CONFLICT', /^Another account already uses that email\.$/);
    expect(err).not.toHaveBeenCalled(); // handled, not logged as an unexpected SERVER error
    err.mockRestore();
    expect(await db.user.count({ where: { email } })).toBe(1);
    const loser = results[0].ok ? 'u_david' : 'u_hannah';
    expect((await user(loser)).email).not.toBe(email);
    expect((await user(loser)).emailVerified).not.toBeNull();
  });

  it('a real change: email set, unverified, Google sign-ins removed; password and sessions stay', async () => {
    as('u_admin');
    await google('u_daniel', 's41-daniel-old');
    const token = await refreshToken({ sub: 'u_daniel' } as JWT, { id: 'u_daniel' });
    const before = await user('u_daniel');
    expect(before.emailVerified).not.toBeNull();

    ok(await families.updateParent({ parentId: 'u_daniel', email: 'daniel.new@example.com' }));
    const after = await user('u_daniel');
    expect(after).toMatchObject({ email: 'daniel.new@example.com', emailVerified: null, passwordHash: before.passwordHash, sessionVersion: before.sessionVersion });
    expect(await db.account.count({ where: { userId: 'u_daniel' } })).toBe(0);

    // refreshToken: the open session stays, and carries the new address on its next request.
    expect(await refreshToken(token!)).toMatchObject({ sub: 'u_daniel', email: 'daniel.new@example.com' });

    // Sign-in by password: the new email works, the old one gets the usual refusal.
    const signIn = await authorize();
    expect(await signIn({ email: 'Daniel.New@example.com', password: DEMO_PASSWORD })).toMatchObject({ id: 'u_daniel', email: 'daniel.new@example.com' });
    expect(await signIn({ email: 'daniel.reyes@example.com', password: DEMO_PASSWORD })).toBeNull();

    // A first Google sign-in on the new address proves it: verified, password removed, older sessions out.
    await secureLinkedAccount('u_daniel');
    const linked = await user('u_daniel');
    expect(linked.emailVerified).not.toBeNull();
    expect(linked.passwordHash).toBeNull();
    expect(linked.sessionVersion).toBe(before.sessionVersion + 1);
    expect(await refreshToken(token!)).toBeNull();
  });

  it('guards: requireAdmin first; parents FORBIDDEN (own id too), signed out UNAUTHENTICATED, Vienne or a missing id NOT_FOUND', async () => {
    const before = await user('u_keisha');
    as(null);
    fails(await families.updateParent({ parentId: 'u_keisha', email: 's41.x@example.com' }), 'UNAUTHENTICATED');
    as('u_keisha');
    fails(await families.updateParent({ parentId: 'u_keisha', email: 's41.x@example.com' }), 'FORBIDDEN');
    as('u_grace');
    fails(await families.updateParent({ parentId: 'u_keisha', email: 's41.x@example.com' }), 'FORBIDDEN');
    // Guard before parse: a bad input from a parent is still FORBIDDEN.
    fails(await families.updateParent({ parentId: 'u_keisha', email: 'nope' }), 'FORBIDDEN');
    expect(await user('u_keisha')).toEqual(before);
    as('u_admin');
    const vienne = await user('u_admin');
    fails(await families.updateParent({ parentId: 'u_admin', email: 's41.admin@example.com' }), 'NOT_FOUND');
    fails(await families.updateParent({ parentId: 'u_nobody', email: 's41.nobody@example.com' }), 'NOT_FOUND');
    fails(await families.updateParent({ parentId: 'u_s41_kid', email: 's41.kid2@example.com' }), 'NOT_FOUND');
    expect(await user('u_admin')).toEqual(vienne);
  });
});
