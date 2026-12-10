import 'server-only';
import { redirect } from 'next/navigation';
import { homeFor } from '@/proxy';
import { actingAs } from './acting';

/** Who a parent's or a child's pages are for: the person signed in, or the account Vienne has opened (lib/acting.ts). */
export async function shellUser(kind: 'PARENT' | 'STUDENT') {
  const { auth } = await import('./auth');
  const session = await auth();
  if (!session?.user) redirect('/sign-in');
  const user = session.user;
  if (user.role !== 'ADMIN') {
    if (user.role !== kind) redirect(homeFor(user.role));
    return user;
  }
  const as = await actingAs(user);
  if (!as) redirect('/admin/today');
  if (as.role !== kind) redirect(homeFor(as.role));
  return { id: as.id, name: as.name, email: as.email, username: as.username, image: as.image, role: as.role, status: as.status, textSize: as.textSize, mustChangePassword: false, acting: true };
}
