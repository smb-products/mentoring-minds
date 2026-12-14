import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import Google from 'next-auth/providers/google';
import { PrismaAdapter } from '@auth/prisma-adapter';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from './db';
import { findLogin, googleMaySignIn, MAX_PASSWORD, refreshToken, secureLinkedAccount } from './auth-rules';

/**
 * One sign-in screen: Google, or an email or username + password. Nobody signs up here (Javaris, 2026-12-09): Vienne
 * makes the accounts (src/server/accounts.ts), or sends an invite link (/join).
 * A child's own login (role STUDENT) is made by Vienne, with a username (src/server/accounts.ts). It holds an email
 * only when she adds one for their video-call invites (accounts.setStudentEmail), and Google never signs in to it (S44).
 */
// Any length is checked (and counted toward the lockout); the 8-character minimum applies when a password is set.
/** What someone types to sign in: an email or a username (findLogin). */
const loginName = z.string().trim().min(1).max(254).regex(/^\P{Cc}+$/u);
const credentialsSchema = z.object({ email: loginName, password: z.string().min(1).max(MAX_PASSWORD) });
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const DUMMY_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEeO5O7pZcRcbxTdsHpEJnPdA6O38D4ZGXy';

const adapter = PrismaAdapter(db);

/** Google sign-in is offered only once its keys are set (docs/DEPLOY.md → Google). */
export const googleEnabled = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: {
    ...adapter,
    // Google can return no display name; the app needs one. A new Google account comes from an invite link
    // (lib/google-gate.ts) and starts PREVIEW until the link is claimed, which makes it ACTIVE.
    createUser: ({ id: _id, ...data }) =>
      adapter.createUser!({ ...data, id: '', name: data.name?.trim() || data.email.split('@')[0], status: 'PREVIEW' } as Parameters<NonNullable<typeof adapter.createUser>>[0]),
  },
  session: { strategy: 'jwt' }, // required for the Credentials provider
  // Failures (a Google account with an unverified email, a misconfigured provider) come back to
  // our sign-in screen with ?error=…, not Auth.js's unbranded error page.
  pages: { signIn: '/sign-in', error: '/sign-in' },
  providers: [
    // Linking by email lets Vienne (created by the seed with her Google address) sign in
    // with Google. Safe because Google verifies the address (checked in signIn below), and
    // linking wipes any password someone set on that email without verifying it (events).
    ...(googleEnabled ? [Google({ allowDangerousEmailAccountLinking: true })] : []),
    Credentials({
      credentials: { email: {}, password: {} },
      authorize: async (raw) => {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const user = await findLogin(parsed.data.email);
        if (!user?.passwordHash) {
          await bcrypt.compare(parsed.data.password, DUMMY_HASH); // same timing whether or not the email exists
          return null;
        }
        if (user.lockedUntil && user.lockedUntil > new Date()) return null;
        if (await bcrypt.compare(parsed.data.password, user.passwordHash)) {
          if (user.failedLogins || user.lockedUntil) await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
          return { id: user.id, name: user.name, email: user.email, image: user.image };
        }
        // 5 wrong passwords in a row lock password sign-in for 15 minutes.
        const failures = user.failedLogins + 1;
        await db.user.update({
          where: { id: user.id },
          data: failures >= MAX_FAILED_LOGINS ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000) } : { failedLogins: failures },
        });
        return null;
      },
    }),
  ],
  events: {
    linkAccount: ({ user }) => secureLinkedAccount(user.id!),
  },
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider !== 'google') return true;
      // Only Google addresses Google has verified.
      if (profile?.email_verified !== true) return false;
      // Never a child's own sign-in (S44): they use their username and password. Back to sign-in with
      // OAuthAccountNotLinked, whose message says to use the password instead.
      if (!(await googleMaySignIn(profile.email, account.providerAccountId))) return '/sign-in?error=OAuthAccountNotLinked';
      // And only for someone with an account or an invite link (K3).
      const { mayUseGoogle } = await import('./google-gate');
      return (await mayUseGoogle(account, profile.email)) || '/sign-in?error=NoAccount';
    },
    // Read fresh on every request: pausing an account or redeeming a code takes effect right away,
    // and a password change or reset signs out every session issued before it (auth-rules.ts).
    jwt: ({ token, user }) => refreshToken(token, user),
    async session({ session, token }) {
      Object.assign(session.user, { id: token.sub, role: token.role, status: token.status, email: token.email ?? null, username: token.username ?? null, textSize: token.textSize, mustChangePassword: Boolean(token.mustChangePassword) });
      return session;
    },
  },
});

declare module 'next-auth' {
  interface Session {
    user: { id: string; name: string; email: string | null; username: string | null; image?: string | null; role: 'ADMIN' | 'PARENT' | 'STUDENT'; status: 'PREVIEW' | 'ACTIVE' | 'PAUSED'; textSize: 'NORMAL' | 'LARGE' | 'XLARGE'; mustChangePassword: boolean };
  }
}

declare module '@auth/core/jwt' {
  interface JWT {
    /** The account's sessionVersion when this session was issued. */
    sv?: number;
  }
}
