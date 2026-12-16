'use client';

import { useState } from 'react';
import { BookOpen, Check, Clock, ExternalLink, FileText, RotateCcw } from 'lucide-react';
import { api, useAction, useQuery } from '../../api';
import { AnswerSheet } from '../../components/learning/AnswerSheet';
import { PhotoPicker } from '../../components/learning/PhotoPicker';
import { LockedPage, useLocked } from '../../components/shell/Locked';
import { useShell } from '../../components/shell/ShellContext';
import { Button } from '../../components/ui/Button';
import { AreaTag, Empty, PageHeader, PageLoading, Section, Stars, StatusBadge } from '../../components/ui/Display';
import { useResultToast } from '../../components/ui/Toast';
import { cn } from '../../lib/cn';
import { fmtDate, fmtDue } from '../../lib/format';
import { Link } from '../../lib/router';

/** Photos or files in one hand-in (MAX_HANDIN_PHOTOS in src/lib/photo-work.ts, which is server-only). */
const MAX_PHOTOS = 10;

/**
 * /parent/learning/[submissionId] — one assignment for the selected child.
 * BOOK: open the answer sheet, then see which numbers were right.
 * PRACTICE: open the link, then mark done.
 * PHOTO, and a PRACTICE that needs a hand-in (S47): see the pages or print the worksheet, do it on paper,
 * then hand in photos or a file.
 * Data: assignments.listForStudent · Writes: submitAnswerSheet, markPracticeDone, submitPhotoWork
 */
export default function AssignmentItemPage({ params }) {
  return useLocked() ? <LockedPage title="Learning" back={{ href: '/parent/learning', label: 'Learning' }} /> : <AssignmentItem params={params} />;
}

function AssignmentItem({ params }) {
  const { user, role, students } = useShell();
  const student = role === 'student';
  const back = student ? { href: '/student/learning', label: 'Homework' } : { href: '/parent/learning', label: 'Learning' };
  const show = useResultToast();
  // The shell's list of children is empty until its read is back, so an empty list isn't final: read them
  // here then. The answer counts only once every read it waits for has come back.
  const { data } = useQuery(async () => {
    const kids = students.length ? students : student ? [await api.accounts.me()] : ((await api.families.getFamily({ parentId: user.id }))?.students ?? []);
    return { kids, all: (await Promise.all(kids.map((s) => api.assignments.listForStudent({ studentId: s.id })))).flat() };
  }, [user.id, students.map((s) => s.id).join()]);
  const [playing, setPlaying] = useState(false);
  const [done, marking] = useAction(api.assignments.markPracticeDone);
  const w = data?.all.find((x) => x.id === params.submissionId);
  // Once the list is back: not this family's, or no longer there. Same words for any id, so it reveals nothing.
  if (!w) return data ? <Section><Empty title="We couldn’t find that assignment. It may have been removed." action={<Link href={back.href} className="text-small hit-area font-medium text-brand hover:underline">Back to {back.label}</Link>} /></Section> : <PageLoading />;

  const a = w.assignment;
  const kid = (students.length ? students : data.kids).find((s) => s.id === w.studentId);
  const open = ['ASSIGNED', 'RETURNED'].includes(w.status);
  // Handed in with photos or a file, not answers: photographed pages, or a worksheet that needs a hand-in.
  const onPaper = a.kind === 'PHOTO' || (a.kind === 'PRACTICE' && a.needsHandIn);
  const testName =a.book?.tests.find((t) => t.key === a.bookTest)?.name;
  const started = w.draft?.filter((d) => String(d.value ?? '').trim()).length ?? 0;

  return (
    <>
      <PageHeader back={back} title={a.title} subtitle={student ? `${fmtDue(a.dueAt)}.` : `For ${kid.firstName}. ${fmtDue(a.dueAt)}.`} />
      <div className="mb-5"><StatusBadge status={w.status} /></div>

      <div className="grid grid-cols-1 items-start gap-6 @4xl/page:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {w.status === 'RETURNED' && w.feedback && (
            <div className="rounded-lg border border-serious/40 bg-serious-soft px-4 py-3 text-body text-serious-soft-foreground">
              <span className="font-semibold">Mrs. Elliott asked for a redo: </span>{w.feedback}
            </div>
          )}

          {a.kind === 'BOOK' ? (
            <Section title="How it works">
              <div className="space-y-5 p-4 @3xl/page:p-5">
                <ol className="space-y-3">
                  {[
                    [`Open ${student ? 'your' : `${kid.firstName}’s`} book to ${testName}${a.bookFrom > 1 || a.bookTo < (a.book?.tests.find((t) => t.key === a.bookTest)?.count ?? 0) ? `, questions ${a.bookFrom} to ${a.bookTo}` : ''}.`, BookOpen],
                    [student ? 'Do the questions in the book.' : `${kid.firstName} does the questions in the book.`, Check],
                    ['Then type each answer here. It checks them straight away.', Check],
                  ].map(([text, Icon], i) => (
                    <li key={i} className="flex items-start gap-3">
                      <span className="tabular grid size-7 shrink-0 place-items-center rounded-md bg-brand-soft text-small font-semibold text-brand-soft-foreground">{i + 1}</span>
                      <span className="pt-1 text-body">{text}</span>
                    </li>
                  ))}
                </ol>
                {open && (
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <Button size="lg" variant="primary" className="px-7" onClick={() => setPlaying(true)}>
                      {started ? `Keep going (${started} of ${a.slots.length} done)` : 'Fill in answers'}
                    </Button>
                    <p className="text-small text-muted-foreground">{a.slots.length} questions. Answers save as you go.</p>
                  </div>
                )}
              </div>
            </Section>
          ) : onPaper ? (
            <PaperWork assignment={a} open={open} student={student} />
          ) : (
            <Section title="What to do">
              <div className="space-y-4 p-4 @3xl/page:p-5">
                <p className="text-body">{a.instructions}</p>
                {a.resource?.url && (
                  <a href={a.resource.url} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center gap-2 rounded-md border border-border bg-card px-5 text-body font-medium text-foreground hover:bg-accent">
                    Open {a.resource.title} <ExternalLink size={16} strokeWidth={1.75} aria-hidden />
                  </a>
                )}
                {open && (
                  <div>
                    <Button size="lg" variant="primary" disabled={marking} onClick={async () => show(await done({ submissionId: w.id }), 'Marked as done', 'Nice work!')}>
                      {student ? 'I’m done' : 'We’re done'}
                    </Button>
                  </div>
                )}
              </div>
            </Section>
          )}

          {a.kind === 'BOOK' && w.answers && (
            <Section title="Answers" description="Green is right. Try the red ones again in the book.">
              <ol className="divide-y divide-border">
                {w.answers.map((ans) => {
                  const slot = a.slots.find((s) => s.number === ans.number);
                  return (
                    <li key={ans.number} className="flex items-center gap-3 px-4 py-3 @3xl/page:px-5">
                      <span className={cn('grid size-7 shrink-0 place-items-center rounded-md', ans.correct === true ? 'bg-good-soft text-good-soft-foreground' : ans.correct === false ? 'bg-critical-soft text-critical-soft-foreground' : 'bg-warning-soft text-warning-soft-foreground')}>
                        {ans.correct === true ? <Check size={15} strokeWidth={3} aria-label="Right" /> : ans.correct === false ? <RotateCcw size={14} strokeWidth={2.6} aria-label="Try again" /> : <Clock size={14} strokeWidth={2.6} aria-label="Mrs. Elliott will check" />}
                      </span>
                      <span className="tabular w-10 text-body font-semibold">#{ans.number}</span>
                      <span className="min-w-0 flex-1 text-body text-muted-foreground">
                        {slot?.format === 'OPEN' ? (ans.correct == null ? 'Written answer, Mrs. Elliott will check' : 'Written answer') : <>Answered <span className="tabular font-medium text-foreground">{ans.value}</span></>}
                      </span>
                      <span className="hidden min-w-0 @xl/page:inline-flex"><AreaTag area={slot?.area} /></span>
                    </li>
                  );
                })}
              </ol>
            </Section>
          )}
        </div>

        {onPaper && open && <HandIn submissionId={w.id} />}

        {(w.status === 'GRADED' || w.status === 'SUBMITTED') && (
          <Section title="Result">
            <div className="space-y-3 p-4 @3xl/page:p-5">
              {w.status === 'GRADED' ? (
                <>
                  <Stars count={w.stars} size={26} />
                  {w.maxScore != null && <p className="tabular text-figure">{w.score} of {w.maxScore}</p>}
                  {w.feedback && (
                    <div>
                      <p className="text-small font-medium text-muted-foreground">Mrs. Elliott’s note</p>
                      <p className="mt-0.5 text-body">{w.feedback}</p>
                    </div>
                  )}
                  <p className="text-small text-muted-foreground">Finished {fmtDate(w.submittedAt)}</p>
                  {onPaper && <SentWork photos={w.photos} />}
                </>
              ) : onPaper ? (
                <>
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-md bg-good-soft text-good-soft-foreground">
                      <Check size={20} strokeWidth={2.5} aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-title text-foreground">Handed in</h3>
                      <p className="mt-0.5 text-body text-muted-foreground">Handed in {fmtDate(w.submittedAt)}. Mrs. Elliott will look at it.</p>
                    </div>
                  </div>
                  <SentWork photos={w.photos} />
                </>
              ) : (
                <p className="text-body text-muted-foreground">
                  Handed in {fmtDate(w.submittedAt)}. {w.autoScore} of {w.answers.filter((x) => x.correct !== null).length} checked right so far. Mrs. Elliott will look at the written answers.
                </p>
              )}
            </div>
          </Section>
        )}
      </div>

      {playing && <AnswerSheet submission={w} onClose={() => setPlaying(false)} />}
    </>
  );
}

/** What to do on paper: her note, then her pages in order, or the worksheet to print. */
function PaperWork({ assignment: a, open, student }) {
  const worksheet = a.kind === 'PRACTICE' ? a.resource?.file : null;
  const how = worksheet ? 'Print it, do it on paper' : student ? 'Do it on paper' : 'Do the work on paper';
  return (
    <Section title="What to do">
      <div className="space-y-4 p-4 @3xl/page:p-5">
        {a.instructions && <p className="whitespace-pre-line text-body">{a.instructions}</p>}
        {a.pages.map((page, i) => (
          <figure key={page.id}>
            <a href={page.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-border bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element -- a private file behind /api/files */}
              <img src={page.url} alt={`Page ${i + 1}`} className="block h-auto w-full" />
            </a>
            <figcaption className="tabular mt-1.5 text-small text-muted-foreground">Page {i + 1} of {a.pages.length}</figcaption>
          </figure>
        ))}
        {worksheet && (
          <Button as="a" size="lg" href={worksheet.url} target="_blank" rel="noreferrer" iconRight={ExternalLink}>Open the worksheet</Button>
        )}
        {open && <p className="text-body">{how}, then take a photo of each page and hand it in.</p>}
      </div>
    </Section>
  );
}

/** Photos or files of the finished work. A refusal keeps them: the picker stays on screen. */
function HandIn({ submissionId }) {
  const show = useResultToast();
  const [picked, setPicked] = useState({ ids: [], uploading: 0, failed: 0 });
  const [submit, sending] = useAction(api.assignments.submitPhotoWork);
  const [sent, setSent] = useState(false); // handed in: off until the refreshed list replaces this card
  const busy = sending || sent;
  const handIn = async () => {
    const result = await submit({ submissionId, photos: picked.ids });
    if (result.ok) setSent(true);
    show(result, 'Handed in', 'Mrs. Elliott will look at it.');
  };
  return (
    <Section title="Hand in your work">
      {/* Beside the pages this card is as narrow as a phone, so its tiles stay two across there. */}
      <div className="space-y-4 p-4 @3xl/page:p-5 @4xl/page:[&_ol]:grid-cols-2">
        <PhotoPicker label="Photo" max={MAX_PHOTOS} files disabled={busy} onChange={(ids, state) => setPicked({ ids, ...state })} />
        <Button
          size="lg"
          variant="primary"
          className="min-h-[56px] w-full px-7 @3xl/page:w-auto @4xl/page:w-full"
          disabled={busy || !picked.ids.length || picked.uploading > 0 || picked.failed > 0}
          onClick={handIn}
        >
          {busy ? 'Handing in…' : 'Hand it in'}
        </Button>
      </div>
    </Section>
  );
}

/** What they handed in, as small tiles that open full size in a new tab. */
function SentWork({ photos }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {photos.filter((p) => p.file).map((p) => (
        <li key={p.number}>
          <a href={p.file.url} target="_blank" rel="noreferrer" className="block h-32 w-26 overflow-hidden rounded-md border border-border bg-muted">
            {p.file.mimeType === 'application/pdf' ? (
              <span className="flex h-full flex-col items-center justify-center gap-1.5 px-1 text-center">
                <FileText size={22} strokeWidth={1.75} className="shrink-0 text-muted-foreground" aria-hidden />
                <span className="line-clamp-3 w-full wrap-anywhere text-caption text-foreground">Open {p.file.filename}</span>
              </span>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- a private file behind /api/files
              <img src={p.file.url} alt={`Your photo ${p.number}`} className="h-full w-full object-cover" />
            )}
          </a>
        </li>
      ))}
    </ul>
  );
}

