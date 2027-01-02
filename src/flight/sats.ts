/**
 * The ship's satellites. Not on every flight: only once it has been in its slow orbit a good while (far longer on a flight that opens with its turn up
 * over the poles: every other one, core/orbit satsWait), and never with the visitor about, so that there is not always a mess round the planet. Then it turns upright on its thrusters, opens its nose hatch and lets out three or four of them, one
 * after another and unhurried (once a flight); then it shuts the hatch and turns back to its way. They fall back to places spread evenly round
 * the orbit. When they have spread, two rocks come in from the page's side and strike them; a press on a satellite in front of the planet blows one apart too.
 * The pieces can set off the rest, and the moons, and can reach the ship: then it comes apart, the flight ends and a new one is brought to the pad.
 * The maths is core/swarm, the solids are sats3d, the hatch is rocketParts3d; this owns when it all happens, the press and what the moons and
 * the ship are to the pieces. All cleared when the ship is back on the pad.
 * Each leaves the hatch folded and opens once clear, and now and then one catches the light as it does. The two rocks are two stones of different
 * shape, and the first of them to strike flashes harder than what follows. A ship that is struck goes dark and turns for a fifth of a second
 * before it comes apart, so that the hit and its end are seen as one thing (sats3d draws all of that, rocketParts3d the turn).
 * A ship with a piece coming for it may step aside (--rocket-dodge, the chance that it tries): the piece is then brought round to the line of its hull and held
 * to a way through the place the ship was to be, the ship fires its side thrusters and steps off that way (flight/flight makes the step and the way back), and the
 * piece goes by through the place it left. A push that is too small, or no try at all, and it is struck as before: only the two meeting ends a ship.
 * The satellites and the ship's turn up over the poles keep well apart (core/orbit orbitQuiet), and take turns to come first, flight by flight (orbitOpens): on a
 * flight that opens with the satellites the turn waits for them, on the next they wait for the turn. This counts the flights and says which it is.
 * What a cloud of pieces brings the ship is dealt from a deck (core/swarm dealFate), a card to a cloud, none twice before all have come: a piece that goes by
 * close (held to a way beside the ship as the step aside's is held to one through it; the ship makes no push, turns its nose a little toward it and opens its
 * porthole wide), a salvage, a step aside that clears, or the piece that ends the ship: never the first cloud of a page load, and dealt again until it has ended
 * one. The piece that ends a ship with no step aside waits until the ship has clear view ahead and room in the window, so that its end is seen whole
 * (--rocket-hit-view). --rocket-loss 100: no deck, the first cloud of a visit goes for the ship as it did. A card nobody saw played (no piece held to its
 * near pass or step aside, no panel gone after, no strike) goes back on the deck with the cloud that ends so (--rocket-card-keep; core/swarm cardBack).
 * A card that is not the ship's own goes back only once a deck, and never so that the ship's end would come after the third cloud (core/swarm putBack).
 * That piece is seen coming (--rocket-hit-lead, the seconds of it): it is taken from far enough off and in view, flies in to the hull in that time, the porthole
 * opens wide at it, and until it is there no other piece can strike. One that is let go of (the ship went out of sight) is sent again, and after HIT_WAIT of
 * that the ship is ended as it was before, so it is always ended. The ship's own gear stays in while rocks are coming in and a fresh cloud flies apart.
 * It is a piece a reader sees (--rocket-hit-size, -way, -pace): big enough as it is drawn, and on a way of its own to where the ship will be, at a pace no
 * piece would not have, so that the piece is seen to close most of the way and not the ship to fly onto it. While no piece is fit for that the strike waits
 * for one, and that wait is not one of those that end the ship the old way. It has its own end (--rocket-hit-hold, 0: none): after that long a piece
 * that is not fit goes, the largest that has a fair way or with none the largest in reach, on a way of its own and at the same pace.
 * A relay is asked for only where the long idle's call home leaves room for the whole of it, and the rocks stay back until one that has begun is over
 * (core/asks); the call may wait for a job that has begun (--rocket-act-hold, 0: it does not).
 * A long stay may have one more batch (--rocket-batches; 1: one a flight, as it was): only into an orbit that is empty again, and only a minute and a half after
 * the last thing that went on there (core/orbit mayEncore), so two batches are never out at once; its cloud takes the deck's next card. What the first flight
 * of a page load opens with may go by the day or by the page (--rocket-opens; core/orbit firstOpens), and each flight is dealt the wait before its own gear
 * first comes out (--rocket-wait-jitter; core/orbit flightDeal, read by rocketParts3d). Nothing of this is kept from one page load to the next.
 */
import { scrollTarget } from '../ScrollTarget';
import { lull } from '../core/arc';
import { actBusy, gearTurn, gearWaits, hatchAsk, hatchHolds, mayGear, mayRocks, maySats, relayFits, relayStands, rocksHeld, rocksWait, rocksWord, satsCalm } from '../core/asks';
import { drawnUnder } from '../core/geometry';
import { GEAR_VIEW, ORBIT_LAP, type Opens, QUIET_MS, SATS_VIEW, firstOpens, flightDeal, gearFirst, mayEncore, orbitPoint, orbitQuiet, orbitSeen, orbitSettled, orbitView, satsWait, turnWaits } from '../core/orbit';
import { pageDraw, planetFor } from '../core/tune';
import { type Fair, HUNT, type Obstacle, PAST, type Pivot, type Point, SHIP, SHORT, STAYS, STEPS, ahead, blow, clearSwarm, commit, createSwarm, dodgeDraw, drawnSize, glintDue, hunt, lastTurn, launch, letGo, onLine, passGap, stalk, stepSwarm, swarmBusy, swarmStays, throwRock, turnAway, wreck } from '../core/swarm';
import { ASIDE, NEAR, STRUCK, cardBack, createFates, dealFate, putBack, salvageDraw, heldLong, strikeLead, strikeSeen } from '../core/swarm';
import { dodge, dodgeDistance } from '../assets/dodge';
import { breakupMs } from '../assets/wreckage';
import type { Space3D } from '../planet3d';
import { orGrounded } from '../grounded';
import type { Rig } from './rig';
import { gear } from '../core/state';
import { salvage } from '../assets/salvage';
import { relayDark } from '../assets/gear-jobs';

/** How many come out, how long between one and the next out of the hatch (ms), and how near a press must be (px). */
const FEW = 3, MANY = 4, APART = 1900, REACH = 11;
/** How fast one leaves the hatch, px/s, and the beat between the hatch standing open and the first, ms. */
const EJECT = 13, FIRST = 700;
/** How long the hatch is waited for before the train is given up (the ship's own gear may have it), how long it stays open after the last, and how long after that the ship still stands (the hatch shuts), ms. */
const HATCH_WAIT = 40000, SHUT_AFTER = 900, STAND_AFTER = 1300;
/** After the last is out, this long for them to spread before the rocks come, and how long they will wait for a target in view, ms. */
const SPREAD = 9000, AIM_WAIT = 9000;
/** How long each rock is on its way, s. */
const ROCK_TIME = [4.2, 5.4];
/** A cloud of pieces this old sends one after a ship that is to be hit, s; and after the first time in a visit, how often a ship is to be. */
const HUNT_AFTER = 3, LATER = 0.3;
/** From the ship coming apart to the end of the flight, ms. */
export const LOST_MS = 2600;
/**
 * The step aside. A piece is sent down the hull only with this long a clear view of the ship ahead, s (its way there, then the pass), and is held to its pass
 * only with this long still ahead; it is taken from no further than REACH px from the hull's line at first, from anywhere after WIDE_AFTER ms of waiting for one.
 */
const DODGE_VIEW = 3.6, PASS_VIEW = 1.4, REACH_PX = 120, WIDE_AFTER = 6000;
/** It has stepped clear when the piece passes no nearer its middle than this many times the distance at which it would be struck; a short push must leave it inside this many. */
const CLEAR = 1.5, INSIDE = 0.9;
/** A piece that finds no fair line in this long after its way there is let go, s; another is sent this much later, ms; after this many of them the ship is struck with no step, as it was before it could make one. */
const LINE_WAIT = 0.5, AGAIN = 2500, TRIES = 3;
/** The place a piece is sent to on the hull's line is this much further out than the least distance it may be held from, px; the stepping ship keeps this far inside the window, and its middle this far off the planet, px. */
const LEAD_MORE = 8, ROOM = 30, OFF_PLANET = 10;
/**
 * The deck. A piece that is to go by close is held to a way this many times the ship's reach to one side of it, and only if it will come no nearer than this
 * many. Of the pieces that end a ship this share come with a push that is too short, so that of all its tries one in five still falls short. And what the ship
 * does about a piece that goes by close: it watches (beside core/swarm's STAYS, SHORT and STEPS).
 */
const NEAR_GAP = 1.7, NEAR_LEAST = 1.3, SHORT_OF = dodge.failChance / (1 - dodge.failChance), WATCHES = 3;
/** How long after a look for a piece fit to end the ship has found none the next is made, ms. */
const LOOK_AGAIN = 200;
/** A piece that is seen coming needs this much clear view past its way and the ship's last turn, s: the flash of its coming apart. */
const SEEN_MORE = 0.5;
/** What is logged of a cloud's card (core/swarm QUIET to STRUCK). */
const FATES = ['a cloud of wreckage: it leaves the ship alone', 'a cloud of wreckage: a piece of it is to go by close', 'a cloud of wreckage: a panel of it may be salvaged', 'a cloud of wreckage: the ship is to step clear of a piece', 'a cloud of wreckage: a piece of it is to end the ship'];

export function createSats(r: Rig, rand: () => number = Math.random) {
  const { ship, blocked, world, seq, mind } = r;
  const bay = scrollTarget.stow;
  // A motion-trace harness replays the rocket's motion with its own stepped chance: nothing here may run or draw a number under it.
  const off = '__trace' in window;
  const sw = createSwarm(rand);
  const moons: Obstacle[] = [{ x: 0, y: 0, z: 0, r: 0 }, { x: 0, y: 0, z: 0, r: 0 }], clouds: Obstacle[] = [{ x: 0, y: 0, z: 0, r: 0 }, { x: 0, y: 0, z: 0, r: 0 }];
  const seen = { x: 0, y: 0, r: 0, z: 0 };
  const mark: Obstacle = { x: 0, y: 0, z: 0, r: 0 }, from: Point = { x: 0, y: 0, z: 0 }, there2: Point = { x: 0, y: 0, z: 0 };
  const train = { far: 0, inc: 0, ax: 0, th: 0 };
  // where the ship would be with no push of its own and how its hull lies, for a piece that comes down the hull; and the side it has room to step to
  const way: Pivot = { x: 0, y: 0, z: 0, ax: 0, ay: -1 }, step2 = { side: 0, far: 0 };
  let space: Space3D | null = null, left = 0, apart = 0, first = true, next = 0, done = false, forced = false, swallowUntil = 0, trips = 0, home = true, slowAt = -1;
  let askedAt = 0, shutAt = 0, rocksAt = -1, aimBy = 0, thrown = 0;
  /** When the rocks of the batch that is out first came due (they can be made to wait: a relay, the ship's own gear). */
  let rocksDue = -1;
  /** A host's cue has left word for the rocks, and they have not come yet (core/asks rocksWord). */
  let rocksCued = false;
  /**
   * A host's cue for the satellites, kept for this flight only; whether the batch that is coming out has been told to the host (its first one is out); and
   * whether a batch of this flight's was given up with none out (the hatch never opened in its time): the flight may still have them, later.
   */
  let cued = false, told = false, missed = false;
  // which of the two this flight opens with, the satellites or the turn up over the poles (null: no flight yet), and what a check has asked the next one to
  let opens: Opens | null = null, opensNext: Opens | null = null;
  // Long stays and return visits (core/orbit mayEncore, flightDeal). How many batches this flight has had, and whether the one that is coming out is a second
  // or third; when anything of theirs was last round the planet or coming out, or the orbit last went up over its poles (shown as a turn or not), on the
  // flight's clock (-1: nothing yet, this flight), and whether the orbit had gone up over them by the last frame; whether this flight opens
  // with the turn up over the poles by the page load's own draw (it then waits for its satellites as any flight that opens with the turn does); and the wait
  // a check has asked for before the next flight's first gear, s (-1: none).
  let had = 0, again = false, lastOut = -1, poled = false, turnFirst = false, waitNext = -1;
  /** How much is round the planet: satellites, pieces and rocks together. */
  const roundPlanet = () => { let n = 0; for (const b of sw.sats) if (b.live) n++; for (const b of sw.pieces) if (b.live) n++; for (const k of sw.rocks) if (k.live) n++; return n; };
  /** The reader's calendar day, as a whole number that goes up by one at their midnight. */
  const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
  // whether the ship is to be hit by this cloud (null: there is none), how old the cloud is, s, and whether one has been this visit
  let doomed: boolean | null = null, cloud = 0, struckEver = false;
  // What the ship does about this cloud's piece (core/swarm STAYS, SHORT, STEPS; -1: not drawn yet), how many pieces have found no fair line, when the next may be
  // sent and since when one has been wanted, whether one is held to its pass and since when; and how often this visit it has stepped clear and been lost.
  let plan = -1, tries = 0, tryAt = 0, wantedAt = -1, passing = false, passAt = 0, saves = 0, losses = 0;
  // The deck this visit's clouds are dealt from and this cloud's card (-1: none, or no deck); whether a ship has been lost under it (a card to end one that has
  // not is dealt again); how long the piece that is to end the ship has been held back for want of view, s; the side a near pass goes by on and where the place
  // it goes through lies from the ship, px; and the ship as a thing no piece can strike, for the pieces of a cloud that is not to end it.
  const fates = createFates(), ghost: Obstacle = { x: 0, y: 0, z: 0, r: 0 };
  let card = -1, landed = false, hitWait = 0, nearSide = 1, nearX = 0, nearY = 0;
  // whether anything of this cloud's card has come to pass: a piece held to its near pass or step aside, a panel gone after, or a strike (cardBack)
  let played = false;
  // the piece that is to end the ship is out and being seen coming (--rocket-hit-lead)
  let coming = false;
  // What that piece must be for a reader to see it, and the orbit the ship is on (core/swarm Fair); when it is next looked for (a look goes along the way of
  // every piece, so it is not made every frame), and whether the last look found pieces but none that was fit: that wait is not counted toward HIT_WAIT.
  // It has an end of its own: `heldFor` is how long this cloud's strike has been held back so, s, and after --rocket-hit-hold of it a piece that is not fit
  // goes (core/swarm heldLong, hunt).
  const shipLie = { far: 0, inc: 0, ax: 0, th: 0 }, fair: Fair = { size: 0, way: 0, pace: 0, lie: shipLie, late: false };
  let lookAt = 0, heldBack = false, heldFor = 0;
  // how many have been let out this visit, and whether the next is to catch the light whatever its number (dev checks)
  let released = 0, glintNext = false;
  // when the ship was struck (-1: it has not been) and the flight that was: from then it turns, and comes apart `breakupMs` later
  let hitAt = -1, hitFlight = 0;
  const calm = orGrounded(matchMedia('(prefers-reduced-motion: reduce)'));
  const unstruck = () => { hitAt = -1; lastTurn.ms = -1; };
  unstruck();

  const send = (on: boolean) => {
    const gl = on ? scrollTarget.gl : null;
    if (space && space !== gl) space.setSats(null);
    space = gl;
    gl?.setSats(sw);
  };
  /** There is no cloud of pieces (any more): the next one is a new chance. */
  const noCloud = () => { if (cardBack(card, played, landed, world.tune.cardKeep > 0)) putBack(fates, card); card = -1; landed = false; hitWait = 0; doomed = null; cloud = 0; plan = -1; tries = 0; tryAt = 0; wantedAt = -1; lookAt = 0; heldBack = false; heldFor = 0; };
  /**
   * A new cloud of pieces: what it brings the ship. A card from the deck: a piece that goes by close, a salvage, a step aside that clears, or the piece that ends
   * the ship (with or without a push that is too short). With --rocket-loss at 100 there is no deck and it is as it was: the first cloud of a visit goes for the
   * ship, and once one has been lost three in ten do. With motion reduced the two cards that move the ship or send a piece past it are not in the deck.
   */
  const deal = (t: number) => {
    const tune = world.tune, still = calm.matches;
    if (tune.loss >= 100) { doomed = !struckEver || rand() < LATER; return; }
    played = false;
    card = dealFate(fates, rand, still ? 0 : tune.nearPass, tune.gearJobs > 0 && !still ? tune.salvage : 0, still ? 0 : tune.dodge, tune.loss);
    doomed = card === NEAR || card === ASIDE || card === STRUCK;
    plan = card === NEAR ? WATCHES : card === ASIDE ? STEPS : card === STRUCK ? (!still && tune.dodge > 0 && rand() < SHORT_OF ? SHORT : STAYS) : -1;
    r.logEv(t, FATES[card]!);
  };
  // since when the ship has been home with things still round the planet (-1: it is not)
  let leftAt = -1;
  // a host has asked for a turn of the gear on this flight (`cue('gear')`), and how many it has asked for on this visit
  let geared = false, gearCues = 0;
  // a cue for the satellites, the rocks or the gear has been accepted and what it asked for has not begun yet, or is under way: the long idle's call may wait
  // for it (flight/flight, --rocket-ask-hold). And whether this flight has its satellites before its gear (--rocket-sats-first, read at liftoff).
  let satsOwed = false, rocksOwed = false, gearOwed = false, satsFirst = false;
  /** The ship's own part is over: nothing more is let out, thrown or aimed. What is out stays where it is. */
  const quiet = () => { left = 0; ship.poise = 0; done = false; had = 0; again = false; forced = false; cued = false; missed = false; shutAt = 0; rocksAt = -1; rocksCued = false; satsOwed = rocksOwed = gearOwed = false; noCloud(); passing = coming = false; bay.cargo = 0; if (geared) { geared = false; gear.force = 0; } };
  const reset = () => { clearSwarm(sw); quiet(); leftAt = -1; if (space) send(false); };

  /** What ScrollTarget has in slot `i`, moved to the planet's middle, its depth in px like the swarm's. */
  const look = (i: number, out: Obstacle) => {
    seen.z = scrollTarget.zp;
    scrollTarget.moonAt(i, 0, seen);
    const p = scrollTarget.pos;
    out.r = seen.r; out.x = seen.x - p.cx; out.y = seen.y - p.cy; out.z = ((seen.z - scrollTarget.zp) * scrollTarget.camD) / (scrollTarget.camD - scrollTarget.zp);
  };

  /** A step of the swarm, with the moons as they are. `aim`: the ship, where pieces may hit it (and `way`: where it would be with no push of its own). */
  const step = (dt: number, aim: Obstacle | null) => {
    const n = scrollTarget.moonN / 2;
    for (let i = 0; i < moons.length; i++) {
      if (i < n) { look(i, moons[i]!); look(n + i, clouds[i]!); }
      else moons[i]!.r = clouds[i]!.r = 0;
    }
    const struck = stepSwarm(sw, dt, scrollTarget.pos.r, moons, clouds, aim, aim && way);
    for (let i = 0; i < moons.length; i++) if (struck & (1 << i)) { r.logEv(r.time.clock, 'a piece strikes a moon'); scrollTarget.blastMoon(i); }
    return struck;
  };

  /** Not hidden behind the planet's disc. */
  const front = (b: Point) => b.z >= 0 || Math.hypot(b.x, b.y) >= scrollTarget.pos.r;
  /** Where a satellite will be is a place to hit it in view: not hidden, in the strip and the window. */
  const inView = (b: Point) => {
    const p = scrollTarget.pos, x = p.cx + b.x, y = p.cy + b.y;
    return front(b) && x > scrollTarget.glLeft + 24 && x < world.dims.cw - 20 && y > 40 && y < world.dims.vh - 40;
  };
  /** The two rocks, from the strip's left at two heights, each for a satellite of its own that will be in view. True once both are on their way. */
  const rocks = (anyway: boolean) => {
    const p = scrollTarget.pos;
    for (let i = 0; i < sw.sats.length && thrown < 2; i++) {
      if (!sw.sats[i]!.live || sw.rocks.some((k) => k.live && k.prey === i) || !(anyway || inView(ahead(sw, i, ROCK_TIME[thrown]!, there2)))) continue;
      from.x = scrollTarget.glLeft + 6 - p.cx; from.z = 0.8 * p.r;
      from.y = Math.min(world.dims.vh - 30, Math.max(30, p.cy + (thrown ? 2.1 : -2.3) * p.r)) - p.cy;
      sw.hard = world.tune.strike;
      if (throwRock(sw, from, i, ROCK_TIME[thrown]!, thrown) && !thrown++) r.logEv(r.time.clock, 'two rocks come in');
    }
    return thrown >= 2;
  };

  /**
   * The piece that ends it has struck. The ship is not gone yet: its engine goes dark and it turns, away from the side it was struck on, as it goes
   * on round, and `breakupMs` later it comes apart (`lose`). Nothing more is let out, thrown or sent after it meanwhile. With motion reduced it
   * comes apart at once.
   */
  const strike = (t: number) => {
    played = true;
    if (calm.matches) { lose(t); return; }
    hitAt = t; hitFlight = ship.launchT;
    lastTurn.ms = 0; lastTurn.side = turnAway(sw.hx, sw.hy, ship.ang);
    r.draw.art.thSm = r.draw.art.thPk = 0;
    r.logEv(t, 'the ship is struck and turns');
  };
  /** The ship comes apart where it is: it is gone at once, the flight a little later. */
  const lose = (t: number) => {
    const o = ship.orbit;
    train.far = o.far; train.inc = o.inc; train.ax = o.ax; train.th = o.th;
    wreck(sw, mark, train);
    landed = true;
    struckEver = true; losses++; passing = coming = false; ship.lostT = t; o.on = false; ship.poise = 0; ship.man = null; ship.landWanted = false; left = 0; rocksAt = -1; shutAt = 0; bay.cargo = 0;
    r.draw.drop3d(); r.draw.streaksLive(false);
    const { rocketEl, plasmaEl, splashEl } = r.els;
    rocketEl.style.visibility = 'hidden'; rocketEl.dataset.hit = '0'; plasmaEl.style.opacity = splashEl.style.opacity = '0';
    r.logEv(t, 'the ship is hit and comes apart');
  };
  /** The flight ends, and the truck brings a new stack to the pad as it did the first. */
  const over = () => {
    ship.lostT = -1; ship.scorch = ship.scorchTo = 0; ship.landWanted = false; ship.homing = false;
    r.flight.finishLand('lost');
    if (seq.s.booster && seq.s.mode === 'fly') seq.send({ type: 'work', work: 'delivery' });
    quiet(); // (the wreckage is not cut off: it goes with the planet, see `frame`)
  };

  /** A place this far inside the window and the strip: what happens there is seen whole. */
  const roomy = (x: number, y: number) => x > scrollTarget.glLeft + ROOM && x < world.dims.cw - ROOM && y > ROOM && y < world.dims.vh - ROOM;
  /** Whether a piece may go by `far` px to side `s` of the hull (`way`: the ship's own place): that place is seen whole and is off the planet. */
  const besideOk = (s: number, far: number) => roomy(ship.x - way.ay * s * far, ship.y + way.ax * s * far) && Math.hypot(way.x - way.ay * s * far, way.y + way.ax * s * far, way.z) >= scrollTarget.pos.r + OFF_PLANET;
  /** The side a piece that is to go by close passes on: the one away from the planet, or the other where only that one has room. */
  const beside = (far: number) => { const out = way.ax * way.y - way.ay * way.x >= 0 ? 1 : -1; return besideOk(out, far) || !besideOk(-out, far) ? out : -out; };
  /**
   * Which way the ship can step off the line of the piece that is coming down its hull, `far` px to one side of the hull: the side on which it stays in the
   * window, off the planet and off the corner button, and on which the pass ends as it is to (`clear`: the piece goes by with room to spare; not: the ship is still within its reach).
   * Left in `step2`; false with no such side yet.
   */
  const stepTo = (far: number, clear: boolean) => {
    const p = scrollTarget.pos, d = world.dims, b = d.pill;
    let best = clear ? CLEAR * mark.r : INSIDE * mark.r;
    step2.side = 0; step2.far = far;
    for (let s = 1; s >= -1; s -= 2) {
      const nx = -way.ay * s, ny = way.ax * s, x = ship.x + nx * far, y = ship.y + ny * far;
      if (x < scrollTarget.glLeft + ROOM || x > d.cw - ROOM || y < ROOM || y > d.vh - ROOM || Math.hypot(way.x + nx * far, way.y + ny * far, way.z) < p.r + OFF_PLANET) continue;
      // (nor onto the corner button: its orbit keeps clear of that, and so does its step)
      if (b.ok && x > b.l - ROOM && x < b.r + ROOM && y > b.t - ROOM && y < b.b + ROOM) continue;
      const gap = passGap(sw, nx, ny, far);
      if (clear ? gap >= best : gap < best) { best = gap; step2.side = s; }
    }
    return step2.side !== 0;
  };
  /** The step is called off (the piece was let go of: the ship is out of sight, called home, or the page has moved): what is left of it eases away (flight/flight). */
  const callOff = (t: number) => {
    passing = coming = false; tryAt = t + AGAIN;
    if (ship.dodge.ms >= 0 && ship.dodge.offT < 0) ship.dodge.offT = t;
    r.logEv(t, 'the piece coming for the ship is let go');
  };

  // ---- The gear's jobs (core/state `gear`; rocketParts3d does them): a relay through the satellites, and the salvage of a drifting panel. ----
  /**
   * The relay may be tried this long after the last is out (they have spread), ms, and for this long; the rocks hold off this long past it. The salvage: a cloud of
   * pieces this old may be gone through for a whole panel, s; one this near the ship, px, is offered; the ship must have this much clear view ahead for the catch,
   * s. And a job the gear took up is given this long to say how it ended, ms. The gear gives a relay up when it has not found its two satellites this long after
   * its dish is out, s (rocketParts3d): with the time the dish takes to come out and the lights take to go round, that is the room a relay needs. The ship's own
   * gear no longer starts this long before the rocks come, ms (less than the rocks hold off for a relay, so that one can still be asked for).
   */
  const RELAY_SPREAD = 6000, RELAY_WAIT = 15000, RELAY_ROCKS = 1500, SALVAGE_AFTER = 6, SALVAGE_NEAR = 100, SALVAGE_VIEW = 5.3, JOB_MS = 28000, RELAY_FIND = 11, GEAR_IN = 1000, GEAR_OUT = 30;
  // The train a relay's chance was drawn for (its `shutAt`), whether one is to be tried and until when (`relayNow`: a check's, at once); whether a salvage's chance
  // was drawn for this cloud, whether one is to be tried, and whether this flight has had its one. What was asked of the gear last frame; what it has taken up
  // (0: nothing) and when. The panel's piece is being kept out of the swarm's hands, and how old it really is, s. A check keeps the rocks away until `calmBy`.
  let relayOf = 0, relayDue = false, relayBy = 0, relayNow = false, salvageOf = false, salvageDue = false, salvaged = false;
  let asked: 0 | 1 | 2 = 0, taken: 0 | 1 | 2 = 0, takenAt = 0, kept = false, panelAge = 0, calmBy = 0;
  const lieAt = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 };
  /** Nothing is asked of the gear and nothing is offered: the flight is over, or the ship is not whole. A panel it had hold of is gone with it. */
  const gearOff = () => {
    const gp = gear.panel;
    if ((gp.on >= 2 || gear.staged) && sw.pieces[gp.i]) sw.pieces[gp.i]!.live = false;
    gear.ask = 0; gear.lit = -1; gear.white = 0; gp.on = 0; gp.i = -1; gear.staged = false;
    relayOf = 0; relayDue = relayNow = salvageOf = salvageDue = kept = false; asked = taken = 0; calmBy = 0;
    r.flight.act.job = false;
  };
  /**
   * Each frame the ship is flying whole. `free`: it is in its slow orbit, seen, with nobody about. What is asked stands in `gear.ask` until the gear takes it up
   * (it clears that) or it is no longer wanted; then nothing more is asked until the gear has said how it ended. Both are by chance and rare: a relay once for a
   * train of satellites, a salvage once a flight. (Their chance is not drawn from the flight's own run of numbers, so that the rest falls as it did.)
   */
  /** The rocks are not thrown yet: they wait a little longer each frame this is asked. */
  const holdRocks = (t: number) => { const at = rocksHeld(rocksAt, t, RELAY_ROCKS); aimBy += at - rocksAt; rocksAt = at; };
  /** Rocks are on their way in, or about to be thrown. */
  const rocksAbout = (t: number) => { if (rocksAt >= 0 && t >= rocksAt - GEAR_IN) return true; for (const k of sw.rocks) if (k.live) return true; return false; };
  const gearStep = (t: number, dt: number, free: boolean) => {
    const gp = gear.panel, p = scrollTarget.pos, o = ship.orbit, tune = world.tune, piece = gp.i >= 0 ? sw.pieces[gp.i] : null;
    gear.jobs = tune.gearJobs > 0 && !calm.matches ? 1 : 0; gear.miss = tune.salvageMiss; gear.hold = tune.relayHold;
    // The panel the ship has (or a check has staged): its piece is kept as new, so that it strikes nothing and does not burn away; then it is a piece again where
    // the ship left it, going round with the ship and falling slowly behind; or it is inside the ship, and gone.
    if (gp.on >= 2 || (gp.on === 1 && gear.staged)) {
      if (!piece || !piece.live) { gp.on = 0; gp.i = -1; gear.staged = kept = false; }
      else if (gp.on === 3) {
        piece.far = piece.wfar = o.far; piece.inc = piece.winc = o.inc; piece.ax = piece.wax = o.ax; piece.th = o.th; piece.pace = 1; piece.wpace = 0.94; piece.k = 0.3; piece.lag = 0;
        orbitPoint(piece, p.r, 1, lieAt);
        piece.ox = gp.x - lieAt.x; piece.oy = gp.y - lieAt.y; piece.oz = gp.z - lieAt.z; piece.vx = gp.vx; piece.vy = gp.vy; piece.vz = gp.vz;
        piece.x = gp.x; piece.y = gp.y; piece.z = gp.z; piece.turn = gp.turn;
        piece.age = Math.max(1, panelAge); piece.life = Math.max(piece.life, piece.age + 12);
        gp.on = 0; gp.i = -1; kept = false;
      } else { if (!kept) { kept = true; panelAge = piece.age; } panelAge += dt; piece.age = Math.min(piece.age, 0.2); }
    } else if (kept) { if (piece) piece.live = false; gp.i = -1; kept = false; }
    // The relay: its chance once for each train; tried from when they have spread, for a while; the rocks wait for it.
    if (shutAt !== relayOf) { relayOf = shutAt; relayNow = false; relayDue = shutAt > 0 && gear.jobs > 0 && Math.random() * 100 < tune.relay; relayBy = shutAt - SHUT_AFTER + RELAY_SPREAD + RELAY_WAIT; }
    let want: 0 | 1 | 2 = 0;
    const hatch = left === 0 && bay.cargo === 0;
    if (t < calmBy) holdRocks(t);
    if (relayDue) {
      // (one that the gear has taken up stands until it has ended, past the time it may be asked in: the rocks stay back for the whole of it)
      if (!relayStands(gear.jobs > 0, liveSats() > 0, taken === 1, t <= relayBy)) relayDue = false;
      else {
        // It is asked for only where the long idle's call home leaves room for the whole of it: the dish out, its two satellites found, the lights round.
        // A call in the middle folded the dish away with the relay half done. (A check's own is asked for at once, as it was.)
        if (free && hatch && (relayNow || (t >= shutAt - SHUT_AFTER + RELAY_SPREAD && relayFits(r.flight.callIn(t) / 1000, tune.actHold, GEAR_VIEW + RELAY_FIND + relayDark(3, tune.relayHold) / 1000)))) want = 1;
        holdRocks(t);
      }
    }
    // The salvage: its chance once for a cloud of pieces that is not to reach the ship (for one whose piece goes by, --rocket-salvage-late, once it has gone). Then the whole panel nearest the ship, with life enough left, is offered
    // for as long as it is near and in view, and asked for when the ship has clear view enough ahead. (Under the deck the cloud's card says whether, not a chance.)
    if (doomed === null) salvageOf = salvageDue = false;
    else if (!salvageOf) {
      const due = salvageDraw(card, doomed, salvaged || gear.jobs < 1, tune.salvage, tune.salvageLate);
      if (due !== null) { salvageOf = true; salvageDue = due; }
    }
    if (gear.staged) { if (gp.on === 1 && !taken && free && hatch) want = 2; }
    else if (!taken && !kept) {
      let best = -1, near = SALVAGE_NEAR;
      if (salvageDue && gear.jobs > 0 && free && hatch && lull.act <= 0 && cloud > SALVAGE_AFTER && sw.hunter < 0 && !sw.rocks.some((k) => k.live))
        for (let i = 0; i < sw.pieces.length; i++) {
          const b = sw.pieces[i]!, d = Math.hypot(b.x - mark.x, b.y - mark.y, b.z - mark.z);
          if (b.live && b.shape === 1 && b.kind === 0 && d < near && (b.life - b.age) * 1000 >= salvage.minLifeMs && inView(b)) { near = d; best = i; }
        }
      if (best >= 0) {
        const b = sw.pieces[best]!;
        gp.on = 1; gp.i = best; gp.x = b.x; gp.y = b.y; gp.z = b.z; gp.turn = b.turn; gp.rate = b.rate; gp.size = b.size;
        if (orbitSeen(o, p.r, SALVAGE_VIEW, world.dims.cw, world.dims.vh, o.z > 0 && mark.x < -0.5 * p.r)) want = 2;
      } else if (gp.on === 1) { gp.on = 0; gp.i = -1; }
    }
    if (taken) {
      // (how it ended; a gear that never says is taken to have failed, and what it held is let go of)
      if (gear.did || t - takenAt > JOB_MS) {
        r.logEv(t, taken === 1 ? (gear.did === 1 ? 'a relay goes round the satellites' : 'the relay does not come off') : gear.did === 1 ? 'the ship takes a panel aboard' : 'the ship does not get the panel');
        if (taken === 1) relayDue = false; else { salvageDue = false; salvaged = true; if (gp.on === 2) gp.on = 0; }
        taken = 0; gear.did = 0;
      }
      want = 0;
      // (a relay or a salvage counts with the satellites: the turn up over the poles waits for the quiet stretch after it too)
      ship.apart.satsT = t;
    } else if (asked && gear.ask === 0) { taken = asked; takenAt = t; want = 0; played ||= taken === 2; salvaged ||= taken === 2; r.logEv(t, taken === 1 ? 'the dish comes out for a relay' : 'the ship goes after a drifting panel'); }
    gear.ask = asked = want;
    // (the long idle's call home may wait for a job that has begun: flight/flight, --rocket-act-hold)
    r.flight.act.job = taken !== 0;
  };

  /** Each frame, before the ship is drawn, so that one render takes both. `company`: the visitor is about, and the ship is let be. */
  const frame = (t: number, dt: number, company = false) => {
    if (off) return;
    if (ship.phase !== 'chase' || ship.lostT >= 0 || hitAt >= 0 || blocked()) gearOff();
    // (a struck ship that is no longer the one flying, or is not let fly, is not turning)
    if (hitAt >= 0 && (ship.phase !== 'chase' || ship.launchT !== hitFlight || blocked())) unstruck();
    if (ship.phase === 'pad' || blocked()) {
      // Home. What is still round the planet is not cut off with the flight: it drifts on with nothing aimed at it while the planet gathers it in behind
      // itself and leaves (ScrollTarget `holds`, sats3d), and is cleared once that is done. Not where nothing is let move, and never for long.
      if (!blocked() && swarmBusy(sw) && !!scrollTarget.gl && swarmStays(scrollTarget.holds, leftAt < 0 ? 0 : t - leftAt)) {
        if (leftAt < 0) { leftAt = t; quiet(); }
        stepSwarm(sw, dt, scrollTarget.pos.r); send(true);
      } else reset();
      home = true; slowAt = -1; ship.apart.wait = false; return;
    }
    // a new flight: it opens with the other of the two than the flight before it did (the first of a page load: with the satellites, or as --rocket-opens has
    // it by the day or the page), and is dealt the wait before its own gear first comes out (--rocket-wait-jitter; the gear reads it, rocketParts3d)
    if (home) {
      if (leftAt >= 0) reset();
      const tune = world.tune;
      satsFirst = tune.satsFirst >= 0.5;
      const dealt = flightDeal(opens, opensNext, opens === null ? firstOpens(tune.opens, today(), planetFor(location.pathname, 3), pageDraw(location.pathname)) : 'sats', tune.waitJitter, Math.random(), satsFirst);
      r.flight.act.satsWait = satsWait(dealt.opens, 1, satsFirst); r.flight.act.satsFirst = satsFirst;
      turnFirst = opens === null && opensNext === null && dealt.opens === 'turn';
      home = false; salvaged = false; trips++; opens = dealt.opens; opensNext = null; had = 0; again = false; lastOut = -1; poled = false;
      gearFirst.s = waitNext >= 0 ? waitNext : dealt.gear; waitNext = -1;
      r.logEv(t, opens === 'sats' ? 'this flight opens with its satellites' : 'this flight opens with the turn up over the poles');
    }
    if (slowAt < 0 && orbitSettled(ship.orbit)) slowAt = t;
    const p = scrollTarget.pos, o = ship.orbit, there = !!scrollTarget.gl && scrollTarget.shown && p.r > 1;
    if (ship.lostT >= 0) {
      if (t - ship.lostT >= LOST_MS) over();
      if (there) { step(dt, null); send(true); }
      return;
    }
    const flying = ship.phase === 'chase' && !ship.landWanted && o.on;
    const x = ship.x + ship.fxNow.ox, y = ship.y + ship.fxNow.oy;
    mark.x = x - p.cx; mark.y = y - p.cy; mark.z = o.z;
    if (hitAt >= 0) {
      // Struck: it goes on round with its engine dark, turning (rocketParts3d reads how far), and comes apart where it has got to.
      if (t - hitAt >= breakupMs) { unstruck(); lose(t); return; }
      lastTurn.ms = t - hitAt; o.thrust = 0; ship.landWanted = false; ship.homing = false;
      if (there) { step(dt, null); send(true); }
      return;
    }
    const seenShip = front(mark) && x < world.dims.cw - 12;
    // Out they come once the ship has been round long enough, has nothing else out, and has enough of its pass in front still ahead for them to be seen leaving it.
    // Not soon after its turn up over the poles: they wait for a long quiet stretch after it, as the turn does after them (core/orbit orbitQuiet).
    // A long stay's next batch (--rocket-batches): only into an orbit that is empty again, the quiet stretch run out since anything of theirs or the turn last
    // went on, and with the hull at its home angle (a quiet lap's roll or look at the planet is let end first: it does not know that they are coming).
    // (A change up over the poles that came unannounced counts as the turn does: the quiet stretch runs from it too.)
    const out = roundPlanet();
    if (out > 0 || left > 0 || (o.turn === 3) !== poled) lastOut = t;
    poled = o.turn === 3;
    const encore = done && left === 0 && mayEncore(world.tune.batches, had, out, Math.max(lastOut, ship.apart.satsT, ship.apart.turnT), t) && r.flight.level();
    // (a first flight that the page load's draw has open with the turn waits for them as long as any flight that opens with the turn)
    const due = slowAt >= 0 && orbitSettled(o) && (done ? encore : t - slowAt >= satsWait(opens, turnFirst ? 2 : trips, satsFirst) && orbitQuiet(ship.apart.turnT, t));
    // A host's cue keeps the quiet stretch after the turn up over the poles, as their own wait does. It is for this flight: one that is on its way down has
    // lost it. And it never adds to satellites that are out (the cue is refused while any are; this holds it too).
    if (cued) satsOwed = true;
    if (cued && ship.phase !== 'chase') cued = false;
    if (cued && left === 0 && there && flying && orbitQuiet(ship.apart.turnT, t) && !sw.sats.some((b) => b.live)) { cued = false; forced = true; }
    if (left === 0 && there && flying && !ship.returning && (forced || (due && !company && !bay.busy && orbitSeen(o, p.r, SATS_VIEW, world.dims.cw, world.dims.vh, o.z > 0.7 * p.r && x < p.cx + 0.2 * p.r)))) {
      // (a batch after the flight's first that nobody asked for: the second chapter of a long stay)
      again = done && !forced; if (again) r.logEv(t, 'the orbit is empty again: one more batch of satellites');
      left = FEW + Math.floor(rand() * (MANY - FEW + 1)); next = askedAt = t; had = done ? had + 1 : 1; done = true; forced = false; first = true; told = false; cued = false; // (a cue still kept is met by this batch)
      // their places: evenly round the orbit, the ship's own among them (s behind it, one after the other)
      apart = ORBIT_LAP / (left + 1);
      // one orbit for the whole train, or a change of the ship's while it is letting them out would scatter them
      train.far = o.far; train.inc = o.inc; train.ax = o.ax;
      r.logEv(t, 'the ship opens its hatch for its satellites');
    }
    if (left > 0) {
      // (the hatch never opened in the time it is given, and none came out: the flight has not had its satellites, and waits for them as it did at first.
      // The turn up over the poles has waited for them once and does not wait again: `missed`)
      // (a second or third batch that is given up so is not counted, and may be tried again when the quiet stretch has run out once more)
      if (again && t - askedAt > HATCH_WAIT && flying && !told) { left = 0; had--; again = false; }
      else if (t - askedAt > HATCH_WAIT && flying && !told) { left = 0; done = false; missed = true; slowAt = t; }
      else if (!flying || t - askedAt > HATCH_WAIT) left = 0;
      // one at a time out of the open hatch, while we can see it (with no 3D ship there is no hatch to wait for)
      else if (first && there && seenShip && (bay.open || !ship.r3d)) { first = false; next = t + FIRST; }
      else if (!first && there && t >= next && seenShip && (bay.open || !ship.r3d)) {
        const out = bay.open && ship.r3d;
        from.x = (out ? bay.x : x) - p.cx; from.y = (out ? bay.y : y) - p.cy; from.z = o.z + (out ? 6 : 0);
        train.th = o.th;
        const i = launch(sw, train, from, p.r, left * apart, out ? bay.dx * EJECT : 0, out ? bay.dy * EJECT : 0);
        // now and then one catches the light on a panel as it opens (never with motion reduced)
        if (i >= 0) { released++; sw.sats[i]!.glint = !calm.matches && (glintNext || glintDue(released, world.tune.glint)); glintNext = false; }
        // (the host hears of them here, with the hatch open and the first one out of it: not when they were asked for, which can be long before)
        if (i >= 0 && !told) { told = true; r.tell('satellites'); }
        left = i < 0 ? 0 : left - 1;
        next = t + APART;
        // (word a host left for the rocks while they were coming out stands: its rocks come once the hatch has shut, and the flight's own do not follow them)
        if (!left) { shutAt = t + SHUT_AFTER; thrown = 0; if (!(rocksCued && rocksAt >= 0)) { rocksCued = false; rocksAt = rocksDue = t + SPREAD; aimBy = rocksAt + AIM_WAIT; } }
      }
    }
    // It stands upright from the moment they are due until the hatch has shut behind the last, and the hatch opens only once it stands.
    ship.poise = flying && !ship.returning && (left > 0 || t < shutAt + STAND_AFTER) ? 1 : 0;
    if (ship.poise) ship.apart.satsT = t;
    // (a cue for them is met once the hatch has shut behind the last, whether they were let out for it or were about to be anyway)
    satsOwed &&= cued || forced || ship.poise !== 0;
    // On a flight that opens with them the turn up over the poles waits until they have been asked for (from then the quiet stretch after them keeps it off),
    // or until a host asks for the turn (`cue('turn')`: it then goes first, and the satellites keep their quiet stretch after it);
    // not where there is no planet in 3D to let them out round, or the turn would wait for ever. (Under a trace none of this runs: the turn comes as recorded.)
    ship.apart.wait = turnWaits(opens, done || missed || r.flight.ask.turn, there);
    // The hatch is spoken for from when they are due until they are out: the ship's own gear does not start meanwhile. Nor while a piece of wreckage is coming
    // for the ship or it is stepping aside (a relay and a salvage ask for a hatch that is not spoken for, so they do not start then either).
    const dodging = sw.hunter >= 0 || passing || ship.dodge.ms >= 0;
    // (the turn up over the poles does not begin under a step aside either: it counts with the satellites it came from)
    if (dodging) ship.apart.satsT = t;
    // Nor from when the rocks come in until the cloud they make has spread, nor under a cloud that has a piece for the ship: nothing of the ship's is out for that.
    // (A panel a check has staged is gone after at once, as it was.)
    const stir = world.tune.hitLead > 0 && !gear.staged && gearWaits(rocksAbout(t), doomed === null ? -1 : cloud, doomed === true, SALVAGE_AFTER);
    // And gear of the ship's that is still out as the rocks come due is let in first: they wait for it as they wait for a relay, no longer than its longest turn
    // out (core/asks rocksWait). On a first batch the gear's own turns fall clear of the rocks; a later batch can come among them.
    if (world.tune.hitLead > 0 && !gear.staged && rocksDue >= 0 && rocksWait(scrollTarget.stow.busy, (t - rocksDue) / 1000, GEAR_OUT)) holdRocks(t);
    // Nor do they come while the hatch lets satellites out, or before it has shut behind the last (core/asks hatchHolds): only a host's word can be due then.
    if (hatchHolds(left, t < shutAt)) holdRocks(t);
    // On its way back to the orbit it was called out of the hatch stays shut, and is spoken for: nothing of the satellites' or the gear's opens it until it is there.
    bay.cargo = hatchAsk(flying, ship.returning, left > 0, ship.poiseK >= 0.98 || !ship.r3d, t < shutAt, (due && !company) || dodging || stir);
    // (a relay and a salvage wait for the quiet stretch after the turn up over the poles, as the satellites do: core/orbit orbitQuiet; a check's own do not)
    gearStep(t, dt, flying && there && !company && seenShip && !!ship.r3d && orbitSettled(o) && (orbitQuiet(ship.apart.turnT, t) || relayNow || gear.staged));
    // A cued turn of the gear is still waiting while the bay has not taken the word, and then under way until the bay is shut again.
    gearOwed = geared && (gear.force > 0 || (gearOwed && bay.busy));
    if (rocksCued) rocksOwed = true;
    if (rocksAt >= 0 && t >= rocksAt) {
      if (!flying || !sw.sats.some((b) => b.live)) rocksAt = -1;
      else if (there) rocksAt = rocks(t >= aimBy) || t >= aimBy ? -1 : t + 250;
    }
    if (rocksAt < 0) rocksCued = false;
    rocksOwed &&= rocksCued || sw.rocks.some((k) => k.live);
    if (!swarmBusy(sw)) { noCloud(); if (passing || coming) callOff(t); if (space) send(false); return; }
    if (there) {
      let pieces = 0;
      for (const b of sw.pieces) if (b.live) pieces++;
      if (!pieces) noCloud();
      else { if (doomed === null) deal(t); cloud += dt; }
      // Only a ship in its slow orbit, seen, going nowhere and with nobody else about can be hit.
      let aim: Obstacle | null = null;
      if (doomed && !gear.panel.on && flying && !company && ship.r3d && !ship.homing && !o.hurry && !seq.s.stacked && seenShip && orbitSettled(o)) {
        mark.r = Math.max(7, 0.3 * 27.2 * (world.tune.size / 24) * ship.shown);
        // (how big its own pieces will be: px to a unit of its drawing, as it is shown now)
        sw.shipPx = (world.tune.size / 24) * ship.shown;
        aim = mark;
        // (seen coming, the piece's way is longer than it was: the clear view it waits for covers that way, the last turn and the flash)
        const a = (ship.ang * Math.PI) / 180, d = ship.dodge, lead = strikeLead(world.tune.hitLead, hitWait), need = lead > 0 ? Math.max(world.tune.hitView, lead + breakupMs / 1000 + SEEN_MORE) : world.tune.hitView;
        way.x = ship.x - p.cx; way.y = ship.y - p.cy; way.z = o.z; way.ax = Math.sin(a); way.ay = -Math.cos(a);
        // A piece that is to go by close: it is brought to, and held to a way through, the place beside the ship and not the ship's own. The side is chosen when a
        // piece is sent and kept while it is out; the place turns with the hull until the piece is held to its pass, and from then keeps where it lay from the ship.
        if (plan === WATCHES) {
          const g = NEAR_GAP * mark.r;
          if (sw.hunter < 0) nearSide = beside(g);
          if (!passing) { nearX = -way.ay * nearSide * g; nearY = way.ax * nearSide * g; }
          way.x += nearX; way.y += nearY;
        }
        if (sw.hunter < 0 && cloud > HUNT_AFTER && t >= tryAt && d.ms < 0 && d.offT < 0) {
          // One draw for the cloud: whether the ship will try to step aside from its piece, and whether the push will be enough. (Never with motion reduced.)
          if (plan < 0) { plan = calm.matches ? STAYS : dodgeDraw(rand, world.tune.dodge / 100, saves, losses); wantedAt = t; }
          if (wantedAt === -1) wantedAt = t;
          // No try (or no piece has found a fair line): the nearest piece goes straight onto it, as it always did.
          if (plan === STAYS || tries >= TRIES) {
            // (the card was a near pass or a step aside and no piece has found a fair line: the cloud is let go by, and the card is not turned into a loss)
            if (card >= 0 && plan !== STAYS && plan !== SHORT) doomed = false;
            // It sets off once the ship's end will be seen whole: clear view ahead for the piece's way, the last turn and the flash, and room in the window.
            else if (strikeSeen(need > 0 ? orbitView(o, p.r, world.dims.cw, world.dims.vh, need) : 0, need, roomy(x, y), hitWait)) {
              // (the piece must be one a reader sees. Sent the old way, after the long wait, it is still no smaller than asked, but it is drawn onto the ship)
              fair.size = world.tune.hitSize; fair.way = world.tune.hitWay; fair.pace = world.tune.hitPace; fair.late = heldLong(heldFor, world.tune.hitHold);
              shipLie.far = o.far; shipLie.inc = o.inc; shipLie.ax = o.ax; shipLie.th = o.th;
              if (t >= lookAt && hunt(sw, mark, lead, mark.r, inView, fair)) {
                heldBack = false;
                r.logEv(t, 'a piece of wreckage goes straight for the ship');
                // Seen coming: the porthole opens wide at it, as it does for a piece that goes by (a step of no length with its thrusters spent; no turn of the nose).
                if (lead > 0) { coming = true; d.ms = 0; d.offT = -1; d.jets = dodge.jetMs.length; d.side = 0; d.px = 0; d.nx = d.ny = 0; }
              }
              // (no piece far enough off and in view to be seen coming: that is waited for too, and no longer than the view is. But where pieces were there and
              // none was big enough or had a fair way of its own, the strike waits for one that is: that wait does not end the ship the old way)
              else if (t >= lookAt) { heldBack = sw.held; lookAt = fair.way > 0 || fair.size > 0 ? t + LOOK_AGAIN : 0; }
              if (sw.hunter < 0 && lead > 0 && !heldBack) hitWait += dt;
            } else if (!heldBack) hitWait += dt;
            // (held back for want of a fit piece: that wait runs on whether the ship's end would be seen just now or not, and ends with the cloud)
            if (heldBack && sw.hunter < 0) heldFor += dt;
          }
          // A try: a piece is brought round to the line of the hull, while the ship has view enough ahead for all of it to be seen.
          else if (orbitView(o, p.r, world.dims.cw, world.dims.vh, DODGE_VIEW) >= DODGE_VIEW
            && stalk(sw, way, Math.min(dodge.maxRangePx - 4, Math.max(dodge.minRangePx, dodge.minRangeRadii * mark.r) + LEAD_MORE), t - wantedAt > WIDE_AFTER ? Infinity : REACH_PX, 2 * mark.r))
            r.logEv(t, 'a piece of wreckage comes for the ship');
        } else if (passing) {
          // (a scroll since moves the planet and the ship with it: the pass is not held to)
          if (mind.lastScroll > passAt) letGo(sw);
        } else if (plan === WATCHES && sw.hunter >= 0 && sw.way.lead !== 0) {
          // On a fair line beside the hull, in view, and it will not touch: it is held to its pass from here. The ship makes no push and fires nothing: it turns
          // its nose a little toward the piece and opens its porthole wide as it goes by (flight/flight, from a step of no length with its thrusters spent).
          const g = NEAR_GAP * mark.r;
          if (!ship.man && onLine(sw, mark.r) && inView(sw.pieces[sw.hunter]!) && roomy(p.cx + way.x, p.cy + way.y) && orbitView(o, p.r, world.dims.cw, world.dims.vh, PASS_VIEW) >= PASS_VIEW
            && passGap(sw, way.ay * nearSide, -way.ax * nearSide, g, true) >= NEAR_LEAST * mark.r && commit(sw)) {
            passing = played = true; passAt = t;
            d.ms = 0; d.offT = -1; d.jets = dodge.jetMs.length; d.side = nearSide; d.px = 0; d.nx = d.ny = 0;
            r.logEv(t, 'a piece of wreckage is to go by close: the ship turns to watch it');
          } else if (sw.hunt > HUNT + LINE_WAIT) { letGo(sw); tries++; tryAt = t + AGAIN; }
        } else if (sw.hunter >= 0 && sw.way.lead !== 0) {
          // On a fair line, in view, with room to step: it is held to its pass from here, and the ship fires (flight/flight reads `ship.dodge`).
          const piece = sw.pieces[sw.hunter]!, short = plan === SHORT;
          if (!ship.man && onLine(sw, mark.r) && inView(piece) && orbitView(o, p.r, world.dims.cw, world.dims.vh, PASS_VIEW) >= PASS_VIEW && stepTo(dodgeDistance(mark.r, short), !short) && commit(sw)) {
            passing = played = true; passAt = t;
            d.ms = 0; d.offT = -1; d.jets = 0; d.side = step2.side; d.px = step2.far; d.nx = -way.ay * step2.side; d.ny = way.ax * step2.side;
            r.logEv(t, short ? 'the ship fires its side thrusters: too short a push' : 'the ship fires its side thrusters and steps aside');
          } else if (sw.hunt > HUNT + LINE_WAIT) { letGo(sw); tries++; tryAt = t + AGAIN; }
        }
        // (a scroll has taken the ship out of the window with its piece on the way: the piece is let go of, and another is sent when the ship is seen again)
        else if (coming && !(x > scrollTarget.glLeft && x < world.dims.cw && y > 0 && y < world.dims.vh)) letGo(sw);
      }
      // The pieces of a cloud that is not to end the ship cannot end it by straying into it: until the piece sent is held to its pass (and all through a near
      // pass) they are given a ship that nothing strikes. Nor can one stray into it while the piece that is to end it waits for the view (--rocket-hit-view).
      // Where that piece is to be seen coming (--rocket-hit-lead) none strays into it before either: not while it waits for a piece far enough off, not while a
      // piece is brought round to the hull for a push that is too short; and while the piece is on its way in, the swarm lets nothing else strike.
      const strays = world.tune.hitLead > 0 && !sw.pass.on && (sw.hunter < 0 || sw.way.lead !== 0);
      if (aim && (plan === WATCHES || (card >= 0 && plan === STEPS && !sw.pass.on) || (world.tune.hitView > 0 && sw.hunter < 0) || strays)) { ghost.x = mark.x; ghost.y = mark.y; ghost.z = mark.z; aim = ghost; }
      const struck = step(dt, aim);
      if (struck & SHIP) { coming = false; strike(t); }
      else if (struck & PAST && plan === WATCHES) { passing = false; doomed = false; r.logEv(t, 'the piece goes by close and the ship is whole'); }
      else if (struck & PAST) { passing = false; saves++; doomed = false; r.logEv(t, 'the piece goes by: the ship has stepped clear'); }
      else if (passing && !sw.pass.on) callOff(t);
      // (seen coming and let go of: the ship went out of sight or was called home, or the piece burnt away. The time it was coming counts as waited)
      else if (coming) { if (sw.hunter < 0) callOff(t); else hitWait += dt; }
    }
    send(true);
  };

  const pop = (i: number) => { if (!blow(sw, i)) return false; r.logEv(r.time.clock, 'a satellite blows up'); r.start(); return true; };

  // A press on a satellite is taken here, before the planet's grab or anything else sees it, and the click that follows it is swallowed. Any other press goes by.
  const onDown = (e: PointerEvent) => {
    swallowUntil = 0;
    // Only while the planet may be grabbed too, and the ship is whole and staying: what is leaving, or gone, takes no press.
    if (e.pointerType !== 'mouse' || e.button !== 0 || !scrollTarget.gl || !scrollTarget.ready || scrollTarget.dragging || ship.phase !== 'chase' || ship.lostT >= 0) return;
    if ((e.target as Element | null)?.closest?.(`a, button, input, textarea, select, summary, label, [role="button"], [role="dialog"], .rocket, ${r.at.current.pill}`)) return;
    // Where they are drawn; `live` again here, since nothing redraws the places of one that has gone while the canvas is idle.
    const best = drawnUnder(scrollTarget.satsSeen, e.clientX, e.clientY, REACH, (i) => sw.sats[i]?.live === true);
    if (best < 0 || !pop(best)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    swallowUntil = performance.now() + 700;
  };
  const onClick = (e: MouseEvent) => {
    if (performance.now() > swallowUntil) return;
    swallowUntil = 0; e.preventDefault(); e.stopImmediatePropagation();
  };
  if (!off) { addEventListener('pointerdown', onDown, true); addEventListener('click', onClick, true); }

  // A host's cues (Rocket's ref): the satellites at this flight's next chance in orbit that the quiet rule allows, and the two rocks at the satellites that
  // are out. Each answers true only where it will come of it (core/asks): not on the pad or on the way down, not for a second batch beside a first, and not
  // with a flight home owed (the rig's `homeOwed`: wanted, held for a booster that is still up, or grounded with the ship out).
  const liveSats = () => { let n = 0; for (const b of sw.sats) if (b.live) n++; return n; };
  // A host's cue for a look or a roll is refused while any of this has the ship (flight/flight asks, core/asks actBusy); under a trace none of it runs.
  r.flight.act.busy = () => !off && actBusy({
    hatch: bay.cargo > 0, coming: left > 0 || cued || forced, standing: ship.poise !== 0 || ship.poiseK !== 0, job: relayDue || asked !== 0 || taken !== 0,
    rocks: hitAt >= 0 || sw.hunter >= 0 || passing || ship.dodge.ms >= 0 || gearWaits(rocksAt >= 0 || sw.rocks.some((k) => k.live), doomed === null ? -1 : cloud, doomed === true, SALVAGE_AFTER),
  });
  r.flight.act.owed = () => !off && (satsOwed || rocksOwed || gearOwed);
  // (for a long stay's second turn: this flight's batches have all been out, and nothing of theirs or of any wreckage is still round the planet)
  r.flight.act.over = () => !off && done && left === 0 && !cued && !forced && !swarmBusy(sw) && !mayEncore(world.tune.batches, had, 0, 0, QUIET_MS);
  /** The satellites that are out with no rock on its way to them: the ones a rock can still be thrown at (`rocks`). */
  const preySats = () => { let n = 0; for (let i = 0; i < sw.sats.length; i++) if (sw.sats[i]!.live && !sw.rocks.some((k) => k.live && k.prey === i)) n++; return n; };
  r.cues.satellites = () => {
    if (off || !seq.s.booster || blocked() || !scrollTarget.gl) return false;
    if (!maySats({ flying: ship.phase === 'chase', whole: ship.lostT < 0 && hitAt < 0, homeward: r.homeOwed(), asked: cued || forced, coming: left, live: liveSats() })) return false;
    cued = true; r.start(); return true;
  };
  // The rocks only leave word, as the ship's own acts do: they come due a beat from now, as the flight's own rocks come due, and wait for what those wait
  // for: a relay, the ship's own gear, the hatch (the frame holds them). Due, they are thrown at once, in view or not, as a cue's always were.
  r.cues.rocks = () => {
    if (off || !mayRocks({ inOrbit: ship.phase === 'chase' && ship.orbit.on, whole: ship.lostT < 0 && hitAt < 0, homeward: r.homeOwed(), asked: rocksCued && rocksAt >= 0, live: preySats() })) return false;
    rocksAt = rocksDue = aimBy = rocksWord(r.time.clock, RELAY_ROCKS); rocksCued = true; thrown = 0; r.start(); return true;
  };
  // One turn of the ship's own gear, the dish, the probe and the arm one after the other. It only leaves word (`gear.force`, which the bay reads when it next
  // may open): the bay opens on its own terms as ever, with a clear view of the whole turn, the hull at home, the hatch not spoken for by satellites, and
  // no rocks or fresh wreckage about. Word that is still there when the flight is over goes with it.
  r.cues.gear = () => {
    if (!mayGear({ inOrbit: ship.phase === 'chase' && ship.orbit.on, whole: ship.lostT < 0 && hitAt < 0, homeward: r.homeOwed(), shown: !off && !!ship.r3d && !!scrollTarget.gl && !blocked(), out: bay.busy, asked: gear.force > 0 })) return false;
    gear.force = gearTurn(gearCues++); geared = true; r.start(); return true;
  };
  // Dev checks for the step aside: `save()` and `fail()` send a piece at the ship now, from the pieces there are, for a full step and for too short a push;
  // `go()` does it as the chances have it (--rocket-dodge, and what the visit has seen). False with no pieces about. `state()` says where it stands.
  // (A piece sent for a check is taken from anywhere, and as many are tried as it takes: the ship is not struck without its step for want of a fair line.)
  const dbgD = window as unknown as { __dodge?: unknown };
  const threat = (kind: number) => {
    if (!sw.pieces.some((b) => b.live) || ship.lostT >= 0 || hitAt >= 0 || passing || coming || gear.panel.on > 0) return false;
    letGo(sw); noCloud();
    doomed = true; cloud = HUNT_AFTER + 1;
    if (kind >= 0 && !calm.matches) { plan = kind; tries = -Infinity; wantedAt = -1e9; }
    r.start();
    return true;
  };
  if (process.env.NODE_ENV !== 'production') dbgD.__dodge = {
    save: () => threat(STEPS), fail: () => threat(SHORT), go: () => threat(-1),
    // (a piece that is to go by close, and one that is to end the ship with no step: it waits for the view as any does)
    near: () => threat(WATCHES), strike: () => threat(STAYS),
    state: () => {
      const q = sw.pieces[sw.hunter], p = scrollTarget.pos, d = ship.dodge;
      return {
        card, hitWait, coming, heldBack, heldFor, late: heldLong(heldFor, world.tune.hitHold), sent: q?.live ? { size: drawnSize(q, sw.hunter), kind: q.kind, shape: q.shape, way: sw.aim.on, fast: sw.aim.fast } : null, eta: sw.eta, hunt: sw.hunt, nearSide, view: orbitView(ship.orbit, p.r, world.dims.cw, world.dims.vh, 5), room: roomy(ship.x + ship.fxNow.ox, ship.y + ship.fxNow.oy),
        c: r.time.clock, plan, tries, saves, losses, passing, doomed, cloud, hunter: sw.hunter, lead: sw.way.lead, passMs: sw.pass.on ? sw.pass.ms : -1, r: mark.r,
        piece: q?.live ? { x: p.cx + q.x, y: p.cy + q.y, z: q.z } : null, range: sw.hunter >= 0 ? Math.hypot(sw.way.rx, sw.way.ry) : -1,
        gap: q?.live ? Math.hypot(q.x - mark.x, q.y - mark.y, q.z - mark.z) : -1,
        ship: { x: ship.x + ship.fxNow.ox, y: ship.y + ship.fxNow.oy, x0: ship.x, y0: ship.y, ang: ship.ang, spin: ship.fxNow.spin },
        dodge: { ms: d.ms, off: d.offT >= 0, px: d.px, side: d.side, nx: d.nx, ny: d.ny, jets: d.jets }, alarm: ship.alarm,
      };
    },
  };

  // Debug hook for checks: `next dev` only. `go()` lets them out at the next chance in orbit, `pop(i)` blows one up, `rocks()` throws the two rocks
  // (the first strike follows), `glint()` has the next one out catch the light, `hit(side)` strikes the ship now, in orbit (its last turn, then its
  // pieces; side 1 or -1). `opens('sats' | 'turn')` has the next flight open with the satellites or with the turn up over the poles, whatever its turn was
  // (the flights after it take turns from there). `wait(s)` has the next flight's own gear wait that long before it first comes out, whatever it would draw.
  // A moon's stones: `__moon.explode(i)` (ScrollTarget).
  const dbg = window as unknown as { __sats?: unknown };
  if (process.env.NODE_ENV !== 'production') dbg.__sats = {
    go: () => { forced = true; r.start(); }, pop, rocks: () => { rocksAt = 0; aimBy = 0; thrown = 0; r.start(); },
    glint: () => { glintNext = true; },
    opens: (kind: Opens) => { opensNext = kind === 'turn' ? 'turn' : 'sats'; },
    wait: (secs: number) => { waitNext = Math.max(0, secs); },
    hit: (side = 1) => {
      if (ship.phase !== 'chase' || !ship.orbit.on || ship.lostT >= 0 || hitAt >= 0) return false;
      const a = (ship.ang * Math.PI) / 180;
      sw.hx = -side * Math.cos(a); sw.hy = -side * Math.sin(a); sw.shipPx = (world.tune.size / 24) * ship.shown;
      strike(r.time.clock); r.start();
      return true;
    },
    state: () => ({
      opens, opensNext, wait: ship.apart.wait, trips, done, had, again, gearWait: gearFirst.s,
      encoreIn: done ? Math.max(0, Math.max(lastOut, ship.apart.satsT, ship.apart.turnT) + QUIET_MS - r.time.clock) : -1,
      card, played, deck: fates.cards.slice(0, fates.n), dealt: fates.at, decks: fates.decks,
      left, cargo: bay.cargo, open: bay.open, mouth: { x: bay.x, y: bay.y }, lost: ship.lostT >= 0, doomed, cloud, hunter: sw.hunter,
      struck: hitAt >= 0 ? lastTurn.ms : -1, side: lastTurn.side, flashes: sw.bursts.filter((f) => f.age < 1).map((f) => ({ x: scrollTarget.pos.cx + f.x, y: scrollTarget.pos.cy + f.y, age: f.age, hard: f.hard })),
      glints: sw.sats.flatMap((b, i) => (b.live && b.glint ? [i] : [])), parts: sw.pieces.flatMap((b) => (b.live && b.shape ? [b.shape] : [])),
      rocks: sw.rocks.flatMap((k) => (k.live ? [{ x: scrollTarget.pos.cx + k.x, y: scrollTarget.pos.cy + k.y, z: k.z, prey: k.prey }] : [])),
      sats: sw.sats.flatMap((b, i) => (b.live ? [{ i, x: scrollTarget.pos.cx + b.x, y: scrollTarget.pos.cy + b.y, z: b.z, front: front(b) }] : [])),
      pieces: sw.pieces.filter((b) => b.live).length,
    }),
  };

  // The gear's own checks, `next dev` only. `job(k)`: the gear to bring out next (1 dish, 2 probe, 3 arm). `relay()`: a relay at the next chance, without the wait
  // for them to spread (the satellites must be out: `__sats.go()`). `salvage(fate)`: a panel staged beside the ship and gone after at the next chance (fate 1: it is
  // caught, 2: missed, 0: by chance); no piece is sent after the ship meanwhile. `calm(ms)`: no rocks are thrown for that long, so the satellites stay whole for
  // a check. `state()`: what is asked, taken and offered.
  const dbgGear = window as unknown as { __gear?: unknown };
  if (process.env.NODE_ENV !== 'production') dbgGear.__gear = {
    job: (k: 1 | 2 | 3) => { gear.force = k; r.start(); },
    relay: () => { relayOf = shutAt; relayDue = relayNow = true; relayBy = r.time.clock + 60000; r.start(); },
    calm: (ms = 60000) => { calmBy = r.time.clock + ms; },
    salvage: (fate: 0 | 1 | 2 = 0) => {
      const i = sw.pieces.findIndex((b) => !b.live), o = ship.orbit;
      if (i < 0 || ship.phase !== 'chase' || !o.on || ship.lostT >= 0 || hitAt >= 0 || taken || kept || gear.staged) return false;
      Object.assign(sw.pieces[i]!, { live: true, age: 0, life: 90, kind: 0, size: 1, shape: 1, far: o.far, inc: o.inc, ax: o.ax, th: o.th, wfar: o.far, winc: o.inc, wax: o.ax, pace: 1, wpace: 1, ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0, k: 0.3, lag: 0, x: mark.x, y: mark.y, z: mark.z, turn: 0.6, rate: 1.1 });
      Object.assign(gear.panel, { on: 1, i, turn: 0.6, rate: 1.1, size: 1 });
      gear.staged = true; gear.fate = fate; doomed = false; sw.r = scrollTarget.pos.r; r.start();
      return true;
    },
    state: () => ({ ask: gear.ask, did: gear.did, jobs: gear.jobs, lit: gear.lit, white: gear.white, panel: { ...gear.panel }, staged: gear.staged, relayDue, salvageDue, salvaged, taken, kept, doomed, cloud }),
  };

  const dispose = () => {
    gearOff(); delete dbgGear.__gear;
    reset(); gearFirst.s = 0;
    removeEventListener('pointerdown', onDown, true); removeEventListener('click', onClick, true);
    unstruck();
    delete dbg.__sats; delete dbgD.__dodge;
  };
  /** For the visitor (flight/alien): a satellite it could go after, in view on our side of the planet (-1: none); where one is, window px; and one taken, with no pieces. */
  const pick = () => {
    const p = scrollTarget.pos;
    for (let i = 0; i < sw.sats.length; i++) { const b = sw.sats[i]!; if (b.live && b.z > 0 && p.cx + b.x < r.world.dims.cw - 30 && p.cy + b.y > 30) return i; }
    return -1;
  };
  const at = (i: number, out: { x: number; y: number }) => { const b = sw.sats[i], p = scrollTarget.pos; if (!b?.live) return false; out.x = p.cx + b.x; out.y = p.cy + b.y; return true; };
  const take = (i: number) => { const b = sw.sats[i]; if (b?.live) { b.live = false; r.logEv(r.time.clock, 'a satellite is taken'); } };
  /** Something of theirs is under way that a still would show (core/asks satsCalm): not satellites that are out and only going round. */
  const acting = () => { let loose = 0; for (const b of sw.pieces) if (b.live) loose++; for (const b of sw.rocks) if (b.live) loose++; return !satsCalm({ coming: left, standing: ship.poise !== 0 || ship.poiseK !== 0, struck: ship.lostT >= 0 || hitAt >= 0, loose }); };
  return { frame, reset, dispose, busy: () => left > 0 || ship.lostT >= 0 || swarmBusy(sw), acting, pick, at, take };
}
