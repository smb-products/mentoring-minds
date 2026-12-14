import { shellUser } from '@/lib/shell-user';
import { AppRoot } from '@/ui/AppRoot';

/**
 * Parents, or Vienne in a parent's account.
 * PREVIEW accounts see <InviteCodeForm /> above the page until the code is redeemed (AppRoot).
 * <InstallPrompt /> (src/components/pwa) goes on the parent Home screen.
 */
export default async function ParentLayout({ children }: { children: React.ReactNode }) {
  return <AppRoot user={await shellUser('PARENT')}>{children}</AppRoot>;
}
