/**
 * S44: Google never signs in to a child's own sign-in. A child's account can hold an email for video-call invites
 * (accounts.setStudentEmail, #235), and Google links to an existing account by email, so googleMaySignIn (the
 * signIn callback in src/lib/auth.ts) refuses both the address and a Google login already linked to the child.
 */
import { describe, expect, it } from 'vitest';
import { as, db, freshDemo, ok } from './helpers';
import { googleMaySignIn } from '@/lib/auth-rules';
import * as accounts from '@/server/accounts';

freshDemo();

const CHILD_EMAIL = 's44.mateo@example.com';

/** Mateo's own sign-in, with an email on it (set directly: setStudentEmail is #235's). */
async function mateoWithEmail() {
  const s = await db.student.findUniqueOrThrow({ where: { id: 's_mateo' } });
  if (!s.loginId) {
    as('u_admin');
    ok(await accounts.createStudentLogin({ studentId: 's_mateo' }));
  }
  const loginId = (await db.student.findUniqueOrThrow({ where: { id: 's_mateo' } })).loginId!;
  await db.user.update({ where: { id: loginId }, data: { email: CHILD_EMAIL } });
  return loginId;
}

describe('Google and a child’s own sign-in (S44)', () => {
  it('refuses the email on a child’s sign-in, however it is written', async () => {
    await mateoWithEmail();
    expect(await googleMaySignIn(CHILD_EMAIL, 'g-new-1')).toBe(false);
    expect(await googleMaySignIn(' S44.Mateo@Example.com ', 'g-new-2')).toBe(false);
  });

  it('still lets parents, Vienne and new people in', async () => {
    const parent = await db.user.findUniqueOrThrow({ where: { id: 'u_ana' } });
    const admin = await db.user.findUniqueOrThrow({ where: { id: 'u_admin' } });
    expect(await googleMaySignIn(parent.email, 'g-new-3')).toBe(true);
    expect(await googleMaySignIn(admin.email, 'g-new-4')).toBe(true);
    expect(await googleMaySignIn('s44.stranger@example.com', 'g-new-5')).toBe(true);
    expect(await googleMaySignIn(null, 'g-new-6')).toBe(true);
  });

  it('refuses a Google login already linked to a child, whatever email Google sends now', async () => {
    const child = await mateoWithEmail();
    await db.account.create({ data: { userId: child, type: 'oidc', provider: 'google', providerAccountId: 'g-linked-child' } });
    expect(await googleMaySignIn('s44.other@example.com', 'g-linked-child')).toBe(false);
    await db.account.create({ data: { userId: 'u_ana', type: 'oidc', provider: 'google', providerAccountId: 'g-linked-parent' } });
    expect(await googleMaySignIn('s44.other@example.com', 'g-linked-parent')).toBe(true);
  });
});
