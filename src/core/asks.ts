/**
 * The rules for what a host asks of the flight through the ref of `<Rocket>` (flight/rig RocketHandle), and for what its events say. Kept here, with no
 * page and no flight in them, so that each can be tested alone; Rocket and flight/sats ask them.
 *
 * One rule runs through them: a command answers true only where what it asks for will come of it, as far as can be known when it is asked.
 */
import { lapBegins, lookBegins } from './arc';

/**
 * The number an event carries for its flight. A flight is counted at its liftoff, and the countdown comes before it: a countdown carries the number of
 * the flight it starts, one more than the flights so far. (One that is called off has started none: the next countdown carries the same number.)
 */
export const eventFlight = (name: string, flights: number) => (name === 'countdown' ? flights + 1 : flights);

/**
 * `cue('satellites')`: may a batch be asked for now? Only on a flight that is up and whole and not called home, with no batch asked for or coming out,
 * and with none of an earlier batch still round the planet: what is out at once is never more than the one batch of 3 or 4.
 */
export const maySats = (f: { flying: boolean; whole: boolean; homeward: boolean; asked: boolean; coming: number; live: number }) =>
  f.flying && f.whole && !f.homeward && !f.asked && f.coming === 0 && f.live === 0;

/**
 * The satellites against the paints the primer still owes a flight (flight/prime, the `steady` Rocket gives it): are they calm enough for one to be made?
 * A batch a host cues can be out within seconds of the orbit, long before the primer's turn (3 s into the steady orbit), and satellites stay out for the
 * rest of the flight: were they to hold the primer for as long as any is out, a cue would cost the flight the paints its re-entry needs, and the way home
 * would stop for them (measured: one frame of 0.23 s at the plasma's start). So satellites that are out and only going round do not hold it: they move
 * at the ship's own pace, which the primer's still is already taken with. What does hold it is what is under way or moves fast: a batch still `coming`
 * out, the ship `standing` for it with its hatch open (or easing back from that), a ship `struck` or lost, and anything `loose` (rocks, wreckage).
 */
export const satsCalm = (f: { coming: number; standing: boolean; struck: boolean; loose: number }) => f.coming === 0 && !f.standing && !f.struck && f.loose === 0;

/**
 * `cue('rocks')`: may the two rocks be asked for now? Only with the ship whole in its orbit and not called home, which is what the frame asks before it throws
 * them; with none `asked` for already that have not come yet; and with satellites to throw them at: `live` counts those that are out with no rock on its
 * way to them, since a rock is thrown at no other.
 */
export const mayRocks = (f: { inOrbit: boolean; whole: boolean; homeward: boolean; asked: boolean; live: number }) => f.inOrbit && f.whole && !f.homeward && !f.asked && f.live > 0;
/**
 * `cue('rocks')` throws nothing itself: it leaves word that the rocks are due, a `beat` (ms) after the flight's `clock` now. That is how the flight's own
 * rocks come due, so whatever makes those wait makes these wait: a relay under way, the ship's own gear out, the hatch still open for satellites. (A time of
 * 0 is a check's own "at once", which nothing holds; below 0 there are none.)
 */
export const rocksWord = (clock: number, beat: number) => Math.max(0, clock) + Math.max(1, beat);
/** The rocks' time as a wait leaves it: `at` when they are due, `t` now, `beat` how long after the last frame that held them they come, ms. Only rocks that are due at a time (above 0) are held. */
export const rocksHeld = (at: number, t: number, beat: number) => (at > 0 && at < t + beat ? t + beat : at);
/**
 * Whether the rocks wait this frame for the hatch. `coming`: satellites still to come out of it; `open`: it has not shut behind the last yet. The flight's own
 * rocks come due long after it has shut; word a host left while it was open waits here, and its rocks come once the hatch has shut.
 */
export const hatchHolds = (coming: number, open: boolean) => coming > 0 || open;

/**
 * A flight home is owed: one is `wanted` now, a host's `home()` is `held` until the pad is clear, or the rocket is `grounded` with the ship `out`, which is
 * sent home as soon as the pad is clear for it. Every cue asks this as its `homeward`: what it asked for would be cut short by the call, or never begun.
 */
export const homeOwed = (wanted: boolean, held: boolean, grounded: boolean, out: boolean) => wanted || held || (grounded && out);
/**
 * A ship that has been struck is not whole, though it is not lost yet: it goes on round with its engine dark, turning, and comes apart. `lost`: when it came
 * apart; `turn`: how long it has been turning, ms (below 0: neither). Nothing is asked of such a ship and nothing calls it home.
 */
export const shipWhole = (lost: number, turn: number) => lost < 0 && turn < 0;

/**
 * `home()` asked while the booster is still under the ship, in the air or in the arms. A landing wanted then makes the pad hurry the booster home
 * (core/pad `landWanted`), and the booster is never in a hurry for a host: so the ask is held, and passed on as an ordinary flight home once the pad
 * is clear for the ship (core/pad `mayLand`). `held` is when it was asked, `since` the reader's last scroll or manoeuvre, on the same clock; `flying`,
 * `whole` and `wanted` say the ship is up, not lost, and wanted home anyhow; `clear` that the pad is clear. (Plain arguments: the frame asks it.)
 * - 'drop': the flight is over or the ship lost, a landing is wanted anyhow, or the reader has scrolled or flown it since (which calls any flight home off);
 * - 'go': the pad is clear: the flight home is wanted now;
 * - 'wait': not yet.
 */
export const heldHome = (held: number, flying: boolean, whole: boolean, wanted: boolean, since: number, clear: boolean): 'wait' | 'go' | 'drop' =>
  !flying || !whole || wanted || since > held ? 'drop' : clear ? 'go' : 'wait';

/**
 * The gear's jobs and the long idle's call home (flight/sats asks these each frame). The same rule: a job is begun only where it can be seen through.
 *
 * A relay through the satellites is asked for only when the long idle's call home leaves room for the whole of it. `callIn`: seconds to that call (Infinity:
 * there is none); `hold`: seconds the call may wait for a job that has begun (--rocket-act-hold; 0: it does not wait); `need`: the longest a relay takes from
 * being asked for to its last light going dark, s. A call that came in the middle folded the dish away with the relay half done.
 */
export const relayFits = (callIn: number, hold: number, need: number) => callIn + Math.max(0, hold) >= need;

/**
 * Whether a relay is still wanted, and with it whether the rocks stay back for it. `jobs`: the gear's jobs are on; `live`: satellites are out; `taken`: the
 * gear has taken this relay up and has not yet said how it ended; `inTime`: the time a relay may be asked in is not over. A relay that is under way stands
 * past that time until it has ended, so the rocks do not come in on the satellites it is going round.
 */
export const relayStands = (jobs: boolean, live: boolean, taken: boolean, inTime: boolean) => jobs && live && (taken || inTime);

/**
 * Whether the long idle's call home waits this frame. `job`: a job of the gear's that has begun is still under way; `hold`: the most it may wait, s
 * (--rocket-act-hold; 0: never); `late`: how long ago the call came due, s. It waits no longer than `hold`, so nothing can keep a ship up. Only the idle
 * call asks this: a pointer's call home is never held.
 */
export const callWaits = (job: boolean, hold: number, late: number) => job && hold > 0 && late < hold;

/**
 * Whether the ship's own gear stays in for what is about. `rocks`: rocks are on their way in; `cloud`: how old the cloud of wreckage is, s (below 0: there is
 * none); `coming`: the cloud is to send a piece at the ship; `settled`: a cloud this old has spread, s. So nothing of the ship's is out when the rocks strike,
 * nor while a fresh cloud flies apart round it, nor under a cloud that has a piece for it.
 */
export const gearWaits = (rocks: boolean, cloud: number, coming: boolean, settled: number) => rocks || (cloud >= 0 && (coming || cloud < settled));

/**
 * Whether the rocks wait this frame for the ship's own gear. `out`: gear of the ship's is out; `late`: how long ago the rocks first came due, s; `most`: the
 * most they wait, s. The gear does not start once rocks are about (gearWaits), but gear that began before can still be out as they come due: on a long stay a
 * later batch of satellites falls among the gear's own turns. Then the rocks wait until it is in, and no longer than `most`, so nothing can keep them off.
 */
export const rocksWait = (out: boolean, late: number, most: number) => out && late < most;

/**
 * The cues for the ship's own acts in orbit: `gear`, `roll`, `look`, `turn`, `salute`. They share their ground, `up`: the ship whole in its orbit and not
 * called home, which is what the rocks ask, and `shown`: the act is there to be had (the planet and the ship are drawn, the rocket is let fly, and no recorded
 * flight is being replayed: that has none of them). Each adds what is its own, and none of them hurries anything: what it asks for begins at the next moment
 * the flight would begin it of itself (a clear view, the hull at home, nothing else under way), and is kept for this flight only.
 */
type Up = { inOrbit: boolean; whole: boolean; homeward: boolean; shown: boolean };
const up = (f: Up) => f.inOrbit && f.whole && !f.homeward && f.shown;

/** `cue('gear')`: one turn of the ship's own gear. Not while gear of the ship's is `out` (its own turn, a relay's dish, the arm after a panel), nor with one `asked` for already. */
export const mayGear = (f: Up & { out: boolean; asked: boolean }) => up(f) && !f.out && !f.asked;
/** The gear a cue brings out: the dish, the probe, the arm, one after the other (1, 2, 3: core/state `gear.force`). `n`: how many cues this visit has had before. */
export const gearTurn = (n: number) => (1 + (((n % 3) + 3) % 3)) as 1 | 2 | 3;

/**
 * `cue('roll')`, `cue('look')`: one of a quiet lap's two moves on the next lap that has room for it, whatever the deck would have dealt. `tuned`: the move is
 * tuned on; `asked`: one of the two is asked for already; `moving`: the hull is off its home angle now (a roll, a look, the salute); `room`: a pass of this
 * orbit has room for the move, as far as its passes have shown (`rollFits`, `lookFits`).
 */
export const mayLap = (f: Up & { tuned: boolean; asked: boolean; moving: boolean; room: boolean }) => up(f) && f.tuned && !f.asked && !f.moving && f.room;
/**
 * Whether a look at the planet, as wide and as long at its end as it is tuned (`deg`, `hold` s), has a pass of this orbit to be made on. `view`: the longest
 * clear view the orbit's passes have had where a lap's move looks for its room, s (flight/flight reads it as each pass comes into the window). 0: none read
 * yet, so nothing says it does not fit and the cue is taken. A look too wide or too long for every pass would be asked for on each lap and never come: the cue
 * answers false instead.
 */
export const lookFits = (view: number, deg: number, hold: number) => view <= 0 || lookBegins(view, deg, hold);
/**
 * The same for a roll as it is tuned (`rate` deg/s, out to `reach` deg, `dwell` s at rest there): the way out, the wait at the reach and the way home must fit
 * the longest clear view the orbit's passes have had (`view`, as for `lookFits`; 0: none read yet, the cue is taken), by the rule a lap begins a roll on
 * (core/arc `lapBegins`). A roll too slow, too far or too long at its reach for every pass would be asked for on each lap and never come: the cue answers false.
 */
export const rollFits = (view: number, rate: number, reach: number, dwell: number) => view <= 0 || lapBegins(view, rate, reach, dwell);

/**
 * `cue('turn')`: the turn up over the poles at its next chance. Where the flight still owes its turn and waits with it for the satellites, it stops waiting;
 * where the turn is made, the orbit goes back to where it turns from at its next change, and turns again. `tuned`: the turn is tuned on; `asked`: one is asked
 * for already; `turning`: it is announced or under way.
 */
export const mayTurn = (f: Up & { tuned: boolean; asked: boolean; turning: boolean }) => up(f) && f.tuned && !f.asked && !f.turning;

/**
 * `cue('salute')`: the ship rocks its wings once more, wherever the page stands. A visit has one salute of its own, at the page's end; a host may ask for
 * others. `tuned`: the salute is tuned on; `asked`: one is asked for already; `rocking`: it is being given.
 */
export const maySalute = (f: Up & { tuned: boolean; asked: boolean; rocking: boolean }) => up(f) && f.tuned && !f.asked && !f.rocking;
