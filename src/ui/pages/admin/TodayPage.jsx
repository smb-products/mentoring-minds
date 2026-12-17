'use client';

import { useEffect, useState } from 'react';
import { BookOpen, CalendarClock, CalendarPlus, CalendarRange, ClipboardCheck, ExternalLink, Flag, Inbox, MailQuestion, Sun, Video } from 'lucide-react';
import { api, useAction, useQuery } from '../../api';
import { AddSessionDrawer } from '../../components/sessions/AddSessionDrawer';
import { AdminSessionDrawer } from '../../components/sessions/AdminSessionDrawer';
import { DayTimeline } from '../../components/sessions/DayTimeline';
import { joinOpen, Place, placeLabel, SessionRow, sessionBg } from '../../components/sessions/SessionParts';
import { Button } from '../../components/ui/Button';
import { Avatar, Empty, Figures, PageHeader, Row, Section } from '../../components/ui/Display';
import { PageLoading } from '../../components/ui/Display';
import { useResultToast } from '../../components/ui/Toast';
import { useShell } from '../../components/shell/ShellContext';
import { cn } from '../../lib/cn';
import { addDays, dayOfMonth, daysLabel, firstName, fmtAgo, fmtDateWith, fmtLongDay, fmtRelativeDay, fmtTime, fmtTimeRange, fullName, gradeLabel, greeting, isToday, mapsUrl, sameDay, startOfDay, startOfWeek } from '../../lib/format';
import { useRouter } from '../../lib/router';

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

const until = (iso, now) => {
  const min = Math.round((new Date(iso) - now) / 60000);
  if (min <= 0) return 'Happening now';
  if (min < 60) return `Starts in ${min} min`;
  if (min < 24 * 60) return `Starts in ${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim();
  return fmtRelativeDay(iso);
};

/** Who and where in full: the title of a row that may cut them off. */
const inFull = (s) => `${fullName(s.student)}, ${placeLabel(s)}`;

/**
 * Narrow columns (a phone in Extra large text): the status and the buttons go to a new line when they don't fit,
 * so a status never squeezes the name away, and a word too long for its line breaks (who asked, the note).
 * Everywhere else the row is as SessionRow sets it.
 */
const ROW_WRAPS = 'break-words [&>button]:min-w-[10.5rem] [&>div]:flex-wrap';

/** A figure's note breaks a name too long for its card. Only the note: the label and the number stay whole. */
const NOTE_WRAPS = '[&_[data-figure-note]]:break-words';

/** Who handed in first, two names at most, so the card stays short: "Ana, Leo and 5 more". The rest are on Assignments. */
const waitingNames = (queue) => {
  const names = queue.slice(0, 2).map((g) => g.student.firstName).join(', ');
  return queue.length > 2 ? `${names} and ${queue.length - 2} more` : names;
};

/** /admin/today — data: dashboard.getAdminToday, scheduling.listSessions (this week) */
export default function TodayPage() {
  const { user } = useShell();
  const { navigate } = useRouter();
  const show = useResultToast();
  const now = useNow();
  const { data } = useQuery(() => api.dashboard.getAdminToday(), []);
  const weekStart = startOfWeek();
  const { data: week = [] } = useQuery(() => api.scheduling.listSessions({ from: weekStart.toISOString(), to: addDays(weekStart, 7).toISOString(), status: ['CONFIRMED', 'COMPLETED', 'REQUESTED'] }), []);
  const [selected, setSelected] = useState(null);
  const [adding, setAdding] = useState(false);
  const [confirm] = useAction(api.scheduling.confirmSession);
  if (!data) return <PageLoading />;

  const remaining = data.sessionsToday.filter((s) => s.status === 'CONFIRMED' && new Date(s.endsAt) > now);
  const next = remaining[0] ?? data.nextUp[0] ?? null;
  const oldest = [...data.pendingRequests].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${firstName(user.name)}`}
        subtitle={`${fmtLongDay(now)}. ${remaining.length ? `${remaining.length} session${remaining.length > 1 ? 's' : ''} still to go today.` : 'Nothing else on today.'}`}
        actions={<Button variant="glass" icon={CalendarPlus} onClick={() => setAdding(true)}>Add session</Button>}
      />

      <Figures
        className={cn('mb-5', NOTE_WRAPS)}
        items={[
          { label: 'Sessions today', value: data.sessionsToday.length, icon: CalendarClock, note: remaining.length ? `Next at ${fmtTime(remaining[0].startsAt)}` : 'All done for today' },
          { label: 'Requests', value: data.pendingRequests.length, icon: MailQuestion, highlight: data.pendingRequests.length > 0, onClick: () => navigate('/admin/schedule'), note: oldest ? `Oldest asked ${fmtAgo(oldest.createdAt).toLowerCase()}` : 'Nothing waiting' },
          { label: 'To check', value: data.gradingQueue.length, icon: ClipboardCheck, highlight: data.gradingQueue.length > 0, onClick: () => navigate('/admin/assignments'), note: data.gradingQueue.length ? waitingNames(data.gradingQueue) :'All caught up' },
          data.fastWindow
            ? { label: `FAST ${data.fastWindow.window}`, value: data.fastWindow.inProgress ? 'Now' : daysLabel(data.fastWindow.daysUntil), icon: Flag, note: `${data.fastStudents} students in grades 3–7` }
            : { label: 'FAST', value: '—', icon: Flag, note: 'Add testing dates in Settings', onClick: () => navigate('/admin/settings') },
        ]}
      />

      <div className="mb-5 grid grid-cols-1 gap-5 @4xl/page:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <UpNext session={next} later={remaining.filter((s) => s.id !== next?.id)} now={now} onOpen={() => next && setSelected(next)} onSelect={setSelected} onAdd={() => setAdding(true)} />
        <WeekGlance week={week} weekStart={weekStart} now={now} onOpen={() => navigate('/admin/schedule')} />
      </div>

      <Section title="Your day" description={data.sessionsToday.length ? 'Click a block for details, or complete a session once it’s done.' : null} className="mb-5" flush>
        {data.sessionsToday.length === 0 ? (
          <Empty icon={Sun} title="Nothing booked today" action={<Button size="sm" icon={CalendarPlus} onClick={() => setAdding(true)}>Add session</Button>}>
            Confirmed sessions for today show up here, on a timeline of your day.
          </Empty>
        ) : (
          <>
            <DayTimeline sessions={data.sessionsToday} onSelect={setSelected} />
            <div className="divide-y divide-border/80 @3xl/page:border-t @3xl/page:border-border/80">
              {data.sessionsToday.map((s) => {
                const needsNote = s.status === 'CONFIRMED' && new Date(s.startsAt) < now;
                return (
                  <div key={s.id} title={inFull(s)}>
                    <SessionRow
                      session={s}
                      className={ROW_WRAPS}
                      onClick={() => setSelected({ ...s, _view: 'details' })}
                      actions={needsNote && <Button size="sm" variant="primary" onClick={() => setSelected({ ...s, _view: 'complete' })}>Complete</Button>}
                    />
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Section>

      <div className="grid grid-cols-1 gap-5 @4xl/page:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Section title="Requests" description="Families waiting on your answer.">
          {data.pendingRequests.length === 0 ? (
            <Empty icon={Inbox} title="No requests waiting">New booking requests land here for you to confirm.</Empty>
          ) : (
            data.pendingRequests.map((s) => (
              <div key={s.id} title={inFull(s)}>
                <SessionRow
                  session={s}
                  className={ROW_WRAPS}
                  showDate
                  onClick={() => setSelected({ ...s, _view: 'details' })}
                  actions={
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => setSelected({ ...s, _view: 'decline' })}>Decline</Button>
                      <Button size="sm" variant="primary" onClick={async () => show(await confirm({ sessionId: s.id }), 'Session confirmed', `${s.requestedBy.name} has been notified.`)}>Confirm</Button>
                    </div>
                  }
                />
              </div>
            ))
          )}
        </Section>

        <div className="space-y-5">
          <Section title="To grade">
            {data.gradingQueue.length === 0 ? (
              <Empty icon={ClipboardCheck} title="All caught up">Book answers grade themselves. Written answers with a photo land here.</Empty>
            ) : (
              data.gradingQueue.map((sub) => (
                <Row key={sub.id} onClick={() => navigate(`/admin/assignments/${sub.assignmentId}`)}>
                  <Avatar name={fullName(sub.student)} tone={sub.student.avatarColor} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body font-medium" title={sub.assignment.title}>{sub.assignment.title}</p>
                    <p className="break-words text-small text-muted-foreground">{fullName(sub.student)}, sent {fmtAgo(sub.submittedAt)}</p>
                  </div>
                  <span className="text-small font-medium text-brand">Check</span>
                </Row>
              ))
            )}
          </Section>

          {data.needBook.length > 0 && (
            <Section title="Waiting on the book" description="These families haven’t said they have it yet.">
              {data.needBook.map((st) => (
                <Row key={st.id} onClick={() => navigate(`/admin/families/${st.parentId}`)}>
                  <BookOpen size={18} strokeWidth={1.75} className="shrink-0 text-muted-foreground" aria-hidden />
                  <p className="min-w-0 flex-1 truncate text-body font-medium" title={fullName(st)}>{fullName(st)}</p>
                  <span className="text-small font-medium text-brand">Family</span>
                </Row>
              ))}
            </Section>
          )}

          <Section title="Coming up">
            {data.nextUp.length === 0 ? (
              <Empty icon={CalendarRange} title="Nothing else this week" />
            ) : (
              data.nextUp.map((s) => (
                <Row key={s.id} onClick={() => setSelected({ ...s, _view: 'details' })}>
                  <div className="tabular w-[5.5rem] shrink-0">
                    <p className="text-small font-medium text-muted-foreground">{fmtRelativeDay(s.startsAt)}</p>
                    <p className="text-body font-medium">{fmtTime(s.startsAt)}</p>
                  </div>
                  <span className={cn('h-8 w-[3px] shrink-0 rounded-xs', sessionBg(s))} aria-hidden />
                  <div className="min-w-0 flex-1" title={inFull(s)}>
                    <p className="truncate text-body font-medium">{fullName(s.student)}</p>
                    <Place session={s} className="max-w-full" />
                  </div>
                </Row>
              ))
            )}
          </Section>
        </div>
      </div>

      <AdminSessionDrawer session={selected} initialView={selected?._view} onClose={() => setSelected(null)} />
      <AddSessionDrawer open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

/** The next session, large, with a live countdown. */
function UpNext({ session: s, later, now, onOpen, onSelect, onAdd }) {
  if (!s) {
    return (
      <Section title="Up next" flush>
        <Empty icon={CalendarClock} title="Nothing scheduled" action={<Button size="sm" variant="primary" onClick={onAdd}>Add session</Button>}>Confirmed sessions show up here with a countdown.</Empty>
      </Section>
    );
  }
  const addr = s.mode === 'VIDEO' ? null : s.address || s.location?.address;
  const canJoin = joinOpen(s);
  const live = new Date(s.startsAt) <= now && new Date(s.endsAt) > now;
  return (
    <section className="relative flex flex-col overflow-hidden rounded-lg border border-border bg-card shadow-card">
      <div className="flex flex-1 flex-col gap-5 p-5 @3xl/page:flex-row @3xl/page:items-center @3xl/page:p-6">
        <div className="min-w-0 flex-1" title={inFull(s)}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-small font-medium text-muted-foreground">Up next</span>
            <span className={cn('rounded-md px-2 py-0.5 text-caption', live ? 'bg-good-soft text-good-soft-foreground' : 'bg-brand-soft text-brand-soft-foreground')}>{until(s.startsAt, now)}</span>
          </div>
          <div className="mt-3 flex items-center gap-3.5">
            <Avatar name={fullName(s.student)} tone={s.student.avatarColor} size="lg" />
            <div className="min-w-0">
              <p className="truncate text-title">{fullName(s.student)}</p>
              <p className="break-words text-body text-muted-foreground">{gradeLabel(s.student.grade)}, booked by {s.requestedBy.name}</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="tabular text-body font-medium">{isToday(s.startsAt) ? 'Today' : fmtRelativeDay(s.startsAt)}, {fmtTimeRange(s.startsAt, s.endsAt)}</span>
            <Place session={s} className="text-body" />
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 @3xl/page:flex-col @3xl/page:flex-nowrap">
          {s.mode === 'VIDEO' && canJoin ? (
            <Button variant="primary" icon={Video} onClick={onOpen}>Join call</Button>
          ) : (
            <Button variant="primary" onClick={onOpen}>Open session</Button>
          )}
          {addr && (
            <Button as="a" href={mapsUrl(addr)} target="_blank" rel="noreferrer">
              Directions <ExternalLink size={15} strokeWidth={1.75} aria-hidden />
            </Button>
          )}
        </div>
      </div>
      <div className="mt-auto border-t border-border/80 bg-muted/40 px-5 py-3 pl-6 @3xl/page:pl-7">
        {later.length === 0 ? (
          <p className="text-small text-muted-foreground">{isToday(s.startsAt) ? 'Last session of the day.' : 'Nothing else booked before then.'}</p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="text-small font-medium text-muted-foreground">After this</span>
            {later.slice(0, 3).map((x) => (
              <button key={x.id} type="button" onClick={() => onSelect(x)} className="flex items-center gap-2 rounded-md text-left hover:underline">
                <span className={cn('h-5 w-[3px] rounded-xs', sessionBg(x))} aria-hidden />
                <span className="tabular text-small font-medium">{fmtTime(x.startsAt)}</span>
                <span className="wrap-anywhere text-small text-muted-foreground">{x.student.firstName}{x.mode === 'VIDEO' ? ', video' : ''}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** This week as compact day rows: one square per session, colored by in person / video. */
function WeekGlance({ week, weekStart, now, onOpen }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const total = week.filter((s) => s.status !== 'REQUESTED').length;
  return (
    <Section title="This week" description={`${total} session${total === 1 ? '' : 's'} booked`} action={<button type="button" onClick={onOpen} className="text-small hit-area font-medium text-brand hover:underline">Open schedule</button>} flush>
      <ul className="grid h-full grid-cols-7 gap-1 p-2.5">
        {days.map((d) => {
          const list = week.filter((s) => sameDay(s.startsAt, d));
          const today = sameDay(d, now);
          const past = d < startOfDay(now);
          return (
            <li key={d.toISOString()} className={cn('flex min-w-0 flex-col items-center rounded-md px-1 pb-2 pt-1.5', today && 'bg-primary text-primary-foreground')}>
              <span className={cn('text-caption', today ? 'text-primary-foreground' : 'text-muted-foreground')}>{fmtDateWith(d, { weekday: 'narrow' })}</span>
              <span className={cn('tabular text-heading', today ? 'text-primary-foreground' : past ? 'text-subtle-foreground' : 'text-foreground')}>{dayOfMonth(d)}</span>
              <span className="mt-2 flex flex-col items-center gap-1" role="img" aria-label={`${list.length} sessions`}>
                {list.length === 0 && <span className={cn('h-1 w-3 rounded-xs', today ? 'bg-primary-foreground/40' : 'bg-border')} />}
                {list.slice(0, 4).map((s) => (
                  <span
                    key={s.id}
                    title={`${fmtTime(s.startsAt)} ${s.student.firstName}${s.mode === 'VIDEO' ? ', video' : ''}`}
                    className={cn('h-2.5 w-6 rounded-xs', s.status === 'REQUESTED' ? 'border-[1.5px] border-dashed border-warning' : sessionBg(s), today && 'ring-1 ring-primary-foreground', past && 'opacity-45')}
                  />
                ))}
              </span>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
