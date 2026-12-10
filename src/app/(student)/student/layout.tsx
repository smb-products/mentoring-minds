import { shellUser } from '@/lib/shell-user';
import { AppRoot } from '@/ui/AppRoot';

/** A child with their own sign-in, or Vienne in their account. */
export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  return <AppRoot user={await shellUser('STUDENT')}>{children}</AppRoot>;
}
