// @vitest-environment happy-dom
/**
 * The flight in a narrow window (`--rocket-minw`): the one width the pad, the planet, the styles and the flight go by. At 768 nothing is marked and
 * the queries are the shipped ones; another limit is said on <html> for the stylesheet, which cannot read a property in a media query.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TARGET_MQ, targetMedia } from '../src/ScrollTarget';
import { flyMedia, markRoom } from '../src/core/tune';

const root = document.documentElement;
let width = 1440, hover = true;
const asked: string[] = [];
const window_ = (w: number, mouse = true) => {
  width = w; hover = mouse;
  vi.stubGlobal('matchMedia', (q: string) => {
    asked.push(q);
    return { get matches() { return width >= Number(/min-width: (\d+)px/.exec(q)?.[1] ?? 0) && hover; }, addEventListener() {}, removeEventListener() {} };
  });
};
const minw = (v: number | null) => (v === null ? root.style.removeProperty('--rocket-minw') : root.style.setProperty('--rocket-minw', String(v)));
const mark = () => root.getAttribute('data-rocket-room');

afterEach(() => { vi.unstubAllGlobals(); minw(null); root.removeAttribute('data-rocket-room'); asked.length = 0; });

describe('the width the flight goes by', () => {
  it('`targetMedia()` answers by the page\'s own width, where `TARGET_MQ` asks for 768 px, and tells a listener when a resize changes it', () => {
    window_(700);
    expect(targetMedia().matches).toBe(false);
    expect(matchMedia(TARGET_MQ).matches).toBe(false);
    minw(360);
    expect(targetMedia().matches).toBe(true);
    expect(matchMedia(TARGET_MQ).matches).toBe(false); // (what a host that asks the string itself is told)
    minw(1000);
    window_(900);
    const q = targetMedia(), heard: boolean[] = [], hear = () => heard.push(q.matches);
    expect(q.matches).toBe(false);
    q.addEventListener('change', hear);
    width = 1200;
    window.dispatchEvent(new Event('resize'));
    minw(null); // (the limit changed: taken up at the next resize)
    width = 700;
    window.dispatchEvent(new Event('resize'));
    expect(heard).toEqual([true, false]);
    q.removeEventListener('change', hear);
    width = 1200;
    window.dispatchEvent(new Event('resize'));
    expect(heard).toEqual([true, false]);
  });

  it('marks nothing at 768, and asks the shipped query', () => {
    for (const w of [390, 700, 768, 1440]) {
      window_(w);
      expect(markRoom(), `${w}`).toBe(768);
      expect(mark(), `${w}`).toBeNull();
      expect(flyMedia(TARGET_MQ).matches, `${w}`).toBe(w >= 768);
    }
    expect(new Set(asked)).toEqual(new Set([TARGET_MQ]));
  });

  it('says where a lower or a higher limit gives another answer than 768 px, and only with a mouse', () => {
    const table = [[360, 340, null], [360, 390, 'on'], [360, 720, 'on'], [360, 768, null], [360, 1440, null], [1000, 700, null], [1000, 768, 'off'], [1000, 999, 'off'], [1000, 1000, null]] as const;
    for (const [limit, w, said] of table) {
      window_(w); minw(limit); markRoom();
      expect(mark(), `${limit} at ${w}`).toBe(said);
      expect(flyMedia(TARGET_MQ).matches, `${limit} at ${w}`).toBe(w >= limit);
    }
    window_(390, false); minw(360); markRoom();
    expect(mark()).toBeNull();
    expect(flyMedia(TARGET_MQ).matches).toBe(false);
  });

  it('reads the limit again on a resize, and tells its listener only when the answer changes', () => {
    window_(720);
    const mq = flyMedia('(min-width: 768px) and (hover: hover)');
    let told = 0;
    const hear = () => { told++; };
    mq.addEventListener('change', hear);
    dispatchEvent(new Event('resize'));
    expect([mq.matches, told]).toEqual([false, 0]);
    minw(360); dispatchEvent(new Event('resize'));
    expect([mq.matches, told, mark()]).toEqual([true, 1, 'on']);
    minw(null); dispatchEvent(new Event('resize'));
    expect([mq.matches, told, mark()]).toEqual([false, 2, null]);
    mq.removeEventListener('change', hear);
    minw(360); dispatchEvent(new Event('resize'));
    expect([told, mark()]).toEqual([2, null]);
  });

  it('gives the button under the mark the very rules of the wide window', () => {
    const css = readFileSync(join(process.cwd(), 'styles.css'), 'utf8');
    const rules = (from: string, cond: RegExp) => {
      const a = css.indexOf(from), block = css.slice(a, css.indexOf('\n}\n', a));
      return block.split('\n').slice(1).filter((l) => !l.trim().startsWith('/*') && !l.startsWith('   ')).join('\n').replace(cond, '');
    };
    const pill = rules('@media (min-width: 768px) and (hover: hover) {', /:not\(\[data-rocket-room="off"\]\)|:where\(:not\(\[data-rocket-room="off"\]\)\)/g);
    const on = rules('@media (hover: hover) {\n  :where(html[data-rocket-room="on"]) .rocket-pill {', /\[data-rocket-room="on"\]/g);
    const bare = (t: string) => t.replace(/:where\(html\) |:where\(\)/g, '');
    expect(bare(on).split('\n').length).toBeGreaterThanOrEqual(8);
    expect(bare(on)).toBe(bare(pill));
  });
});
