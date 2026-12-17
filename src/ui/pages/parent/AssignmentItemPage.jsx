'use client';

import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Check, Clock, ExternalLink, FileText, RotateCcw, X } from 'lucide-react';
import { markCount } from '@/lib/markup';
import { api, useAction, useQuery } from '../../api';
import { AnswerSheet } from '../../components/learning/AnswerSheet';
import { PhotoPicker } from '../../components/learning/PhotoPicker';
import { AnnotationCanvas } from '../../components/markup/AnnotationCanvas';
import { NO_MARKS } from '../../components/markup/marks';
import { PageStrip } from '../../components/markup/PageStrip';
import { isPdf, markKey, usePages } from '../../components/markup/usePages';
import { LockedPage, useLocked } from '../../components/shell/Locked';
import { OverlayContext } from '../../components/shell/Masthead';
import { useShell } from '../../components/shell/ShellContext';
import { Button, IconButton } from '../../components/ui/Button';
import { AreaTag, Empty, PageHeader, PageLoading, Section, Stars, StatusBadge } from '../../components/ui/Display';
import { Switch } from '../../components/ui/Form';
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
 * then hand in photos or a file. Checked or sent back, the pages come back with Mrs. Elliott's marks on them (S55).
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
  const pages = onPaper && w.photos.some((p) => p.file) && <MarkedWork key={w.id} submission={w} title={student ? 'Your work' : `${kid.firstName}’s work`} />;
  const note = w.status === 'RETURNED' && w.feedback && (
    <div className="rounded-lg border border-serious/40 bg-serious-soft px-4 py-3 text-body text-serious-soft-foreground">
      <span className="font-semibold">Mrs. Elliott asked for a redo: </span>{w.feedback}
    </div>
  );
  const started = w.draft?.filter((d) => String(d.value ?? '').trim()).length ?? 0;

  return (
    <>
      <PageHeader back={back} title={a.title} subtitle={student ? `${fmtDue(a.dueAt)}.` : `For ${kid.firstName}. ${fmtDue(a.dueAt)}.`} />
      <div className="mb-5"><StatusBadge status={w.status} /></div>

      <div className="grid grid-cols-1 items-start gap-6 @4xl/page:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {w.status === 'RETURNED' && pages ? (
            <Section title="Result">
              <div className="space-y-4 p-4 @3xl/page:p-5">
                {note}
                {pages}
              </div>
            </Section>
          ) : note}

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
                  {pages}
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

/**
 * Turning a phone sideways draws the whole page again (AppShell), so the switch and the page that's open are kept
 * here until they leave the page: { id, marks: shown?, open: a page's key or null }.
 */
let kept = null;

/** The pages they handed in, with her marks on them. A tile opens them full screen. */
function MarkedWork({ submission: s, title }) {
  const photos = s.photos.filter((p) => p.file).sort((x, y) => x.number - y.number);
  const pages = usePages(photos.map((p) => p.file));
  const [look, setLook] = useState(() => (kept?.id === s.id ? kept : { id: s.id, marks: true, open: null }));
  const change = (next) => {
    kept = { ...look, ...next };
    setLook(kept);
  };
  useEffect(
    () => () => {
      if (!window.location.pathname.endsWith(`/${s.id}`)) kept = null;
    },
    [s.id],
  );

  const hers = Object.fromEntries(s.markup.filter((m) => markCount(m.marks) > 0).map((m) => [markKey(m.fileId, m.page), m.marks]));
  const marksOn = (page) => (look.marks && hers[page.key]) || NO_MARKS;
  const toggle = Object.keys(hers).length > 0 && (
    <div className="*:items-center pointer-coarse:*:min-h-[44px]">
      <Switch label="Show her marks" checked={look.marks} onChange={(marks) => change({ marks })} />
    </div>
  );

  return (
    <div className="@container/work space-y-3">
      {toggle}
      <ul className="grid grid-cols-2 gap-3 @md/work:grid-cols-3 @2xl/work:grid-cols-4">
        {pages.map((page) => {
          const label = hers[page.key] && `marked-${page.key}`;
          return (
            <li key={page.key}>
              {/* The button lies over the canvas, so a finger on a tile scrolls the page. */}
              <div className="relative aspect-3/4">
                <div aria-hidden className="absolute inset-0 overflow-hidden rounded-md border border-border bg-muted">
                  <AnnotationCanvas page={page} marks={marksOn(page)} readOnly />
                </div>
                <button type="button" aria-describedby={label} onClick={() => change({ open: page.key })} className="absolute inset-0 rounded-md">
                  {isPdf(page.file) ? (
                    <span className="sr-only">{`${page.file.filename}, page ${page.number}`}</span>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- the button's name; the canvas draws the photo
                    <img src={page.file.url} alt={`Your photo ${photos.find((p) => p.file.id === page.file.id).number}`} className="sr-only" />
                  )}
                </button>
              </div>
              {label && <p id={label} className="mt-1.5 text-caption text-muted-foreground">Marked by Mrs. Elliott</p>}
            </li>
          );
        })}
      </ul>
      {look.open && <MarkedView title={title} pages={pages} current={look.open} onGo={(open) => change({ open })} hers={hers} marksOn={marksOn} toggle={toggle} onClose={() => change({ open: null })} />}
    </div>
  );
}

/** On its side there's room for the page strip beside the page. */
const WIDE = '(orientation: landscape) and (min-width: 700px)';
const onWide = (tell) => {
  const q = window.matchMedia(WIDE);
  q.addEventListener('change', tell);
  return () => q.removeEventListener('change', tell);
};

/** Their pages full screen, to look at: pinch to zoom, Previous and Next. */
function MarkedView({ title, pages, current, onGo, hers, marksOn, toggle, onClose }) {
  const host = useContext(OverlayContext);
  const wide = useSyncExternalStore(onWide, () => window.matchMedia(WIDE).matches, () => true);
  // By key: a PDF's pages appear once it's read.
  const index = Math.max(0, pages.findIndex((p) => p.key === current));
  const page = pages[index];

  // The dialog: focus, Tab and Escape, as in Drawer.
  const rootRef = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!host) return undefined;
    const opener = document.activeElement;
    const onKey = (e) => {
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab' || !rootRef.current) return;
      const items = [...rootRef.current.querySelectorAll('button:not([disabled]),a[href]')];
      const from = document.activeElement;
      if (from !== (e.shiftKey ? items[0] : items.at(-1)) && !(e.shiftKey && from === rootRef.current)) return;
      e.preventDefault();
      (e.shiftKey ? items.at(-1) : items[0]).focus({ preventScroll: true });
    };
    document.addEventListener('keydown', onKey);
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [host]);
  if (!host) return null;

  const strip = <PageStrip pages={pages} index={index} onGo={(i) => onGo(pages[i].key)} marked={(p) => Boolean(hers[p.key])} vertical={wide} />;
  return createPortal(
    <div ref={rootRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-background text-foreground outline-none">
      <header className="flex shrink-0 flex-wrap items-center gap-x-5 border-b border-border bg-card px-4 pb-2 pt-[max(env(safe-area-inset-top),8px)]">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-title">{title}</h2>
          <p className="min-h-[1.45em] text-small text-muted-foreground">{hers[page.key] && 'Marked by Mrs. Elliott'}</p>
        </div>
        <div className="flex min-h-[44px] items-center justify-between gap-5 @max-3xl/app:order-last @max-3xl/app:w-full">
          <a href={page.file.url} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] items-center gap-1.5 text-small font-medium text-brand hover:underline">
            Open the original <ExternalLink size={14} strokeWidth={1.75} aria-hidden />
          </a>
          {toggle}
        </div>
        <IconButton icon={X} label="Close" onClick={onClose} className="-mr-1.5" />
      </header>
      <div className={cn('flex min-h-0 flex-1', wide ? 'flex-row' : 'flex-col pb-[env(safe-area-inset-bottom)]')}>
        {wide && strip}
        <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-muted">
          {/* Its own canvas for each page: the canvas keeps the last page's zoom when the next one isn't loaded yet. */}
          <AnnotationCanvas key={page.key} page={page} marks={marksOn(page)} readOnly inset={INSET} label={`Page ${index + 1}`} />
        </div>
        {!wide && strip}
      </div>
    </div>,
    host,
  );
}
const INSET = { top: 8, right: 8, bottom: 8, left: 8 };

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

