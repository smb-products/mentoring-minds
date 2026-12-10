import { ACT_AS } from '@/lib/act-as';

/**
 * One cookie names the account Mrs. Elliott has opened (src/lib/acting.ts), for every tab. So a tab showing one family's
 * account must not act once another tab has opened a different one, or gone back to hers, or the cookie has run out:
 * what she does would be saved as the wrong person. True when that has happened.
 */
export function accountChanged() {
  const shown = globalThis.document?.getElementById('mm-root')?.dataset.actingAs;
  return !!shown && !document.cookie.split('; ').includes(`${ACT_AS}=${shown}`);
}
