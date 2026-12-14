/**
 * S41 holdouts: an address that only looks like another account's is free, and after a change the old
 * address's Google account can't get back in. A PREVIEW or signed-out caller changes nothing.
 * Demo addresses only (example.com).
 */
import { describe, expect, it, vi } from 'vitest';
import { as, db, fails, freshDemo, ok } from '../../tests/integration/helpers';
import * as families from '@/server/families';
import { googleMaySignIn } from '@/lib/auth-rules';
import { mayUseGoogle } from '@/lib/google-gate';

// No invite link cookie: the caller is just someone pressing "Sign in with Google".
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined }) }));

freshDemo();

describe('S41 holdouts', () => {
  it('an underscore in the new address is just a character: a look-alike account doesn’t block it', async () => {
    as('u_admin');
    ok(await families.updateParent({ parentId: 'u_marcus', email: 's41xmom@example.com' }));
    const r = await families.updateParent({ parentId: 'u_hannah', email: 's41_mom@example.com' });
    expect(ok(r)?.email).toBe('s41_mom@example.com');
  });

  it('after a change, the old address’s Google account is refused', async () => {
    const old = (await db.user.findUniqueOrThrow({ where: { id: 'u_daniel' } })).email!;
    await db.account.create({ data: { userId: 'u_daniel', type: 'oidc', provider: 'google', providerAccountId: 's41-old' } });
    as('u_admin');
    ok(await families.updateParent({ parentId: 'u_daniel', email: 's41.daniel.new@example.com' }));
    const google = { provider: 'google', providerAccountId: 's41-old' };
    expect(await googleMaySignIn(old, 's41-old')).toBe(true); // not a child's: the next gate decides
    expect(await mayUseGoogle(google, old)).toBe(false);
  });

  it('a PREVIEW parent, on themself or another, and a signed-out caller change nothing', async () => {
    const rows = () => db.user.findMany({ where: { id: { in: ['u_tom', 'u_ana'] } }, orderBy: { id: 'asc' } });
    const before = await rows();
    as('u_tom');
    fails(await families.updateParent({ parentId: 'u_tom', email: 's41.tom@example.com' }), 'FORBIDDEN');
    fails(await families.updateParent({ parentId: 'u_ana', email: 's41.tom@example.com' }), 'FORBIDDEN');
    as(null);
    fails(await families.updateParent({ parentId: 'u_ana', email: 's41.tom@example.com' }), 'UNAUTHENTICATED');
    expect(await rows()).toEqual(before);
  });
});
