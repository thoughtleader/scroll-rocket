import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { handed } from '../src/core/frames';

/**
 * The two drawings keep an object of debug hooks each. A page gets them on `window` in a development build only; what the star field needs of the
 * planet's drawing (the ship as it was last drawn, and whether something else is going on) goes through a module instead.
 */
describe('the drawings\' debug objects', () => {
  const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');
  const planet = read('src/planet3d.ts'), stars = read('src/starfield3d.ts');

  it('are put on window only in a development build', () => {
    for (const [src, name] of [[planet, '__planet3d'], [stars, '__starfield']] as const) {
      const sets = src.split('\n').filter((l) => l.includes(`.${name} = `));
      expect(sets.length, name).toBe(1);
      expect(sets[0].trim().startsWith("if (process.env.NODE_ENV !== 'production') "), name).toBe(true);
    }
  });

  it('the star field reads the ship from the module, not from window', () => {
    expect(handed).toEqual({ planet: null });
    expect(stars).not.toContain('__planet3d');
    expect(stars).toMatch(/const rocketNow = \(\) => handed\.planet\?\.rocket \?\? null;/);
    expect(stars).toMatch(/const busy = \(\) => handed\.planet\?\.busy\(\) \?\? false;/);
    expect(planet).toMatch(/handed\.planet = says;/);
    expect(planet).toMatch(/dbg\.rocket = says\.rocket = f;/);
    expect(planet).toMatch(/if \(handed\.planet === says\) handed\.planet = null;/);
  });
});
