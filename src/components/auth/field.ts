/**
 * The auth and family field recipe (R6, P-ui P5): the sign-in style screens' fields (join, add children, invite
 * code, change password) share Form.jsx's look: 10px corners, the light placeholder, a 3:1 border at rest that
 * darkens on hover, one focus ring (border plus a soft 3px ring, no outline) and a disabled look (D1–D4).
 * Autofill keeps the card fill through globals.css (D5).
 */
export const fieldBox =
  'w-full min-w-0 rounded-md border border-input/80 bg-card px-3.5 text-field text-foreground placeholder:text-placeholder transition-[color,background-color,border-color,box-shadow] hover:border-input focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:border-input/40 disabled:bg-muted disabled:text-muted-foreground';

/** An auth screen's text field: 48px tall. */
export const authField = `h-12 ${fieldBox}`;

/**
 * A select in the same style: no browser arrow, and room on the right for the app's ChevronDown. Wrap it in a
 * `relative` box with `selectChevron` on the icon, as Form.jsx's Select does.
 */
export const authSelect = `${authField} peer appearance-none pr-9`;

/** The ChevronDown over a select (pointer-events-none, so a click reaches the select). Dims with a disabled select. */
export const selectChevron = 'pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground peer-disabled:opacity-50';
