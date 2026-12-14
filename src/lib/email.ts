import 'server-only';

/**
 * Optional email through Resend (docs/DEPLOY.md → 3b). Off unless RESEND_API_KEY and EMAIL_FROM are both set;
 * then Families → Email it sends the invite from the app, and session news is emailed (sessionEmail). Without it,
 * Email it opens Mrs. Elliott's own mail app, and session news is in the app only.
 * A plain fetch, no SDK. Replies go to EMAIL_REPLY_TO (her inbox) when it's set.
 */
export const emailEnabled = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

export type Email = { to: string; subject: string; text: string; html: string };

/** Sends one email. Throws when Resend refuses it or can't be reached; the caller says so in plain words. */
export async function sendEmail({ to, subject, text, html }: Email): Promise<void> {
  if (!emailEnabled()) throw new Error('Email is not set up');
  const replyTo = process.env.EMAIL_REPLY_TO?.trim();
  const post = () =>
    fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text, html, ...(replyTo && { reply_to: replyTo }) }),
    });
  let res = await post();
  // Resend takes a few a second: a morning of reminders waits its turn.
  for (let i = 1; res.status === 429 && i <= 4; i += 1) {
    await new Promise((r) => setTimeout(r, i * 1000));
    res = await post();
  }
  if (!res.ok) {
    // Resend's error names the problem (a bad key, an unverified domain); never the key itself.
    const detail = await res.text().catch(() => '');
    throw new Error(`Resend refused the email (${res.status}): ${detail.slice(0, 300)}`);
  }
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** "Mateo", "Mateo and Lucia", "Mateo, Lucia and Noah". */
export const namesList = (names: string[]) => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** The brand colors and fonts for email (docs/DESIGN.md tokens, as hex: mail apps don't read CSS variables). */
const C = { page: '#f7f9fc', card: '#ffffff', border: '#e5e7ed', ink: '#111826', body: '#39404e', muted: '#6c7380', brand: '#1f5eff', brandEdge: '#143a9c', brandSoft: '#eef3ff' };
const FONT = 'Arial,Helvetica,sans-serif';

/**
 * The frame every email shares: a hidden preview line (the grey text an inbox shows under the subject), the logo,
 * a white card with the message, and a short footer. Tables and inline styles, so Outlook and Gmail show it as drawn.
 * `origin` is the site the email links to, so the logo comes from the same place.
 */
export function emailLayout({ origin, preview, body }: { origin: string; preview: string; body: string }) {
  const site = origin.replace(/^https?:\/\//, '');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>Mentoring Minds</title></head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escapeHtml(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page}"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td align="center" style="padding:0 0 20px"><a href="${escapeHtml(origin)}" style="text-decoration:none"><img src="${escapeHtml(origin)}/logo-192.png" width="72" height="72" alt="Mentoring Minds" style="display:block;border:0;width:72px;height:72px"></a></td></tr>
<tr><td style="background:${C.card};border:1px solid ${C.border};border-radius:16px;padding:32px 28px;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.body}">
${body}
</td></tr>
<tr><td align="center" style="padding:24px 12px 0;font-family:${FONT};font-size:13px;line-height:1.6;color:${C.muted}">
<strong style="color:${C.body}">Mentoring Minds Academy</strong><br>Math tutoring for grades K–7, in person and online<br>
<a href="${escapeHtml(origin)}" style="color:${C.muted};text-decoration:underline">${escapeHtml(site)}</a> · Questions? Just reply to this email.
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

/** A button that works in every mail app (Outlook included): a table cell with the color, the link inside. */
const button = (href: string, label: string) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0"><tr>
<td align="center" bgcolor="${C.brand}" style="border-radius:10px;border-bottom:3px solid ${C.brandEdge}">
<a href="${escapeHtml(href)}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:bold;line-height:1.2;color:#ffffff;text-decoration:none;border-radius:10px">${escapeHtml(label)}</a>
</td></tr></table>`;

/** The invite email: a branded HTML version and a plain-text one, with the link spelled out so it can be copied. */
export function inviteEmail({ parentName, children, link, expiresAt, timeZone = 'America/New_York' }: { parentName: string; children: string[]; link: string; expiresAt: Date | string; timeZone?: string }) {
  const first = parentName.trim().split(/\s+/)[0] || parentName;
  const kids = namesList(children);
  const until = new Date(expiresAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone });
  const subject = 'Mrs. Elliott invited you to Mentoring Minds';
  const preview = `Your private link${kids ? ` for ${kids}` : ''}. It works once, until ${until}.`;
  const what = kids ? 'You’ll see their sessions, homework and progress in one place.' : 'You’ll see sessions, homework and progress in one place.';
  const lines = [
    `Hi ${first},`,
    '',
    `Mrs. Elliott invited you to join Mentoring Minds${kids ? ` for ${kids}` : ''}. ${what} Create your account with your private link:`,
    '',
    link,
    '',
    `This link is just for you. It works once and expires on ${until}.`,
    '',
    'See you soon,',
    'Mrs. Elliott',
    '',
    '--',
    'Mentoring Minds Academy · Math tutoring for grades K–7',
    'Questions? Just reply to this email.',
  ];
  const origin = new URL(link).origin;
  const body = `<p style="margin:0 0 8px;font-size:22px;line-height:1.3;font-weight:bold;color:${C.ink}">You’re invited, ${escapeHtml(first)}</p>
<p style="margin:0">Mrs. Elliott invited you to join Mentoring Minds${kids ? ` for ${escapeHtml(kids)}` : ''}. ${escapeHtml(what)} It takes about a minute to set up.</p>
${button(link, 'Create your account')}
<p style="margin:0 0 24px;padding:12px 16px;background:${C.brandSoft};border-radius:10px;font-size:14px;color:${C.body}">This link is just for you. It works once and expires on <strong>${escapeHtml(until)}</strong>.</p>
<p style="margin:0">See you soon,<br><strong style="color:${C.ink}">Mrs. Elliott</strong></p>
<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid ${C.border};font-size:13px;line-height:1.5;color:${C.muted}">Button not working? Copy this link into your browser:<br><a href="${escapeHtml(link)}" style="color:${C.brand};word-break:break-all">${escapeHtml(link)}</a></p>`;
  return { subject, text: lines.join('\n'), html: emailLayout({ origin, preview, body }) };
}

export type SessionNews = { startsAt: Date; durationMin: number; mode: string; location: { name: string; kind: string } | null; address: string | null; student: { firstName: string }; meetingUrl?: string | null };

/**
 * Session news (booked, confirmed, moved, cancelled, a reminder, a new request): what happened, when, where and for whom.
 * A home visit never says the address. `note` is what the other person wrote (a reason).
 */
export function sessionEmail({ title, session: s, note, link, timeZone, join = false }: { title: string; session: SessionNews; note?: string | null; link: string; timeZone: string; join?: boolean }) {
  // A video call's invite (Javaris, 2026-12-12): the button is the meeting link itself, so a child taps it and is in
  // Zoom; the app's /call link is underneath. Without a link yet, the button is the app's.
  const zoom = join && s.meetingUrl ? s.meetingUrl : null;
  const action = zoom ? (/zoom\.(us|com)/i.test(zoom) ? 'Join on Zoom' : 'Join the video call') : join ? 'Join the video call' : 'See it in the app';
  const target = zoom ?? link;
  const subject = title.replace(/\s+/g, ' ').trim();
  const when = `${s.startsAt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone })} at ${s.startsAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone })}`;
  const where = s.mode === 'VIDEO' ? 'Video call' : s.location?.kind === 'HOME' ? 'At home' : (s.location?.name ?? s.address ?? 'In person');
  const rows = [['Student', s.student.firstName], ['When', when], ['How long', `${s.durationMin} minutes`], ['Where', where], ...(note ? [['Note', note]] : [])];
  const text = [`${subject}`, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', `${action}: ${target}`, ...(zoom ? [`Or open it in the app: ${link}`] : []), '', '--', 'Mentoring Minds Academy', 'Questions? Just reply to this email.'].join('\n');
  const body = `<p style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:bold;color:${C.ink}">${escapeHtml(subject)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows
    .map(([k, v]) => `<tr><td valign="top" style="padding:8px 16px 8px 0;width:84px;font-family:${FONT};font-size:14px;color:${C.muted}">${k}</td><td valign="top" style="padding:8px 0;font-family:${FONT};font-size:16px;font-weight:bold;color:${C.ink}">${escapeHtml(v)}</td></tr>`)
    .join('')}</table>
${button(target, action)}${zoom ? `<p style="margin:12px 0 0;font-family:${FONT};font-size:14px;color:${C.muted}">Or copy this link: <a href="${escapeHtml(zoom)}" style="color:${C.muted};word-break:break-all">${escapeHtml(zoom)}</a><br>Or <a href="${escapeHtml(link)}" style="color:${C.muted}">open it in the app</a>.</p>` : ''}`;
  return { subject, text, html: emailLayout({ origin: new URL(link).origin, preview: `${when}. ${where}.`, body }) };
}
