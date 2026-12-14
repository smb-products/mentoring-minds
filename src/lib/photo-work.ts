import 'server-only';
import type { Prisma } from '@prisma/client';
import { db } from './db';
import { fileDTO } from './dto';

/**
 * Homework from a photo (S45). Vienne photographs the pages (a PHOTO assignment), or gives a
 * library worksheet that needs a hand-in (PRACTICE with needsHandIn); the child works on paper
 * and the family hands in photos or a file of the finished pages, which she checks.
 *
 * Constants live here, not in src/server: a 'use server' file may export only async functions.
 */

/** Pages Vienne can photograph into one assignment. */
export const MAX_ASSIGNMENT_PAGES = 10;
/** Photos or files a family hands in at once. */
export const MAX_HANDIN_PHOTOS = 10;
/** The most points Vienne can give a hand-in out of. */
export const MAX_PHOTO_SCORE = 100;

/** What a photographed page can be. */
export const PAGE_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp'];
/** What a hand-in can be: photos, or a file of the finished pages. */
export const HANDIN_TYPES: readonly string[] = [...PAGE_TYPES, 'application/pdf'];

export type Page = { fileId: string };

/** The family hands this one in with photos (a PHOTO assignment, or a worksheet that needs a hand-in). */
export const handedInWithPhotos = (a: { kind: string; needsHandIn: boolean }) => a.kind === 'PHOTO' || (a.kind === 'PRACTICE' && a.needsHandIn);

export const pagesOf = (a: { pages: Prisma.JsonValue }) => (Array.isArray(a.pages) ? (a.pages as Page[]) : []);

/** Loads the file rows for these assignments' pages in one query. */
export async function pageFiles(assignments: { pages: Prisma.JsonValue }[]) {
  const wanted = [...new Set(assignments.flatMap((a) => pagesOf(a).map((p) => p.fileId)))];
  if (!wanted.length) return new Map<string, Prisma.FileAssetGetPayload<object>>();
  const rows = await db.fileAsset.findMany({ where: { id: { in: wanted } } });
  return new Map(rows.map((f) => [f.id, f]));
}

/** An assignment's pages as file DTOs, in page order: never the storage key or the uploader. */
export function pagesDTO(a: { pages: Prisma.JsonValue }, files: Map<string, Prisma.FileAssetGetPayload<object>>) {
  return pagesOf(a).flatMap((p) => {
    const f = files.get(p.fileId);
    return f ? [fileDTO(f)] : [];
  });
}
