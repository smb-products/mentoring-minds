import 'server-only';
import { db } from './db';
import type { Prisma } from '@prisma/client';

/**
 * Where sessions happen: Vienne's saved places (Location rows), plus ones the app offers before she has saved any,
 * so Add session always has something to tap. Offered: In-home, and the names in MEETING_PLACES (Vercel only,
 * split by semicolons: the repo is public and real places never go in it). Booking at an offered place saves it.
 */
const OFFERED = 'place:';
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

type Tx = Prisma.TransactionClient | typeof db;
export type PlaceOption = { id: string; name: string; kind: 'TUTOR' | 'HOME' | 'LIBRARY'; address: string | null; active: boolean };

function offered(): PlaceOption[] {
  const named = (process.env.MEETING_PLACES ?? '').split(';').map((n) => n.trim().slice(0, 50)).filter(Boolean);
  const make = (name: string, kind: PlaceOption['kind']): PlaceOption => ({ id: `${OFFERED}${name}`, name, kind, address: null, active: true });
  return [...named.filter((n, i) => named.findIndex((m) => same(m, n)) === i).map((n) => make(n, 'LIBRARY')), make('In-home', 'HOME')];
}

/** Her list: saved places by name, then offered ones she has neither saved nor taken off. */
export async function listPlaces(tx: Tx = db): Promise<PlaceOption[]> {
  const rows = await tx.location.findMany({ orderBy: { name: 'asc' } });
  const left = offered().filter((o) => !rows.some((r) => same(r.name, o.name) || (o.kind === 'HOME' && r.kind === 'HOME')));
  return [...rows.filter((r) => r.active), ...left];
}

/** A place on the list by its id, saved or offered; null when it isn't on the list. */
export async function findPlace(id: string, tx: Tx = db): Promise<PlaceOption | null> {
  const list = await listPlaces(tx);
  // An offered place saved since the screen loaded is found by its name.
  return list.find((p) => p.id === id) ?? (id.startsWith(OFFERED) ? (list.find((p) => same(p.name, id.slice(OFFERED.length))) ?? null) : null);
}

/** The place's row, saving it first when it's an offered one. */
export async function savePlace(p: PlaceOption, tx: Tx = db, active = true) {
  if (!p.id.startsWith(OFFERED)) return p;
  return tx.location.create({ data: { name: p.name, kind: p.kind, address: null, active } });
}
