import { useState } from 'react';
import { Plus } from 'lucide-react';
import { api, useAction } from '../../api';
import { Button } from '../ui/Button';
import { Field, GRADE_OPTIONS, Input, Select, Switch } from '../ui/Form';
import { Drawer } from '../ui/Overlay';
import { useResultToast } from '../ui/Toast';
import { LoginCards } from './LoginCards';

const blankChild = () => ({ firstName: '', lastName: '', grade: 3, school: '', username: '', signIn: true });
const blank = () => ({ name: '', username: '', email: '', phone: '', children: [blankChild()] });

/** What the server will pick when the box is left empty (src/lib/logins.ts), if nobody has it yet. */
function suggested(name) {
  const p = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().split(/[\s-]+/).filter(Boolean);
  return (p.length > 1 ? `${p[0]}.${p[p.length - 1]}` : (p[0] ?? '')).slice(0, 26);
}

/** Mrs. Elliott makes a family's sign-ins (accounts.createFamily), then sees each username and password once. */
export function AddFamilyDrawer({ open, onClose, onOpenFamily }) {
  const show = useResultToast();
  const [form, setForm] = useState(blank);
  const [result, setResult] = useState(null);
  const [create, saving] = useAction(api.accounts.createFamily);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setChild = (i, patch) => setForm((f) => ({ ...f, children: f.children.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));
  const close = () => {
    onClose();
    setResult(null);
    setForm(blank());
  };

  return (
    <Drawer
      open={open}
      onClose={close}
      width="w-[540px]"
      title={result ? 'The family is ready' : 'Add a family'}
      subtitle={result ? 'Give each person their username and password.' : 'You make the sign-ins. The parent doesn’t sign up.'}
      footer={
        result ? (
          <>
            <Button variant="ghost" onClick={() => onOpenFamily(result.parentId)}>Open family page</Button>
            <Button variant="primary" onClick={close}>Done</Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>Cancel</Button>
            <Button
              variant="primary"
              disabled={saving}
              onClick={async () => {
                const r = show(await create({ ...form, children: form.children.map((c) => ({ ...c, grade: Number(c.grade) })) }));
                if (r) setResult(r);
              }}
            >
              Create sign-ins
            </Button>
          </>
        )
      }
    >
      {result ? (
        <LoginCards logins={result.logins} />
      ) : (
        <div className="space-y-6">
          <div className="space-y-4">
            <Field label="Parent’s name">{(id) => <Input id={id} value={form.name} autoComplete="off" onChange={(e) => set({ name: e.target.value })} />}</Field>
            <Field label="Parent’s username" hint="Leave it empty and we’ll choose one.">
              {(id) => <Input id={id} value={form.username} placeholder={suggested(form.name)} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => set({ username: e.target.value })} />}
            </Field>
            <div className="grid gap-4 @xl/app:grid-cols-2">
              <Field label="Email (optional)">{(id) => <Input id={id} type="email" autoComplete="off" value={form.email} onChange={(e) => set({ email: e.target.value })} />}</Field>
              <Field label="Mobile (optional)">{(id) => <Input id={id} type="tel" autoComplete="off" value={form.phone} onChange={(e) => set({ phone: e.target.value })} />}</Field>
            </div>
          </div>
          {form.children.map((c, i) => (
            <fieldset key={i} className="space-y-4 rounded-lg border border-border p-4">
              <div className="flex items-center justify-between">
                <legend className="text-heading">Child {form.children.length > 1 ? i + 1 : ''}</legend>
                {form.children.length > 1 && (
                  <button type="button" className="text-small font-medium text-muted-foreground hover:text-critical" onClick={() => set({ children: form.children.filter((_, j) => j !== i) })}>Remove</button>
                )}
              </div>
              <div className="grid grid-cols-[1fr_1fr_5rem] gap-3">
                <Field label="First name">{(id) => <Input id={id} value={c.firstName} autoComplete="off" onChange={(e) => setChild(i, { firstName: e.target.value })} />}</Field>
                <Field label="Last name">{(id) => <Input id={id} value={c.lastName} autoComplete="off" onChange={(e) => setChild(i, { lastName: e.target.value })} />}</Field>
                <Field label="Grade">
                  {(id) => (
                    <Select id={id} value={c.grade} onChange={(e) => setChild(i, { grade: e.target.value })}>
                      {GRADE_OPTIONS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
                    </Select>
                  )}
                </Field>
              </div>
              <Field label="School (optional)">{(id) => <Input id={id} value={c.school} autoComplete="off" onChange={(e) => setChild(i, { school: e.target.value })} placeholder="Palm Grove Elementary" />}</Field>
              <Switch checked={c.signIn} onChange={(signIn) => setChild(i, { signIn })} label="Their own sign-in" description="For homework, their book and their stars." />
              {c.signIn && (
                <Field label="Student’s username" hint="Leave it empty and we’ll choose one.">
                  {(id) => <Input id={id} value={c.username} placeholder={suggested(`${c.firstName} ${c.lastName}`)} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setChild(i, { username: e.target.value })} />}
                </Field>
              )}
            </fieldset>
          ))}
          <Button size="sm" icon={Plus} onClick={() => setForm((f) => ({ ...f, children: [...f.children, blankChild()] }))}>Add another child</Button>
        </div>
      )}
    </Drawer>
  );
}
