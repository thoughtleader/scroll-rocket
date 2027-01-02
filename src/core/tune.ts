import { engineEnd, flameWhole } from '../assets/flames';
import { looks } from '../assets/looks';
import { LAP_MOST, type WorldAct } from './arc';
import { fallLook, homeLook, turnLook } from './boosterPath';
import { clamp } from './math';

/**
 * The tune: every value a host may set, each a custom property on :root. A row here is what the code needs of one: its shipped value (`def`), the range a
 * value is held to (`min`, `max`), how it is held (`hold`), and the group it is tuned with. What only a slider needs (its step, one plain line saying what
 * the value is, the stylesheet's unit) is in `tuneDock`, under the same names: the demo's dock (`?tune`) makes its sliders from the two, the README's table
 * is checked against them (tests/tune-table), and nothing that ships imports `tuneDock`.
 *
 * `hold`: RANGE holds a value to min..max; FLOOR to min only (max is then the slider's end, not a limit); FREE takes it as it is (both ends are the
 * slider's); SWITCH reads 1 from 0.5 up and 0 below. A row with min 0, max 1 and step 1 is an on/off value whatever its `hold`.
 *
 * The rows are in three tables, by who reads them, so that a page carries only the rows of the code it has loaded: the flight's (`readTune`); the sky's,
 * the page end's and the worlds' (`readSky`, `readPageEnd`, `readWorlds`); and those the planet, the star field, the primer and the stylesheet read
 * where they are used (ScrollTarget, starfield3d, flight/prime): for those the row says what that code does, and the test holds the two together.
 *
 * Every table and every shipped value in this file is written as plain numbers, with no call and no lookup at the top level: a bundler leaves out of a
 * page what nothing there reads only when it is written so. The test holds the shipped values to their rows.
 */
export const TUNE_GROUPS = ['pad', 'climb', 'orbit', 'home', 'sky', 'planet', 'host'] as const;
export type TuneGroup = (typeof TUNE_GROUPS)[number];
const HOLDS = ['range', 'floor', 'free', 'switch'] as const;
export type TuneHold = (typeof HOLDS)[number];
/** A row as it is read: by its property's name. */
export type TuneLimits = { name: string; def: number; min: number; max: number; hold: TuneHold; group: TuneGroup };
/** A row as it is written: the shipped value, min, max, the hold (its place in HOLDS) and the group (its place in TUNE_GROUPS). */
type Cells = readonly [def: number, min: number, max: number, hold: 0 | 1 | 2 | 3, group: 0 | 1 | 2 | 3 | 4 | 5 | 6];
const RANGE = 0, FLOOR = 1, FREE = 2, SWITCH = 3;
const inPad = 0, inClimb = 1, inOrbit = 2, inHome = 3, inSky = 4, inPlanet = 5, inHost = 6;

// Accelerations are px/s^2. A chance is a percent; "times" is a multiple of what was drawn or recorded.
/** The flight's rows: what `readTune` reads. */
const FLIGHT_ROWS = {
  /* ---- pad: the rocket standing on the button ---- */
  '--rocket-size': [24, 12, 48, FREE, inPad],
  '--rocket-pad-scale': [0.86, 0.3, 1, RANGE, inPad],
  '--rocket-hover-dwell': [2500, 0, 8000, FREE, inPad],
  '--rocket-count-t': [800, 100, 2000, FLOOR, inPad],
  '--rocket-leave-grace': [1000, 0, 4000, FREE, inPad],
  '--rocket-tower-pre': [450, 0, 2000, FLOOR, inPad],
  '--rocket-tower-dur': [520, 100, 2000, FREE, inPad],
  '--rocket-tower-delay': [600, 0, 3000, FREE, inPad],
  '--rocket-stow-delay': [600, 0, 3000, FREE, inPad],
  '--rocket-vapor': [1, 0, 3, FREE, inPad],
  '--rocket-vapor-rate': [3, 0.2, 10, FREE, inPad],
  '--rocket-vapor-fade': [1000, 100, 4000, FREE, inPad],
  // the extras: the pad crew's chance of a visit per parked spell (%, 0 = off)
  '--rocket-crew': [50, 0, 100, RANGE, inPad],
  // its three jobs from a shuffled deck (0: always the taps), and the greeting of a reader back in the tab after 20 s or more (0: none)
  '--rocket-crew-jobs': [1, 0, 1, SWITCH, inPad],
  '--rocket-crew-back': [1, 0, 1, SWITCH, inPad],
  // how far the truck's tyres spread under the booster it collects (0: not at all)
  '--rocket-truck-load': [1, 0, 1.2, RANGE, inPad],
  // how unhurried the truck is that brings the next booster in under a caught ship while no launch waits: its visit takes this many times 1.18 s (1: as it was).
  // With a launch waiting the visit takes 0.47 s at any pace, as it always did. (The pad's stage reads it itself when a visit starts, stage/padStage)
  '--rocket-truck-pace': [2, 1, 3, RANGE, inPad],
  // the booster's extras: catches until a clean one (0: never marked)
  '--rocket-reuse': [5, 0, 8, RANGE, inPad],
  // how firm the edge of the launch smoke is drawn: the shade of its puffs stays solid further out and their pale tops are no longer all alike (0, as shipped: the soft puff the clouds wear, as it was; the clouds are the same at every value)
  '--rocket-smoke-edge': [0, 0, 1, RANGE, inPad],
  // how much the smoke that still hangs over the pad thins over the 1.5 s after the booster has parted; until then all of it is there (0: it hangs as it
  // was; 1: about a third of each puff's ink is left)
  '--rocket-smoke-thin': [1, 0, 1.5, RANGE, inPad],
  // the banks of the launch smoke as a low row of lumps: thrown out less evenly, in smaller puffs, lying low past the button and thinning unevenly
  // once the booster has parted, to the same share and for as long as without (0: as they were, in between: part of the way)
  '--rocket-smoke-heads': [1, 0, 1, RANGE, inPad],
  // the smoke column under the flame as one trail: its puffs stretched along the climb, more unalike, half of them with no pale top, leaning a little
  // as they age (0: as it was)
  '--rocket-smoke-column': [1, 0, 1, RANGE, inPad],

  /* ---- climb: liftoff, the parting, the booster's way down ---- */
  '--rocket-flame': [1, 0, 3, FREE, inClimb],
  '--rocket-flame-flick': [1, 0, 4, RANGE, inClimb],
  '--rocket-flame-core': [0.62, 0.15, 0.95, RANGE, inClimb],
  '--rocket-flame-parts': [1, 0, 3, RANGE, inClimb],
  '--rocket-flame-decay': [550, 0, 1500, RANGE, inClimb],
  // the 3D looks: the flame's shape by setting and the engines' glow after cutoff (0: off)
  '--rocket-flame-looks': [1, 0, 1, RANGE, inClimb],
  // the engine end: how much of the pale accent the flame's hot middle keeps where it used to burn out to paper white, a hole on a pale page (0: as it was; 1: the
  // full pale accent, a deeper line down the axis and a firm edge in vacuum), the fan the lit bells spread along the button (0: none, 1: a soft mound that fades out
  // short of the tower, 2: the flat bar it was; read by the stylesheet), and the three engine mouths in the ship's stern seen from behind (0: a plain disc)
  '--rocket-flame-heart': [0.7, 0, 1, RANGE, inClimb],
  // the two flames drawn whole: how far the booster's pale core goes over into the flame's own colour down its length, in air and at the landing burn, so that
  // it reads as one tongue and not a fork (0: as it was), and how much the ship's plume above the clouds leaves the nozzle at the nozzle's own width and swells
  // out from there, not as a box (0: as it was; it goes with --rocket-flame-looks)
  '--rocket-flame-close': [0.7, 0, 1, RANGE, inClimb],
  '--rocket-plume-bell': [1, 0, 1, RANGE, inClimb],
  '--rocket-fan': [1, 0, 2, RANGE, inClimb],
  '--rocket-stern': [1, 0, 1, RANGE, inClimb],
  // what makes the glow readable at a reader's size: how many times longer the bells' glow lasts than its recorded two thirds of a second and how much of the
  // flame's colour it starts in before it pales to white (0: white throughout)
  '--rocket-cooling': [1, 0, 1.5, RANGE, inClimb],
  '--rocket-cooling-hold': [2.4, 0.5, 5, RANGE, inClimb],
  '--rocket-cooling-tint': [0.8, 0, 1, RANGE, inClimb],
  '--rocket-smoke': [1, 0, 3, FREE, inClimb],
  // the water that floods the pad from just before the engines light until the stack has left (0: none; the steam of the launch is thinner without it)
  '--rocket-deluge': [1, 0, 2, RANGE, inClimb],
  // the frost a stack sheds as it leaves the pad (0: none; under 1 fewer flakes, over 1 bigger ones)
  '--rocket-frost': [1, 0, 2, RANGE, inClimb],
  '--rocket-spool': [3, 0.2, 8, FREE, inClimb],
  '--rocket-grow': [1100, 0, 4000, FREE, inClimb],
  '--rocket-roll': [1, -2, 2, FREE, inClimb],
  '--rocket-roll-t': [800, 100, 3000, FREE, inClimb],
  '--rocket-roll-delay': [1400, 0, 5000, FREE, inClimb],
  '--rocket-launch-zoom': [1, 1, 3, RANGE, inClimb],
  // the booster: when it parts after liftoff (ms) and how high the stack has climbed by then (px; it creeps off the pad and gathers speed all the way), and the
  // throttle-down before (ms)
  '--rocket-stage-at': [4000, 400, 8000, RANGE, inClimb],
  '--rocket-stage-up': [225, 60, 600, RANGE, inClimb],
  '--rocket-stage-lead': [300, 0, 600, RANGE, inClimb],
  // the white light in the staging ring, and the steel's glint under it (0: none, over 1 a darker edge)
  '--rocket-stage-light': [1, 0, 1, RANGE, inClimb],
  '--rocket-stage-glint': [1, 0, 2, RANGE, inClimb],
  // how small the pad gets as the ship climbs away from it (its share of full size; 1: it never recedes)
  '--rocket-pad-far': [0.55, 0.4, 1, RANGE, inClimb],
  // how much bigger the rocket gets as it swings toward you on the way up (px per drawing unit; it is about 0.6 on the pad)
  '--rocket-swell': [0.7, 0, 1.2, RANGE, inClimb],
  '--rocket-lean': [5, 0, 25, RANGE, inClimb],
  '--rocket-bow': [75, 0, 140, RANGE, inClimb],
  // the way up after the parting. How far ahead of its path the nose is aimed (1: by all that its turning trails the path, so it points the way it goes, to within
  // about 15 degrees from a third of a second after the parting; it turns no faster than in the turn out of orbit, core/physics DEORBIT.turn, and the sideways bow
  // comes in over that first third of a second so that the path does not swing aside at once. 0: the nose is aimed at the path and trails it, by up to 60 degrees
  // in a tight turn, as it did). And the least share of its parting speed the ship still has as it joins its orbit, whose braking passes take it off (0: the way
  // brakes over its last third of a second and it joins at about 0.4 of that speed, as it did). Neither lets it be seen faster than 1.25 times its parting speed
  '--rocket-nose-lead': [1, 0, 1, RANGE, inClimb],
  '--rocket-join-keep': [0.75, 0, 1, RANGE, inClimb],
  // over the top with way on, for a planet low in the window (core/arc overEarly): the sideways bow is widest sooner and wider, and the ship is not let all but
  // stand at the top of its way (0: as it was)
  '--rocket-over-top': [1, 0, 1, RANGE, inClimb],
  // over that top (or the loop below), the most the velocity the ship is seen at changes in a second, px/s² (0: no limit, as it was). Above 0 and under 600 flies
  // as 600: held to less, the ship cannot follow its way, runs into the edge of its canvas and stops there
  '--rocket-over-push': [1140, 0, 2400, RANGE, inClimb],
  // that limit is lower right after the parting, where the sideways curve swings out hardest, and rises to it over the first 0.55 s (1: 40 % lower at the parting;
  // 0: the same all the way, as it was)
  '--rocket-push-ease': [1, 0, 1, RANGE, inClimb],
  // in a window too short to go over the top in, a loop over the join (core/physics LOOP), times (0: none, as it was)
  '--rocket-over-short': [1, 0, 1, RANGE, inClimb],
  // how high over the catch arms the top of the way up may stand, px (0: half the window, however tall, as it was; a window up to 920 high never reaches it)
  '--rocket-top-most': [460, 0, 1200, RANGE, inClimb],
  // the most the nose leans away from the planet in the first second after the parting, deg (0: as it comes, as it was). The path and the speed are the same
  '--rocket-lean-most': [42, 0, 80, RANGE, inClimb],
  // for a planet low in the window, the way up as one wide curve that never crosses its own path (core/arc WIDE; 0: the loop, as it was)
  '--rocket-wide-arc': [1, 0, 1, SWITCH, inClimb],
  // what makes the catch readable at a reader's size: the ink line round the booster once it is small on the page (in the air, on the barge and in the far tower's
  // arms; 0: none, 1: full ink), and the pad's size under which the tower's lattice is drawn as two rails and a few even rungs on whole pixels (0: never)
  '--rocket-keyline': [0.6, 0, 1, RANGE, inClimb],
  '--rocket-tower-far': [0.7, 0, 1, RANGE, inClimb],
  // the booster's flight home (% of the scripted time), and how far its fall gathers speed on the way down (0: one steady speed from the parting to its brake;
  // 1: slow at first, fastest as its burn lights)
  '--rocket-home-pace': [100, 50, 200, RANGE, inClimb],
  '--rocket-booster-fall': [0.5, 0, 1, RANGE, inClimb],
  // not in a hurry: the fastest the booster turns onto its belly and back upright, deg/s (each turn is given the time that takes, where the fall has it; 0: no limit,
  // the two turns as they were, over 200 on a short fall)
  '--rocket-booster-turn': [150, 0, 300, RANGE, inClimb],
  // nor on its way to the arms: the least time of that way home, s, most of the gain spent on its belly (3: as it was)
  '--rocket-booster-least': [3.8, 3, 5, RANGE, inClimb],
  // how far the booster's grid fins swing to steer (x: at 4 they go from flat squares to thin dark bars as it turns, which is the least a reader can tell at the
  // page's size)
  '--rocket-fin-steer': [4, 0, 6, RANGE, inClimb],
  // the extra turn on a click (1/0)
  '--rocket-booster-flip': [1, 0, 1, FREE, inClimb],
  // the porthole beside the falling booster (flight/boosterCam): 1 opens on the pointer, 0 off (off for now: the fall leaves little time to watch it)
  '--rocket-cam': [0, 0, 1, FREE, inClimb],
  // how many flights in 100 nearly miss, and how many go to the barge
  '--rocket-nearmiss': [20, 0, 100, RANGE, inClimb],
  '--rocket-barge': [35, 0, 100, RANGE, inClimb],
  // the barge floats up with the sea, fading in short of its place, and drifts this far to it, px; on the way out it drifts a little and sinks with the sea
  // (0: as it was, in from the open end and back out to it). Where the sea is narrow or the booster is soon down, it drifts less
  '--rocket-barge-drift': [75, 0, 120, RANGE, inClimb],
  // how strongly the sea answers a landing on the barge, the mast's lamp with it (0: not at all), and how large that lamp is lit (x its drawn size).
  // (The sea and the pad's stage have no `world`: each reads its own when it starts, flight/sea and stage/padStage)
  '--rocket-sea-react': [1, 0, 2, RANGE, inClimb],
  '--rocket-sea-lamp': [1.5, 0.5, 2.5, RANGE, inClimb],

  /* ---- orbit: the chase and what happens round the planet ---- */
  '--rocket-stiff': [12, 1, 30, FREE, inOrbit],
  '--rocket-damp': [4.5, 0.5, 12, FREE, inOrbit],
  '--rocket-grav': [1400, 400, 3000, FREE, inOrbit],
  '--rocket-drag': [0.4, 0, 2, FREE, inOrbit],
  '--rocket-rcs': [1500, 300, 4000, FREE, inOrbit],
  '--rocket-main': [6500, 2000, 12000, FREE, inOrbit],
  '--rocket-vmax': [380, 100, 900, FREE, inOrbit],
  '--rocket-ramp': [1.1, 0.2, 4, FREE, inOrbit],
  '--rocket-cough': [1, 0, 3, FREE, inOrbit],
  '--rocket-band': [22, 4, 80, FLOOR, inOrbit],
  '--rocket-burn-gap': [2.5, 0.2, 8, FLOOR, inOrbit],
  '--rocket-hop': [80, 0, 400, FLOOR, inOrbit],
  '--rocket-brk-ratio': [1.6, 1, 4, RANGE, inOrbit],
  '--rocket-elegance': [0.7, 0, 1, RANGE, inOrbit],
  '--rocket-flip-t': [850, 150, 2000, RANGE, inOrbit],
  '--rocket-thr-ramp': [200, 10, 600, RANGE, inOrbit],
  '--rocket-orbit': [1, 0, 3, FLOOR, inOrbit],
  '--rocket-orbit-speed': [0.9, 0.1, 3, RANGE, inOrbit],
  '--rocket-moon-clear': [22, 0, 60, FLOOR, inOrbit],
  '--rocket-shy': [90, 0, 250, FREE, inOrbit],
  '--rocket-dart': [1, 0, 3, FREE, inOrbit],
  // the 3D flier's switches
  '--rocket-3d-bank': [1, 0, 1, FREE, inOrbit],
  '--rocket-3d-depth': [1, 0, 1, FREE, inOrbit],
  '--rocket-3d-scale': [1, 0, 1, FREE, inOrbit],
  '--rocket-3d-park': [0.55, 0, 1, RANGE, inOrbit],
  '--rocket-3d-floor': [12, 4, 30, RANGE, inOrbit],
  '--rocket-3d-fade': [0, 0, 1, FREE, inOrbit],
  // the turn up over the poles (core/orbit): how much of its roll the ship shows as it makes it (1: the drawn 68 degrees; 0: the change comes unannounced), and 1
  // to bring its first pass in close, in front of the ring
  '--rocket-polar-turn': [1, 0, 1.3, RANGE, inOrbit],
  '--rocket-polar-close': [0, 0, 1, SWITCH, inOrbit],
  // on a long stay the orbit goes back and turns up over the poles once more, at the soonest this long after the first, s: announced, after a quiet stretch,
  // with the satellites' story over and nothing left round the planet (0: one turn a flight, as it was)
  '--rocket-turn-again': [60, 0, 240, RANGE, inOrbit],
  // quiet laps: how fast the ship rolls out from its home angle and back on a quiet lap, in clear view with nothing out and nothing due (deg/s; 0: it
  // keeps its window toward us, as it was), how far out it rolls (deg: at 35 the window stays in sight while it waits out there; up to 50, where on part
  // of the lap the window goes out of sight for that wait), whether it rocks its wings when a page has come to rest at its end
  // (0: it does not; 1: once a visit; 2: once for each page, by its path), and how plainly the thruster puffs of that salute and of the turn out of orbit show: darker, larger and longer-lived (0: as pale
  // and small as every other thruster puff)
  '--rocket-orbit-roll': [28, 0, 40, RANGE, inOrbit],
  '--rocket-orbit-reach': [35, 0, LAP_MOST, RANGE, inOrbit],
  // the least seconds the roll is at rest at its reach: one begins only where the way out, that wait and the way home all fit in the clear view, and it begins
  // as the ship comes into view (0: no wait is kept, and it begins half a second into the view, as it did)
  '--rocket-orbit-dwell': [0.5, 0, 4, RANGE, inOrbit],
  // quiet laps are dealt (core/arc lapDeal): each takes one of three cards, the roll, a look at the planet, a lap of rest, none again until all three have
  // come, and the hull never makes the same move twice running (0: every quiet lap rolls, as it did); the least seconds between the end of one and the next
  // (0: none, as it was); how far the nose turns toward the planet on the look, deg, the porthole opening wide with it (0: no look, the deck is the roll
  // and the rest), and the seconds it waits there before it turns back. A wider or longer look needs a longer clear view, so fewer laps have room for one
  '--rocket-lap-deck': [1, 0, 1, SWITCH, inOrbit],
  '--rocket-lap-rest': [25, 0, 120, RANGE, inOrbit],
  '--rocket-lap-look': [18, 0, 24, RANGE, inOrbit],
  '--rocket-lap-look-hold': [0.6, 0, 4, RANGE, inOrbit],
  // a flight's first quiet lap is dealt the roll or the look where there is room for either, and a lap of rest only from the second deal (0: any of the three)
  '--rocket-lap-first': [1, 0, 1, SWITCH, inOrbit],
  '--rocket-salute': [2, 0, 2, RANGE, inOrbit],
  '--rocket-bottom': [150, 0, 600, FREE, inOrbit],
  '--rocket-puff-mark': [1, 0, 1.5, RANGE, inOrbit],
  // the gear's jobs: 1 has the dish follow a passing satellite, the probe visit a moon and the arm look over a wear mark where there is one (0: they work as they did
  // without); which of the three the hatch puts out (rocketParts3d); the chance that the satellites, once out, pass a signal on from the dish back to the porthole,
  // and how many times longer each light of that relay stays on than recorded (1: as recorded)
  '--rocket-gear-jobs': [1, 0, 1, SWITCH, inOrbit],
  '--rocket-relay': [35, 0, 100, RANGE, inOrbit],
  '--rocket-relay-hold': [4, 1, 6, RANGE, inOrbit],
  // the satellites: how much harder the first rock's strike flashes than the rest (0: as the rest), and one satellite in this many catches the light as its panels open (0: none)
  '--rocket-strike': [1, 0, 2, RANGE, inOrbit],
  // how heavy the ring of that first strike is drawn (1: the closed band it was; lower, a thinner line in six strokes round the same circle, 0.4 a line of about
  // a px and a half; 0: no ring, the white flash alone), and the wreckage's ink (sats3d): how far its plain shards are drawn paler than the near ink they were (0: as
  // they were; 1: the hull's dark shade is lifted from them, a silver shard's shade side is the satellite body's grey, a quarter of a burst is black where half was,
  // and every plain shard has gone to paper by its end; the piece that comes for the ship and the pieces that show what broke keep their ink)
  '--rocket-strike-ring': [0.4, 0, 1, RANGE, inOrbit],
  '--rocket-wreck-tone': [0.7, 0, 1, RANGE, inOrbit],
  '--rocket-glint': [5, 0, 50, RANGE, inOrbit],
  // what a cloud of wreckage brings the ship is dealt from a deck (core/swarm dealFate), a card to a cloud: the weight of the card that ends the ship (0: it never
  // comes; 100: no deck, the first cloud of a page load goes for the ship as it did before there was one) and of the one that sends a piece by close (0: never);
  // `dodge` (how often the ship tries to step aside from the piece that comes for it; 0: never, it is always struck; one try in five pushes too little and is struck
  // all the same) and `salvage` (a ship which outlives a broken satellite goes for one of its panels) are the weights of the other two, and how many of the salvage
  // tries in 100 miss. And the seconds of clear view a ship must have ahead before the piece that ends it with no step aside sets off (0: no wait, as it was)
  '--rocket-loss': [50, 0, 100, RANGE, inOrbit],
  '--rocket-near-pass': [50, 0, 100, RANGE, inOrbit],
  '--rocket-dodge': [60, 0, 100, RANGE, inOrbit],
  '--rocket-salvage': [50, 0, 100, RANGE, inOrbit],
  '--rocket-salvage-miss': [30, 0, 100, RANGE, inOrbit],
  // of the clouds whose piece goes by the ship (the near pass and the step aside), how many in 100 still leave a panel to go after once it has gone by, on a
  // flight that has had no salvage yet. The card for a salvage alone is a third of the clouds a ship sees, and a flight sees one cloud. (0: that card only, as it was)
  '--rocket-salvage-late': [45, 0, 100, RANGE, inOrbit],
  '--rocket-hit-view': [2.5, 0, 5, RANGE, inOrbit],
  // the acts play whole. The seconds the piece that ends the ship with no step aside is seen coming: it is taken from far enough off to be watched, flies in to
  // the hull in that time, the porthole opens wide at it, no other piece can strike meanwhile, and the ship's own gear stays in while rocks and a fresh cloud are
  // about (0: as it was, the nearest piece and whichever is first within reach, at once). And the seconds the long idle's call home may wait for a job of the
  // gear's that has begun (0: it does not wait, as it was; either way a relay is begun only where the call leaves room for the whole of it)
  '--rocket-hit-lead': [2.5, 0, 4, RANGE, inOrbit],
  '--rocket-act-hold': [0, 0, 12, RANGE, inOrbit],
  // long stays and return visits (core/orbit mayEncore, firstOpens, flightDeal). How many batches of satellites one flight may have: a second comes only into
  // an empty orbit, a minute and a half at the least after the last thing that went on there, and its cloud takes the deck's next card (1: one a flight, as it
  // was). What the first flight of a page load opens with: 0 the satellites on every load, as it was; 1 by the calendar day; 2 by the page's path; 3, as shipped,
  // by the page's path too, from other bits of it than its world is drawn from, so that every world opens either way (nothing is kept from load to load for any).
  // And how far each flight's wait for its first gear may go past the 2.4 s it was, toward 12 s (0: 2.4 s on every flight)
  '--rocket-batches': [1, 1, 3, RANGE, inOrbit],
  '--rocket-opens': [3, 0, 3, RANGE, inOrbit],
  '--rocket-wait-jitter': [1, 0, 1, RANGE, inOrbit],
  // how many passes in a row a small change of orbit may wait while a look or a roll a host cued is to come or under way, or the dish, the probe or the arm is
  // out (core/orbit orbitWaits; 0: it comes when it is due, as it did). And whether a cloud of wreckage that ends before anything of its card came to pass puts
  // the card back for the next one (0: only the ship's end goes back, as it did)
  '--rocket-burn-waits': [2, 0, 4, RANGE, inOrbit],
  '--rocket-card-keep': [1, 0, 1, SWITCH, inOrbit],
  // what was promised is seen (core/orbit satsWait, flightDeal; core/asks callWaits). Whether a flight that opens with its satellites has them 20 s into the
  // slow orbit and its ship's own gear after them, about 45 s in (0, as shipped: the satellites at 40 s, the gear first, as it was). And the seconds the long
  // idle's call home may wait for a cue the flight has accepted that has not begun or is under way (0: it does not wait, as it was)
  '--rocket-sats-first': [0, 0, 1, SWITCH, inOrbit],
  '--rocket-ask-hold': [60, 0, 120, RANGE, inOrbit],
  // the piece that ends the ship is one a reader sees. The least it is drawn across when it strikes, px at 1x (0: any piece; with none big enough the strike
  // waits for one); whether a piece that comes for the ship is drawn in the full ink while it does (0: only darkened as it was); how far the piece seen coming
  // flies a way of its own to where the ship will be, so that it is the piece that closes most of the way between the two (0: it is drawn onto the ship
  // wherever that goes, as it was); and the fastest it moves on that way, in the ship's own fastest pace over that time (0: no limit). All 0: as it was.
  // The wait for such a piece has an end: held back this many seconds with pieces about and none fit, the strike takes the largest piece that has a fair
  // way, or with none the largest in reach, on a way of its own and at the same pace (0: it waits for as long as it takes, as it was, and a cloud that
  // never has a fit piece ends no ship)
  '--rocket-hit-size': [6, 0, 10, RANGE, inOrbit],
  '--rocket-hit-hold': [8, 0, 30, RANGE, inOrbit],
  '--rocket-hit-ink': [1, 0, 1, SWITCH, inOrbit],
  '--rocket-hit-way': [1, 0, 1, RANGE, inOrbit],
  '--rocket-hit-pace': [2, 0, 3, RANGE, inOrbit],
  // and it is told from the pieces round it without a colour (core/motionLines, sats3d): a few fine strokes of ink trail a piece that comes for the ship,
  // along its way, in over the first of it and gone with the piece at the strike (how strongly they are drawn; 0: none), each as long as the piece goes in
  // this many seconds, so a slow piece has short ones (0: none); and the pieces that lie between it and the ship are drawn this far toward paper while it
  // comes (0: as they were). The piece that goes by close and the one the ship steps aside from have the same. All 0: as it was
  '--rocket-hit-lines': [1, 0, 1, RANGE, inOrbit],
  '--rocket-hit-line-len': [0.4, 0, 1, RANGE, inOrbit],
  '--rocket-hit-pale': [0.5, 0, 1, RANGE, inOrbit],
  // how far the porthole's iris shuts for a moment as a dodge's alarm begins before it opens wide (0: it only opens)
  '--rocket-dodge-flinch': [1, 0, 1, RANGE, inOrbit],
  // the saucer's chance per flight (%, 0 = off)
  '--rocket-alien': [0, 0, 100, RANGE, inOrbit],

  // in view the ship in orbit is never seen faster than its top speed: the quick parts of a lap are kept to where it is out of sight (0: as it was)
  '--rocket-seen-cap': [1, 0, 1, SWITCH, inOrbit],

  /* ---- home: the call home and the landing ---- */
  '--rocket-idle': [30000, 0, 120000, FREE, inHome],
  '--rocket-stay': [15000, 0, 60000, FREE, inHome],
  '--rocket-home': [150, 0, 400, FREE, inHome],
  // the turn out of orbit when it is called home, ms (on a pointer's call it takes 450/700 of this): a retro puff, the speed it came round at bent into the fall with
  // no step, the nose turned belly first at an unhurried rate (core/physics DEORBIT.turn), and the glow of the fall coming in late and slowly (0: none of it, it drops at once
  // as it did). The colour of that glow beside the hull is the stylesheet's (--rocket-plasma-warm)
  '--rocket-deorbit': [700, 0, 2000, RANGE, inHome],
  // the light on the ship's hull: the heat of a flight home that cools into its mark, the hull coming out of the planet's shadow a surface at a time, and the two
  // faint passing things (0: none of it, the ship lit and marked as it was without; under 1 fainter, up to 2 a hotter glow)
  '--rocket-hull-light': [1, 0, 2, RANGE, inHome],
  // called home out of an orbit with little room under it: the pull (px/s²) that bends the speed it came round at into one arch down to the fall's speed, the way
  // across planned once to end over the pad (core/physics ARCH; 0: the way down it had, which all but stops and then darts across). Above 0 and under
  // 100 flies as 100: a gentler pull left it hanging, seconds slower on the way
  '--rocket-low-arch': [140, 0, 400, RANGE, inHome],
  // called home while going out past the window's right edge over the top of the far side, it leaves from there (core/orbit orbitLeavesOver; 0: it goes round to
  // the near side first, as it did)
  '--rocket-home-over': [1, 0, 1, SWITCH, inHome],
  '--rocket-arch-way': [61, 0, 120, RANGE, inHome], // the least speed across it takes over the top of that arch, px/s (0: what it had)
  // called back by a scroll from just over the catch arms, it climbs straight out to where its orbit takes it, no faster than its top speed and with its nose turned
  // at the unhurried rate (0: the transfer or climb it had, which with the page at its end swung the nose round or went too fast)
  '--rocket-go-up': [1, 0, 1, SWITCH, inHome],
  // no hitch where one part of the flight hands over to the next: back in orbit, the orbit's swing gathers from rest, and the first frame home keeps the beat of
  // the frames before it (0: as it was)
  '--rocket-handover': [1, 0, 1, SWITCH, inHome],
  // called home while still braking on its first lap, the nose is held to the unhurried rate (0: it swings back at over 400 deg/s, as it did)
  '--rocket-call-turn': [1, 0, 1, SWITCH, inHome],
  // the belly-first fall of a way home gathers speed as it goes down, from 0.9 to 1.5 times the speed it had, and never past the speed the flip after it builds to
  // (core/physics GATHER; 0: one speed all the way, as it was)
  '--rocket-fall-gather': [1, 0, 1, RANGE, inHome],
  // the fastest the nose swings as the ship turns upright over the pad, deg/s, gathered at the rate the turn out of orbit gathers its own (0: as it was, about 250)
  '--rocket-flip-turn': [170, 0, 600, RANGE, inHome],
  // a way home called off by a scroll shows why it speeds up: the orbit pulls gently until the nose is round to where it is going and the flame lights from 40 degrees
  // off it, and where the orbit has no burn of its own a short small one is lit (0: as it was)
  '--rocket-go-aim': [1, 0, 1, SWITCH, inHome],
  '--rocket-fallt': [5, 0.5, 10, FREE, inHome],
  '--rocket-fliph': [240, 60, 500, FREE, inHome],
  // how much faster than its belly-first fall the ship may be going when its landing burn lights (1: no faster, and a longer burn; the burn itself only ever slows it)
  '--rocket-burn-drop': [1.6, 1, 3, RANGE, inHome],
  // how evenly the landing burn sheds the ship's speed: 0 holds the speed it lit at until the last stretch and brakes there, as it did; 1 is one even slow-down
  // from the light to the touch; between, a shorter hold and a longer brake
  '--rocket-burn-even': [1, 0, 1, RANGE, inHome],
  // how the smoke of the landing burn leaves the ship: 1, with the ship's own fall on top of its own and pushed off the axis as the burn goes on, so the
  // ship does not fall through it; 0, as it was, at 30 to 70 px/s whatever the ship does
  '--rocket-burn-smoke': [1, 0, 1, RANGE, inHome],
  // how each puff of the landing burn is painted: 1, soft vapour, the smoke grey fading to clear and 1.7 times as wide, so no round outline shows; 0, a
  // flat round, as it was
  '--rocket-burn-soft': [1, 0, 1, RANGE, inHome],
  '--rocket-bounce': [0, 0, 12, FREE, inHome],

  /* ---- sky: the air over the pad and the stars ---- */
  // the clouds, smoke and shock rings of the launch (0: none)
  '--rocket-atmos': [1, 0, 2, RANGE, inSky],
  // over how many px a cloud comes in at the window's right edge, from nothing as its own edge crosses it (0: it is cut by the window, as it was)
  '--rocket-cloud-edge': [24, 0, 120, RANGE, inSky],
  // the two birds that now and then cross the low sky while the rocket stands parked: their chance per parked spell (%, 0 = off), and how large they are drawn
  // (x; 1 is the size they were recorded at)
  '--rocket-birds': [15, 0, 100, RANGE, inSky],
  '--rocket-bird-size': [1.5, 0.5, 2.5, RANGE, inSky],

  /* ---- host: what a page decides for the whole thing ---- */
  '--rocket-minw': [768, 320, 1920, FREE, inHost],
  // a page that fits the window has no scroll range: 0 and nothing flies there; 1 and it does, round a planet that stands at a set height (`SHORT_AT`)
  '--rocket-short-page': [0, 0, 1, SWITCH, inHost],
  '--rocket-3d': [1, 0, 1, FREE, inHost],
  // even frames: 1 draws the ship where it is at the frame's own time, between two of its physics steps (flight/draw `leadTo`); 0 draws it at its last whole
  // step, as it was, so a steady ship moves a quarter more or less from one frame to the next
  '--rocket-smooth': [1, 0, 1, SWITCH, inHost],
  // the headings and sections a host marks `data-rocket-cue` ask for their act as the reader reaches them (flight/sections; 0: the attributes are ignored)
  '--rocket-section-cues': [1, 0, 1, SWITCH, inHost],

  /* ---- planet ---- */
  // the planet's way in on even frames: 1 reads it at the frame's own time, as the ship is drawn (flight/draw `arcLead`); 0 reads it at the flight's last whole
  // step, as it was, so it comes on a quarter more or less from one frame to the next
  '--target-even': [1, 0, 1, SWITCH, inPlanet],
} satisfies Record<string, Cells>;

/** The sky's, the page end's and the worlds' rows: what `readSky`, `readPageEnd` and `readWorlds` read (the planet and the star field call them). */
const SKY_ROWS = {
  /* ---- orbit: the chase and what happens round the planet ---- */
  // how strong the planet's reflection on the ship's steel is (read with the sky's small things)
  '--rocket-echo': [1, 0, 1, RANGE, inOrbit],

  /* ---- sky: the air over the pad and the stars ---- */
  // how far the star the ship passes in front of brightens, and the far meteor's chance in a flight with a long quiet orbit (%)
  '--stars-pass': [1, 0, 1, RANGE, inSky],
  '--stars-meteor': [20, 0, 100, RANGE, inSky],

  /* ---- planet: the planet that stands in for the scrollbar (read by ScrollTarget with its layout) ---- */
  // how far the planet's light follows the reader down the page (0 is the fixed --target-light), and how dark the moons' shadows on the planet are
  '--target-day': [1, 0, 1, RANGE, inPlanet],
  '--target-moon-shadow': [1, 0, 1.25, RANGE, inPlanet],
  // the planet where its night is widest, at the end of a page (readPageEnd): the flat half-tone step its day ends in, where it used to end in one crisp line (how
  // wide the step is; 0: the line), and how far the moons' night side is taken back from ink, so that the ship is the one near-black shape beside the planet (0: the
  // night as it was)
  '--target-day-edge': [0.6, 0, 1, RANGE, inPlanet],
  '--target-moon-night': [0.6, 0, 1, RANGE, inPlanet],
  // how much of the far pad's place over the corner button the moons' orbits keep clear of (1: all of it, 0: the button alone, as it was; farPadPlace)
  '--target-pad-keep': [1, 0, 1.5, RANGE, inPlanet],
  // the worlds' two switches: 1 gives each page a planet of its own (0, as shipped: the first world everywhere), and one world held on every page by its
  // number from 0 (below 0: none held)
  '--target-worlds': [0, 0, 1, SWITCH, inPlanet],
  '--target-world': [-1, -1, 4, RANGE, inPlanet],
} satisfies Record<string, Cells>;

/** The rows read where they are used: no reader here takes them, so no page carries them. */
const OWN_ROWS = {
  /* ---- pad: the rocket standing on the button ---- */
  // the button's own entrance (the stylesheet's, each time the button comes in; its easing, --rocket-pill-ease, is not a number and has no row)
  '--rocket-pill-t': [700, 0, 3000, FREE, inPad],
  '--rocket-pill-delay': [180, 0, 2000, FREE, inPad],
  '--rocket-label-t': [260, 0, 2000, FREE, inPad],
  '--rocket-label-at': [0.5, 0, 1, FREE, inPad],
  '--rocket-fade-t': [200, 0, 2000, FREE, inPad],

  /* ---- orbit: the chase and what happens round the planet ---- */
  '--rocket-deploy': [0, 0, 3, FREE, inOrbit],

  /* ---- home: the call home and the landing ---- */
  '--rocket-plasma-warm': [1, 0, 1, RANGE, inHome],

  /* ---- host: what a page decides for the whole thing ---- */
  // the seconds a step of a flight plan is given before it is skipped (./remote `fly`, read as a plan starts; 0: plans are ignored)
  '--rocket-plan-wait': [60, 0, 300, RANGE, inHost],

  /* ---- sky: the air over the pad and the stars ---- */
  '--stars-on': [1, 0, 1, SWITCH, inSky],
  '--stars-density': [1.2, 0, 4, FLOOR, inSky],
  '--stars-fall': [1, 0.2, 3, FLOOR, inSky],
  '--stars-twinkle': [1, 0, 4, FLOOR, inSky],
  '--stars-parallax': [1, 0, 4, FLOOR, inSky],

  /* ---- planet: the planet that stands in for the scrollbar (read by ScrollTarget with its layout) ---- */
  '--target-size': [92, 40, 200, FREE, inPlanet],
  '--target-show': [40, 5, 100, RANGE, inPlanet],
  '--target-scale': [3, 0, 20, RANGE, inPlanet],
  '--target-follow': [9, 0.5, 30, FLOOR, inPlanet],
  '--target-in': [700, 1, 3000, FLOOR, inPlanet],
  '--target-out': [450, 1, 3000, FLOOR, inPlanet],
  '--target-drift': [3, 0, 20, FLOOR, inPlanet],
  '--target-drift-speed': [1, 0, 5, FLOOR, inPlanet],
  '--target-spin': [3, 0, 30, FLOOR, inPlanet],
  '--target-spin-gain': [1, 0, 5, FLOOR, inPlanet],
  '--target-churn': [1, 0, 5, FLOOR, inPlanet],
  '--target-approach': [1, 0, 1, SWITCH, inPlanet],
  '--target-approach-near': [1.7, 1, 2.5, RANGE, inPlanet],
  '--target-approach-far': [1, 0.6, 1.5, RANGE, inPlanet],
  '--target-approach-curve': [0.5, 0, 1, RANGE, inPlanet],
  '--target-light': [35, 0, 90, RANGE, inPlanet],
  '--target-toon': [3, 2, 8, RANGE, inPlanet],
  '--target-ring-tilt': [15, 3, 45, RANGE, inPlanet],
  '--target-ring-contrast': [1, 0, 1.5, RANGE, inPlanet],
  '--target-ring-solid': [0.7, 0, 1, RANGE, inPlanet],
  // how much paper is laid under the ring where a moon is behind it, so that the moon shows faintly through the bands (0: the bands over the moon itself, as
  // it was; a moon in front of the ring is not touched)
  '--target-ring-over-moon': [0.7, 0, 1, RANGE, inPlanet],
  // the ring's shadow on the planet: its edges are softened over this many times the reach of one pixel, so that a thin band does not break into dots (0: the
  // fixed, fine edge as it was)
  '--target-shadow-soft': [0.8, 0, 2, RANGE, inPlanet],
  // the host's colours changed while the page is open: how long the planet, the ship, the satellites and the stars take to the new ones, ms (0: at once)
  '--target-ink-fade': [400, 0, 2000, RANGE, inPlanet],
  '--target-3d-line': [0.6, 0, 1, RANGE, inPlanet],
  '--target-3d-persp': [1, 0, 1, SWITCH, inPlanet],
  '--target-3d-tilt': [1, 0, 1, SWITCH, inPlanet],
  '--target-3d-term': [1, 0, 1, SWITCH, inPlanet],
  '--target-3d-shadow': [1, 0, 1, SWITCH, inPlanet],
  '--target-3d-limb': [1, 0, 1, SWITCH, inPlanet],
  '--target-3d-glint': [1, 0, 1, SWITCH, inPlanet],
  '--target-band-mix': [55, 8, 96, FREE, inPlanet],
  '--target-band-light': [12, 0, 100, FREE, inPlanet],
  '--target-moons': [1, 0, 1, SWITCH, inPlanet],
  '--target-moon-size': [9, 3, 20, RANGE, inPlanet],
  '--target-orbit-in': [60, 50, 72, RANGE, inPlanet],
  '--target-orbit-out': [92, 80, 100, RANGE, inPlanet],
  '--target-moon-tilt': [26, 0, 55, RANGE, inPlanet],
  '--target-orbit-speed': [1, 0, 5, FLOOR, inPlanet],
  '--moon-blast-count': [16, 12, 20, RANGE, inPlanet],
  '--moon-blast-force': [1, 0.2, 3, RANGE, inPlanet],
  '--moon-reform': [12, 3, 60, RANGE, inPlanet],
  '--target-orbit-clear': [6, 0, 80, RANGE, inPlanet],
  '--target-button-clear': [6, 0, 40, RANGE, inPlanet],
  '--target-button-fade': [12, 0, 60, RANGE, inPlanet],
  '--target-button-lead': [160, 0, 600, RANGE, inPlanet],
  '--target-marks': [2, 0, 2, RANGE, inPlanet],
  // the marks while the ship is home on a scrolled page: they stay, with a tick where the planet would stand (0: there only with the planet, as it was)
  '--target-marks-rest': [1, 0, 1, SWITCH, inPlanet],
  '--target-mark-len': [10, 2, 40, RANGE, inPlanet],
  '--target-mark-lead': [0.25, 0, 0.5, RANGE, inPlanet],
  '--target-mark-hold': [150, 0, 2000, FREE, inPlanet],
  '--target-mark-fade': [180, 0, 2000, FREE, inPlanet],
  // the worlds told apart by their outlines, each ring turned its own way (0: the five as first made, all turned alike). The first world is the same either way.
  '--target-world-apart': [1, 0, 1, SWITCH, inPlanet],
  // some of those worlds' own small acts on a quiet lap, once a flight: a ring that tips to edge-on, a storm in the pink, a bright sweep on a ring (0: none)
  '--target-world-act': [1, 0, 1, SWITCH, inPlanet],
  // the pink band's spot and pale clouds keep their width by the body's own latitude, so that a band moved up to a pole draws them round (0: by the band's)
  '--target-pole-true': [1, 0, 1, SWITCH, inPlanet],

  /* ---- host: what a page decides for the whole thing ---- */
  '--target-3d': [1, 0, 1, SWITCH, inHost],
  // the paints made ahead of the first flight (flight/prime): 0 none, 1 while the page is at rest, 2 whatever is moving; and the host's hold on them
  '--rocket-prime': [1, 0, 2, FREE, inHost],
  '--rocket-busy': [0, 0, 1, FREE, inHost],
  // a video playing in view is waited for as long as it plays: each paint would stop it for a moment. A loop never stops, and a page that has one gets no
  // paints ahead of its first flight; its host may say that it is waited for this long and no longer, and the paints are then made under it, further apart
  '--rocket-prime-wait': [0, 0, 10000, FREE, inHost],
} satisfies Record<string, Cells>;
export type TuneName = keyof typeof FLIGHT_ROWS | keyof typeof SKY_ROWS | keyof typeof OWN_ROWS;

/** The names of the three tables, by who reads them. */
export const tuneNames = () => ({ flight: Object.keys(FLIGHT_ROWS), sky: Object.keys(SKY_ROWS), own: Object.keys(OWN_ROWS) });
/** One row by its property's name. */
export const tuneRow = (name: string): TuneLimits | undefined => {
  for (const rows of [FLIGHT_ROWS, SKY_ROWS, OWN_ROWS] as Record<string, Cells>[]) {
    if (!Object.hasOwn(rows, name)) continue;
    const [def, min, max, hold, group] = rows[name]!;
    return { name, def, min, max, hold: HOLDS[hold]!, group: TUNE_GROUPS[group]! };
  }
  return undefined;
};
const held = (hold: number, min: number, max: number, x: number) => (hold === RANGE ? clamp(x, min, max) : hold === FLOOR ? Math.max(min, x) : hold === SWITCH ? (x >= 0.5 ? 1 : 0) : x);
/** A value as the code takes it: held to the row's range as its `hold` says. */
export const tuneHeld = (r: Pick<TuneLimits, 'min' | 'max' | 'hold'>, x: number) => held(HOLDS.indexOf(r.hold), r.min, r.max, x);
/**
 * Whether the planet has to be told of a change to this property: it reads its own values with its layout, not on a clock, so a host that sets one sends
 * the planet's `resnapEvent` after (the pad's far size is one of them, the moons keeping clear of the far pad's place by it, and so is the switch for a page with no scroll range). The flight reads its tune again every
 * half second it is up and the star field a few times a second: those need nothing.
 */
export const tuneResnaps = (name: string) => /^--(target|moon)-/.test(name) || name === '--rocket-echo' || name === '--stars-pass' || name === '--stars-meteor' || name === '--rocket-pad-far' || name === '--rocket-short-page';

/*
 * The one width the flight, the pad, the planet and the button's styles go by: `--rocket-minw`, 768 unless the page says. The stylesheet's media queries
 * ask for 768 px, since a media query cannot read a property; where the property gives another answer in a window with a mouse, <html> says so in
 * `data-rocket-room`: "on" (under 768 px and wide enough) or "off" (768 px or more and not wide enough). At 768 no mark is written at all.
 */
/** Under this many px the air and the planet keep off more of the page, no sea is laid by the button, and there is no star field. */
export const NARROW = 768;
const holds = (width: number) => matchMedia(`(min-width: ${width}px) and (hover: hover)`).matches;

/** Reads the limit (`read`, or `--rocket-minw` on `root`), writes the mark it calls for, and returns the limit. */
export function markRoom(root: Element = document.documentElement, read?: number): number {
  const asked = read ?? (typeof getComputedStyle === 'function' ? parseFloat(getComputedStyle(root).getPropertyValue('--rocket-minw')) : Number.NaN);
  const limit = Number.isFinite(asked) ? asked : NARROW;
  const room = limit !== NARROW && holds(limit);
  if (limit === NARROW || room === holds(NARROW)) root.removeAttribute?.('data-rocket-room');
  else if (root.getAttribute?.('data-rocket-room') !== (room ? 'on' : 'off')) root.setAttribute?.('data-rocket-room', room ? 'on' : 'off');
  return limit;
}

/**
 * `query`, which asks for 768 px, with the page's limit in that place: a media query list that also follows a limit changed by the next resize.
 * The limit is read when this is called and on a resize while somebody listens. A query that does not ask for 768 px comes back as it is.
 */
export function flyMedia(query: string): MediaQueryList {
  const at = `(min-width: ${NARROW}px)`;
  if (!query.includes(at)) return matchMedia(query);
  const ask = () => { const limit = markRoom(); return { limit, list: matchMedia(query.replace(at, `(min-width: ${limit}px)`)) }; };
  let now = ask(), was = false;
  const heard = new Set<() => void>();
  const tell = () => { const is = now.list.matches; if (is === was) return; was = is; for (const f of [...heard]) f(); };
  const resized = () => {
    const next = ask();
    if (next.limit !== now.limit) { now.list.removeEventListener('change', tell); now = next; now.list.addEventListener('change', tell); }
    tell();
  };
  const q = {
    get matches() { return now.list.matches; },
    media: query,
    addEventListener(_type: string, f: () => void) {
      if (!heard.size) { was = now.list.matches; now.list.addEventListener('change', tell); addEventListener('resize', resized); }
      heard.add(f);
    },
    removeEventListener(_type: string, f: () => void) {
      if (!heard.delete(f) || heard.size) return;
      now.list.removeEventListener('change', tell); removeEventListener('resize', resized);
    },
  };
  return q as unknown as MediaQueryList;
}

/** Whether the page has a scroll range for the planet to stand in for: under a few px there is no thumb to chase. */
export const pageScrolls = (sh: number, vh: number) => sh > vh + 4;
/** Whether the ship flies on a page: one that scrolls, and one that fits the window where `--rocket-short-page` is on. */
export const pageFlies = (sh: number, vh: number, shortPage: number) => pageScrolls(sh, vh) || shortPage >= 0.5;
/** Where the planet stands on a page it flies on that cannot scroll: this far down the window, as a share of its height. */
export const SHORT_AT = 0.4;

type Read = (name: string, d: number) => number;
/** One value read through `n` (the host reads the custom property; the fallback is the shipped one) and held as its row says: the flight's, and the sky's. */
const take = (n: Read, name: keyof typeof FLIGHT_ROWS) => { const c: Cells = FLIGHT_ROWS[name]; return held(c[3], c[1], c[2], n(name, c[0])); };
const takeSky = (n: Read, name: keyof typeof SKY_ROWS) => { const c: Cells = SKY_ROWS[name]; return held(c[3], c[1], c[2], n(name, c[0])); };

/**
 * The shipped values of the flight's tune, under the short names the flight knows them by: the defaults of its rows, written out, so that code which
 * needs one of them (the pad's stage, the booster's wear) carries that number and not the table.
 */
export const DEFAULTS = {
  size: 24, minW: 768, stiff: 12, damp: 4.5,
  flame: 1, cough: 1, smoke: 1,
  grav: 1400, drag: 0.4, rcs: 1500, main: 6500,
  fallT: 5, flipH: 240, bounce: 0,
  idle: 30000, stay: 15000, home: 150, bottom: 150, shy: 90, dart: 1,
  vmax: 380, ramp: 1.1, spool: 3,
  moonClear: 22,
  towerDelay: 600, towerDur: 520, stowDelay: 600,
  padScale: 0.86, growT: 1100,
  roll: 1, rollT: 800, rollDelay: 1400,
  vapor: 1, vaporRate: 3, vaporFade: 1000,
  dwell: 2500, countT: 800, grace: 1000, towerPre: 450,
  band: 22, burnGap: 2.5, orbit: 1, hop: 80, brkRatio: 1.6,
  elegance: 0.7, flipT: 850, thrRamp: 200,
  flameDecay: 550, orbSpd: 0.9,
  stageAt: 4000, stageUp: 225, padFar: 0.55, swell: 0.7, lean: 5,
  cloudEdge: 24, bow: 75, atmos: 1, stageLead: 300, homePace: 100,
  reuse: 5, nearMiss: 20, barge: 35, boosterFlip: 1, launchZoom: 1,
  polarTurn: 1, polarClose: 0, turnAgain: 60,
  cam: 0,
  crew: 50, crewJobs: 1, crewBack: 1, alien: 0,
  deluge: 1, frost: 1,
  hullLight: 1,
  finSteer: 4, stageLight: 1,
  flameLooks: 1, cooling: 1,
  stageGlint: 1, coolHold: 2.4, coolTint: 0.8, dodgeFlinch: 1,
  flameHeart: 0.7, fan: 1, stern: 1,
  flameClose: 0.7, plumeBell: 1,
  birds: 15, birdSize: 1.5, relayHold: 4,
  seaReact: 1, truckLoad: 1, seaLamp: 1.5,
  keyline: 0.6, towerFar: 0.7,
  flameFlick: 1, flameCore: 0.62, flameParts: 1,
  strike: 1, glint: 5, dodge: 60,
  gearJobs: 1, relay: 35,
  salvage: 50, salvageMiss: 30, salvageLate: 45,
  burnDrop: 1.6, boosterFall: 0.5,
  loss: 50, nearPass: 50, hitView: 2.5,
  smooth: 1,
  targetEven: 1,
  orbitRoll: 28, orbitReach: 35, salute: 2, puffMark: 1,
  orbitDwell: 0.5, lapDeck: 1, lapRest: 25, lapLook: 18,
  lapLookHold: 0.6, lapFirst: 1,
  deorbit: 700,
  lowArch: 140,
  smokeEdge: 0,
  strikeRing: 0.4, wreckTone: 0.7,
  hitLead: 2.5, actHold: 0,
  batches: 1, opens: 3, waitJitter: 1, burnWaits: 2, cardKeep: 1,
  hitSize: 6, hitInk: 1, hitWay: 1, hitPace: 2,
  hitLines: 1, hitLineLen: 0.4, hitPale: 0.5,
  hitHold: 8,
  truckPace: 2, boosterTurn: 150, boosterLeast: 3.8, bargeDrift: 75,
  noseLead: 1, joinKeep: 0.75, overTop: 1, overPush: 1140, pushEase: 1, topMost: 460, leanMost: 42, overShort: 1, wideArc: 1,
  burnEven: 1, homeOver: 1, archWay: 61, goUp: 1, handover: 1, callTurn: 1, seenCap: 1,
  fallGather: 1, flipTurn: 170, goAim: 1,
  burnSoft: 1, burnSmoke: 1, smokeThin: 1, smokeHeads: 1, smokeColumn: 1, shortPage: 0,
  sectionCues: 1,
  satsFirst: 0, askHold: 60,
};
export type Tune = typeof DEFAULTS;

/** The flight's tune, each value under the short name the flight knows it by. Written out, not built in a loop: the flight reads this object every frame. */
const flightTune = (n: Read): Tune => ({
  size: take(n, '--rocket-size'), minW: take(n, '--rocket-minw'), stiff: take(n, '--rocket-stiff'), damp: take(n, '--rocket-damp'),
  flame: take(n, '--rocket-flame'), cough: take(n, '--rocket-cough'), smoke: take(n, '--rocket-smoke'),
  grav: take(n, '--rocket-grav'), drag: take(n, '--rocket-drag'), rcs: take(n, '--rocket-rcs'), main: take(n, '--rocket-main'),
  fallT: take(n, '--rocket-fallt'), flipH: take(n, '--rocket-fliph'), bounce: take(n, '--rocket-bounce'),
  idle: take(n, '--rocket-idle'), stay: take(n, '--rocket-stay'), home: take(n, '--rocket-home'), bottom: take(n, '--rocket-bottom'), shy: take(n, '--rocket-shy'), dart: take(n, '--rocket-dart'),
  vmax: take(n, '--rocket-vmax'), ramp: take(n, '--rocket-ramp'), spool: take(n, '--rocket-spool'),
  moonClear: take(n, '--rocket-moon-clear'),
  towerDelay: take(n, '--rocket-tower-delay'), towerDur: take(n, '--rocket-tower-dur'), stowDelay: take(n, '--rocket-stow-delay'),
  padScale: take(n, '--rocket-pad-scale'), growT: take(n, '--rocket-grow'),
  roll: take(n, '--rocket-roll'), rollT: take(n, '--rocket-roll-t'), rollDelay: take(n, '--rocket-roll-delay'),
  vapor: take(n, '--rocket-vapor'), vaporRate: take(n, '--rocket-vapor-rate'), vaporFade: take(n, '--rocket-vapor-fade'),
  dwell: take(n, '--rocket-hover-dwell'), countT: take(n, '--rocket-count-t'), grace: take(n, '--rocket-leave-grace'), towerPre: take(n, '--rocket-tower-pre'),
  band: take(n, '--rocket-band'), burnGap: take(n, '--rocket-burn-gap'), orbit: take(n, '--rocket-orbit'), hop: take(n, '--rocket-hop'), brkRatio: take(n, '--rocket-brk-ratio'),
  elegance: take(n, '--rocket-elegance'), flipT: take(n, '--rocket-flip-t'), thrRamp: take(n, '--rocket-thr-ramp'),
  flameDecay: take(n, '--rocket-flame-decay'), orbSpd: take(n, '--rocket-orbit-speed'),
  stageAt: take(n, '--rocket-stage-at'), stageUp: take(n, '--rocket-stage-up'), padFar: take(n, '--rocket-pad-far'), swell: take(n, '--rocket-swell'), lean: take(n, '--rocket-lean'),
  cloudEdge: take(n, '--rocket-cloud-edge'), bow: take(n, '--rocket-bow'), atmos: take(n, '--rocket-atmos'), stageLead: take(n, '--rocket-stage-lead'), homePace: take(n, '--rocket-home-pace'),
  reuse: take(n, '--rocket-reuse'), nearMiss: take(n, '--rocket-nearmiss'), barge: take(n, '--rocket-barge'), boosterFlip: take(n, '--rocket-booster-flip'), launchZoom: take(n, '--rocket-launch-zoom'),
  polarTurn: take(n, '--rocket-polar-turn'), polarClose: take(n, '--rocket-polar-close'), turnAgain: take(n, '--rocket-turn-again'),
  cam: take(n, '--rocket-cam'),
  crew: take(n, '--rocket-crew'), crewJobs: take(n, '--rocket-crew-jobs'), crewBack: take(n, '--rocket-crew-back'), alien: take(n, '--rocket-alien'),
  deluge: take(n, '--rocket-deluge'), frost: take(n, '--rocket-frost'),
  hullLight: take(n, '--rocket-hull-light'),
  finSteer: take(n, '--rocket-fin-steer'), stageLight: take(n, '--rocket-stage-light'),
  flameLooks: take(n, '--rocket-flame-looks'), cooling: take(n, '--rocket-cooling'),
  stageGlint: take(n, '--rocket-stage-glint'), coolHold: take(n, '--rocket-cooling-hold'), coolTint: take(n, '--rocket-cooling-tint'), dodgeFlinch: take(n, '--rocket-dodge-flinch'),
  flameHeart: take(n, '--rocket-flame-heart'), fan: take(n, '--rocket-fan'), stern: take(n, '--rocket-stern'),
  flameClose: take(n, '--rocket-flame-close'), plumeBell: take(n, '--rocket-plume-bell'),
  birds: take(n, '--rocket-birds'), birdSize: take(n, '--rocket-bird-size'), relayHold: take(n, '--rocket-relay-hold'),
  seaReact: take(n, '--rocket-sea-react'), truckLoad: take(n, '--rocket-truck-load'), seaLamp: take(n, '--rocket-sea-lamp'),
  keyline: take(n, '--rocket-keyline'), towerFar: take(n, '--rocket-tower-far'),
  flameFlick: take(n, '--rocket-flame-flick'), flameCore: take(n, '--rocket-flame-core'), flameParts: take(n, '--rocket-flame-parts'),
  strike: take(n, '--rocket-strike'), glint: take(n, '--rocket-glint'), dodge: take(n, '--rocket-dodge'),
  gearJobs: take(n, '--rocket-gear-jobs'), relay: take(n, '--rocket-relay'),
  salvage: take(n, '--rocket-salvage'), salvageMiss: take(n, '--rocket-salvage-miss'), salvageLate: take(n, '--rocket-salvage-late'),
  burnDrop: take(n, '--rocket-burn-drop'), boosterFall: take(n, '--rocket-booster-fall'),
  loss: take(n, '--rocket-loss'), nearPass: take(n, '--rocket-near-pass'), hitView: take(n, '--rocket-hit-view'),
  smooth: take(n, '--rocket-smooth'),
  targetEven: take(n, '--target-even'),
  orbitRoll: take(n, '--rocket-orbit-roll'), orbitReach: take(n, '--rocket-orbit-reach'), salute: take(n, '--rocket-salute'), puffMark: take(n, '--rocket-puff-mark'),
  orbitDwell: take(n, '--rocket-orbit-dwell'), lapDeck: take(n, '--rocket-lap-deck'), lapRest: take(n, '--rocket-lap-rest'), lapLook: take(n, '--rocket-lap-look'),
  lapLookHold: take(n, '--rocket-lap-look-hold'), lapFirst: take(n, '--rocket-lap-first'),
  deorbit: take(n, '--rocket-deorbit'),
  lowArch: take(n, '--rocket-low-arch'),
  smokeEdge: take(n, '--rocket-smoke-edge'),
  strikeRing: take(n, '--rocket-strike-ring'), wreckTone: take(n, '--rocket-wreck-tone'),
  hitLead: take(n, '--rocket-hit-lead'), actHold: take(n, '--rocket-act-hold'),
  batches: take(n, '--rocket-batches'), opens: take(n, '--rocket-opens'), waitJitter: take(n, '--rocket-wait-jitter'), burnWaits: take(n, '--rocket-burn-waits'), cardKeep: take(n, '--rocket-card-keep'),
  hitSize: take(n, '--rocket-hit-size'), hitInk: take(n, '--rocket-hit-ink'), hitWay: take(n, '--rocket-hit-way'), hitPace: take(n, '--rocket-hit-pace'),
  hitLines: take(n, '--rocket-hit-lines'), hitLineLen: take(n, '--rocket-hit-line-len'), hitPale: take(n, '--rocket-hit-pale'),
  hitHold: take(n, '--rocket-hit-hold'),
  truckPace: take(n, '--rocket-truck-pace'), boosterTurn: take(n, '--rocket-booster-turn'), boosterLeast: take(n, '--rocket-booster-least'), bargeDrift: take(n, '--rocket-barge-drift'),
  noseLead: take(n, '--rocket-nose-lead'), joinKeep: take(n, '--rocket-join-keep'), overTop: take(n, '--rocket-over-top'),
  overPush: take(n, '--rocket-over-push'), pushEase: take(n, '--rocket-push-ease'), topMost: take(n, '--rocket-top-most'), leanMost: take(n, '--rocket-lean-most'), overShort: take(n, '--rocket-over-short'), wideArc: take(n, '--rocket-wide-arc'),
  burnEven: take(n, '--rocket-burn-even'), homeOver: take(n, '--rocket-home-over'), archWay: take(n, '--rocket-arch-way'),
  goUp: take(n, '--rocket-go-up'), handover: take(n, '--rocket-handover'), callTurn: take(n, '--rocket-call-turn'), seenCap: take(n, '--rocket-seen-cap'),
  fallGather: take(n, '--rocket-fall-gather'), flipTurn: take(n, '--rocket-flip-turn'), goAim: take(n, '--rocket-go-aim'),
  burnSoft: take(n, '--rocket-burn-soft'), burnSmoke: take(n, '--rocket-burn-smoke'), smokeThin: take(n, '--rocket-smoke-thin'), smokeHeads: take(n, '--rocket-smoke-heads'), smokeColumn: take(n, '--rocket-smoke-column'), shortPage: take(n, '--rocket-short-page'),
  sectionCues: take(n, '--rocket-section-cues'),
  satsFirst: take(n, '--rocket-sats-first'), askHold: take(n, '--rocket-ask-hold'),
});

/**
 * How the wreckage, the first strike's ring and a piece that comes for the ship are drawn, as last read below: sats3d is handed a swarm by code that does not
 * know the tune, so it reads them here. `lines`, `lineLen`, `pale`: that piece's motion lines and the paler pieces beside its way (core/motionLines).
 * Until the first read they are the shipped values (DEFAULTS' wreckTone, strikeRing, hitInk, hitLines, hitLineLen, hitPale), written out as those are.
 */
export const debrisLook = { tone: 0.7, ring: 0.4, hitInk: 1, lines: 1, lineLen: 0.4, pale: 0.5 };

/** Where the tune is read into: the values themselves and the 3D flier's switches. */
export type Tuned = { tune: Tune; r3dCfg: number; r3dBankCfg: number; r3dDepthCfg: number; r3dScaleCfg: number; r3dPark: number; r3dFloor: number; r3dFadeCfg: number };

/** Read every value through `n` (the host reads the custom property; the fallback is the shipped one). */
export function readTune(n: Read, world: Tuned) {
  world.tune = flightTune(n);
  looks.flame = world.tune.flameLooks; looks.cooling = world.tune.cooling; looks.coolHold = world.tune.coolHold; looks.coolTint = world.tune.coolTint; looks.keyline = world.tune.keyline;
  engineEnd.heart = world.tune.flameHeart; engineEnd.stern = world.tune.stern;
  flameWhole.close = world.tune.flameClose; flameWhole.bell = world.tune.plumeBell;
  // (the booster's path has no `world`: core/boosterPath reads its fall, its turns and its least time from here)
  fallLook.gather = world.tune.boosterFall; turnLook.rate = world.tune.boosterTurn; homeLook.least = world.tune.boosterLeast;
  debrisLook.tone = world.tune.wreckTone; debrisLook.ring = world.tune.strikeRing; debrisLook.hitInk = world.tune.hitInk;
  debrisLook.lines = world.tune.hitLines; debrisLook.lineLen = world.tune.hitLineLen; debrisLook.pale = world.tune.hitPale;
  world.r3dCfg = take(n, '--rocket-3d'); world.r3dBankCfg = take(n, '--rocket-3d-bank'); world.r3dDepthCfg = take(n, '--rocket-3d-depth');
  world.r3dScaleCfg = take(n, '--rocket-3d-scale'); world.r3dPark = take(n, '--rocket-3d-park'); world.r3dFloor = take(n, '--rocket-3d-floor'); world.r3dFadeCfg = take(n, '--rocket-3d-fade');
}

/**
 * The sky's small things, each a custom property on :root that a host may set, 0 = off: how far the planet's light follows the reader down the page
 * (--target-day, 0 to 1; 0 is the fixed --target-light), how dark the moons' shadows on the planet are (--target-moon-shadow), how strong the planet's
 * reflection on the ship's steel is (--rocket-echo), how far the star the ship passes in front of brightens (--stars-pass), and the far meteor's chance
 * in a flight with a long quiet orbit (--stars-meteor, %).
 */
export const SKY = { day: 1, moonShadow: 1, echo: 1, starPass: 1, meteor: 20 };
export type Sky = typeof SKY;
/** Read them through `n` into `out` (no new object: the readers ask a few times a second). */
export function readSky(n: Read, out: Sky) {
  out.day = takeSky(n, '--target-day');
  out.moonShadow = takeSky(n, '--target-moon-shadow');
  out.echo = takeSky(n, '--rocket-echo');
  out.starPass = takeSky(n, '--stars-pass');
  out.meteor = takeSky(n, '--stars-meteor');
  return out;
}

/**
 * The planet where its night is widest, the two ends of a page, each a custom property on :root that a host may set, 0 = as it was: the flat half-tone step
 * the planet's day ends in, where it used to end in one crisp line (--target-day-edge, 0 to 1: how wide the step is), how far the moons' night side is
 * taken back from ink, so that the ship is the one near-black shape beside the planet (--target-moon-night, 0 to 1), and how much of the far pad's place
 * over the corner button the moons' orbits keep clear of (--target-pad-keep; 1: all of it, 0: the button alone).
 */
export const PAGE_END = { dayEdge: 0.6, moonNight: 0.6, padKeep: 1 };
export type PageEnd = typeof PAGE_END;
/** Read them through `n` into `out` (no new object). */
export function readPageEnd(n: Read, out: PageEnd) {
  out.dayEdge = takeSky(n, '--target-day-edge');
  out.moonNight = takeSky(n, '--target-moon-night');
  out.padKeep = takeSky(n, '--target-pad-keep');
  return out;
}
/**
 * The far pad's place, into `out` (window px): the box over the corner button `button` in which the pad, its tower and a booster in its arms stand while they
 * are seen from far off. The pad goes away to the right of its axis, the button's middle, and its foot stays at the button's top edge (core/view padShift), so
 * the box runs from the button's middle to its right end; `room` is the height the stand takes over the button at home and `far` the size it is seen at from
 * high up (--rocket-pad-far), so far off it is `far` times `room` tall. `keep` is how much of that height is asked for (0: none, the box is the button's top edge).
 */
export function farPadPlace(button: { l: number; t: number; r: number }, room: number, far: number, keep: number, out: { l: number; t: number; r: number; b: number }) {
  out.l = (button.l + button.r) / 2; out.r = button.r; out.b = button.t;
  out.t = button.t - Math.max(0, keep) * Math.max(0, far * room);
  return out;
}

/**
 * A planet of its own for each page. A world is only values the one planet is already drawn from: how far its ring is opened, the ring's bands (or none),
 * the grey belts on the body, where the one pink band sits and how wide it is, how many moons, how fast it turns at rest, and how light its greys are. No
 * world has a colour of its own: greys, white, and the one accent band. The first is the planet as it has always been drawn, and the only one while
 * `--target-worlds` is 0.
 */
export type World = {
  name: string;
  /** How far the ring is opened toward the reader, deg (8 to 30); null: the host's `--target-ring-tilt`. */
  tilt: number | null;
  /** The ring's bands, inside out: from, to (disc radii, 1.10 to 1.56; the last ends at 1.56) and density. At most 8. What lies between two is a dark gap. None: no ring. */
  ring: readonly (readonly [number, number, number])[];
  /** The grey belts on the body: from, to (deg of latitude) and weight (1: the heaviest of this world). At most 6. And how much ink the heaviest is (0.16 as first drawn). */
  belts: readonly (readonly [number, number, number])[]; beltInk: number;
  /** The one pink band: how far north of its first place it sits (deg), and how many times as wide it is. */
  zoneLat: number; zoneWide: number;
  /** How many moons go round it (1: the inner one alone), and its resting spin, x the host's `--target-spin` (what goes round it keeps pace). */
  moons: 1 | 2; spin: number;
  /** The body's grey and the ring's: 0 as the page's tokens give them, toward -1 paler (paper), toward 1 deeper (the muted grey). */
  tone: number; ringTone: number;
  /** The turn of the axis on screen, the ring with it, deg: below 0 clockwise (the ring's left end stands up), above 0 the other way (it hangs down-left). */
  roll: number;
  /** The ink in the ring's gaps. Absent: a little, so that a gap reads as a dark line; 0: open, the page shows through. */
  gapInk?: number;
  /** Its own small act on a quiet lap (core/arc `WorldAct`, `--target-world-act`). Absent: none. */
  act?: WorldAct;
};
/** The ring's reach (disc radii): no world's ring starts inside the one or ends outside the other, so the planet's column and the ship's lane fit every world. */
export const RING_SPAN = [1.1, 1.56] as const;
/** The first world, the planet as first drawn: a ring opened 15 degrees with one dark gap, four belts, two moons. Both tables below begin with this one. */
const HOME: World = {
  name: 'home', tilt: null,
  ring: [[1.10, 1.16, 0.38], [1.17, 1.24, 0.72], [1.25, 1.30, 0.52], /* gap 1.30 - 1.37 */ [1.37, 1.43, 0.78], [1.44, 1.47, 0.42], [1.48, 1.52, 0.66], [1.535, 1.56, 0.3]],
  belts: [[28.7, 38.3, 1], [-1.1, 13.9, 1], [-21.1, -14.1, 1], [-53.1, -36.9, 1]], beltInk: 0.16,
  zoneLat: 0, zoneWide: 1, moons: 2, spin: 1, tone: 0, ringTone: 0, roll: -20,
};
/** The five worlds as first made: all turned alike, told apart by their greys and bands (`--target-world-apart: 0`). */
export const WORLDS: readonly World[] = [
  HOME,
  // the steepest: a ring opened wide, parted by one broad division; two broad belts, the pink band up on the equator
  {
    name: 'wide', tilt: 30,
    ring: [[1.10, 1.15, 0.42], [1.16, 1.23, 0.7], /* gap 1.23 - 1.38 */ [1.38, 1.45, 0.78], [1.46, 1.51, 0.5], [1.52, 1.56, 0.66]],
    belts: [[24, 44, 1], [-50, -28, 1]], beltInk: 0.17,
    zoneLat: 8, zoneWide: 0.95, moons: 2, spin: 0.8, tone: -0.15, ringTone: 0, roll: -20,
  },
  // the flattest: a thin outer ring seen nearly edge on, far from the body; many fine belts, one moon, a quick spin
  {
    name: 'fine', tilt: 8,
    ring: [[1.36, 1.41, 0.5], [1.42, 1.47, 0.78], [1.48, 1.52, 0.6], [1.535, 1.56, 0.3]],
    belts: [[40, 45, 1], [27, 31, 0.9], [13, 17, 0.8], [-26, -22, 0.9], [-39, -34, 1], [-53, -47, 0.9]], beltInk: 0.15,
    zoneLat: 0, zoneWide: 0.8, moons: 1, spin: 1.35, tone: -0.25, ringTone: 0.15, roll: -20,
  },
  // no ring at all: a deeper grey body with heavy belts and caps, two moons, the quickest spin
  {
    name: 'bare', tilt: 20,
    ring: [],
    belts: [[58, 90, 1], [26, 40, 0.75], [-36, -24, 0.75], [-90, -56, 1]], beltInk: 0.24,
    zoneLat: -2, zoneWide: 0.9, moons: 2, spin: 1.5, tone: 0.22, ringTone: 0, roll: -20,
  },
  // a broad, dense ring with no division; a pale body, the pink band low in the south, one moon, the slowest spin
  {
    name: 'broad', tilt: 22,
    ring: [[1.10, 1.21, 0.55], [1.22, 1.34, 0.8], [1.35, 1.46, 0.62], [1.47, 1.56, 0.85]],
    belts: [[30, 52, 1], [4, 12, 0.7]], beltInk: 0.13,
    zoneLat: -24, zoneWide: 0.9, moons: 1, spin: 0.6, tone: -0.1, ringTone: 0.3, roll: -20,
  },
];
/**
 * The same five told apart by outline (`--target-world-apart: 1`, as shipped): each ring stands its own way, or there is none. Same names, moons and spin, in
 * the same order, so a page keeps its planet's number and name; the first is the very same one.
 */
export const WORLDS_APART: readonly World[] = [
  HOME,
  // the ring hangs down-left: two broad hoops with an open gap between them
  {
    name: 'wide', tilt: 30,
    ring: [[1.10, 1.23, 0.72], /* gap 1.23 - 1.40 */ [1.40, 1.56, 0.8]],
    belts: [[24, 44, 1], [-50, -28, 1]], beltInk: 0.17,
    zoneLat: 8, zoneWide: 0.95, moons: 2, spin: 0.8, tone: -0.15, ringTone: 0, roll: 32, gapInk: 0,
  },
  // a thin ring all but edge on, round a body nearly as pale as paper with fine dark belts and one thin pink line
  {
    name: 'fine', tilt: 6, act: 'tip',
    ring: [[1.36, 1.41, 0.5], [1.42, 1.47, 0.78], [1.48, 1.52, 0.6], [1.535, 1.56, 0.3]],
    belts: [[40, 44, 1], [27, 30, 0.9], [13, 16, 0.8], [-26, -23, 0.9], [-39, -35, 1], [-52, -48, 0.9]], beltInk: 0.27,
    zoneLat: 0, zoneWide: 0.45, moons: 1, spin: 1.35, tone: -0.8, ringTone: 0.15, roll: -20,
  },
  // no ring: a deep grey body under heavy belts, leaning so that its north pole shows, the pink a cap over it
  {
    name: 'bare', tilt: 20, act: 'storm',
    ring: [],
    belts: [[26, 42, 0.9], [4, 16, 0.7], [-18, -6, 0.8], [-40, -26, 1], [-90, -54, 1]], beltInk: 0.28,
    zoneLat: 90, zoneWide: 2.4, moons: 2, spin: 1.5, tone: 0.45, ringTone: 0, roll: 18,
  },
  // a tall dense ring standing steeply, the pink running down the limb beside it
  {
    name: 'broad', tilt: 22, act: 'sweep',
    ring: [[1.10, 1.21, 0.75], [1.215, 1.34, 1], [1.345, 1.46, 0.82], [1.465, 1.56, 0.95]],
    belts: [[30, 52, 1], [4, 12, 0.7]], beltInk: 0.13,
    zoneLat: -24, zoneWide: 1.1, moons: 1, spin: 0.6, tone: -0.1, ringTone: 0.3, roll: -50,
  },
];

/**
 * Which world a page has: the same page, the same planet, on every visit and in every browser (a plain hash of its path: no state, no storage). The site's
 * front page keeps the first world; every other page gets one of the others, so leaving the front page always changes the planet. A trailing slash, the
 * letters' case, a query and a fragment do not make another page. `n` is how many worlds there are to choose from.
 */
export function planetFor(pathname: string, n = WORLDS.length): number {
  const h = pageHash(pathname);
  return h < 0 || n < 2 ? 0 : 1 + (h % (n - 1));
}
/** The hash of a page's path that its world and its opening are drawn from; below 0 for the front page. */
function pageHash(pathname: string) {
  const path = (pathname.split(/[?#]/)[0] || '/').toLowerCase().replace(/\/+/g, '/').replace(/(.)\/$/, '$1');
  if (path === '/' || path === '') return -1;
  let h = 0x811c9dc5;
  for (let i = 0; i < path.length; i++) h = Math.imul(h ^ path.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
/**
 * A page's second draw from its hash, 0 or 1, from bits its world is not read from: which act its first flight opens with under --rocket-opens 3 (core/orbit
 * firstOpens), so that every world opens either way. The front page: 0, its satellites.
 */
export const pageDraw = (pathname: string) => { const h = pageHash(pathname); return h < 0 ? 0 : (h >>> 16) & 1; };

/**
 * The worlds' two switches, each a custom property on :root: `--target-worlds` (1: a planet for each page; 0, as shipped: the first world everywhere) and
 * `--target-world` (hold one world, by its number from 0, on every page whatever the first says; unset or below 0: none held).
 */
export const WORLD_SET = { on: 0, pin: -1 };
export function readWorlds(n: Read, out: typeof WORLD_SET) {
  out.on = takeSky(n, '--target-worlds');
  // (a number between two worlds is the nearer one, and the last world for any number past it: the row's max is that last world's number)
  const pin = n('--target-world', WORLD_SET.pin);
  out.pin = pin > -0.5 ? Math.min(WORLDS.length - 1, Math.round(pin)) : -1;
  return out;
}
/** The world in force on `pathname` under those switches (its number in WORLDS). */
export const worldOn = (pathname: string, set: typeof WORLD_SET) => (set.pin >= 0 ? set.pin : set.on ? planetFor(pathname) : 0);
