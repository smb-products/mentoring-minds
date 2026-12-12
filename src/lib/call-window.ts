/**
 * "Join button appears: Any time" (Javaris, 2026-12-12: families join before the scheduled time, no greyed-out
 * button). Settings.joinOpensMin at this value opens the call from booking: a year, past the 26-week booking horizon.
 * Plain module: the screens and the server both read it.
 */
export const ANY_TIME_MIN = 366 * 24 * 60;

export const joinsAnyTime = (joinOpensMin: number | null | undefined) => (joinOpensMin ?? 0) >= ANY_TIME_MIN;

/** "15 minutes before the start", or "any time" (for a sentence). */
export const whenJoinOpens = (joinOpensMin: number) => (joinsAnyTime(joinOpensMin) ? 'any time' : `${joinOpensMin} minutes before the start`);
