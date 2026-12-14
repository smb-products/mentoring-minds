/**
 * Runs before the first paint (an inline script in the root layout), so the page never flashes before the opening.
 * It decides whether the opening plays: 'full' the first time on this device, 'short' once in each new visit, and
 * not at all for people who ask for less motion, or on pages outside the app's front doors.
 * globals: <html data-opening> covers the page (kids.css) until Opening.tsx takes over; the cover also lifts by itself.
 */
export const OPENING_SEEN = 'mm.opening';

export const OPENING_SCRIPT = `try{var p=location.pathname,d=document.documentElement;if((p==='/'||p==='/sign-in'||/^\\/(admin|parent|student)(\\/|$)/.test(p))&&!location.hash&&!matchMedia('(prefers-reduced-motion:reduce)').matches&&!sessionStorage.getItem('${OPENING_SEEN}')){d.dataset.opening=localStorage.getItem('${OPENING_SEEN}')?'short':'full';sessionStorage.setItem('${OPENING_SEEN}','1');localStorage.setItem('${OPENING_SEEN}','1')}}catch(e){}`;
