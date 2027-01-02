import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const read = (f: string) => readFileSync(join(root, f), 'utf8');
const pkg = JSON.parse(read('package.json')) as { exports: Record<string, string>; scripts: Record<string, string> };

describe('what the package shows a host', () => {
  it('the `./target` entry exports the planet, its media query, and the one object the parts talk through, marked internal', async () => {
    const target = await import('../src/ScrollTarget');
    expect(Object.keys(target).sort()).toEqual(['ScrollTarget', 'TARGET_MQ', 'scrollTarget', 'targetMedia']);
    const text = read('src/ScrollTarget.tsx');
    expect(text.slice(0, text.indexOf('export const scrollTarget')).split('/**').pop()).toContain('@internal');
    // (no type of the marks' own rules is exported from it either)
    expect(text).not.toMatch(/export (type|const|function) [Mm]ark/);
  });

  it('the `./remote` entry exports the commands, the phase and the moments, is marked experimental, and brings nothing with it but itself', async () => {
    expect(pkg.exports['./remote']).toBe('./src/remote.ts');
    const remote = await import('../src/remote');
    expect(Object.keys(remote).sort()).toEqual(['cue', 'fly', 'home', 'launch', 'on', 'onPlan', 'phase', 'register']);
    const text = read('src/remote.ts');
    // (no React, no three and nothing of the flight: every import and re-export of a file is of its types alone)
    expect([...text.matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+'([^']+)';/gm)]).toEqual([]);
    expect(text).not.toContain('import(');
    expect(text.split('*/')[0]).toContain('experimental');
    expect(text.slice(0, text.indexOf('export const register')).split('/**').pop()).toContain('@internal');
  });

  it('the `./button` entry exports the one component, is marked experimental, and names the flight only to load it later', async () => {
    expect(pkg.exports['./button']).toBe('./src/RocketButton.tsx');
    expect(Object.keys(await import('../src/RocketButton'))).toEqual(['RocketButton']);
    const text = read('src/RocketButton.tsx');
    expect(text.split('*/')[0]).toContain('experimental');
    // (the flight's file is named by types and by `import()` alone, so neither it nor three is in a host's first code)
    expect([...text.matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+'(\.\/Rocket|\.\/flight\/[^']*|three[^']*)';/gm)]).toEqual([]);
    expect(text).toContain("import('./Rocket')");
  });

  it('the air (the clouds, the launch smoke, the birds) comes with the flight and is in nothing a page loads before it: the built chunks of `./button`', async () => {
    const out = await build({
      configFile: false, root, logLevel: 'silent',
      build: { write: false, minify: false, rolldownOptions: { input: join(root, 'src/RocketButton.tsx'), external: [/^react($|\/)/, /^react-dom($|\/)/, /^three($|\/)/], preserveEntrySignatures: 'strict' } },
    });
    const chunks = [out].flat().flatMap((o) => ('output' in o ? o.output : [])).filter((c) => c.type === 'chunk');
    const has = (c: (typeof chunks)[number], file: string) => c.moduleIds.some((id) => id.endsWith(file));
    const flight = chunks.find((c) => has(c, '/src/Rocket.tsx'))!;
    // (what the page loads by itself: the entry and all it imports, now or later, short of the flight's chunk)
    const page = chunks.filter((c) => c.isEntry);
    for (const c of page) {
      for (const name of [...c.imports, ...c.dynamicImports]) {
        const next = chunks.find((o) => o.fileName === name);
        if (next && next !== flight && !page.includes(next)) page.push(next);
      }
    }
    // (the walk got as far as the planet and the stars, which a page does load before any flight)
    for (const file of ['/src/ScrollTarget.tsx', '/src/planet3d.ts', '/src/starfield3d.ts']) expect(page.some((c) => has(c, file)), file).toBe(true);
    expect(page.filter((c) => has(c, '/src/flight/atmos.ts')).map((c) => c.fileName)).toEqual([]);
    // (and it is in the flight's own chunk, so no further request stands between the flight and its smoke)
    expect(has(flight, '/src/flight/atmos.ts')).toBe(true);
  });

  it('a host made from Vite\'s starter can type-check the entries: its settings, no Node types, and the check is part of `npm run typecheck`', () => {
    const cfg = JSON.parse(read('tsconfig.host.json')) as { compilerOptions: Record<string, unknown>; files: string[] };
    expect(cfg.compilerOptions.types).toEqual(['vite/client']);
    expect(cfg.compilerOptions).toMatchObject({ strict: true, noUncheckedIndexedAccess: true, noUnusedLocals: true, noUnusedParameters: true, verbatimModuleSyntax: true, erasableSyntaxOnly: true });
    expect(cfg.files.map((f) => `./${f}`).sort()).toEqual(Object.values(pkg.exports).filter((f) => !f.endsWith('.css')).sort());
    expect(pkg.scripts.typecheck).toContain('tsc --noEmit -p tsconfig.host.json');
    // (the one name the package asks of its bundler is typed in one place, which every entry refers to)
    for (const f of cfg.files) expect(read(f).split('\n')[0], f).toMatch(/^\/\/\/ <reference path="(\.\.?\/)+env\.d\.ts" \/>$/);
    expect(read('src/env.d.ts')).toMatch(/declare var process: NodeJS\.Process;/);
  });
});

describe('what is left behind when the components unmount', () => {
  it('the page has its scrollbar back: the planet marks <html> on its way out, the stylesheet reads the mark, and the next mount takes it off', () => {
    const text = read('src/ScrollTarget.tsx');
    expect(text).toMatch(/useEffect\(\(\) => \{\n\s+planets\+\+;\n\s+document\.documentElement\.removeAttribute\('data-rocket-gone'\);/);
    expect(text).toMatch(/stop\?\.\(\); if \(!--planets\) document\.documentElement\.setAttribute\('data-rocket-gone', ''\); \};\n\s+\}, \[\]\);/);
    expect(read('styles.css')).toMatch(/html\[data-rocket-failed\], html\[data-rocket-gone\] \{ scrollbar-width: auto; \}/);
  });

  it('no dev hook of the flight or the pad stays on the window', () => {
    const rocket = read('src/Rocket.tsx');
    const gone = rocket.match(/for \(const k of \[([^\]]*)\]\) delete \(window as unknown as Record<string, unknown>\)\[k\];/)?.[1] ?? '';
    for (const hook of ['__polar', '__sea', '__booster', '__barge', '__frost', '__shipWear']) expect(gone, hook).toContain(`'${hook}'`);
    expect(read('src/core/wear.ts')).toMatch(/return \(\) => \{ stop\(\); if \(process\.env\.NODE_ENV !== 'production'\) delete \(window as unknown as \{ __boosterWear\?: unknown \}\)\.__boosterWear; \};/);
    expect(read('src/stage/padStage.ts')).toMatch(/const stopWear = watchWear\(host, root\);[\s\S]*dispose\(\) \{[\s\S]*stopWear\(\);/);
  });
});
