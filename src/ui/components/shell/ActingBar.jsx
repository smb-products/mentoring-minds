import { Undo2 } from 'lucide-react';
import { api, useAction } from '../../api';
import { Button } from '../ui/Button';
import { useResultToast } from '../ui/Toast';
import { useShell } from './ShellContext';

/** Across the top of every page while Mrs. Elliott is in a family's account (src/lib/acting.ts). */
export function ActingBar() {
  const { user } = useShell();
  const show = useResultToast();
  const [close, closing] = useAction(api.accounts.closeAccount);
  if (!user.acting) return null;
  return (
    <div role="status" data-acting className="sticky top-0 z-30 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-warning-soft px-4 py-2 text-body text-warning-soft-foreground @3xl/app:px-8">
      <p className="min-w-0 flex-1">
        <span className="font-semibold">You’re in {user.name}’s account.</span> Anything you do here is saved as {user.name.split(' ')[0]}.
      </p>
      <Button
        size="sm"
        icon={Undo2}
        disabled={closing}
        onClick={async () => {
          const r = show(await close());
          // A full load: every read on screen was this family's.
          if (r) window.location.assign(r.home);
        }}
      >
        Back to my account
      </Button>
    </div>
  );
}
