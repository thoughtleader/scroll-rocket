/**
 * The rules for what a host asks of the flight through the ref of `<Rocket>` (flight/rig RocketHandle), and for what its events say. Kept here, with no
 * page and no flight in them, so that each can be tested alone; Rocket and flight/sats ask them.
 *
 * One rule runs through them: a command answers true only where what it asks for will come of it, as far as can be known when it is asked.
 */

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

/** `cue('rocks')`: may the two rocks be thrown now? Only with the ship whole in its orbit and not called home, which is what the frame asks before it throws them, and with satellites out to throw them at. */
export const mayRocks = (f: { inOrbit: boolean; whole: boolean; homeward: boolean; live: number }) => f.inOrbit && f.whole && !f.homeward && f.live > 0;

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
