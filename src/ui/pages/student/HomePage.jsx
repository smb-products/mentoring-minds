'use client';

import { ChevronRight, ClipboardCheck, RotateCcw, Star, Video } from 'lucide-react';
import { Brainy } from '../../../components/kids/Brainy';
import { api, useQuery } from '../../api';
import { useRefreshAt } from '../../components/sessions/SessionParts';
import { useShell } from '../../components/shell/ShellContext';
import { Button } from '../../components/ui/Button';
import { Figures, PageHeader, PageLoading } from '../../components/ui/Display';
import { firstName, fmtDue, fmtLongDay, fmtTime, fmtTimeRange, greeting } from '../../lib/format';
import { useRouter } from '../../lib/router';

/** /student/home — data: accounts.me, accounts.myVideoCalls, assignments.listForStudent, books.listRedo */
export default function StudentHomePage() {
  const { user, activeStudent: kid } = useShell();
  const { navigate } = useRouter();
  const { data: work } = useQuery(() => (kid ? api.assignments.listForStudent({ studentId: kid.id }) : null), [kid?.id]);
  const { data: redo = [] } = useQuery(() => (kid ? api.books.listRedo({ studentId: kid.id }) : []), [kid?.id]);
  const { data: calls = [] } = useQuery(() => (kid ? api.accounts.myVideoCalls() : []), [kid?.id]);
  const call = calls[0];
  useRefreshAt(call?.joinOpensAt); // the link arrives once the call opens: read again then
  if (!kid || !work) return <PageLoading />;
  const todo = work.filter((w) => ['ASSIGNED', 'RETURNED'].includes(w.status));
  const stars = work.reduce((n, w) => n + (w.stars ?? 0), 0);
  const next = todo[0];
  const started = next?.draft?.some((d) => String(d.value ?? '').trim());

  return (
    <>
      <PageHeader title={`${greeting()}, ${firstName(user.name)}`} subtitle="Ready for some math?" />
      {call && <VideoCall call={call} />}
      <section aria-label="Next up" className="relative mb-6 flex flex-col gap-5 overflow-hidden rounded-lg border border-border bg-card p-5 shadow-card @2xl/page:flex-row @2xl/page:items-center @3xl/page:p-7">
        <span className="pointer-events-none w-28 shrink-0 self-center @2xl/page:w-36"><Brainy /></span>
        <div className="min-w-0 flex-1">
          {next ? (
            <>
              <p className="text-small font-semibold text-brand">Next up</p>
              <p className="mt-1 text-title">{next.assignment.title}</p>
              <p className="mt-1 text-body text-muted-foreground">
                {next.assignment.kind === 'BOOK' ? `${next.assignment.slots.length} questions. ` : ''}{fmtDue(next.assignment.dueAt)}.
              </p>
              <Button size="lg" variant="primary" iconRight={ChevronRight} className="mt-4 px-7" onClick={() => navigate(`/student/learning/${next.id}`)}>
                {started ? 'Keep going' : 'Let’s go'}
              </Button>
            </>
          ) : (
            <>
              <p className="text-title">You’re all caught up!</p>
              <p className="mt-1 text-body text-muted-foreground">New homework from Mrs. Elliott shows up here.</p>
            </>
          )}
        </div>
      </section>
      <Figures
        items={[
          { label: 'My stars', value: stars, icon: Star, note: 'Keep collecting', onClick: () => navigate('/student/stars') },
          { label: 'Homework to do', value: todo.length, icon: ClipboardCheck, highlight: todo.length > 0, note: todo.length ? 'You can do it' : 'All done', onClick: () => navigate('/student/learning') },
          { label: 'Try again', value: redo.length, icon: RotateCcw, note: redo.length ? 'Questions in your book' : 'Nothing to redo', onClick: () => navigate('/student/book') },
        ]}
      />
    </>
  );
}

/**
 * The invite to a video call with Mrs. Elliott (Javaris, 2026-12-12). Join is a link to /call/<id>, which opens the
 * meeting: no pop-up for a phone to block.
 */
function VideoCall({ call }) {
  // The server sends the link only inside the join window (sessionForParent), so the link is the signal.
  const open = Boolean(call.meetingUrl) && Date.now() <= new Date(call.endsAt).getTime();
  return (
    <section aria-label="Video call" className="mb-6 flex flex-col gap-4 rounded-lg border border-border bg-card p-5 shadow-card @2xl/page:flex-row @2xl/page:items-center">
      <span className="grid size-12 shrink-0 place-items-center rounded-md bg-brand-soft text-brand-soft-foreground"><Video size={22} strokeWidth={1.75} aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <p className="text-title">{open ? 'Your video call is ready' : 'Video call with Mrs. Elliott'}</p>
        <p className="text-body text-muted-foreground">{fmtLongDay(call.startsAt)}, {fmtTimeRange(call.startsAt, call.endsAt)}</p>
      </div>
      {open ? (
        <Button as="a" href={`/call/${call.id}`} size="lg" variant="primary" icon={Video} className="px-7">Join call</Button>
      ) : (
        <p className="text-body font-medium text-muted-foreground">Join opens at {fmtTime(call.joinOpensAt)}</p>
      )}
    </section>
  );
}
