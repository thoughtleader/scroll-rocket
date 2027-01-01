import { type FormEvent, type MouseEvent, type RefObject, memo, useCallback, useEffect, useRef, useState } from 'react';
import { ROCKET_CUES, type RocketCue, type RocketEvent, type RocketHandle, type RocketPhase } from '@thoughtleader/scroll-rocket/names';
import { TUNE, TUNE_GROUPS, type TuneGroup, type TuneRow, tuneResnaps } from '../src/core/tuneDock';

/*
 * The demo's dock (`?tune`): a slider for every row of the package's tune table, the handle's commands as buttons, the reader's switch that keeps the rocket
 * on its pad, and a read-out of what the rocket tells.
 * It is the demo's own and only there with `?tune`: nothing of it is in the package.
 *
 * A slider is not a React value. Dragging one writes the custom property on :root and the number beside it, and that is all: React hears of a row only
 * when it first leaves its shipped value or returns to it, so a drag re-renders nothing and measures nothing.
 */

const places = (step: number) => (String(step).split('.')[1] ?? '').length;
/** A value as it is written on :root and shown: no more decimals than the row's step has, and the unit the stylesheet needs. */
export const shown = (r: TuneRow, v: number) => `${+v.toFixed(places(r.step))}${r.unit ?? ''}`;

/** What "Copy CSS" gives: the values that are not the shipped ones, as one :root block in the table's order (nothing changed: nothing). */
export const cssBlock = (set: ReadonlyMap<string, string>) => {
  const lines = TUNE.filter((r) => set.has(r.name)).map((r) => `  ${r.name}: ${set.get(r.name)};\n`);
  return lines.length ? `:root {\n${lines.join('')}}\n` : '';
};

export type Ask = 'launch' | 'home' | RocketCue;
/**
 * What a host can see of the flight: its phase, whether the ship was lost, whether a batch of satellites is out (`sats`), was asked for and is not out yet
 * (`asked`), or has had rocks thrown at it since (`hit`: how many are left is then not known), and the demo's own Menu, booster, motion setting and
 * `grounded` switch.
 */
export type AskState = { phase: RocketPhase; lost: boolean; sats: boolean; asked: boolean; hit: boolean; menu: boolean; booster: boolean; still: boolean; grounded: boolean };
/**
 * Why the rocket would refuse a command now, in a word or two ('': it would not, as far as a host can see). It follows the handle's own rules from the
 * outside; what cannot be seen from there (a page too short to scroll, the pad at work, satellites the rocks have broken) is left to the answer itself.
 * A grounded rocket stays on its pad, and one that is out is called home as soon as the pad is clear for it: it is asked for nothing new on the way.
 * The ship's own acts (its gear, a quiet lap's roll and look, the turn up over the poles, the salute) are asked for in its orbit only.
 */
export const cueWhy = (ask: Ask, s: AskState): string => {
  if (ask === 'launch') return s.phase !== 'pad' ? 'in flight' : s.menu ? 'menu open' : s.still ? 'reduced motion' : s.grounded ? 'grounded' : '';
  if (ask === 'barge') return !s.booster ? 'no booster' : s.grounded && s.phase === 'pad' ? 'grounded' : '';
  if (s.phase === 'pad') return 'on the pad';
  if (s.lost) return 'ship lost';
  if (ask === 'home') return s.phase === 'home' ? 'coming home' : '';
  if (s.grounded && s.phase !== 'home') return 'grounded';
  if (ask === 'rocks') return s.phase !== 'orbit' ? 'orbit only' : s.sats ? '' : 'no satellites';
  if (ask !== 'satellites') return s.phase === 'home' ? 'coming home' : s.phase !== 'orbit' ? 'orbit only' : '';
  return s.phase === 'home' ? 'coming home' : !s.booster ? 'no booster' : s.sats && !s.hit ? 'already out' : s.asked ? 'asked' : '';
};

/** The buttons: the handle's two commands, and one for every cue there is (flight/rig `ROCKET_CUES`: a cue added there has its button here). */
export const ASKS: [Ask, string][] = [['launch', 'Launch'], ['home', 'Home'], ...ROCKET_CUES.map((c): [Ask, string] => [c, c[0].toUpperCase() + c.slice(1)])];
const GROUP_NAME: Record<TuneGroup, string> = { pad: 'Pad', climb: 'Climb', orbit: 'Orbit', home: 'Home', sky: 'Sky', planet: 'Planet', host: 'Host' };
const BY_NAME = new Map(TUNE.map((r) => [r.name, r]));
const BY_GROUP = Object.fromEntries(TUNE_GROUPS.map((g) => [g, TUNE.filter((r) => r.group === g)])) as Record<TuneGroup, TuneRow[]>;
const onOff = (r: TuneRow) => r.min === 0 && r.max === 1 && r.step === 1;
const STILL = '(prefers-reduced-motion: reduce), (hover: none)';
const PHASES: RocketPhase[] = ['pad', 'climb', 'orbit', 'home'];
/** A moment as the read-out shows it: its name, and its reason where it carries one. */
export const moment = (name: string, detail?: string) => (detail ? `${name} (${detail})` : name);

/** What the page already sets on :root itself (the demo's `?worlds`, `?world=3`): those count as changed from the start. */
const preset = () => {
  const set = new Map<string, string>(), style = document.documentElement.style;
  for (const r of TUNE) {
    const text = style.getPropertyValue(r.name).trim(), v = parseFloat(text);
    if (Number.isFinite(v) && v !== r.def) set.set(r.name, shown(r, v));
  }
  return set;
};
const countOf = (set: ReadonlyMap<string, string>, g: TuneGroup) => { let n = 0; for (const r of BY_GROUP[g]) if (set.has(r.name)) n++; return n; };

const Chevron = () => <svg className="tune__chevron" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5" /></svg>;
const Undo = () => <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.2 2.2v3h3M2.6 5a3.9 3.9 0 1 1-.3 2.6" /></svg>;
const Copy = () => <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M4.5 4.5h5v5h-5zM2.5 7.5v-5h5" /></svg>;

/**
 * One row: its line of words and its property's name, its value, a reset that shows once it is changed, and a slider (or a switch for an on/off value).
 * `text` is its changed value as React last heard of it: a row is drawn again only when its group is and that has moved.
 */
const Row = memo(({ r, text }: { r: TuneRow; text: string | undefined }) => (
  <div className="tune__row" data-changed={text === undefined ? undefined : ''}>
    <span className="tune__label">{r.label}</span>
    {onOff(r)
      ? <input className="tune__switch" type="checkbox" role="switch" name={r.name} aria-label={r.label} defaultChecked={(text === undefined ? r.def : parseFloat(text)) >= 0.5} />
      : <output className="tune__value">{text ?? shown(r, r.def)}</output>}
    <code className="tune__name">{r.name}</code>
    <button type="button" className="tune__reset" data-reset={r.name} title="Reset to the shipped value" aria-label={`Reset ${r.name}`}><Undo /></button>
    {!onOff(r) && <input className="tune__slider" type="range" name={r.name} aria-label={r.label} min={r.min} max={r.max} step={r.step} defaultValue={text === undefined ? r.def : parseFloat(text)} />}
  </div>
));

/** One group: its name, how many of its rows are changed, and its rows while it is open. (`n` is all a drag can change of it, and only at a row's first step.) */
const Group = memo(({ g, open, n, set, toggle }: { g: TuneGroup; open: boolean; n: number; set: ReadonlyMap<string, string>; toggle: (g: TuneGroup) => void }) => (
  <section className="tune__group" data-open={open ? '' : undefined}>
    <button type="button" className="tune__fold" aria-expanded={open} onClick={() => toggle(g)}>
      <Chevron />
      <span>{GROUP_NAME[g]}</span>
      <span className="tune__count">{BY_GROUP[g].length}</span>
      {n > 0 && <span className="tune__changed">{n} changed</span>}
    </button>
    {open && BY_GROUP[g].map((r) => <Row key={r.name} r={r} text={set.get(r.name)} />)}
  </section>
));

/**
 * `flight` is the rocket's ref; `menu` and `booster` are the demo's own (its Menu open, its booster there); `grounded` is the demo's value for the rocket's
 * `grounded` prop and `ground` sets it; `resnap` is the window event the demo names as the planet's `resnapEvent`, sent here after a value the planet reads
 * with its layout is written.
 */
export function TunePanel({ flight, menu, booster, grounded, ground, resnap }: { flight: RefObject<RocketHandle | null>; menu: boolean; booster: boolean; grounded: boolean; ground: (on: boolean) => void; resnap: string }) {
  const [open, setOpen] = useState(true);
  const [folds, setFolds] = useState<ReadonlySet<TuneGroup>>(() => new Set());
  // The changed values, by name, as they are written on :root. Kept outside React's state (a drag writes it); `counts` is what React is told of it.
  const [set] = useState(preset);
  const [counts, setCounts] = useState(() => TUNE_GROUPS.map((g) => countOf(set, g)));
  const recount = useCallback(() => setCounts((was) => { const now = TUNE_GROUPS.map((g) => countOf(set, g)); return now.every((n, i) => n === was[i]) ? was : now; }), [set]);
  const total = counts.reduce((a, b) => a + b, 0);
  const dock = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState('');
  const noteTimer = useRef(0);
  const say = (text: string) => { setNote(text); clearTimeout(noteTimer.current); noteTimer.current = window.setTimeout(() => setNote(''), 1600); };

  // The planet reads its values with its layout, so it is told after one of them is written: once a frame at most, however fast the drag.
  const told = useRef(0);
  const tell = () => { if (!told.current) told.current = requestAnimationFrame(() => { told.current = 0; dispatchEvent(new Event(resnap)); }); };
  useEffect(() => () => { cancelAnimationFrame(told.current); clearTimeout(noteTimer.current); }, []);

  /* ---- the sliders: one write to :root for each step of a drag ---- */
  const onInput = (e: FormEvent<HTMLDivElement>) => {
    const el = e.target as HTMLInputElement, r = BY_NAME.get(el.name);
    if (!r) return;
    const v = el.type === 'checkbox' ? (el.checked ? 1 : 0) : el.valueAsNumber, text = shown(r, v), was = set.has(r.name), row = el.parentElement as HTMLElement;
    if (v === r.def) { document.documentElement.style.removeProperty(r.name); set.delete(r.name); }
    else { document.documentElement.style.setProperty(r.name, text); set.set(r.name, text); }
    if (el.type !== 'checkbox') (row.children[1] as HTMLElement).textContent = text;
    if (tuneResnaps(r.name)) tell();
    if (was !== set.has(r.name)) { row.toggleAttribute('data-changed', !was); recount(); }
  };
  /** Put a row's control and its number back to the shipped value (the row may be folded away: then there is nothing to put back). */
  const rest = (r: TuneRow) => {
    const el = dock.current?.querySelector<HTMLInputElement>(`input[name="${r.name}"]`);
    if (!el) return;
    const row = el.parentElement as HTMLElement;
    if (el.type === 'checkbox') el.checked = r.def >= 0.5; else { el.value = String(r.def); (row.children[1] as HTMLElement).textContent = shown(r, r.def); }
    row.removeAttribute('data-changed');
  };
  const reset = (names: string[]) => {
    let planet = false;
    for (const name of names) {
      const r = BY_NAME.get(name);
      if (!r || !set.delete(name)) continue;
      document.documentElement.style.removeProperty(name);
      rest(r);
      planet ||= tuneResnaps(name);
    }
    if (planet) tell();
    recount();
  };
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const name = (e.target as Element).closest<HTMLElement>('[data-reset]')?.dataset.reset;
    if (name) reset([name]);
  };
  const copy = () => {
    const css = cssBlock(set);
    // (a page that may not write to the clipboard, as one not in focus may not, still gets its text: through a field that is selected and copied)
    const byHand = () => { const t = document.createElement('textarea'); t.value = css; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); };
    (navigator.clipboard ? navigator.clipboard.writeText(css) : Promise.reject(new Error('no clipboard'))).catch(byHand);
    say(`copied ${total}`);
  };
  const toggle = useCallback((g: TuneGroup) => setFolds((was) => { const now = new Set(was); if (!now.delete(g)) now.add(g); return now; }), []);

  /* ---- the flight: its phase, what it tells, and what it would refuse ---- */
  const [fl, setFl] = useState<{ phase: RocketPhase; lost: boolean; sats: boolean; asked: boolean; hit: boolean; names: string[] }>({ phase: 'pad', lost: false, sats: false, asked: false, hit: false, names: [] });
  useEffect(() => {
    const root = document.documentElement;
    // (a ship back on the pad starts again: nothing of the last flight's satellites is left to it)
    const onPhase = () => setFl((f) => {
      const at = root.dataset.rocketPhase, phase = PHASES.find((p) => p === at) ?? 'pad';
      return phase === f.phase ? f : phase === 'pad' ? { ...f, phase, lost: false, sats: false, asked: false, hit: false } : { ...f, phase };
    });
    const onEvent = (e: Event) => {
      const { name, detail } = (e as CustomEvent<RocketEvent>).detail;
      // (a moment that says why, as a flight home does, is shown with its reason)
      setFl((f) => ({ ...f, lost: f.lost || name === 'ship-lost', sats: f.sats || name === 'satellites', asked: f.asked && name !== 'satellites', hit: f.hit && name !== 'satellites', names: [moment(name, detail), ...f.names].slice(0, 4) }));
    };
    const seen = new MutationObserver(onPhase);
    seen.observe(root, { attributes: true, attributeFilter: ['data-rocket-phase'] });
    addEventListener('rocket:event', onEvent);
    onPhase();
    return () => { seen.disconnect(); removeEventListener('rocket:event', onEvent); };
  }, []);
  const state: AskState = { ...fl, menu, booster, grounded, still: typeof matchMedia === 'function' && matchMedia(STILL).matches };
  // A press the rocket answers false to, for a reason that cannot be seen from outside: said on the button for a moment.
  const [refused, setRefused] = useState<Ask | null>(null);
  const refusedTimer = useRef(0);
  useEffect(() => () => clearTimeout(refusedTimer.current), []);
  const ask = (a: Ask) => {
    const h = flight.current, ok = !!h && (a === 'launch' ? h.launch() : a === 'home' ? h.home() : h.cue(a));
    if (ok) { if (a === 'satellites') setFl((f) => ({ ...f, asked: true })); else if (a === 'rocks') setFl((f) => ({ ...f, hit: true })); return; }
    setRefused(a); clearTimeout(refusedTimer.current); refusedTimer.current = window.setTimeout(() => setRefused(null), 1600);
  };

  return (
    <div ref={dock} className="tune" data-open={open ? '' : undefined}>
      <div className="tune__head">
        <button type="button" className="tune__fold tune__title" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Chevron />
          <span>Tune</span>
        </button>
        {open && (
          <>
            <span className="tune__note" aria-live="polite">{note || (total > 0 ? `${total} changed` : '')}</span>
            <button type="button" className="tune__button" disabled={total === 0} onClick={copy}><Copy />Copy CSS</button>
            <button type="button" className="tune__button" disabled={total === 0} onClick={() => reset([...set.keys()])}><Undo />Reset all</button>
          </>
        )}
      </div>
      {open && (
        <>
          <div className="tune__flight">
            <p className="tune__told"><span className="tune__phase">{fl.phase}</span>{fl.names.length === 0 ? <span>no events yet</span> : fl.names.map((name, i) => <span key={i}>{name}</span>)}</p>
            <div className="tune__asks">
              {ASKS.map(([a, word]) => {
                const why = cueWhy(a, state);
                return (
                  <button key={a} type="button" className="tune__button tune__ask" data-ask={a} disabled={why !== ''} onClick={() => ask(a)}>
                    {word}
                    <small>{why || (refused === a ? 'not now' : '')}</small>
                  </button>
                );
              })}
              <label className="tune__ground" title="The rocket's grounded prop: it comes home and stays on its pad">
                Grounded
                <input className="tune__switch" type="checkbox" role="switch" checked={grounded} onChange={(e) => ground(e.target.checked)} />
              </label>
            </div>
          </div>
          <div className="tune__groups" onInput={onInput} onClick={onClick}>
            {TUNE_GROUPS.map((g, i) => <Group key={g} g={g} open={folds.has(g)} n={counts[i]} set={set} toggle={toggle} />)}
          </div>
        </>
      )}
    </div>
  );
}
