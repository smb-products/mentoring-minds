import { z } from 'zod';
import { ApiError } from './result';

/**
 * Input validation. Every server function is a public endpoint, so its input is
 * parsed before anything else. The first problem becomes the user-facing message.
 */
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input ?? {});
  if (!r.success) {
    const issue = r.error.issues[0];
    if (issue?.code === 'unrecognized_keys') throw new ApiError('INVALID', 'You can’t change that');
    const custom = issue && issue.code === 'custom' ? issue.message : undefined;
    throw new ApiError('INVALID', custom ?? (issue?.message && !issue.message.startsWith('Invalid') ? issue.message : 'Check the details and try again.'));
  }
  return r.data;
}

export const id = z.string().trim().min(1, 'Something’s missing').max(64);
export const ids = z.array(id).max(500);
export const text = (max = 2000) => z.string().trim().max(max, `Keep it under ${max} characters`);
export const optText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .nullish()
    .transform((v) => (v ? v : null));
export const int = z.number().int();
export const grade = z.number().int().min(0, 'Grade must be K–7').max(7, 'Grade must be K–7');

/** An instant: ISO string (or Date) → Date. */
export const instant = z
  .union([z.string().min(1), z.date()])
  .transform((v) => new Date(v))
  .refine((d) => !Number.isNaN(d.getTime()), 'Choose a valid date and time');

export const httpsUrl = z.string().trim().regex(/^https:\/\/\S+$/, 'The link should start with https://').max(500);

/**
 * A Zoom link that opens no meeting (Javaris, 2026-12-12): Team Chat's contact invite (/chat/invite/…), her profile, the
 * sign-in page. A family who taps one is asked to add her as a contact and lands in chat. Every other link is hers to
 * pick, saved as she pastes it.
 */
const isZoom = (url: URL) => {
  const host = url.hostname.toLowerCase();
  return host === 'zoom.us' || host.endsWith('.zoom.us') || host === 'zoom.com' || host.endsWith('.zoom.com');
};

export function notAMeeting(link: string | null | undefined) {
  if (!link) return false;
  try {
    const url = new URL(link);
    if (!isZoom(url)) return false;
    return /^\/(chat|launch\/chat|profile|signin|signup|account)(\/|$)/i.test(url.pathname);
  } catch {
    return false;
  }
}

export const NOT_A_MEETING = 'That’s a Zoom chat or account link, not a meeting. In Zoom: Meetings → Personal Room → Copy Invitation, and paste the link from it.';

/**
 * Her Zoom Start link as the Join link families get (Javaris, 2026-12-13). A Start link (/s/<id>, or the web client's
 * /wc/<id>/start) carries zak, her own Zoom sign-in: anyone who opens it starts the meeting as her. It becomes
 * /j/<id>, and zak is dropped from any Zoom link. The passcode (pwd) stays. Every other link comes back as it is.
 */
export function joinLink(link: string): string {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return link;
  }
  if (!isZoom(url)) return link;
  const start = /^\/(?:s\/(\d+)|wc\/(\d+)\/start)\/?$/i.exec(url.pathname);
  const zak = [...url.searchParams.keys()].filter((k) => k.toLowerCase() === 'zak');
  if (!start && !zak.length) return link;
  if (start) url.pathname = `/j/${start[1] ?? start[2]}`;
  for (const k of zak) url.searchParams.delete(k);
  return url.toString();
}

/**
 * A video link she saves: https, and a meeting (not a Zoom chat or account page). The caller saves joinLink() of it.
 * (No .transform here: inside a z.union, zod would hide this message behind its generic union error.)
 */
export const meetingUrl = httpsUrl.refine((v) => !notAMeeting(v), NOT_A_MEETING);

/**
 * The link a call opens: the session's own, or her Settings link when the session's opens no meeting (a Zoom chat link
 * saved before the check above). A session with no link stays without one (W6: no link a session doesn't carry).
 * Always the Join form (joinLink), so a Start link saved before 2026-12-13 never reaches a family or their email.
 */
export function meetingFor(link: string | null | undefined, settings: { defaultMeetingUrl: string | null }) {
  if (!link) return null;
  if (!notAMeeting(link)) return joinLink(link);
  return settings.defaultMeetingUrl && !notAMeeting(settings.defaultMeetingUrl) ? joinLink(settings.defaultMeetingUrl) : null;
}
export const testKey = z.string().regex(/^(M[1-9]|T[1-9])$/, 'Choose a test');
export const mode = z.enum(['IN_PERSON', 'VIDEO'], 'Choose in person or video call');
