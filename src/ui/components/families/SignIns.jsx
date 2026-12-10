import { useState } from 'react';
import { KeyRound, LogIn, Pencil, UserPlus } from 'lucide-react';
import { api, useAction, useQuery } from '../../api';
import { Button } from '../ui/Button';
import { Avatar, Section } from '../ui/Display';
import { Field, Input } from '../ui/Form';
import { Drawer } from '../ui/Overlay';
import { useResultToast } from '../ui/Toast';
import { LoginCards } from './LoginCards';

/** A family's sign-ins on their page: each username, a new password, and opening their account. */
export function SignIns({ parentId }) {
  const show = useResultToast();
  const { data } = useQuery(() => api.accounts.listLogins({ parentId }), [parentId]);
  const [open] = useAction(api.accounts.openAccount);
  const [reset] = useAction(api.accounts.newPassword);
  const [add] = useAction(api.accounts.createStudentLogin);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState(null); // the sign-in to show once
  const [renaming, setRenaming] = useState(null);
  if (!data) return null;

  const once = (fn) => async () => {
    setBusy(true);
    const r = show(await fn());
    setBusy(false);
    return r;
  };
  const people = [
    { key: data.parent.id, userId: data.parent.id, name: data.parent.name, what: 'Parent', tone: 'brand', signsInWith: data.parent.username ?? data.parent.email, username: data.parent.username },
    ...data.students.map((s) => ({ key: s.id, studentId: s.id, userId: s.userId, name: [s.firstName, s.lastName].filter(Boolean).join(' '), what: 'Student', tone: s.avatarColor, signsInWith: s.username, username: s.username })),
  ];

  return (
    <Section title="Sign-ins" description="How each person gets in. Open an account to do anything they can." className="mb-5">
      {people.map((p) => (
        <div key={p.key} data-sign-in={p.what} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 @3xl/page:px-5">
          <Avatar name={p.name} tone={p.tone} size="md" />
          <div className="min-w-0 flex-1 basis-48">
            <p className="truncate text-body font-medium">{p.name} <span className="font-normal text-muted-foreground">{p.what}</span></p>
            <p className="truncate text-small text-muted-foreground">
              {p.userId ? <>Signs in as <span className="font-semibold text-foreground">{p.signsInWith}</span></> : 'No sign-in yet'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {p.userId ? (
              <>
                <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setRenaming(p)} aria-label={`Change ${p.name}’s username`}>Username</Button>
                <Button size="sm" icon={KeyRound} disabled={busy} aria-label={`New password for ${p.name}`} onClick={async () => { const r = await once(() => reset({ userId: p.userId }))(); if (r) setMade(r); }}>New password</Button>
                <Button size="sm" variant="primary" icon={LogIn} disabled={busy} aria-label={`Open ${p.name}’s account`} onClick={async () => { const r = await once(() => open({ userId: p.userId }))(); if (r) window.location.assign(r.home); }}>Open account</Button>
              </>
            ) : (
              <Button size="sm" variant="primary" icon={UserPlus} disabled={busy} aria-label={`Create a sign-in for ${p.name}`} onClick={async () => { const r = await once(() => add({ studentId: p.studentId }))(); if (r) setMade(r); }}>Create sign-in</Button>
            )}
          </div>
        </div>
      ))}
      <Drawer open={!!made} onClose={() => setMade(null)} title={made ? `${made.name}’s sign-in` : ''} footer={<Button variant="primary" onClick={() => setMade(null)}>Done</Button>}>
        {made && <LoginCards logins={[made]} />}
      </Drawer>
      {renaming && <RenameDrawer key={renaming.key} person={renaming} onClose={() => setRenaming(null)} />}
    </Section>
  );
}

function RenameDrawer({ person, onClose }) {
  const show = useResultToast();
  const [value, setValue] = useState(person.username ?? '');
  const [save, saving] = useAction(api.accounts.setUsername);
  return (
    <Drawer open onClose={onClose} title={`${person.name}’s username`}>
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (show(await save({ userId: person.userId, username: value }), 'Username saved')) onClose();
        }}
      >
        <Field label="Username" hint="3 to 30 letters, numbers, dots or dashes.">{(id) => <Input id={id} value={value} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setValue(e.target.value)} />}</Field>
        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={saving || !value.trim()}>Save</Button>
        </div>
      </form>
    </Drawer>
  );
}
