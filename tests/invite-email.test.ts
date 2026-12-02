import { describe, expect, it } from 'vitest';
import { inviteEmail } from '@/lib/email';

const link = 'https://mentoringmindsacademy.org/join/abc_DEF-123';
const make = (over: Partial<Parameters<typeof inviteEmail>[0]> = {}) =>
  inviteEmail({ parentName: 'Imani Okafor', children: ['Zuri', 'Kofi'], link, expiresAt: '2026-12-15T17:00:00Z', ...over });

describe('the invite email (polish, 2026-12-01)', () => {
  it('has a clear subject and its own preview line, hidden in the body', () => {
    const m = make();
    expect(m.subject).toBe('Mrs. Elliott invited you to Mentoring Minds');
    expect(m.html).toMatch(/display:none[^>]*>Your private link for Zuri and Kofi\. It works once, until December 15\./);
  });

  it('is branded: the logo from the link’s own site, one button, the footer', () => {
    const m = make();
    expect(m.html).toContain('src="https://mentoringmindsacademy.org/logo-192.png"');
    expect(m.html).toContain('>Create your account</a>');
    expect(m.html).toContain('Mentoring Minds Academy');
    expect(m.html).toContain('Questions? Just reply to this email.');
    // A preview deploy's email points at the preview, logo included.
    expect(make({ link: 'https://preview.example.com/join/x' }).html).toContain('src="https://preview.example.com/logo-192.png"');
  });

  it('spells the link out in both versions and says when it expires', () => {
    const m = make();
    expect(m.text).toMatch(/^Hi Imani,/);
    expect(m.text).toContain(link);
    expect(m.text).toContain('expires on December 15');
    expect(m.html.split(link).length - 1).toBe(3); // the button, the copy-me link's href and its text
  });

  it('escapes names, and reads well with no children', () => {
    const m = make({ parentName: '<b>Eve</b>', children: [] });
    expect(m.html).not.toContain('<b>Eve</b>');
    expect(m.html).toContain('&lt;b&gt;Eve&lt;/b&gt;');
    expect(m.text).toContain('join Mentoring Minds. You’ll see sessions, homework and progress');
    expect(m.html).toContain('>Your private link. It works once, until December 15.');
  });
});
