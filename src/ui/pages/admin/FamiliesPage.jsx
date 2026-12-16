'use client';

import { useState } from 'react';
import { BookX, CalendarPlus, Clock, Copy, GraduationCap, KeyRound, Mail, MessageSquare, Plus, Search, Smartphone, Ticket, Trash2, UserPlus, Users, UsersRound } from 'lucide-react';
import { api, useAction, useQuery } from '../../api';
import { AddFamilyDrawer } from '../../components/families/AddFamilyDrawer';
import { Button } from '../../components/ui/Button';
import { Avatar, Empty, Figures, LevelBadge, PageHeader, Section, StatusBadge } from '../../components/ui/Display';
import { Field, Input, Select, Segmented, GRADE_OPTIONS } from '../../components/ui/Form';
import { Drawer } from '../../components/ui/Overlay';
import { useResultToast, useToast, useUndoToast } from '../../components/ui/Toast';
import { fmtDate, fmtDateYear, fmtRelativeDay, fmtTime, gradeShort } from '../../lib/format';
import { useRouter } from '../../lib/router';

/** Data: families.listFamilies, invites.listInvites */
export default function FamiliesPage() {
  const [tab, setTab] = useState('families');
  const { navigate } = useRouter();
  const setOpenFamily = (id) => navigate(`/admin/families/${id}`);
  const [inviting, setInviting] = useState(false);
  const [adding, setAdding] = useState(false);
  const { data: families = [] } = useQuery(() => api.families.listFamilies(), []);
  const { data: invites = [] } = useQuery(() => api.invites.listInvites(), []);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const [sort, setSort] = useState('name');
  const activeInvites = invites.filter((i) => i.status === 'ACTIVE').length;
  const q = query.trim().toLowerCase();
  const shown = families
    .filter((f) => !q || f.name.toLowerCase().includes(q) || f.students.some((s) => `${s.firstName} ${s.lastName}`.toLowerCase().includes(q)))
    .filter((f) => !group || f.students.some((s) => (group === 'k2' ? s.grade <= 2 : group === 'fast' ? s.grade >= 3 : s.hasBook === false)))
    .sort((a, b) =>
      sort === 'next' ? (a.nextSession?.startsAt ?? '9').localeCompare(b.nextSession?.startsAt ?? '9') : sort === 'recent' ? b.createdAt.localeCompare(a.createdAt) : a.name.localeCompare(b.name),
    );

  return (
    <>
      <PageHeader
        tabs={{ label: 'Families views', value: tab, onChange: setTab, items: [{ value: 'families', label: 'Families' }, { value: 'invites', label: 'Invites', count: activeInvites }] }}
        title="Families"
        subtitle="Everyone you teach, and the invites you’ve sent."
        actions={
          <>
            <Button variant="glass" icon={KeyRound} onClick={() => setInviting(true)}>Invite family</Button>
            <Button variant="primary" icon={UserPlus} onClick={() => setAdding(true)}>Add family</Button>
          </>
        }
      />

      <Figures
        className="mb-5"
        items={[
          { label: 'Active families', value: families.filter((f) => f.status === 'ACTIVE').length, icon: Users, note: `${families.filter((f) => f.nextSession).length} with a session booked` },
          { label: 'Students', value: families.reduce((n, f) => n + f.students.length, 0), icon: GraduationCap, note: 'Kindergarten to grade 7' },
          { label: 'Open invites', value: activeInvites, icon: KeyRound, onClick: () => setTab('invites'), note: 'Single use, 14 days' },
          { label: 'Waiting for approval', value: families.filter((f) => f.status === 'PREVIEW').length, icon: Clock, highlight: families.some((f) => f.status === 'PREVIEW'), note: families.filter((f) => f.status === 'PREVIEW').map((f) => f.name.split(' ')[0]).join(', ') || 'None' },
        ]}
      />

      {tab === 'families' && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <label className="relative min-w-[14rem] flex-1 @3xl/page:max-w-xs">
            <span className="sr-only">Search families</span>
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search parents or children" className="pl-9" />
          </label>
          {/* Narrow: two rows, so "Needs the book" isn't cut off (R8, P-ui P3). */}
          <Segmented size="sm" label="Show" className="@max-xl/page:flex-wrap @max-xl/page:*:flex-none" value={group} onChange={setGroup} options={[{ value: '', label: 'Everyone' }, { value: 'k2', label: 'K–2' }, { value: 'fast', label: 'Grades 3–7' }, { value: 'book', label: 'Needs the book' }]} />
          <div className="ml-auto">
            <Segmented size="sm" label="Sort" value={sort} onChange={setSort} options={[{ value: 'name', label: 'A–Z' }, { value: 'next', label: 'Next session' }, { value: 'recent', label: 'Newest' }]} />
          </div>
        </div>
      )}

      {tab === 'families' && (
        shown.length === 0 ? (
          <Section>
            <Empty icon={UsersRound} title={families.length ? 'No families match' : 'No families yet'} action={!families.length && <Button size="sm" variant="primary" onClick={() => setInviting(true)}>Invite family</Button>}>
              {families.length ? 'Try another name or filter.' : 'Create an invite link and send it to a parent. Their family appears here when they join.'}
            </Empty>
          </Section>
        ) : (
          <div className="grid grid-cols-1 gap-4 @2xl/page:grid-cols-2 @5xl/page:grid-cols-3">
            {shown.map((f) => (
              <div key={f.id} role="link" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpenFamily(f.id)} onClick={() => setOpenFamily(f.id)} className="group flex cursor-pointer flex-col rounded-lg border border-border bg-card text-left shadow-card transition-colors hover:border-input">
                <div className="flex items-start gap-3 px-4 pb-3 pt-4">
                  <Avatar name={f.name} size="lg" tone="brand" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-heading group-hover:underline group-hover:decoration-border group-hover:underline-offset-4">{f.name}</p>
                    <p className="truncate text-small text-muted-foreground">{f.phone || f.email || 'Signs in with a username'}</p>
                  </div>
                  <StatusBadge status={f.status} />
                </div>
                <ul className="mx-4 space-y-2 rounded-md bg-muted/70 p-2.5">
                  {f.students.length === 0 && <li className="px-1 py-1 text-small text-subtle-foreground">Waiting for their invite code</li>}
                  {f.students.map((s) => (
                    <li key={s.id} className="flex items-center gap-2.5 rounded-md bg-card px-2 py-1.5">
                      <Avatar name={`${s.firstName} ${s.lastName}`} tone={s.avatarColor} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-medium">{s.firstName}</span>
                        <span className="block text-caption font-normal text-muted-foreground">{s.grade === 0 ? 'Kindergarten' : `Grade ${s.grade}`}</span>
                      </span>
                      {s.hasBook === false && <span className="inline-flex items-center gap-1 text-caption text-warning-soft-foreground"><BookX size={14} strokeWidth={1.75} aria-hidden />No book yet</span>}
                      <LevelBadge level={s.latestLevel} />
                    </li>
                  ))}
                </ul>
                <dl className="mt-auto grid grid-cols-2 gap-3 px-4 pb-1 pt-3 text-small">
                  <div>
                    <dt className="font-medium text-muted-foreground">Next session</dt>
                    <dd className="tabular truncate font-medium">{f.nextSession ? `${fmtRelativeDay(f.nextSession.startsAt)}, ${fmtTime(f.nextSession.startsAt)}` : <span className="font-normal text-subtle-foreground">None booked</span>}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-muted-foreground">Sessions so far</dt>
                    <dd className="tabular font-medium">{f.completedSessions}</dd>
                  </div>
                </dl>
                <div className="flex gap-2 px-4 pb-4 pt-3" onClick={(e) => e.stopPropagation()}>
                  {f.conversationId && <Button size="sm" icon={MessageSquare} className="flex-1" onClick={() => navigate(`/admin/messages/${f.conversationId}`)}>Message</Button>}
                  {f.students.length > 0 && <Button size="sm" icon={CalendarPlus} className="flex-1" onClick={() => navigate('/admin/schedule')}>Book</Button>}
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'invites' && <InviteList invites={invites} onInvite={() => setInviting(true)} />}

      <InviteDrawer open={inviting} onClose={() => setInviting(false)} />
      <AddFamilyDrawer open={adding} onClose={() => setAdding(false)} onOpenFamily={setOpenFamily} />
    </>
  );
}

/** "Mateo", "Mateo and Lucia", "Mateo, Lucia and Noah". */
const namesList = (names) => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** The text Email it (as a mailto) and Text it send. */
function inviteMessage({ name, children, link, expiresAt }) {
  const first = name.trim().split(/\s+/)[0] || name;
  const kids = namesList(children);
  return `Hi ${first}! Here’s your link to join Mentoring Minds${kids ? ` for ${kids}` : ''}: ${link}\n\nIt works once and expires ${fmtDate(expiresAt)}.\n\nMrs. Elliott`;
}

/**
 * An invite's link, shown once (only its hash is stored), with three ways to send it. Email it sends from the app
 * when Resend is set up (canEmail) and the invite has an email; otherwise it opens Vienne's mail app.
 */
function LinkReveal({ inviteId, link, name, email, phone, children, expiresAt, canEmail }) {
  const toast = useToast();
  const show = useResultToast();
  const [send, sending] = useAction(api.invites.emailInvite);
  const message = inviteMessage({ name, children, link, expiresAt });
  const first = name.split(' ')[0];
  return (
    <div className="rounded-lg border border-border bg-muted/50 p-5">
      <p className="text-small font-medium text-muted-foreground">Invite link for {name}</p>
      <p data-invite-link className="mt-2 select-all break-all rounded-md border border-border bg-card px-3 py-2.5 text-body text-foreground">{link}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          icon={Mail}
          disabled={sending}
          onClick={async () => {
            if (canEmail && email) {
              if (show(await send({ inviteId, link }))) toast({ title: `Email sent to ${email}` });
              return;
            }
            window.location.href = `mailto:${email ? encodeURIComponent(email).replace('%40', '@') : ''}?subject=${encodeURIComponent('Mrs. Elliott invited you to Mentoring Minds')}&body=${encodeURIComponent(message)}`;
          }}
        >
          Email it
        </Button>
        <Button
          size="sm"
          icon={Smartphone}
          onClick={() => {
            window.location.href = `sms:${(phone ?? '').replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(message)}`;
          }}
        >
          Text it
        </Button>
        <Button
          size="sm"
          icon={Copy}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              toast({ title: 'Link copied' });
            } catch {
              toast({ tone: 'error', title: 'Couldn’t copy. Select the link and copy it.' });
            }
          }}
        >
          Copy link
        </Button>
      </div>
      <p className="mt-4 text-small leading-relaxed text-muted-foreground">
        Send this to {first}. It works once and expires {fmtDate(expiresAt)}. You won’t be able to see it again, but you can always send a new one.
      </p>
    </div>
  );
}

function InviteList({ invites, onInvite }) {
  const show = useResultToast();
  const undoable = useUndoToast();
  const [revoke] = useAction(api.invites.revokeInvite);
  const [restore] = useAction(api.invites.restoreInvite);
  const [regen] = useAction(api.invites.regenerateInvite);
  const [fresh, setFresh] = useState(null);

  return (
    <>
      <Section title="Invites" description="Invite links work once and expire after 14 days. Only a scrambled copy of each link is stored.">
        {invites.length === 0 ? (
          <Empty icon={Ticket} title="No invites yet" action={<Button size="sm" onClick={onInvite}>Invite family</Button>} />
        ) : (
          invites.map((inv) => (
            <div key={inv.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 @3xl/page:px-5">
              <div className="min-w-0 flex-1">
                <p className="text-body font-medium">{inv.parentName}</p>
                <p className="text-small text-muted-foreground">
                  {inv.plannedStudents.map((s) => `${s.firstName} (${gradeShort(s.grade)})`).join(', ')}
                  {inv.status === 'USED' && `. Joined ${fmtDate(inv.usedAt)}`}
                  {inv.status === 'ACTIVE' && `. Expires ${fmtDate(inv.expiresAt)}`}
                  {inv.status === 'EXPIRED' && `. Expired ${fmtDate(inv.expiresAt)}`}
                </p>
              </div>
              <StatusBadge status={inv.status} />
              {['ACTIVE', 'EXPIRED', 'REVOKED'].includes(inv.status) && (
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={async () => {
                    const data = show(await regen({ inviteId: inv.id }));
                    if (data) setFresh({ inviteId: inv.id, link: data.link, canEmail: data.canEmail, expiresAt: data.expiresAt, name: inv.parentName, email: inv.parentEmail, phone: inv.parentPhone, children: inv.plannedStudents.map((p) => p.firstName) });
                  }}>Send a new link</Button>
                  {inv.status === 'ACTIVE' && <Button size="sm" variant="ghost" icon={Trash2} onClick={async () => undoable(await revoke({ inviteId: inv.id }), 'Invite cancelled', () => restore({ inviteId: inv.id }), 'Its link no longer works.')}>Cancel invite</Button>}
                </div>
              )}
            </div>
          ))
        )}
      </Section>
      <Drawer open={!!fresh} onClose={() => setFresh(null)} title="New invite link">
        {fresh && <LinkReveal {...fresh} />}
      </Drawer>
    </>
  );
}

const blankChild = () => ({ firstName: '', lastName: '', grade: 3, school: '', subjectIds: ['sub_math'] });

function InviteDrawer({ open, onClose }) {
  const show = useResultToast();
  const [form, setForm] = useState({ parentName: '', parentEmail: '', parentPhone: '', plannedStudents: [blankChild()] });
  const [result, setResult] = useState(null);
  const [create, saving] = useAction(api.invites.createInvite);

  const close = () => {
    onClose();
    setResult(null);
    setForm({ parentName: '', parentEmail: '', parentPhone: '', plannedStudents: [blankChild()] });
  };
  const setChild = (i, patch) => setForm((f) => ({ ...f, plannedStudents: f.plannedStudents.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));

  return (
    <Drawer
      open={open}
      onClose={close}
      title={result ? 'Invite ready' : 'Invite a family'}
      subtitle={result ? null : 'You’ll get a link to email or text the parent. They sign up from it and they’re in.'}
      footer={
        result ? (
          <Button variant="primary" onClick={close}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>Cancel</Button>
            <Button variant="primary" disabled={saving} onClick={async () => {
              const data = show(await create({ ...form, plannedStudents: form.plannedStudents.map((c) => ({ ...c, grade: Number(c.grade) })) }));
              if (data) setResult(data);
            }}>Create invite link</Button>
          </>
        )
      }
    >
      {result ? (
        <LinkReveal
          inviteId={result.invite.id}
          link={result.link}
          canEmail={result.canEmail}
          name={result.invite.parentName}
          email={result.invite.parentEmail}
          phone={result.invite.parentPhone}
          children={result.invite.plannedStudents.map((p) => p.firstName)}
          expiresAt={result.invite.expiresAt}
        />
      ) : (
        <div className="space-y-6">
          <div className="space-y-4">
            <Field label="Parent’s name">{(id) => <Input id={id} value={form.parentName} onChange={(e) => setForm({ ...form, parentName: e.target.value })} />}</Field>
            <Field label="Email (optional)" hint="Where Email it sends the link.">{(id) => <Input id={id} type="email" value={form.parentEmail} onChange={(e) => setForm({ ...form, parentEmail: e.target.value })} />}</Field>
            <Field label="Mobile (optional)" hint="Where Text it sends the link.">{(id) => <Input id={id} type="tel" autoComplete="off" value={form.parentPhone} onChange={(e) => setForm({ ...form, parentPhone: e.target.value })} />}</Field>
          </div>
          {form.plannedStudents.map((c, i) => (
            <fieldset key={i} className="space-y-4 rounded-lg border border-border p-4">
              <div className="flex items-center justify-between">
                <legend className="text-heading">Child {form.plannedStudents.length > 1 ? i + 1 : ''}</legend>
                {form.plannedStudents.length > 1 && (
                  <button type="button" className="text-small font-medium text-muted-foreground hover:text-critical" onClick={() => setForm((f) => ({ ...f, plannedStudents: f.plannedStudents.filter((_, j) => j !== i) }))}>Remove</button>
                )}
              </div>
              <div className="grid grid-cols-[1fr_1fr_5rem] gap-3">
                <Field label="First name">{(id) => <Input id={id} value={c.firstName} onChange={(e) => setChild(i, { firstName: e.target.value })} />}</Field>
                <Field label="Last name">{(id) => <Input id={id} value={c.lastName} onChange={(e) => setChild(i, { lastName: e.target.value })} />}</Field>
                <Field label="Grade">
                  {(id) => (
                    <Select id={id} value={c.grade} onChange={(e) => setChild(i, { grade: e.target.value })}>
                      {GRADE_OPTIONS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
                    </Select>
                  )}
                </Field>
              </div>
              <Field label="School (optional)" hint="A Miami-Dade school name, for your records.">{(id) => <Input id={id} value={c.school} onChange={(e) => setChild(i, { school: e.target.value })} placeholder="Palm Grove Elementary" />}</Field>
            </fieldset>
          ))}
          <Button size="sm" icon={Plus} onClick={() => setForm((f) => ({ ...f, plannedStudents: [...f.plannedStudents, blankChild()] }))}>Add another child</Button>
        </div>
      )}
    </Drawer>
  );
}
