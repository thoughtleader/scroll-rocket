import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROCKET_CUES, ROCKET_EVENTS } from '../src/Rocket';
import * as names from '../src/names';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');
/* Every import of a file that is there when it runs: `import type` and `export type` are not. */
const runtime = (text: string) => [...text.matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+'([^']+)';/gm)].map((m) => m[1]);

describe('the names entry', () => {
  it('has the two lists the flight\'s entry has, the same arrays, and nothing else', () => {
    expect(Object.keys(names).sort()).toEqual(['ROCKET_CUES', 'ROCKET_EVENTS']);
    expect(names.ROCKET_CUES).toBe(ROCKET_CUES);
    expect(names.ROCKET_EVENTS).toBe(ROCKET_EVENTS);
  });

  it('brings none of the flight with it: one file behind it, and that file imports only types', () => {
    expect(runtime(read('src/names.ts'))).toEqual(['./flight/rig']);
    expect(runtime(read('src/flight/rig.ts'))).toEqual([]);
    expect(JSON.parse(read('package.json')).exports['./names']).toBe('./src/names.ts');
  });
});
