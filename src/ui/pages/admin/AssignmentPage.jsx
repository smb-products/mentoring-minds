'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, FileImage, X } from 'lucide-react';
import { api, useAction, useQuery } from '../../api';
import { CheckView } from '../../components/markup/CheckView';
import { Button } from '../../components/ui/Button';
import { AreaBars, AreaTag, Avatar, Empty, Figures, PageHeader, PageLoading, Section, Stars, StatusBadge } from '../../components/ui/Display';
import { Textarea } from '../../components/ui/Form';
import { Drawer } from '../../components/ui/Overlay';
import { useResultToast, useToast } from '../../components/ui/Toast';
import { cn } from '../../lib/cn';
import { fmtAgo, fmtDue, fmtLongDay, fullName, gradeLabel } from '../../lib/format';
import { Link } from '../../lib/router';

/**
 * /admin/assignments/[assignmentId] — who's done, results per question number,
 * results by FAST area, and checking written answers. A hand-in (a PHOTO assignment, or a
 * practice worksheet that needs one) is checked in one full-screen view: she marks up the pages and gives stars,
 * an optional score and a note (S48, S54: components/markup/CheckView).
 * Data: assignments.getAssignment · Writes: gradeSubmission, gradePhotoWork, returnSubmission, saveMarkup
 */
export default function AssignmentPage({ params }) {
  const { data: a } = useQuery(() => api.assignments.getAssignment({ assignmentId: params.assignmentId }).catch((e) => { if (e?.code === 'NOT_FOUND' || e?.code === 'INVALID') return null; throw e; }) /* no such id, or one the server refuses (garbled, too long) */, [params.assignmentId]);
  const [grading, setGrading] = useState(null);
  const [answersFor, setAnswersFor] = useState(null);
  const [photosFor, setPhotosFor] = useState(null);
  // A hand-in she just checked or sent back, shown over the assignment it was read from until the fresh one is here:
  // the row never says "To check" for a moment after Save.
  const [checked, setChecked] = useState({ over: null, sub: null });
  const latest = useRef(a);
  latest.current = a;
  // Her marks as the view left them, by submission: opened again before the refresh lands, they're all there.
  const marks = useRef({});
  if (a === null) return <Section><Empty title="We couldn’t find that assignment. It may have been removed." action={<Link href="/admin/assignments" className="text-small hit-area font-medium text-brand hover:underline">Back to Assignments</Link>} /></Section>;
  if (!a) return <PageLoading />;

  const order = { SUBMITTED: 0, RETURNED: 1, ASSIGNED: 2, GRADED: 3 };
  const subs = a.submissions.map((s) => (checked.over === a && checked.sub.id === s.id ? { ...s, ...checked.sub } : s)).sort((x, y) => order[x.status] - order[y.status]);
  const toCheck = subs.filter((s) => s.status === 'SUBMITTED').length;
  const graded = subs.filter((s) => s.status === 'GRADED' && s.maxScore);
  const avg = graded.length ? Math.round((graded.reduce((n, s) => n + s.score / s.maxScore, 0) / graded.length) * 100) : null;
  const handIn = a.kind === 'PHOTO' || (a.kind === 'PRACTICE' && a.needsHandIn);
  const hardest = [...a.items].filter((it) => it.wrong).sort((x, y) => y.wrong - x.wrong).slice(0, 3);

  return (
    <>
      <PageHeader back={{ href: '/admin/assignments', label: 'Assignments' }} title={a.title} subtitle={a.book ? `${a.book.title}, ${gradeLabel(a.book.grade)}. ${fmtDue(a.dueAt)}.` : `${a.instructions || (a.kind === 'PHOTO' ? 'Photo homework' : 'Practice')}. ${fmtDue(a.dueAt)}.`} />

      <Figures
        className="mb-5"
        items={[
          { label: 'Assigned', value: subs.length },
          { label: 'Done', value: subs.filter((s) => (handIn ? s.status === 'SUBMITTED' : s.answers) || s.status === 'GRADED').length },
          { label: 'To check', value: toCheck, highlight: toCheck > 0, note: !handIn ? 'Written answers' : toCheck ? 'Photos to check' : null },
          { label: 'Average', value: avg != null ? `${avg}%` : '—', note: hardest.length ? `Most missed: #${hardest.map((h) => h.number).join(', #')}` : null },
        ]}
      />

      <div className="grid items-start gap-5 @4xl/page:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Section title="Students">
          {subs.length === 0 ? (
            <Empty title="Not assigned to anyone yet" />
          ) : (
            subs.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 @3xl/page:px-5">
                <Avatar name={fullName(s.student)} tone={s.student.avatarColor} size="md" />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="text-body font-medium">{fullName(s.student)}</p>
                  <p className="text-small text-muted-foreground">
                    {s.submittedAt ? `Sent ${fmtAgo(s.submittedAt)}` : 'Not started'}
                    {s.feedback && `. “${s.feedback}”`}
                  </p>
                </div>
                {s.maxScore != null && s.status === 'GRADED' && <span className="tabular text-body font-semibold">{s.score}/{s.maxScore}</span>}
                {s.status === 'GRADED' && <Stars count={s.stars} />}
                <StatusBadge status={s.status} />
                {s.status === 'SUBMITTED' && <Button size="sm" variant="primary" onClick={() => (handIn ? setPhotosFor(s) : setGrading(s))}>Check</Button>}
                {s.status === 'GRADED' && handIn && <Button size="sm" variant="ghost" onClick={() => setPhotosFor(s)}>Photos</Button>}
                {s.status === 'GRADED' && !handIn && s.answers && <Button size="sm" variant="ghost" onClick={() => setAnswersFor(s)}>Answers</Button>}
              </div>
            ))
          )}
        </Section>

        {a.kind === 'PHOTO' && (
          <Section title="Pages">
            {a.pages.length === 0 ? (
              <Empty title="No pages" />
            ) : (
              <ol className="grid grid-cols-2 gap-3 p-4 @3xl/page:p-5">
                {a.pages.map((pg, i) => (
                  <li key={pg.id}>
                    <a href={pg.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border border-border bg-muted hover:opacity-90">
                      <img src={pg.url} alt={`Page ${i + 1}`} className="aspect-[3/4] w-full object-cover" />
                    </a>
                  </li>
                ))}
              </ol>
            )}
          </Section>
        )}

        {a.kind === 'BOOK' && (
          <div className="space-y-5">
            <Section title="By area" description="Everyone’s answers so far.">
              <div className="p-4 @3xl/page:p-5"><AreaBars areas={a.areas} empty="No answers yet." /></div>
            </Section>
            <Section title="By question" description="Green means everyone who answered got it right.">
              <ol className="grid grid-cols-5 gap-1.5 p-4 @3xl/page:p-5" aria-label="Results per question">
                {a.items.map((it) => {
                  const answered = it.right + it.wrong;
                  const tone = !answered ? 'bg-muted text-muted-foreground' : it.wrong === 0 ? 'bg-good-soft text-good-soft-foreground' : it.right === 0 ? 'bg-critical-soft text-critical-soft-foreground' : 'bg-warning-soft text-warning-soft-foreground';
                  return (
                    <li key={it.number} title={`#${it.number}: ${it.right} right, ${it.wrong} wrong${it.pending ? `, ${it.pending} to check` : ''}. ${it.area.name}`} className={cn('tabular grid h-11 place-items-center rounded-md text-body font-semibold', tone)}>
                      <span>{it.number}<span className="sr-only">: {it.right} right, {it.wrong} wrong</span></span>
                    </li>
                  );
                })}
              </ol>
            </Section>
          </div>
        )}
      </div>

      <GradeDrawer submission={grading} assignment={a} onClose={() => setGrading(null)} />
      <AnswersDrawer submission={answersFor} assignment={a} onClose={() => setAnswersFor(null)} />
      {photosFor && (
        <CheckView
          key={photosFor.id}
          submission={photosFor}
          markup={marks.current[photosFor.id] ?? photosFor.markup}
          onKeep={(kept) => (marks.current[photosFor.id] = kept)}
          onSaved={(sub) => {
            setChecked({ over: latest.current, sub });
            setPhotosFor(null);
          }}
          onClose={() => setPhotosFor(null)}
        />
      )}
    </>
  );
}

/** Vienne marks each written (photo) answer right or wrong. */
function GradeDrawer({ submission, assignment, onClose }) {
  const show = useResultToast();
  const toast = useToast();
  const [marks, setMarks] = useState({});
  const [feedback, setFeedback] = useState('');
  const [grade, saving] = useAction(api.assignments.gradeSubmission);
  const [returnIt, returning] = useAction(api.assignments.returnSubmission);
  useEffect(() => {
    setMarks({});
    setFeedback('');
  }, [submission?.id]);
  if (!submission) return null;
  const s = submission;
  const open = assignment.items.filter((it) => it.format === 'OPEN');
  const auto = s.answers.filter((x) => x.correct !== null);

  return (
    <Drawer
      open
      onClose={onClose}
      title={`Check ${s.student.firstName}’s written answers`}
      subtitle={`Sent ${fmtLongDay(s.submittedAt)}. ${auto.filter((x) => x.correct).length} of ${auto.length} other answers were right.`}
      footer={
        <>
          <Button variant="ghost" disabled={returning} className="mr-auto" onClick={async () => show(await returnIt({ submissionId: s.id, feedback }), 'Sent back for a redo', 'The family can change answers and resend.') && onClose()}>
            Send back
          </Button>
          <Button variant="primary" disabled={saving || open.some((it) => marks[it.number] == null)} onClick={async () => show(await grade({ submissionId: s.id, results: Object.entries(marks).map(([n, c]) => ({ number: Number(n), correct: c })), feedback }), 'Checked', 'The family can see the result.') && onClose()}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {open.map((it) => {
          const photo = s.photos.find((p) => p.number === it.number);
          return (
            <div key={it.number} className="rounded-lg border border-border p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-heading">Question {it.number}</p>
                <AreaTag area={it.area} />
              </div>
              {photo?.file && (
                <button
                  type="button"
                  onClick={() => window.open(`/api/files/${photo.file.id}`, '_blank', 'noopener')}
                  className="mt-3 flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-lg bg-muted text-muted-foreground hover:bg-muted/70"
                >
                  <FileImage size={28} strokeWidth={1.75} aria-hidden />
                  <span className="text-body font-medium">{photo.file.filename}</span>
                  <span className="text-small">Tap to open</span>
                </button>
              )}
              <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label={`Question ${it.number}`}>
                {[
                  [true, 'Right', Check, 'border-good bg-good-soft text-good-soft-foreground'],
                  [false, 'Not yet', X, 'border-critical bg-critical-soft text-critical-soft-foreground'],
                ].map(([val, label, Icon, on]) => (
                  <button key={label} type="button" role="radio" aria-checked={marks[it.number] === val} onClick={() => setMarks({ ...marks, [it.number]: val })} className={cn('flex h-12 items-center justify-center gap-2 rounded-md border-2 text-body font-medium', marks[it.number] === val ? on : 'border-border text-muted-foreground hover:bg-muted')}>
                    <Icon size={17} strokeWidth={2.6} aria-hidden />
                    {label}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        <label className="block">
          <span className="text-small font-medium">A note for the family (optional)</span>
          <Textarea rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} className="mt-1.5" placeholder="Great work showing every step!" />
        </label>
      </div>
    </Drawer>
  );
}

function AnswersDrawer({ submission, assignment, onClose }) {
  if (!submission) return null;
  return (
    <Drawer open onClose={onClose} title={`${submission.student.firstName}’s answers`} subtitle={`${submission.score} of ${submission.maxScore} points`}>
      <ol className="divide-y divide-border rounded-lg border border-border">
        {submission.answers.map((ans) => {
          const it = assignment.items.find((x) => x.number === ans.number);
          return (
            <li key={ans.number} className="flex items-center gap-3 px-4 py-2.5">
              <span className={cn('grid size-6 shrink-0 place-items-center rounded-md', ans.correct ? 'bg-good-soft text-good-soft-foreground' : 'bg-critical-soft text-critical-soft-foreground')}>
                {ans.correct ? <Check size={14} strokeWidth={3} aria-label="Correct" /> : <X size={14} strokeWidth={3} aria-label="Incorrect" />}
              </span>
              <span className="tabular w-9 text-body font-semibold">#{ans.number}</span>
              <span className="min-w-0 flex-1 text-body text-muted-foreground">
                {it?.format === 'OPEN' ? 'Written answer' : <>Answered <span className="font-medium text-foreground">{ans.value}</span>{!ans.correct && <>, key says <span className="font-medium text-foreground">{it?.answer}</span></>}</>}
              </span>
              {/* The drawer sits outside the page container, so this follows the app's width. */}
              <span className="hidden @3xl/app:inline-flex"><AreaTag area={it?.area} /></span>
            </li>
          );
        })}
      </ol>
    </Drawer>
  );
}
