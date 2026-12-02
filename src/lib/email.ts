import 'server-only';

/**
 * Optional email through Resend (docs/DEPLOY.md → 3b). Off unless RESEND_API_KEY and EMAIL_FROM are both set;
 * then Families → Email it sends the invite from the app. Without it, Email it opens Mrs. Elliott's own mail app.
 * A plain fetch, no SDK. Replies go to EMAIL_REPLY_TO (her inbox) when it's set.
 */
export const emailEnabled = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

export type Email = { to: string; subject: string; text: string; html: string };

/** Sends one email. Throws when Resend refuses it or can't be reached; the caller says so in plain words. */
export async function sendEmail({ to, subject, text, html }: Email): Promise<void> {
  if (!emailEnabled()) throw new Error('Email is not set up');
  const replyTo = process.env.EMAIL_REPLY_TO?.trim();
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text, html, ...(replyTo && { reply_to: replyTo }) }),
  });
  if (!res.ok) {
    // Resend's error names the problem (a bad key, an unverified domain); never the key itself.
    const detail = await res.text().catch(() => '');
    throw new Error(`Resend refused the email (${res.status}): ${detail.slice(0, 300)}`);
  }
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** "Mateo", "Mateo and Lucia", "Mateo, Lucia and Noah". */
export const namesList = (names: string[]) => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** The invite email: plain text and simple HTML, with the link spelled out so it can be copied. */
export function inviteEmail({ parentName, children, link, expiresAt, timeZone = 'America/New_York' }: { parentName: string; children: string[]; link: string; expiresAt: Date | string; timeZone?: string }) {
  const first = parentName.trim().split(/\s+/)[0] || parentName;
  const kids = namesList(children);
  const until = new Date(expiresAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone });
  const subject = 'Your invitation to Mentoring Minds';
  const lines = [
    `Hi ${first},`,
    '',
    `Here’s your link to join Mentoring Minds${kids ? ` for ${kids}` : ''}. Open it, create your account, and you’re in:`,
    '',
    link,
    '',
    `The link works once and expires on ${until}.`,
    '',
    'Mrs. Elliott',
  ];
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#101828">
<p>Hi ${escapeHtml(first)},</p>
<p>Here’s your link to join Mentoring Minds${kids ? ` for ${escapeHtml(kids)}` : ''}. Open it, create your account, and you’re in:</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#1F5EFF;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">Join Mentoring Minds</a></p>
<p style="word-break:break-all">${escapeHtml(link)}</p>
<p>The link works once and expires on ${escapeHtml(until)}.</p>
<p>Mrs. Elliott</p>
</div>`;
  return { subject, text: lines.join('\n'), html };
}
