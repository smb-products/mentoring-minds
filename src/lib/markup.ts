import { z } from 'zod';

/**
 * Vienne's marks on a handed-in page (S53): vectors in page coordinates, saved apart from the child's
 * photo or file (PhotoMarkup), so they scale to any screen and she can change them later.
 *
 * x and y run 0–1 from the page's top-left corner; a stroke's width is a share of the page's width.
 *
 * Nothing here reads the database (lib/dto.ts loads the rows), so the screens can import the limits.
 */

/** Points across one page's strokes. */
export const MARKUP_MAX_POINTS = 10000;
/** Strokes, text boxes and stamps on one page, together. */
export const MARKUP_MAX_ITEMS = 500;
/** Characters in one text box. */
export const MARKUP_MAX_TEXT = 300;
/** The highest page of a PDF she can mark. A photo has one page. */
export const MARKUP_MAX_PAGES = 50;
/** Pen and text: red, blue, black. Highlighter: yellow. */
export const MARKUP_COLORS = ['red', 'blue', 'black', 'yellow'] as const;

export const TOO_MANY_MARKS = 'That page has too many marks to save. Undo some and try again.';
const PAGE = `You can mark pages 1 to ${MARKUP_MAX_PAGES}`;

const at = z.number().min(0).max(1);
const color = z.enum(MARKUP_COLORS);
const stroke = z.object({
  tool: z.enum(['pen', 'highlighter']),
  color,
  width: z.number().positive().max(1),
  points: z.array(z.tuple([at, at, at])).min(1).max(MARKUP_MAX_POINTS, TOO_MANY_MARKS), // [x, y, pressure]
});
const textBox = z.object({ x: at, y: at, text: z.string().min(1).max(MARKUP_MAX_TEXT, TOO_MANY_MARKS), color });
const stamp = z.object({ x: at, y: at, kind: z.enum(['check', 'x', 'star', 'great']) });

/** How many marks are on the page; 0 means there's nothing to keep. */
export const markCount = (m: { strokes: unknown[]; texts: unknown[]; stamps: unknown[] }) => m.strokes.length + m.texts.length + m.stamps.length;

/** Strict, so a misspelled list is refused instead of reading as "no marks", which clears the page. */
export const marksSchema = z
  .strictObject({
    strokes: z.array(stroke).max(MARKUP_MAX_ITEMS, TOO_MANY_MARKS).default([]),
    texts: z.array(textBox).max(MARKUP_MAX_ITEMS, TOO_MANY_MARKS).default([]),
    stamps: z.array(stamp).max(MARKUP_MAX_ITEMS, TOO_MANY_MARKS).default([]),
  })
  .refine((m) => markCount(m) <= MARKUP_MAX_ITEMS && m.strokes.reduce((n, s) => n + s.points.length, 0) <= MARKUP_MAX_POINTS, TOO_MANY_MARKS);

export type Marks = z.output<typeof marksSchema>;

export const markupPage = z.number().int(PAGE).min(1, PAGE).max(MARKUP_MAX_PAGES, PAGE);
