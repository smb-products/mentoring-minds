'use client';

import { fillPage, Thread } from '../../components/messages/Thread';
import { LockedPage, useLocked } from '../../components/shell/Locked';
import { useShell } from '../../components/shell/ShellContext';
import { Avatar, PageHeader } from '../../components/ui/Display';

/** /parent/messages — the family's one thread with Vienne. Data: messages.getThread. */
export default function ParentMessagesPage() {
  // A preview account can't read the thread yet. A paused one can: the paused notice (AppShell) says to message Vienne.
  const locked = useLocked();
  return locked && locked !== 'PAUSED' ? <LockedPage title="Messages" /> : <ParentMessages />;
}

function ParentMessages() {
  const { mode } = useShell();
  const phone = mode === 'phone';
  return (
    <>
      <PageHeader title="Messages" subtitle="Your family’s conversation with Mrs. Elliott. She usually replies the same day." />
      {/* Phones: the composer ends at the bottom of the screen. box-content gives back the 1px fillPage keeps. */}
      <div ref={fillPage} data-to-edge className={phone ? '-mx-4 box-content flex min-h-[11rem] flex-col border-t border-border' : 'flex min-h-[11rem] flex-col overflow-hidden rounded-lg border border-border bg-card shadow-card'}>
        <Thread
          className="h-full"
          header={
            <div className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3 @3xl/page:px-6">
              <Avatar name="Mrs. Elliott" tone="brand" size="md" />
              <div>
                <p className="text-heading">Mrs. Elliott</p>
                <p className="text-small text-muted-foreground">Tutor, Mentoring Minds</p>
              </div>
            </div>
          }
        />
      </div>
    </>
  );
}
