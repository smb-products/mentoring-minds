import 'server-only';
import { redirect } from 'next/navigation';
import { homeFor } from '@/proxy';
import { actingAs } from './acting';
import { db } from './db';

/** Who a parent's or a child's pages are for: the person signed in, or the account Vienne has opened (lib/acting.ts). */
export async function shellUser(kind: 'PARENT' | 'STUDENT') {
  const { auth } = await import('./auth');
  const session = await auth();
  if (!session?.user) redirect('/sign-in');
  const user = session.user;
  if (user.role !== 'ADMIN') {
    if (user.role !== kind) redirect(homeFor(user.role));
    return kind === 'STUDENT' ? { ...user, status: await childStatus(user.id) } : user;
  }
  const as = await actingAs(user);
  if (!as) redirect('/admin/today');
  if (as.role !== kind) redirect(homeFor(as.role));
  return { id: as.id, name: as.name, email: as.email, username: as.username, image: as.image, role: as.role, status: kind === 'STUDENT' ? await childStatus(as.id) : as.status, textSize: as.textSize, mustChangePassword: false, acting: true };
}

/** A child is in only while their family is (lib/guards.ts, requireLearner): otherwise their pages say it's paused. */
async function childStatus(userId: string) {
  const child = await db.student.findUnique({ where: { loginId: userId }, select: { status: true, parent: { select: { status: true } }, login: { select: { status: true } } } });
  return child?.status === 'ACTIVE' && child.parent.status === 'ACTIVE' && child.login?.status === 'ACTIVE' ? ('ACTIVE' as const) : ('PAUSED' as const);
}
