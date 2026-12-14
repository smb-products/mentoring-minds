import { useEffect, useState } from 'react';
import { BellOff, BellRing, CalendarCheck, CalendarClock, CalendarX, ClipboardCheck, FileBarChart, MessageSquare, RotateCcw, UserRoundCheck, Inbox, Video } from 'lucide-react';
import { useQuery } from '../../api';
import { cn } from '../../lib/cn';
import { fmtAgo } from '../../lib/format';
import { useRouter } from '../../lib/router';
import { useResultToast } from '../ui/Toast';
import { needsHomeScreen, pushOffer, turnOnPush } from '../messages/push';
import { unlessLocked, useShell } from './ShellContext';

const VAPID_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';
const HOME_SCREEN = 'On iPhone, alerts only work once the app is added to your Home Screen (Share, then Add to Home Screen) and opened from there.';

/** "Turn on notifications" for this device. Hidden when push can't work here or is already on; asks only after a tap. */
function PushOptIn() {
  const { source: api } = useShell();
  const show = useResultToast();
  const save = api.notifications.savePushSubscription; // the demo's mock has no push
  const [state, setState] = useState('hidden'); // hidden | offer | iphone | busy
  useEffect(() => {
    let live = true;
    if (!save || !VAPID_KEY) return;
    pushOffer({ key: VAPID_KEY }).then((offer) => live && setState(offer === 'offer' ? 'offer' : needsHomeScreen() ? 'iphone' : 'hidden'));
    return () => {
      live = false;
    };
  }, [save]);

  if (state === 'hidden') return null;
  return (
    <div className="border-t border-border px-4 py-3">
      {state !== 'iphone' && (
        <button
          type="button"
          disabled={state === 'busy'}
          onClick={async () => {
            setState('busy');
            const ok = show(await turnOnPush({ key: VAPID_KEY, save }), 'Notifications are on', 'This device will show new alerts.');
            setState(ok ? 'hidden' : 'offer');
          }}
          className="flex items-center gap-2 text-body hit-area font-medium text-brand hover:underline disabled:opacity-60"
        >
          <BellRing size={16} strokeWidth={1.75} aria-hidden /> Turn on notifications
        </button>
      )}
      <p className="mt-1 text-small text-muted-foreground">{HOME_SCREEN}</p>
    </div>
  );
}

const ICONS = {
  SESSION_REQUESTED: Inbox,
  SESSION_CONFIRMED: CalendarCheck,
  SESSION_DECLINED: CalendarX,
  SESSION_CHANGED: CalendarClock,
  SESSION_CANCELLED_BY_PARENT: CalendarX,
  SESSION_REMINDER: CalendarClock,
  SESSION_CALL_STARTED: Video,
  MESSAGE_RECEIVED: MessageSquare,
  SUBMISSION_RECEIVED: ClipboardCheck,
  INVITE_REDEEMED: UserRoundCheck,
  REPORT_PUBLISHED: FileBarChart,
  WORK_RETURNED: RotateCcw,
};

export function useUnreadNotifications() {
  const { source: api, role } = useShell();
  // Alerts go to the grown-ups: a child's sign-in has none.
  const { data } = useQuery(() => (role === 'student' ? [] : api.notifications.listForUser().catch(unlessLocked([]))), [api, role]);
  return (data ?? []).filter((n) => !n.readAt).length;
}

/** Notification list. Clicking an item marks it read and opens where it points. */
export function NotificationsPanel({ onDone }) {
  const { navigate } = useRouter();
  const { source: api } = useShell();
  const { data = [] } = useQuery(() => api.notifications.listForUser().catch(unlessLocked([])), [api]);
  const unread = data.filter((n) => !n.readAt).length;

  return (
    <div className="flex max-h-[min(34rem,80vh)] w-full flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h2 className="text-heading">Notifications</h2>
        {unread > 0 && (
          <button type="button" onClick={() => api.notifications.markAllRead()} className="text-small hit-area font-medium text-brand hover:underline">
            Mark all as read
          </button>
        )}
      </div>
      {data.length === 0 ? (
        <div className="flex items-center gap-3 px-4 py-6 text-body text-muted-foreground">
          <BellOff size={18} strokeWidth={1.75} aria-hidden /> Nothing new.
        </div>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto overscroll-contain">
          {data.map((n) => {
            const Icon = ICONS[n.type] ?? Inbox;
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => {
                    api.notifications.markRead({ notificationId: n.id });
                    if (n.href) navigate(n.href);
                    onDone?.();
                  }}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-muted/60"
                >
                  <span className={cn('mt-0.5 grid size-8 shrink-0 place-items-center rounded-md', n.readAt ? 'bg-muted text-muted-foreground' : 'bg-brand-soft text-brand-soft-foreground')}>
                    <Icon size={16} strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-body', n.readAt ? 'text-muted-foreground' : 'font-medium text-foreground')}>{n.title}</span>
                    {n.body && <span className="mt-0.5 block truncate text-small text-muted-foreground">{n.body}</span>}
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1.5 pt-0.5">
                    <span className="text-caption text-subtle-foreground">{fmtAgo(n.createdAt)}</span>
                    {!n.readAt && <span className="size-2 rounded-full bg-primary" aria-label="Unread" />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <PushOptIn />
    </div>
  );
}
