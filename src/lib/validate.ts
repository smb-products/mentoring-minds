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
 * Zoom's links (Javaris, 2026-12-12): a family needs the Join link. The Start link (/s/) is the host's own: it
 * carries her sign-in, and a child who opens it lands on Zoom's sign-in page. Other services pass as plain https.
 */
export function zoomLinkProblem(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null; // httpsUrl has already said what's wrong
  }
  const host = url.hostname.toLowerCase();
  if (!(host === 'zoom.us' || host.endsWith('.zoom.us') || host === 'zoom.com' || host.endsWith('.zoom.com'))) return null;
  if (/^\/s\//.test(url.pathname)) return 'That’s your Zoom Start link, which is only for you. In Zoom, go to Meetings → Personal Room → Copy Invitation, and paste the link with /j/ in it.';
  if (!/^\/(j|my|wc\/join)\//.test(url.pathname)) return 'That isn’t a Zoom meeting link. In Zoom, go to Meetings → Personal Room → Copy Invitation, and paste the link with /j/ in it.';
  return null;
}

/** A video call's link: https, and for Zoom the Join link, never the host's Start link. */
export const meetingLink = httpsUrl.superRefine((v, ctx) => {
  const problem = zoomLinkProblem(v);
  if (problem) ctx.addIssue({ code: 'custom', message: problem });
});
export const testKey = z.string().regex(/^(M[1-9]|T[1-9])$/, 'Choose a test');
export const mode = z.enum(['IN_PERSON', 'VIDEO'], 'Choose in person or video call');
