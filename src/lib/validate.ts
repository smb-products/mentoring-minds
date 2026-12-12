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
 * Zoom's links (Javaris, 2026-12-12: "we only need the Zoom link"): any Zoom link she pastes is taken, and turned
 * into the link a family can open. Her Start link (/s/<id>?zak=…) carries her Zoom sign-in, and a child who opens it
 * lands on Zoom's sign-in page; the web client's /wc/<id>/join is the same meeting. Both become /j/<id>, keeping the
 * passcode (pwd) and dropping her sign-in (zak). Anything else, and every other service, is left as it is.
 */
export function zoomJoinLink(link: string): string {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return link;
  }
  const host = url.hostname.toLowerCase();
  if (!(host === 'zoom.us' || host.endsWith('.zoom.us') || host === 'zoom.com' || host.endsWith('.zoom.com'))) return link;
  const id = url.pathname.match(/^\/s\/(\d+)/)?.[1] ?? url.pathname.match(/^\/wc\/(?:join\/)?(\d+)(?:\/join)?\/?$/)?.[1];
  if (!id && !url.searchParams.has('zak')) return link;
  if (id) url.pathname = `/j/${id}`;
  if (id && host === 'app.zoom.us') url.hostname = 'zoom.us'; // the web client's host; join links live on zoom.us
  url.searchParams.delete('zak');
  return url.toString();
}

/**
 * A video call's link: https, the first link if she pasted Zoom's whole invitation (Copy Invitation gives a paragraph
 * with the link inside it), and a Zoom link saved as the one a family can open.
 */
export const meetingLink = z
  .string()
  .trim()
  .max(3000)
  .regex(/https:\/\/\S+/, 'The link should start with https://')
  .transform(toMeetingLink);

/** Optional: blank or null means none. The conversion runs after the union, so its plain message still shows. */
export const optMeetingLink = z
  .union([z.string().trim().max(3000).regex(/https:\/\/\S+/, 'The link should start with https://'), z.literal(''), z.null()])
  .transform((v) => (v ? toMeetingLink(v) : v));

function toMeetingLink(v: string) {
  return zoomJoinLink(v.match(/https:\/\/\S+/)![0]).slice(0, 500);
}

export const testKey = z.string().regex(/^(M[1-9]|T[1-9])$/, 'Choose a test');
export const mode = z.enum(['IN_PERSON', 'VIDEO'], 'Choose in person or video call');
