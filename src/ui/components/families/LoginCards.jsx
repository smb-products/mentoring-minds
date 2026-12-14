import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Printer } from 'lucide-react';
import { Button } from '../ui/Button';
import { Avatar } from '../ui/Display';
import { useToast } from '../ui/Toast';

const site = () => window.location.host;
const asText = (l) => `${l.name} (${l.kind === 'PARENT' ? 'parent' : 'student'})\nSign in at ${site()}/sign-in\nUsername: ${l.username}\nPassword: ${l.password}`;

/**
 * New sign-ins, shown once: only a scrambled copy of each password is kept.
 * logins: [{ kind: 'PARENT' | 'STUDENT', name, username, password }]
 */
export function LoginCards({ logins }) {
  const toast = useToast();
  const [printing, setPrinting] = useState(false);
  const copy = async (text, title) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title });
    } catch {
      toast({ tone: 'error', title: 'Couldn’t copy. Select it and copy it.' });
    }
  };
  const print = () => {
    setPrinting(true);
    // Once the cards are on the page.
    setTimeout(() => {
      window.print();
      setPrinting(false);
    }, 100);
  };

  return (
    <div className="space-y-4">
      <p className="rounded-md bg-warning-soft px-4 py-3 text-body text-warning-soft-foreground">
        <span className="font-semibold">Copy or print {logins.length === 1 ? 'this' : 'these'} now.</span> You won’t see {logins.length === 1 ? 'this password' : 'these passwords'} again, but you can always make a new one.
      </p>
      {logins.map((l) => (
        <section key={l.username} data-login-card className="rounded-lg border border-border bg-card p-4 shadow-card">
          <div className="flex items-center gap-3">
            <Avatar name={l.name} tone="brand" size="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-heading">{l.name}</p>
              <p className="text-small text-muted-foreground">{l.kind === 'PARENT' ? 'Parent' : 'Student'}</p>
            </div>
            <Button size="sm" icon={Copy} onClick={() => copy(asText(l), `${l.name}’s sign-in copied`)}>Copy</Button>
          </div>
          <dl className="mt-3 grid grid-cols-[5.5rem_1fr] gap-x-3 gap-y-2 rounded-md bg-muted/70 p-3 text-body">
            <dt className="text-muted-foreground">Username</dt>
            <dd className="select-all break-all font-semibold">{l.username}</dd>
            <dt className="text-muted-foreground">Password</dt>
            <dd className="select-all break-all font-semibold">{l.password}</dd>
          </dl>
          {l.kind === 'PARENT' && <p className="mt-2 text-small text-muted-foreground">They pick their own password the first time they sign in.</p>}
        </section>
      ))}
      <div className="flex flex-wrap gap-2">
        {logins.length > 1 && <Button size="sm" icon={Copy} onClick={() => copy(logins.map(asText).join('\n\n'), 'All sign-ins copied')}>Copy all</Button>}
        <Button size="sm" icon={Printer} onClick={print}>Print</Button>
      </div>
      {printing &&
        createPortal(
          <div className="print-cards">
            {logins.map((l) => (
              <div key={l.username} className="print-card">
                <img src="/logo-480.png" alt="" width="72" height="72" />
                <div>
                  <p className="print-name">{l.name}</p>
                  <p>Sign in at <b>{site()}/sign-in</b></p>
                  <p>Username: <b>{l.username}</b></p>
                  <p>Password: <b>{l.password}</b></p>
                </div>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
