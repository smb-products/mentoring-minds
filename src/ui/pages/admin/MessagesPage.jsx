'use client';

import { MessagesSquare } from 'lucide-react';
import { api, useQuery } from '../../api';
import { fillPage, Thread } from '../../components/messages/Thread';
import { Avatar, Empty, PageHeader, Section } from '../../components/ui/Display';
import { useShell } from '../../components/shell/ShellContext';
import { cn } from '../../lib/cn';
import { fmtAgo } from '../../lib/format';
import { Link } from '../../lib/router';

/**
 * /admin/messages and /admin/messages/[conversationId]
 * Wide screens: inbox and thread side by side. Phones: inbox, then the thread on its own page.
 * Data: messages.listThreads, messages.getThread.
 */
export default function AdminMessagesPage({ params = {} }) {
  const { mode } = useShell();
  const { data: threads = [], loading } = useQuery(() => api.messages.listThreads(), []);
  const activeId = params.conversationId;
  const active = threads.find((t) => t.id === activeId);
  const phone = mode === 'phone';
  // An address for a conversation that isn't in the inbox, once the inbox is back.
  const gone = activeId && !loading && !active && (
    <Empty title="We couldn’t find that conversation. It may have been removed." action={<Link href="/admin/messages" className="text-small hit-area font-medium text-brand hover:underline">Back to Messages</Link>} />
  );

  const inbox = !loading && threads.length === 0 ? (
    // No families yet (a new account): say so instead of an empty column.
    <div className="p-4">
      <Empty icon={MessagesSquare} title="No messages yet">Each family’s conversation starts here once they join.</Empty>
    </div>
  ) : (
    <ul className="divide-y divide-border">
      {threads.map((t) => (
        <li key={t.id}>
          <Link
            href={`/admin/messages/${t.id}`}
            aria-current={t.id === activeId ? 'page' : undefined}
            className={cn('flex items-start gap-3 px-4 py-3 transition-colors', t.id === activeId ? 'bg-muted' : 'hover:bg-muted/60')}
          >
            <Avatar name={t.parent.name} size="md" />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className={cn('truncate text-body', t.unread ? 'font-semibold' : 'font-medium')}>{t.parent.name}</p>
                <span className="shrink-0 text-caption font-normal text-subtle-foreground">{t.lastMessage && fmtAgo(t.lastMessage.createdAt)}</span>
              </div>
              <p className="truncate text-caption font-normal text-muted-foreground">{t.students.map((s) => s.firstName).join(', ')}</p>
              <p className={cn('mt-0.5 truncate text-small', t.unread ? 'font-medium text-foreground' : 'text-muted-foreground')}>{t.lastMessage?.body ?? 'No messages yet'}</p>
            </div>
            {t.unread > 0 && <span className="tabular mt-1 rounded-md bg-primary px-1.5 text-caption font-semibold text-primary-foreground">{t.unread}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );

  const threadHeader = active && (
    <div className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3 @3xl/page:px-6">
      <Avatar name={active.parent.name} size="md" />
      <div className="min-w-0">
        <p className="truncate text-heading">{active.parent.name}</p>
        <Link href={`/admin/families/${active.parent.id}`} className="text-small hit-area font-medium text-brand hover:underline">
          Parent of {active.students.map((s) => s.firstName).join(' and ')}
        </Link>
      </div>
    </div>
  );

  if (phone && !active) {
    return gone ? (
      <>
        <PageHeader title="Messages" subtitle="One conversation per family." />
        <Section>{gone}</Section>
      </>
    ) : (
      <>
        <PageHeader title="Messages" subtitle="One conversation per family." />
        <div className="-mx-4 border-y border-border">{inbox}</div>
      </>
    );
  }

  // An open thread keeps its place in the tree at every width, so a typed reply survives turning a phone (R16).
  return (
    <>
      {phone ? (
        <PageHeader back={{ href: '/admin/messages', label: 'Messages' }} title={active.parent.name} subtitle={`Parent of ${active.students.map((s) => s.firstName).join(' and ')}`} />
      ) : (
        <PageHeader title="Messages" subtitle="One conversation per family." />
      )}
      {/* Phones: the floor stays low so a 390×664 iPhone at Extra large still fits; the messages scroll inside.
          The composer ends at the bottom of the screen: box-content gives back the 1px fillPage keeps.
          A tablet's inbox column is narrower, so the open thread gets the room. By mode, like the compact rail: a
          1280px desktop at Large text is also below @4xl/page, and its column stays 18rem. */}
      <section
        ref={fillPage}
        data-to-edge
        className={
          phone
            ? '-mx-4 box-content flex min-h-[11rem] flex-col border-t border-border'
            : cn('grid min-h-[11rem] grid-rows-[minmax(0,1fr)] overflow-hidden rounded-lg border border-border bg-card shadow-card @4xl/page:grid-cols-[18rem_minmax(0,1fr)] @5xl/page:grid-cols-[21rem_minmax(0,1fr)]', mode === 'tablet' ? 'grid-cols-[15rem_minmax(0,1fr)]' : 'grid-cols-[18rem_minmax(0,1fr)]')
        }
      >
        {!phone && <div className="min-h-0 overflow-y-auto border-r border-border">{inbox}</div>}
        {active ? (
          <Thread key={active.id} conversationId={active.id} header={phone ? undefined : threadHeader} className="h-full" />
        ) : (
          <div className="grid place-items-center">
            {gone || <Empty icon={MessagesSquare} title="Choose a conversation">Messages from each family stay in one thread.</Empty>}
          </div>
        )}
      </section>
    </>
  );
}
