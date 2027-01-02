/**
 * The way up, seen as half a circle from the side: the pad at 0, the planet at 1. The rocket swings toward you over the first half and away
 * over the second, so it grows, is biggest about the middle, and shrinks to its size at the planet. The planet is out of sight at first; it
 * comes in over the top right corner past the middle, a dot far off, and grows as the rocket nears it. Pure: the flight says how far along it is, the rest is read here.
 */
import { clamp, lerp, smooth } from './math';

/** Where along the arc the booster parts, and where the planet starts to show. */
export const PART_AT = 0.42, PLANET_FROM = 0.44;

/** How far along while the stack climbs: `up` px of the `stageUp` it parts at. */
export const arcClimb = (up: number, stageUp: number) => PART_AT * clamp(up / Math.max(1, stageUp), 0, 1);
/** How far along after parting: `q` 0 to 1 is the share of the time to the planet gone by. It carries on at about the climb's pace and settles. */
export const arcCruise = (q: number) => 1 - (1 - PART_AT) * (1 - clamp(q, 0, 1)) ** 1.3;

/** Px of climb after which the stack is past the tower and starts to lean over. */
const CLEAR = 45;
/** The lean of the climb toward the middle of the window, `up` px up: how far across it has gone (px) and its slope, straight up until it is clear and `lean` deg by the parting. */
export function arcLean(up: number, stageUp: number, lean: number) {
  const run = Math.max(1, stageUp - CLEAR), p = Math.max(0, up - CLEAR) / run, m = Math.tan((lean * Math.PI) / 180);
  return { across: 0.5 * m * run * p * p, slope: m * p };
}

/**
 * The roll of a launch, deg/s at most at `s`: one turn, begun as it lifts clear and spread over the whole way. It goes on through the parting, where it is a
 * quarter round, half black and half steel; a little quicker after that, so that it is not long with its steel back to us and has its window toward us again at the planet.
 */
export const rollRate = (s: number) => (s < PART_AT ? 41 : 74);
/** The roll it is asked for at `s`, deg. */
export const arcRoll = (s: number) => (s > 0.03 ? 360 : 0);
/** One frame of rolling toward `want` (deg), never faster than `max` deg/s and easing in and out: the new angle and rate. */
export function rollStep(phi: number, v: number, want: number, max: number, dt: number): [number, number] {
  const to = clamp((want - phi) * 1.4, -max, max), rate = v + clamp(to - v, -max * 1.6 * dt, max * 1.6 * dt);
  return [phi + rate * dt, rate];
}

/**
 * One frame of turning `s.a` (deg) toward `want`: never faster than `max` deg/s, its rate changing by no more than `acc` deg/s2, and slowing in time to stop
 * on `want` exactly (rollStep, above, only ever comes near). Writes the new angle and rate into `s`, so a frame makes nothing.
 */
export function turnStep(s: { a: number; v: number }, want: number, max: number, acc: number, dt: number) {
  // (`slow`: the most it may be turning now and still stop on the mark, a frame's turn from here included)
  const d = want - s.a, step = acc * dt, slow = Math.sqrt(step * step + 2 * acc * Math.abs(d)) - step;
  s.v += clamp(Math.sign(d) * Math.min(max, slow) - s.v, -step, step);
  // there: all but on it and all but still (what is left of its rate is a frame's worth, so it stops without a jolt)
  if (Math.abs(s.v) <= step * 1.000001 && Math.abs(d) <= 1.5 * step * dt + 1e-9) { s.a = want; s.v = 0; }
  else s.a += s.v * dt;
}
/** Seconds `turnStep` takes to turn `d` deg from rest to rest. */
export const turnTime = (d: number, max: number, acc: number) => (Math.abs(d) * acc >= max * max ? Math.abs(d) / max + max / acc : 2 * Math.sqrt(Math.abs(d) / acc));

/**
 * A quiet lap's roll (flight/flight `quietLap`). In its slow orbit, with nothing out and nothing due, the ship rolls about its long axis while it is in clear view:
 * out from the home angle (window and black tiles toward us) at the tuned rate and back again, so it is home as it goes round behind the planet and comes out of
 * its shadow. Seconds it takes to come up to that rate; seconds it is home before the next thing that needs a side of the hull (the pass behind the planet, a call
 * home, the hatch); what the reckoning allows for a frame's lateness, s; the least of it worth starting for, deg (less than this moves the window a few px on
 * the hull and is not seen); and the most its reach can be tuned to, deg. How far it goes out is the tune's (`--rocket-orbit-reach`, core/tune `orbitReach`):
 * there it waits with the view still clear. At the shipped 35 the window stayed in sight in every picture of a roll; at 50 it was out of sight for part
 * of the lap (where the hull comes nose up through the view), though not at every place on it.
 */
export const LAP_EASE = 1.1, LAP_LEAD = 1.5, LAP_SLACK = 0.3, LAP_LEAST = 35, LAP_MOST = 50;
/** Seconds the way home takes from `a` deg off the home angle, turning at `v` deg/s, at no more than `rate` (come up to in `ease` s): still going out, it stops first, and that takes it farther. */
export function lapHomeTime(a: number, v: number, rate: number, ease = LAP_EASE) {
  const acc = rate / ease, out = Math.max(0, v * (Math.sign(a) || Math.sign(v)));
  return out / acc + turnTime(Math.abs(a) + (out * out) / (2 * acc), rate, acc);
}
/** The ease-home rule: `a` deg out and turning at `v`, with `clear` s to the next thing that needs a side, it may go on outward only while the way home from here still ends LAP_LEAD s before that. */
export const lapOut = (a: number, v: number, clear: number, rate: number, ease = LAP_EASE) => rate > 0 && lapHomeTime(a, v, rate, ease) + LAP_SLACK < clear - LAP_LEAD;
/**
 * Whether one is worth beginning with `clear` s ahead: there is time to show LAP_LEAST deg of it (or all of its `reach`, where that is less) and be home. With a
 * wait tuned in (`dwell` s, `--rocket-orbit-dwell`) it is all of it or none: the way out to its reach, that long at rest there and the way home must fit, so a
 * roll that would turn back the moment it arrived does not begin.
 */
export const lapBegins = (clear: number, rate: number, reach = LAP_MOST, dwell = 0) =>
  rate > 0 && reach > 0 && 2 * turnTime(dwell > 0 ? reach : Math.min(LAP_LEAST, reach), rate, rate / LAP_EASE) + Math.max(0, dwell) + LAP_SLACK < clear - LAP_LEAD;

/**
 * A look at the planet, the second thing a quiet lap may do: the nose turns a little toward the planet and the porthole opens wide (the pose the ship has when a
 * piece of wreckage goes by close), it waits so, and turns back. The hull keeps its side: window and black tiles stay toward us. Deg a second the nose turns at
 * and seconds it takes to come up to that; seconds it waits at the end of the turn where the tune does not say (`--rocket-lap-look-hold`); called off by
 * something it could not see coming, it is back at up to this many deg/s, gathered at this many deg/s2.
 */
export const LOOK_RATE = 10, LOOK_EASE = 0.6, LOOK_HOLD = 1.6, LOOK_QUICK = 30, LOOK_QUICK_ACC = 120;
/** Whether a look of `deg` with a wait of `hold` s may begin with `clear` s ahead: the turn, the wait and the turn back all fit, and it is home LAP_LEAD s before the next thing that needs the hull. */
export const lookBegins = (clear: number, deg: number, hold = LOOK_HOLD) => deg > 0 && 2 * turnTime(deg, LOOK_RATE, LOOK_RATE / LOOK_EASE) + Math.max(0, hold) + LAP_SLACK < clear - LAP_LEAD;
/** Which way the nose turns to come toward the planet: 1 clockwise in the window, -1 the other way. (`nx`, `ny`): where the nose points; (`dx`, `dy`): from the ship to the planet's middle. */
export const lookSide = (nx: number, ny: number, dx: number, dy: number) => (nx * dy - ny * dx >= 0 ? 1 : -1);

/**
 * Quiet laps are dealt (`--rocket-lap-deck`): each takes one card of three, the roll out, the look at the planet, or a lap of rest on which the ship does
 * nothing, and no card comes again until the three are used up. Two things hold across decks: no card twice running, and of the two a reader sees the hull
 * make (the roll, the look) never the same one twice running, a lap of rest between or not. `left`: the cards of this deck still to come; `last`: the card
 * dealt last; `hull`: the roll or the look, whichever was dealt last.
 */
export type LapCard = 'roll' | 'look' | 'rest';
export type LapDeck = { left: LapCard[]; last: LapCard | null; hull: LapCard | null; first?: boolean };
const LAP_CARDS: readonly LapCard[] = ['roll', 'look', 'rest'];
export const lapDeck = (): LapDeck => ({ left: [], last: null, hull: null });
/** Back to no cards dealt (a new flight). */
export function lapShuffle(d: LapDeck) { d.left.length = 0; d.last = d.hull = null; }
/**
 * The next card (`rand`: 0 to 1), or null where none may be played now. `roll`, `look`: whether there is room for each on this pass (a view too short for the
 * roll and its wait; the look tuned off). A card with no room stays in the deck; when nothing that is left may be played the deck is laid aside and a new one
 * begun, and only then, with no room for the other of the two, may the roll follow a roll or the look a look. With `d.first` (--rocket-lap-first) a flight's
 * first deal is no rest where there is room for the roll or the look: rest joins from the second.
 */
export function lapDeal(d: LapDeck, rand: () => number, roll: boolean, look: boolean): LapCard | null {
  const may = (c: LapCard) => c !== d.last && (c === 'rest' ? !(d.first && d.last === null && (roll || look)) : ((c === 'roll' ? roll : look) && (c !== d.hull || !(c === 'roll' ? look : roll))));
  for (let go = 0; go < 2; go++) {
    if (go === 1 || d.left.length === 0) { d.left.length = 0; d.left.push(...LAP_CARDS); }
    let n = 0;
    for (const c of d.left) if (may(c)) n++;
    if (n === 0) continue;
    let k = Math.min(n - 1, Math.floor(clamp(rand(), 0, 1) * n));
    for (let i = 0; i < d.left.length; i++) {
      const c = d.left[i]!;
      if (!may(c) || k-- > 0) continue;
      d.left.splice(i, 1); d.last = c;
      if (c !== 'rest') d.hull = c;
      return c;
    }
  }
  return null;
}

/**
 * What the sky is told of the quiet (flight/flight writes it each frame of an orbit; the star field waits on it for its far meteor): seconds since the ship or
 * anything round its planet last did something (an act, the salute), and seconds to the next act that can be told ahead (the idle's call home, satellites
 * coming due, the bay's next opening, the turn up over the poles, a salute that is due; 0 while a quiet lap's own roll or look is under way). And which flight
 * this is (lullFlight): the planet's own act is given once to each (worldActStep). Two holds run the other way, s, above 0 while their thing is on and for
 * WORLD_ACT_CLEAR s after it (worldActHold). `act`: that act plays (the planet writes it); meanwhile the ship goes after no drifting panel (flight/sats) and
 * begins no quiet lap's roll or look (lapMoveMay). `hull`: a roll or a look has the hull turned (flight/flight writes it); meanwhile no act begins.
 */
export const lull = { since: 0, ahead: 0, flight: 0, act: 0, hull: 0 };
/**
 * `lull.flight` where the ship's launch time has changed (`launchT`, at `t` now). A flight runs from a liftoff to its landing, so only a liftoff begins another:
 * a landing that is called off has no launch of its own (flight/input puts `launchT` far back) and stays the flight it was.
 */
export const lullFlight = (flight: number, launchT: number, t: number) => (launchT > -1e8 ? t : flight);
/** Whether a quiet lap may begin its roll or its look, by `lull.act`: not while a world's act is out, nor for WORLD_ACT_CLEAR s after it. */
export const lapMoveMay = (act: number) => act <= 0;
/** Whether a far meteor may run: nothing has been going on for `need` s, and nothing is known to be due for as long. */
export const lullClear = (since: number, ahead: number, need: number) => since >= need && ahead >= need;

/**
 * A world's own small act (core/tune `World.act`), played by the planet (ScrollTarget) on a quiet lap: 'tip', the ring tips from its rest to edge-on, thins to a
 * line and opens again; 'storm', the weather in the pink band runs up and settles by itself; 'sweep', the glint on the ring's outer edge widens into one slow
 * bright sweep along the near half. Each takes WORLD_ACT_S seconds, WORLD_ACT_EASE of them coming up and as many going back, plays at most once a flight, and
 * starts only WORLD_ACT_CLEAR s or more after anything else was going on (a quiet lap's roll or look included), with as long to spare after its end before
 * anything that can be told ahead.
 * Called off (something began, or the planet is leaving), it is gone WORLD_ACT_LET s later.
 */
export type WorldAct = 'tip' | 'storm' | 'sweep';
export const WORLD_ACT_S: Record<WorldAct, number> = { tip: 11, storm: 12, sweep: 10 };
export const WORLD_ACT_EASE = 0.35, WORLD_ACT_CLEAR = 10, WORLD_ACT_LET = 2.5;
/** How strong an act of `dur` s is `s` seconds in, 0 to 1: up from nothing, held, and back, at rest at both ends. */
export const worldActAt = (s: number, dur: number) => smooth(clamp(Math.min(s, dur - s) / (WORLD_ACT_EASE * dur), 0, 1));
/** Whether one of `dur` s may begin, by what `lull` says. */
export const worldActMay = (since: number, ahead: number, dur: number) => since >= WORLD_ACT_CLEAR && ahead >= dur + WORLD_ACT_CLEAR;
/** One of `lull`'s two holds a frame of `dt` s on: all of WORLD_ACT_CLEAR while its thing is `playing`, and running down once it is not. */
export const worldActHold = (held: number, playing: boolean, dt: number) => (playing ? WORLD_ACT_CLEAR : Math.max(0, held - dt));

/** The wobble of the planet's axis, on which its ring is seen to open and close: deg each way, and the seconds a turn of it takes (planet3d draws it). */
export const PREC_DEG = 6, PREC_T = 18;
/** Whether the ring stands at least as open as at its rest at `t` s on the wobble's clock, and is still opening: where a tip begins, so that there is something to
 * tip from, and the ring stands no less open than at rest when the tip is over. */
export const wobbleOpen = (t: number) => { const w = (2 * Math.PI * t) / PREC_T; return Math.sin(w) >= 0 && Math.cos(w) >= 0; };

/**
 * The act as it stands. `s`: seconds in (-1: none is playing); `off`: seconds since it was called off (-1: it was not); `had`: the flight that has had its one;
 * `k`: how strong it is now; `lag`: how far it has held the wobble's clock back, s (a tip holds the axis still while it has the ring, so that it opens again
 * to an open ring, not to where the wobble would have got to meanwhile). `forced`: started by a check, whatever is going on.
 */
export type WorldActState = { kind: WorldAct; s: number; off: number; had: number; k: number; lag: number; forced: boolean };
export const worldActState = (): WorldActState => ({ kind: 'tip', s: -1, off: -1, had: -1, k: 0, lag: 0, forced: false });
/**
 * One frame of `dt` s. `kind`: the act of the world on show (none: it has none). `fit`: it may be seen (the planet stands, drawn in 3D, the ship out, the switch
 * on). `ready`: and this is a moment to begin one (the page still, and for a tip the ring open). `flight`, `since`, `ahead`, `hull`: from `lull`. Writes into `a`.
 */
export function worldActStep(a: WorldActState, dt: number, kind: WorldAct | undefined, fit: boolean, ready: boolean, flight: number, since: number, ahead: number, hull: number) {
  if (a.s < 0) {
    if (!kind || !fit || !ready || hull > 0 || a.had === flight || !worldActMay(since, ahead, WORLD_ACT_S[kind])) return;
    a.kind = kind; a.s = 0; a.off = -1; a.had = flight; a.forced = false;
  }
  const dur = WORLD_ACT_S[a.kind];
  if (a.off >= 0) a.off += dt;
  else if (!fit || (since <= 0 && !a.forced)) a.off = 0;
  a.s += dt;
  a.k = worldActAt(a.s, dur) * (a.off < 0 ? 1 : 1 - smooth(clamp(a.off / WORLD_ACT_LET, 0, 1)));
  if (a.s >= dur || a.off >= WORLD_ACT_LET) { a.s = -1; a.k = 0; }
  else if (a.kind === 'tip') a.lag += a.k * dt;
}

/**
 * The salute at the page's end (flight/flight `quietLap`): once a page, or once a visit (saluteHad), the ship rocks its wings, SALUTE_DEG one way, as far the other, and level. It turns no
 * faster than SALUTE_PEAK deg/s and each of its three legs spends SALUTE_EASE of its time gathering speed and as much losing it; SALUTE_S, s, follows from those.
 * The page must have been still this long, ms.
 */
export const SALUTE_DEG = 20, SALUTE_PEAK = 60, SALUTE_EASE = 0.2, SALUTE_REST = 600;
export const SALUTE_S = (4 * SALUTE_DEG) / (SALUTE_PEAK * (1 - SALUTE_EASE));
/**
 * Whether the salute is due: the page (`max` px of scroll, in a window `vh` tall) is at least two windows long, it stands within `bottom` px of its end (and in
 * its lower half, whatever `bottom` is), it has been still for `restedMs`, and it has not had one (`done`: saluteHad).
 */
export const saluteDue = (scrollY: number, max: number, restedMs: number, done: boolean, vh: number, bottom: number) =>
  !done && vh > 0 && max >= vh && max - scrollY <= Math.min(Math.max(0, bottom), max / 2) && restedMs >= SALUTE_REST;
/**
 * Whether the salute has been had, by `how` --rocket-salute is set: from 1.5 each page has its own, and `pages` holds the paths saluted (`path`: this one);
 * below that the visit has the one (`visit`).
 */
export const saluteHad = (how: number, visit: boolean, pages: ReadonlySet<string>, path: string) => (how >= 1.5 ? pages.has(path) : visit);
/** 0 to 1 over `x` 0 to 1, from rest to rest: speed gathered evenly over the first `e` of the time, held, and lost over the last `e`. */
const glide = (x: number, e: number) => (x < e ? (x * x) / (2 * e * (1 - e)) : x > 1 - e ? 1 - ((1 - x) * (1 - x)) / (2 * e * (1 - e)) : (x - e / 2) / (1 - e));
/** The salute's bank `s` seconds in, deg: a quarter of its time out to one side, half of it across to the other, a quarter back to level. 0 before and after. */
export function saluteBank(s: number) {
  const u = clamp(s / SALUTE_S, 0, 1);
  return SALUTE_DEG * (u < 0.25 ? glide(4 * u, SALUTE_EASE) : u < 0.75 ? 1 - 2 * glide(2 * u - 0.5, SALUTE_EASE) : glide(4 * u - 3, SALUTE_EASE) - 1);
}

/** The rocket's size at `s`, between its size on the pad and at the planet, with `swell` more of itself at the middle. */
export const arcSize = (s: number, pad: number, far: number, swell: number) => lerp(pad, far, smooth(clamp(s, 0, 1))) + swell * Math.sin(Math.PI * clamp(s, 0, 1)) ** 1.6;

/** The planet at `s`: how much of its way it has come, 0 out of sight, 1 where it stays. */
export const arcPlanet = (s: number) => clamp((s - PLANET_FROM) / (1 - PLANET_FROM), 0, 1);
/** How big it looks that far along (1 = where it stays): a dot for a good while, then ever bigger, eased in at the end. */
export const planetSize = (k: number) => lerp(0.08, 1, smooth(k) ** 1.25);
/**
 * Where it is then, px from its place `y`: it starts out of sight over the window's top right corner and comes down and in, never the other
 * way. It moves first and grows later, so that it is still small as it comes into view. Its place low in the window (`low`), it has farther to come and takes it evenly.
 */
export function planetWay(k: number, y: number, low: number) {
  const to = 1 - lerp(1 - (1 - k) ** 2, smooth(k), low);
  return { x: 24 * (1 - k) ** 4, y: -(y + 30) * to };
}

/** The share of its leaving (evenly in time) for which it holds its place while what goes round it is gathered in, and how much of the leaving that gathering takes. */
export const LEAVE_HOLD = 0.25, LEAVE_GATHER = 0.42;
/**
 * Leaving, `k` from 1 (where it stays) to 0 (gone), evenly in time. Not its way in run backward, which shrinks it to a dot where it stands: it holds
 * a moment and swells a touch while its moons and satellites are gathered in, then goes off up and to the right the way it came, ever faster, smaller as
 * it goes, and is out over the top of the window while it is still a third of its size. px from its place `y`; `r` is its radius there.
 */
export function planetLeave(k: number, y: number, r: number) {
  const u = 1 - clamp(k, 0, 1), wind = Math.sin(Math.PI * clamp(u / LEAVE_HOLD, 0, 1)), p = clamp((u - LEAVE_HOLD) / (1 - LEAVE_HOLD), 0, 1), go = p ** 2.2;
  return { x: 26 * go - 1.5 * wind, y: -(y + 34 + 0.4 * r) * go + 3 * wind, size: (1 + 0.03 * wind) * lerp(1, 0.3, smooth(p)) };
}

/**
 * The most the top of an arc stands over the catch, px (`--rocket-top-most`; 0: no limit, as it was). Half the window with no limit made the way up in a tall
 * window climb to its very top and all but stop there. The flight writes it each step it is in the air (core/physics stepChase), and what is asked between steps
 * how low the planet is (`arcLow`) reads the same top as the way it flies.
 */
export const arcTop = { most: 0 };
/** How high over the catch the top of an arc is when the planet's place is lower than that, px. */
const top = (vh: number, catchY: number) => Math.min(0.5 * vh, catchY - 90, arcTop.most > 0 ? arcTop.most : Infinity);
/** How far down toward the pad the planet's place `y` is: 0 at the top of the arc or above, 1 close by the pad. */
export const arcLow = (y: number, catchY: number, vh: number) => { const h = top(vh, catchY); return h < 40 ? 0 : smooth(clamp((y - (catchY - h)) / (0.6 * h), 0, 1)); };

/** A bow laid over the way to the planet, out and back: 0 and at rest at both ends, 1 in the middle; and its slope. */
export const bow = (q: number) => 16 * q * q * (1 - q) * (1 - q);
export const bowRate = (q: number) => 32 * q * (1 - q) * (1 - 2 * q);
/**
 * Over the top with way on (`--rocket-over-top`, `over` 0 to 1; `low` how low the planet is, arcLow). With the planet low the way up goes over a top and comes down to
 * meet it, and there the ship all but stood in mid window, its flame at full, its nose swinging half round on the spot. It is cured from two sides. The sideways bow
 * is widest sooner (`overEarly`, the `early` of bowOut: up to 2.6) and wider (`overWide`, what it adds to the tuned width, times: up to 1.4), so that the ship comes
 * round the top instead of turning on it; both grow with the square of `low`, as half way down the window a bow that is early throws the way round too sharply. And
 * where the plan still has the ship under a share of its parting speed (`overFloor`) the way's own clock runs quicker (`overPace`). A window with little height over
 * the parting has no room to go over: there the quicker bow and clock made a jolt of the top, so `over` is held back (`overRoom`), none at OVER_VH[0] px high, all of
 * it from OVER_VH[1] up. A planet high in the window is flown to as ever, and at `over` 0 every flight is exactly what it was.
 */
export const OVER_VH = [600, 900] as const;
export const overRoom = (vh: number) => smooth(clamp((vh - OVER_VH[0]) / (OVER_VH[1] - OVER_VH[0]), 0, 1));
export const overEarly = (low: number, over: number) => low * (1 + 1.6 * over * low);
export const overWide = (low: number, over: number) => (0.4 + over * low) * low;
/**
 * The share of its parting speed under which the clock is quickened, and the `low` from which that is all of it (less below, down to none for a planet at the top of the
 * arc or over it); the most the clock is quickened, times; and the most its rate rises in a second.
 */
export const OVER_FLOOR = 0.75, OVER_LOW = 0.25, OVER_MOST = 2.5, OVER_GATHER = 3;
export const overFloor = (low: number, over: number) => OVER_FLOOR * over * clamp(low / OVER_LOW, 0, 1);
/**
 * The rate of the way's clock where the plan asks for `plan` px/s and the ship should not be seen under `floor`: `rate` is the rate it would have (1, or less where it
 * is held to its top speed) and `was` the last step's. At or over the floor it is `rate`, as it was; under it the clock runs quicker, up to OVER_MOST times, gathering
 * that by no more than OVER_GATHER a second. It lets go as fast as the plan picks up, so the clock never pushes the ship past the floor (let go as gently as it was
 * gathered, the ship surged from 50 to 205 px/s where its way turns back on itself in a very tall window).
 */
export const overPace = (plan: number, floor: number, rate: number, was: number, h: number) =>
  plan > 1e-6 && plan < floor ? Math.min(floor / plan, OVER_MOST, Math.max(was, rate) + OVER_GATHER * h) : rate;
/** The sideways bow: the farther `early` is above 0 the sooner it is widest, so that over the top of an arc it is on its way back and noses over toward the planet. */
export function bowOut(q: number, early: number) {
  const n = 2 + 2 * early, a = 2 / (2 + n), k = 1 / (a * a * (1 - a) ** n);
  return { at: k * q * q * (1 - q) ** n, rate: k * q * (1 - q) ** (n - 1) * (2 * (1 - q) - n * q) };
}

/**
 * The wide way to a low planet (`--rocket-wide-arc`). With the planet low the bows above threw the ship out to the side first and up after, so it went round the
 * top the wrong way about and came down across its own path: a loop. The wide way is one broad curve, all of it turning one way: up first, over, down on the
 * far side of the climb and into the orbit from the left. It rises `rise` px over the way as steered, and its sideways bow (`out` times --rocket-bow, no wider
 * than the canvas has room for) is the one above run backwards (bowLate, widest as late as `late` has it).
 * `rise` is no more than the share `room` of the height between the top of the window and the higher of the ship and the join, so a short window's top does not
 * hold it. It is planned to take no less than `least` s: on a shorter one the top came inside the first second, the ship leaning hard over to get round it, and
 * the nose had not come round by the orbit. No orbit begins within a little of the height the ship is caught at (catchY): the curve aims no lower than `clear`
 * over that, and a join within `floor` of it is flown the old way.
 * Just after the parting the nose leans no farther from the planet than `lean` deg (heldLean). The limit is on what the nose is aimed at: after `hold` s it opens,
 * by `give` deg times the square of the seconds since, so the nose goes on round with the way at its own turning rate and nothing is handed back.
 */
export const WIDE = { rise: 180, room: 0.35, out: 2, late: 0.75, least: 3.4, floor: 36, clear: 48, lean: 42, hold: 1.15, give: 600 } as const;
/**
 * Whether the way to the planet would cross itself, and so is flown wide: the join stands `dy` px under the parting (negative: over it) and `dx` px to its right
 * (negative: left). It crosses from a little over the parting all the way down. How far over was measured, and depends on the window's height (overRoom) and,
 * for a small planet, whose join is hardly left of the parting, on how far left that is.
 */
export function wideWay(dy: number, dx: number, vh: number) {
  const o = overRoom(vh);
  return dy > -Math.min(lerp(44, 68, o * o), lerp(20, 34, o) + 0.65 * Math.max(0, 9 - dx));
}
/** The sideways bow run backwards (bowOut): the farther `late` is above 0 the later it is widest. */
export function bowLate(q: number, late: number) {
  const o = bowOut(1 - q, late);
  o.rate = -o.rate;
  return o;
}

/**
 * The widest sideways bow, px, that keeps the ship right of `wall` all the way: it is steered from `x0`, going `v0` px/s, to be at `x1` going `v1` after `T` s, and
 * the bow (bowOut, widest as soon as `early` has it; `back`: run backwards, bowLate) is laid over that toward the left. Without this a wide bow in a tall window ran the ship along the edge of the
 * canvas it is drawn in, which stopped it dead sideways. Never less than 0.
 */
export function bowRoom(x0: number, v0: number, x1: number, v1: number, T: number, early: number, wall: number, back = false) {
  const n = 2 + 2 * early, a = 2 / (2 + n), k = 1 / (a * a * (1 - a) ** n);
  let room = Number.POSITIVE_INFINITY;
  for (let i = 1; i < 24; i++) {
    const q = i / 24, u = back ? 1 - q : q, at = k * u * u * (1 - u) ** n;
    const x = x0 + v0 * T * q * (1 - q) * (1 - q) + (x1 - x0) * q * q * (3 - 2 * q) - v1 * T * q * q * (1 - q);
    if (at > 0.02) room = Math.min(room, (x - wall) / at);
  }
  return Math.max(0, room);
}

/**
 * The way from parting (`y0`, climbing at `v`) to the planet's place `y`: how long it takes, and how far it bows up. With the planet low it still
 * goes over the top of a full arc and comes down to meet it; with the planet high it goes straight there.
 */
export function arcWay(y0: number, v: number, y: number, catchY: number, vh: number) {
  const low = arcLow(y, catchY, vh), peak = catchY - top(vh, catchY), d = y0 - y;
  const T0 = cruiseTime(lerp(d, Math.max(d, y0 - peak + (y - peak)), low), v);
  const T = Math.min(8, Math.max(T0, (low * 3.1 * Math.max(0, (y0 + y) / 2 - peak)) / 140));
  return { low, T, up: low * Math.max(0, (y0 + y) / 2 - (v * T) / 8 - peak) };
}

/** Seconds from parting to the planet, `d` px away at `v` px/s: the engine adds only `push` px/s2 at first, then it eases to a stop. */
export const cruiseTime = (d: number, v: number, push = 15) => clamp((-4 * v + Math.sqrt(16 * v * v + 24 * push * Math.max(d, 0))) / (2 * push), 1.8, 6);
/** The push toward a place `d` away with `t` seconds left, to arrive there at speed `to`. */
export const cruisePush = (d: number, v: number, t: number, to = 0) => (6 * d) / (t * t) - (4 * v + 2 * to) / t;
