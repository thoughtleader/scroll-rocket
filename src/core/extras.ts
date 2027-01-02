/**
 * The booster's small extras: whether they run at all, and which flights nearly miss the catch. Every one is off while a motion-trace
 * harness drives the page (window.__trace), so a recorded motion replays as it was.
 */
export const extrasOn = () => typeof window !== 'undefined' && !('__trace' in window);

/** 0: a plain flight home. -1 or 1: a near miss, and the side it tips to first. Never the visit's first flight; `percent` of the others. */
export function createNearMiss(random: () => number = () => Math.random()) {
  let flights = 0;
  return (percent: number): -1 | 0 | 1 => {
    flights++;
    if (flights < 2 || percent <= 0) return 0;
    const r = random() * 100;
    return r >= percent ? 0 : r < percent / 2 ? -1 : 1;
  };
}
export const nearMiss = createNearMiss();

/**
 * Which boosters fly to the barge at sea instead of the arms: `percent` of the flights, never the visit's first. Ask once a flight, at
 * the parting; `can` is false where there is no sea to be had (no room for it, or motion off). `next` (dev checks) takes the next that can.
 */
export function createBargePlan(random: () => number = () => Math.random()) {
  let flights = 0, forced = false;
  return {
    next() { forced = true; },
    take(percent: number, can: boolean) {
      flights++;
      if (!can) return false;
      if (forced) { forced = false; return true; }
      return flights > 1 && percent > 0 && random() * 100 < percent;
    },
  };
}
export const bargePlan = createBargePlan();

/** When the crew and the saucer happen (flight/crew.ts, flight/alien.ts). Pure: chance comes in through `rand`, the sliders as percents (0 = off). */

/** The pad's visitor: at most one per parked spell, and the first parked spell of the page always gets one. */
export function createCrewPlan(rand: () => number) {
  let spent = false, first = true;
  return {
    /** The ship has left the pad: the next time it stands there is a new spell. */
    leave() { spent = false; },
    get spent() { return spent; },
    /** A visit came without being asked for here (the greeting, `createCrewReturn`): it is this spell's. */
    took() { spent = true; first = false; },
    /** Ask once, when the visitor would set out. */
    take(pct: number) {
      if (spent || pct <= 0) return false;
      spent = true;
      const go = first || rand() * 100 < pct;
      first = false;
      return go;
    },
  };
}

/** What the visitor does at the booster: looks up and taps it, waves to the reader, or crouches to check its foot, steps back and points up at the ship. */
export const CREW_JOBS = ['taps', 'wave', 'check'] as const;
export type CrewJob = (typeof CREW_JOBS)[number];

/** The jobs from a shuffled deck of the three: each once before a new deck, and never the same one twice running. */
export function createCrewDeck(rand: () => number) {
  let deck: CrewJob[] = [], last: CrewJob | null = null;
  return {
    next(): CrewJob {
      if (!deck.some((job) => job !== last)) {
        deck = [...CREW_JOBS];
        for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [deck[i], deck[j]] = [deck[j]!, deck[i]!]; }
      }
      return ((last = deck.splice(deck.findIndex((job) => job !== last), 1)[0]!)!!);
    },
    /** A job was done that the deck did not deal: the next one dealt is another. */
    saw(job: CrewJob) { last = job; },
  };
}

/** Away at least this long (ms), the reader is greeted on the way back. */
export const CREW_AWAY = 20000;

/** The greeting owed to a reader who comes back to the tab: once for each absence of CREW_AWAY or more. The clock's reading comes in. */
export function createCrewReturn() {
  let went: number | null = null, owed = false;
  return {
    hide(t: number) { went = t; },
    /** Seen again; `on`: whether a greeting may be had at all. */
    show(t: number, on: boolean) {
      if (went !== null && on && t - went >= CREW_AWAY) owed = true;
      went = null;
    },
    get owed() { return owed; },
    /** It set out, or its moment has gone (the ship left the pad). */
    spend() { owed = false; },
  };
}

/** How many times round the planet brings the visitor out, whatever the chance said at liftoff. */
export const ALIEN_ORBITS = 4;
/** The visitor: at most once in a flight. By chance from the second flight on; and on any flight, the first too, once the ship has been round the planet ALIEN_ORBITS times. */
export function createAlienPlan(rand: () => number) {
  let flights = 0, due = false, came = false;
  return {
    liftoff(pct: number) { flights++; came = false; due = flights > 1 && pct > 0 && rand() * 100 < pct; },
    /** The ship has been round `n` times. */
    orbits(n: number, pct: number) { if (!came && pct > 0 && n >= ALIEN_ORBITS) due = true; },
    get due() { return due; },
    spend() { due = false; came = true; },
  };
}
