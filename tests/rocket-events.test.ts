import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROCKET_EVENTS, type RocketEventName, momentNamed, momentOf } from '../src/flight/rig';

/** The log lines of one flight on a booster, as the flight writes them (the wording is the trace's: these must not be renamed). */
const FLIGHT = [
  'countdown starts', 'countdown: tower rising', 'tower ready', 'liftoff (hover countdown, landing trigger held)', 'liftoff', 'tower open', 'roll 1 turn',
  'staging: the booster parts', 'this flight opens with its satellites', 'the ship opens its hatch for its satellites', 'two rocks come in', 'a satellite blows up',
  'the turn up over the poles is announced', 'the turn up over the poles begins', 'the turn up over the poles is made',
  'land begins (idle) scrollY=1200 max=1200 userAge=30500 navAge=61000', 'relight (scrolled mid-landing)',
  'land begins (cursor to Chat, quick) scrollY=1200 max=1200 userAge=900 navAge=61000', 'tower caught', 'pad (home)',
];

describe('the public moments are mapped from the log', () => {
  it('a flight reads as its public moments, in order, and the other lines are nobody\'s business', () => {
    const told = FLIGHT.map(momentOf).filter((m) => m !== null);
    expect(told.map((m) => m.name)).toEqual(['countdown', 'liftoff', 'staging', 'satellites', 'polar-turn', 'heading-home', 'go-around', 'heading-home', 'landed']);
    expect(told.map((m) => m.phase)).toEqual([null, 'climb', null, null, null, 'home', 'climb', 'home', 'pad']);
    expect(told.map((m) => m.detail)).toEqual([undefined, undefined, undefined, undefined, undefined, 'idle', undefined, 'pointer', 'caught']);
  });

  it('one liftoff is told once: the countdown\'s own line for it is not a second one', () => {
    expect(momentOf('liftoff (hover countdown)')).toBeNull();
    expect(momentOf('liftoff (hover countdown, landing trigger held)')).toBeNull();
    expect(momentOf('liftoff')?.name).toBe('liftoff');
  });

  it('a turn that was called off or let go of is not a turn made; one that comes unannounced is', () => {
    expect(momentOf('the turn up over the poles is called off')).toBeNull();
    expect(momentOf('the turn up over the poles is let go of')).toBeNull();
    expect(momentOf('up over the poles, unannounced')?.name).toBe('polar-turn');
  });

  it('says why it heads home and how it came to stand on the pad', () => {
    expect(momentOf('land begins (host) scrollY=0 max=0 userAge=1 navAge=1')?.detail).toBe('host');
    expect(momentOf('land begins (ineligible) scrollY=0 max=0 userAge=1 navAge=1')?.detail).toBe('window');
    for (const why of ['chat open', 'pad reset', 'tab hidden']) expect(momentOf(`pad (${why})`)).toMatchObject({ name: 'landed', phase: 'pad', detail: 'snapped' });
  });

  it('a lost ship does not land: its flight ends with the phase alone', () => {
    expect(momentOf('the ship is hit and comes apart')).toMatchObject({ name: 'ship-lost', phase: null });
    expect(momentOf('pad (lost)')).toEqual({ name: null, phase: 'pad' });
  });

  it('a line that only looks like one is not one', () => {
    for (const line of ['', 'constructor', '__proto__', 'liftoff ', 'pad', 'tower caught', 'tab hidden: snap home', 'pre-launch over after 400ms: ignition', 'countdown cancelled (pressed)'])
      expect(momentOf(line)).toBeNull();
  });

  it('every public name can be told, each from the log or by name, and only these turn the phase', () => {
    const src = join(__dirname, '..', 'src');
    const code = [join(src, 'Rocket.tsx'), ...readdirSync(join(src, 'flight')).map((f) => join(src, 'flight', f))].filter((f) => !f.endsWith('rig.ts')).map((f) => readFileSync(f, 'utf8')).join('\n');
    const byName = new Set<RocketEventName>(ROCKET_EVENTS.filter((n) => code.includes(`'${n}'`)));
    const fromLog = new Set(FLIGHT.concat('the ship is hit and comes apart').map((l) => momentOf(l)?.name));
    for (const n of ROCKET_EVENTS) expect(byName.has(n) || fromLog.has(n), n).toBe(true);
    expect(ROCKET_EVENTS.filter((n) => momentNamed(n).phase !== null)).toEqual(['liftoff', 'orbit', 'heading-home', 'go-around', 'landed']);
  });

  it('the lines it reads are still written by the flight, word for word', () => {
    const src = join(__dirname, '..', 'src', 'flight');
    const code = readdirSync(src).filter((f) => f !== 'rig.ts').map((f) => readFileSync(join(src, f), 'utf8')).join('\n');
    for (const line of ['countdown starts', "'liftoff'", 'staging: the booster parts', 'the ship opens its hatch for its satellites', 'the turn up over the poles is made', 'up over the poles, unannounced', 'the ship is hit and comes apart', 'relight (scrolled mid-landing)', '`land begins (${ship.landWhy}', '`pad (${why})`'])
      expect(code.includes(line), line).toBe(true);
  });
});
