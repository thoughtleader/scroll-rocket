import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROCKET_CUES, ROCKET_EVENTS, type RocketEventName, momentNamed, momentOf } from '../src/flight/rig';

/** The log lines of one flight on a booster, as the flight writes them (the wording is the trace's: these must not be renamed). */
const FLIGHT = [
  'countdown starts', 'countdown: tower rising', 'tower ready', 'liftoff (hover countdown, landing trigger held)', 'liftoff', 'tower open', 'roll 1 turn',
  'staging: the booster parts', 'this flight opens with its satellites', 'the ship opens its hatch for its satellites', 'two rocks come in', 'a satellite blows up',
  'the turn up over the poles is announced', 'the turn up over the poles begins', 'the turn up over the poles is made',
  'land begins (idle) scrollY=1200 max=1200 userAge=30500 navAge=61000', 'relight (scrolled mid-landing)',
  'land begins (cursor to Chat, quick) scrollY=1200 max=1200 userAge=900 navAge=61000', 'tower caught', 'pad (home)',
];

/** The lines of the acts in orbit, each with the name and detail a host is told. */
const ACTS: Record<string, string> = {
  'a slow roll on a quiet lap': 'quiet-lap roll', 'the ship looks at its planet on a quiet lap': 'quiet-lap look', 'a quiet lap is left at rest': 'quiet-lap rest',
  "the ship rocks its wings at the page's end": 'salute', 'the ship rocks its wings for its host': 'salute host',
  'a relay goes round the satellites': 'relay round', 'the relay does not come off': 'relay missed', 'two rocks come in': 'rocks',
  'a piece of wreckage goes straight for the ship': 'debris incoming', 'a piece of wreckage is to go by close: the ship turns to watch it': 'debris incoming',
  'the ship fires its side thrusters and steps aside': 'debris incoming', 'the ship fires its side thrusters: too short a push': 'debris incoming',
  'the piece goes by close and the ship is whole': 'debris near-pass', 'the piece goes by: the ship has stepped clear': 'debris stepped-aside', 'the ship is struck and turns': 'debris struck',
  'the ship takes a panel aboard': 'debris salvaged', 'the ship does not get the panel': 'debris salvage-missed',
};

describe('the public moments are mapped from the log', () => {
  it('a flight reads as its public moments, in order, and the other lines are nobody\'s business', () => {
    const told = FLIGHT.map(momentOf).filter((m) => m !== null);
    expect(told.map((m) => m.name)).toEqual(['countdown', 'liftoff', 'staging', 'rocks', 'polar-turn', 'heading-home', 'go-around', 'heading-home', 'landed']);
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
    const fromLog = new Set(FLIGHT.concat('the ship is hit and comes apart', ...Object.keys(ACTS)).map((l) => momentOf(l)?.name));
    for (const n of ROCKET_EVENTS) expect(byName.has(n) || fromLog.has(n), n).toBe(true);
    expect(ROCKET_EVENTS.filter((n) => momentNamed(n).phase !== null)).toEqual(['liftoff', 'orbit', 'heading-home', 'go-around', 'landed']);
  });

  it('the lines it reads are still written by the flight, word for word', () => {
    const src = join(__dirname, '..', 'src', 'flight');
    const code = readdirSync(src).filter((f) => f !== 'rig.ts').map((f) => readFileSync(join(src, f), 'utf8')).join('\n');
    for (const line of ['countdown starts', "'liftoff'", 'staging: the booster parts', 'the ship opens its hatch for its satellites', 'the turn up over the poles is made', 'up over the poles, unannounced', 'the ship is hit and comes apart', 'relight (scrolled mid-landing)', '`land begins (${ship.landWhy}', '`pad (${why})`', ...Object.keys(ACTS)])
      expect(code.includes(line), line).toBe(true);
  });
});

describe('the one moment that is the page\'s own', () => {
  it('`section` is a public name that turns no phase and comes from no line of the log; it is told with the section\'s name', () => {
    expect(ROCKET_EVENTS).toContain('section');
    expect(momentNamed('section').phase).toBeNull();
    const rocket = readFileSync(join(__dirname, '..', 'src', 'Rocket.tsx'), 'utf8');
    expect(rocket).toContain("tell: (name) => say({ name: 'section', phase: null, detail: name }),");
    expect(readFileSync(join(__dirname, '..', 'src', 'flight', 'rig.ts'), 'utf8')).toContain('data-rocket-cue');
  });
});

describe('the acts in orbit have names, and the kind of each is its detail', () => {
  it('each line of an act is its name and detail, and turns no phase', () => {
    for (const [line, told] of Object.entries(ACTS)) {
      const [name, detail] = told.split(' ');
      expect(momentOf(line), line).toEqual({ name, phase: null, detail });
    }
  });

  it('what is called off, only asked for, or only on its way to a start has no name', () => {
    for (const line of ['the slow roll is called off', 'the look at the planet is called off', 'the dish comes out for a relay', 'the ship goes after a drifting panel', 'a piece of wreckage comes for the ship',
      'the piece coming for the ship is let go', 'the orbit is empty again: one more batch of satellites', 'a satellite blows up', 'a piece strikes a moon', 'this flight opens with its satellites'])
      expect(momentOf(line), line).toBeNull();
  });

  it('an eventful stay and a quiet flight are two different lists to a host', () => {
    const list = (lines: string[]) => lines.map(momentOf).filter((m) => m !== null && m.name !== null).map((m) => (m!.detail ? `${m!.name} (${m!.detail})` : m!.name));
    const quiet = list(['countdown starts', 'liftoff', 'staging: the booster parts', 'this flight opens with the turn up over the poles', 'the turn up over the poles is announced', 'the turn up over the poles begins',
      'the turn up over the poles is made', 'a quiet lap is left at rest', 'a slow roll on a quiet lap', 'the ship looks at its planet on a quiet lap', 'land begins (idle) scrollY=0 max=0 userAge=1 navAge=1', 'tower caught', 'pad (home)']);
    const eventful = list(['countdown starts', 'liftoff', 'staging: the booster parts', 'this flight opens with its satellites', 'the ship opens its hatch for its satellites', 'the dish comes out for a relay',
      'a relay goes round the satellites', 'two rocks come in', 'a satellite blows up', 'a piece of wreckage is to go by close: the ship turns to watch it', 'the piece goes by close and the ship is whole',
      'the ship goes after a drifting panel', 'the ship takes a panel aboard', "the ship rocks its wings at the page's end", 'a piece of wreckage goes straight for the ship', 'the ship is struck and turns', 'the ship is hit and comes apart', 'pad (lost)']);
    expect(quiet).toEqual(['countdown', 'liftoff', 'staging', 'polar-turn', 'quiet-lap (rest)', 'quiet-lap (roll)', 'quiet-lap (look)', 'heading-home (idle)', 'landed (caught)']);
    expect(eventful).toEqual(['countdown', 'liftoff', 'staging', 'relay (round)', 'rocks', 'debris (incoming)', 'debris (near-pass)', 'debris (salvaged)', 'salute', 'debris (incoming)', 'debris (struck)', 'ship-lost']);
  });

  it('a click on the ship writes no line: the host is told of the manoeuvre by name, where it begins', () => {
    expect(readFileSync(join(__dirname, '..', 'src', 'flight', 'input.ts'), 'utf8')).toMatch(/markEng\('manoeuvre', t\); ship\.landWanted = false;\n\s+r\.tell\('manoeuvre'\);/);
    expect(momentNamed('manoeuvre')).toEqual({ name: 'manoeuvre', phase: null, detail: undefined });
  });

  it('every cue there is has its part of the flight to answer it', () => {
    const src = join(__dirname, '..', 'src', 'flight');
    const code = readdirSync(src).filter((f) => f !== 'rig.ts').map((f) => readFileSync(join(src, f), 'utf8')).join('\n');
    expect([...ROCKET_CUES]).toEqual(['barge', 'satellites', 'rocks', 'gear', 'roll', 'look', 'turn', 'salute']);
    for (const cue of ROCKET_CUES) expect(code.includes(`r.cues.${cue} = `), cue).toBe(true);
  });

  it('the package entry gives a host both lists and the cue\'s type', () => {
    const entry = readFileSync(join(__dirname, '..', 'src', 'Rocket.tsx'), 'utf8');
    expect(entry).toMatch(/^export \{ ROCKET_CUES, ROCKET_EVENTS \} from '\.\/flight\/rig';$/m);
    expect(entry).toMatch(/^export type \{ RocketCue, [^}]*\} from '\.\/flight\/rig';$/m);
  });
});
