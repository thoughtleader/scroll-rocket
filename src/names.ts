/// <reference path="./env.d.ts" />
/**
 * The names a host makes its own controls and listeners from, in an entry of their own: what `cue` can ask for and the moments the rocket tells of, with
 * the types of the handle and of an event. A page that draws a button for each command reads the lists here and loads the flight when it likes: importing
 * them from the flight's entry would put the whole flight into the page's first code.
 *
 * Nothing but the two lists is in it: the file they come from imports only types.
 */
export { ROCKET_CUES, ROCKET_EVENTS } from './flight/rig';
export type { RocketCue, RocketEvent, RocketEventName, RocketHandle, RocketPhase } from './flight/rig';
// (a flight plan's types, for the same pages: `./remote` flies one)
export type { RocketPlanEnd, RocketPlanNote, RocketPlanStep } from './remote';
