# scroll-rocket

A small rocket that stands on a button in the corner of a page. A truck brings it in on a booster. Scroll, and it lifts off, the booster
parts and flies back to be caught by the launch tower, and the ship goes into orbit round a ringed planet that stands in for the scrollbar. Then it
comes home, belly first, flips and lands on the button.

A few clouds drift over the pad the whole time. A ship that has been in orbit a good while turns upright, opens its nose and lets out three
or four satellites; rocks are pulled into their orbit and break them up, and the pieces stay there and can hit more, the ship included (a new
one is then brought to the pad). The ship also turns its orbit up over the planet's poles, its steel side rolling into view. The satellites
and that turn take turns to come first, flight by flight (which of them the first flight of a page load has goes by the page, `--rocket-opens`),
and keep a minute and a half apart: a short flight shows one of them, a long stay both. A white visitor that tries its beam on the ship, a satellite or a moon is there too, off unless you set
`--rocket-alien`. Some boosters land on a barge at sea beside the button, where there is room for one. When the ship heads home the planet gathers
in what goes round it and leaves the way it came.

Smaller things: the tower's arms give a little under the caught booster, two jets vent from the staging ring before the parting, the ship
holds dark for a beat before its braking burn, and every flight home leaves a pale mark of its own on the tiles.

React components, with three.js for the 3D drawing and plain SVG under it. It is a decoration with a button under it: your button keeps
doing whatever it does.

The flight home is modelled loosely on SpaceX's Starship. This project is not affiliated with or endorsed by SpaceX.

## Quick start

You need a recent Node.js (developed on Node 24).

```sh
npm install
npm run dev      # the demo, on the address Vite prints
```

Use a window at least 768px wide with a mouse, then:

- scroll down to launch, or rest the pointer on the button for a few seconds and it counts 3, 2, 1;
- move the pointer toward the button to bring the rocket in to land (left alone, it lands after about half a minute);
- press the button to open the demo's panel: the rocket is brought home at once;
- click the rocket in flight, click one of the planet's moons, or drag the planet to scroll;
- look at the short dashes at the window's right edge: one for each heading, the dark one for the section you are in. Click one to go to
  its heading. While you hold the planet, a small label beside it names the section you would land in. With the rocket home and the page
  scrolled, the dashes stay and a short dark tick stands where the planet would be.

Add `?bare` to the address to see the rocket on the button alone, without booster and truck. Add `?long` for a page ten times as long,
or `?short` for one that fits the window: there is nothing to scroll, so the rocket goes by the count (`--rocket-short-page`, below).
Add `?worlds` to give each of the demo's five pages (the links at the top) a planet of its own, or `?world=2` to hold one world (0 to 4) on
every one. Add `?host` to make the page a busier host's: a reading bar across the top that the scroll drives, section headings that come up
as they enter the window, and a short film on a loop under the heading. None of them is ever still, so it is the page to check the
rocket's first paints on ("Host switches" below); `?host=bar` leaves the film out. Add `?remote` for buttons in plain HTML that ask the rocket by
their attribute (one of them flies a plan), and `?cues` for three headings on each page that ask it for an act as you reach them ("Asking by attribute", below).

Other scripts: `npm test`, `npm run typecheck`, `npm run build` (the demo, into `dist/`). The type-check runs twice: as the package has
it, and as a host has it that was made from Vite's React starter (`tsconfig.host.json`: its strict settings, `noUncheckedIndexedAccess`
beyond them, `types: ["vite/client"]` and no Node types), over the entries.

## Using it in your app

The package is not published to npm. Copy `src/` and `styles.css` into your project, or work from a clone. The entries are TypeScript
and TSX source, so your bundler has to compile them; the code reads `process.env.NODE_ENV`, which Vite replaces for you. Your own
type-check passes over them without Node's types: that one name is declared in `src/env.d.ts`, which each entry refers to. They pass under
`noUncheckedIndexedAccess` too. Two flags beyond `strict` do not pass over them yet: `exactOptionalPropertyTypes` and
`noPropertyAccessFromIndexSignature`. A host that sets one of them gets errors from these files in its own type-check. It needs
React 19.3.1 or a later 19.x, and three 0.187 (the flight and the planet import it).

The names below are the package's own `exports`. If you copy the files instead, import them by path (`src/RocketArt`,
`src/ScrollTarget`, `src/stage/padStage`, `src/Rocket`, `src/names`, `src/remote`, `src/RocketButton`, under wherever you put them) or add an alias for each name.

| entry | what | load it |
|---|---|---|
| `@thoughtleader/scroll-rocket/button` | `<RocketButton>`, the button and everything behind it (experimental, see below) | with the page: it brings `./target`, `./pad` and `./art`, and the flight stays in its `import()` |
| `@thoughtleader/scroll-rocket/art` | the drawings: the icon, the catch tower, the pad | with the page |
| `@thoughtleader/scroll-rocket/target` | `<ScrollTarget>`, the planet; `TARGET_MQ`, the media query it is drawn under at 768px; `targetMedia()`, the same at your `--rocket-minw` | with the page |
| `@thoughtleader/scroll-rocket/pad` | `createPadStage`, the booster, truck and tower | with the page |
| `@thoughtleader/scroll-rocket/flight` | `<Rocket>`, the flight | with `import()`, after the page |
| `@thoughtleader/scroll-rocket/names` | `ROCKET_CUES` and `ROCKET_EVENTS`, the names the flight takes and tells, and their types | with the page, where you build buttons or a log from the lists: about 2.5 kB, and the flight stays in its `import()` |
| `@thoughtleader/scroll-rocket/remote` | `launch`, `home`, `cue`, `phase` and `on`, a flight plan (`fly`, `onPlan`), for code with no ref, and the buttons in plain HTML (experimental, see below) | with the page: about 3.9 kB (1.7 kB gzipped), and the flight stays in its `import()` |
| `@thoughtleader/scroll-rocket/styles.css` | the styles | with the page |

What this page names is what is public. An entry exports a few other names that its own parts talk through (`scrollTarget` on
`./target` is one, marked `@internal`): they change without notice.

One component does the lot (experimental: its name and props may still change). Import the stylesheet once and render it; `open` and
`onClick` are for whatever your button opens:

```tsx
import { useState } from 'react';
import { RocketButton } from '@thoughtleader/scroll-rocket/button';
import '@thoughtleader/scroll-rocket/styles.css';

export function Corner({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState(false);
  return <RocketButton label="Menu" open={open} onClick={() => setOpen((o) => !o)} pathname={pathname} />;
}
```

It renders the button, makes the pad and disposes of it, runs the arrival and the growth, loads the flight with `import()` and renders
the planet. If the flight cannot load it sets `data-rocket-failed` on `<html>`, and the page keeps its own scrollbar; it takes that mark
off when it next asks for the flight and when the flight loads (one you set yourself is left). It is safe to
render on a server. `example/Demo.tsx` uses it.

| prop | |
|---|---|
| `label` | the word on your button; while `open` it reads "Close" |
| `open` | what your button opens is open: the rocket goes home and stays |
| `onClick` | your button's click |
| `pathname` | the current route |
| `grid` | a selector for your page's grid: the width of its last column is the gutter the rocket may fly in. Left out, there is no gutter |
| `booster` | `false` for the rocket on the button alone, without booster and truck (on when left out) |
| `ref`, `onEvent`, `grounded` | passed to `<Rocket>` (below); the ref is null until the flight has loaded |
| `resnapEvent` | a window event you send when you have changed the tuned custom properties, to have the planet read them again |

`booster`, `grid` and the `label` written on the booster camera's picture are read once, when it mounts.

Use one rocket per page. The components keep shared state in modules and use fixed SVG ids. Two may overlap for a moment, as where a
page change mounts the new button before the old one has gone: the one that stays keeps the page's marks on `<html>`.

A planet for each page (off as shipped): with `--target-worlds: 1` on `:root` the planet is chosen by `pathname`, the same page always
getting the same one. There are five worlds, all drawn by the one planet in the same greys with the one accent band, and told apart by
their outlines: `home` (0, the planet as it has always been, and the front page's: a ring whose left end stands up), `wide` (1, two broad
hoops hanging down to the left, with an open gap), `fine` (2, a thin ring all but edge on, round a body nearly as pale as paper, one moon),
`bare` (3, no ring, a deep grey under heavy belts, the accent a cap at its pole) and `broad` (4, a tall dense ring standing steeply, one
moon). With `--target-world-apart: 0` the four after `home` are as they were first made, every ring turned like the first. When the
page changes while the ship is out, the planet gathers in what goes round it and leaves to the top right as it does when a flight ends;
the other page's planet then comes in from far off at the same place, and what the flight had out comes back out from behind it with
its moons. With the ship home the planet is out of sight and simply is the other one at the next launch. `--target-world` holds one
world on every page. The flat planet (`--target-3d: 0`, or no WebGL) keeps its one drawing; only its moons and spin follow the world.

Three of the worlds do one small thing of their own (`--target-world-act`, on): on a quiet lap, `fine` tips its ring to edge-on, where
it thins to a line, and opens it again; on `bare` the weather in the pink cap runs up into a storm and settles by itself; on `broad` the
glint on the ring's outer edge widens into one slow bright sweep along the near half. Each takes ten to twelve seconds, at most once in a
flight (from a liftoff to its landing: a landing that is called off begins no other). It begins only after ten seconds with nothing else
going on, the ship's own slow roll and look at the planet included, and with nothing known to be due before ten seconds after its end.
While it plays, and for ten seconds after, the ship begins no roll or look and goes after no drifting panel; anything else that begins
meanwhile has it ease away. `home` and `wide` have none, nor do the worlds as first made or the flat planet.

### The long way

For a button of your own shape, or another word than "Close", put the parts together yourself. `src/RocketButton.tsx` is all of it in
one file and the best thing to copy.

The button is drawn with these, all from `./art` (step 1 below):

| name | what | where it goes |
|---|---|---|
| `ICON_BOX` | the icon's `viewBox` | on the icon's `<svg class="rocket-pill__icon">` |
| `RocketHalo`, `RocketBody` | the paper rim round the hull, and the rocket | in that `<svg>`, the halo first |
| `PadBack` | behind the vehicles: the road, the mast, the arms' carriage, the mount and the truck | first in `.rocket-pill__glyph` |
| `PadUnder`, `PadBooster` | the booster's paper outline, and the booster | in `.rocket-pill__stack`, before and after `.rocket-pill__ship` (which holds the icon) |
| `PadFront` | in front of the vehicles: the arm in front of a held booster, and the service hose | after `.rocket-pill__stack` |
| `CatchTower` | the tower alone, for the rocket without a booster | in an `<svg class="rocket-pill__tower" viewBox="0 -2 25 22">` before the icon |

The types: `PadAnchors` (what `createPadStage` takes) and `PadStage` (what it returns) from `./pad`; `RocketAnchors` (the `anchors` of
`<Rocket>`) from `./flight`; `RocketHandle` (the ref), `RocketEvent`, `RocketEventName`, `RocketPhase` and `RocketCue` from `./flight`
or `./names`.

The steps:

1. Render your button with the classes and boxes the stylesheet expects (`.rocket-pill` and the elements in it), with `data-booster`
   on the button: the pad takes its size from it.
2. In a layout effect call `createPadStage(button, { glyph, ship })`, then call `stage.deliver({ delay, ms })` in an animation frame.
   It returns false where nothing is driven in (narrow or touch screen, reduced motion). In the effect's cleanup call
   `stage.dispose()`: it stops the stage's timers and listeners and takes its styles off the button's parts.
3. Set `data-pill` on the button from `off` to `grow` once the icon has arrived, and to `on` when the growth has ended.
4. Render `<ScrollTarget>` once.
5. `import()` the flight and render `<Rocket>` with `pad={stage.host}`. `Rocket` reads `pad` and `anchors` once, so render it after the
   stage exists.

For the rocket without a booster, leave out `createPadStage`, `pad` and `data-booster`, and put `<CatchTower />` beside the icon.

### `<Rocket>`

| prop | |
|---|---|
| `anchors` | CSS selectors, see below. Read once: keep it a module constant |
| `open` | what your button opens is open: the rocket goes home and stays |
| `pill` | the button has grown (`data-pill="on"`) |
| `arrived` | the resting icon is on its pad |
| `pathname` | the current route; a change re-targets the flight and does not land it |
| `pad` | `stage.host`, when there is a booster |
| `onMount` | called once the flight is up |
| `onEvent` | called with each public moment of a flight (experimental, see below) |
| `grounded` | the reader's own switch: the rocket comes home and stays, and the page gets its scrollbar back (see "Grounded, and on paper") |
| `ref` | `launch()`, `home()` and `cue(name)` (experimental, see below) |

`anchors`: `pill` (the button), `glyph` (the box the resting icon is drawn in), `count` (the countdown's three numbers, in order 3, 2,
1), `tower` (the catch tower inside the glyph), `icon` (the resting icon, or the whole stack with a booster), `grid` (your page's grid;
the width of its last column is the gutter the rocket may fly in), and `label` (not a selector: the word on your button, written on the
booster camera's picture of it).

### Events and commands (experimental)

These names are new and may still change.

`onEvent` gets `{ name, flight, phase, t, detail? }`: `flight` counts this visit's flights from 1 at each liftoff (a `countdown` carries
the number of the flight it starts; a `stack-ready` before the first countdown carries 0), `phase` is the phase from that moment on, `t`
is ms since the rocket mounted, on the pad as in flight. The same object is the `detail` of a `rocket:event` event on `window`,
for code outside your React tree. Both arrive just after the frame the moment happened in; `ROCKET_EVENTS` lists the names.

| name | when | `detail` |
|---|---|---|
| `countdown` | the 3, 2, 1 on the button begins (it can still be called off) | |
| `liftoff` | it leaves the pad | |
| `staging` | the booster parts from the ship | |
| `booster-caught` | the tower's arms have the booster | |
| `booster-on-barge` | the booster is down on the barge at sea | |
| `orbit` | the ship begins to go round the planet | |
| `quiet-lap` | a lap with nothing else on is given its move, as the ship comes into view | `roll` (a slow roll out and back), `look` (the nose turns to the planet and back) or `rest` (nothing) |
| `satellites` | the hatch is open and the first satellite of a batch is out of it; the others follow one by one | |
| `relay` | the dish's relay through the satellites has ended | `round` (it went round them all) or `missed` |
| `rocks` | two rocks come in at the satellites | |
| `debris` | the wreckage the rocks leave, and the ship | `incoming` (a piece is on its way to the ship, or to go by it), then how that ended: `near-pass`, `stepped-aside` or `struck` (a `ship-lost` follows); and for a drifting panel the arm went after: `salvaged` or `salvage-missed` |
| `polar-turn` | the turn up over the poles is made | |
| `salute` | the ship rocks its wings | `host` where `cue('salute')` asked for it; none for the page's own, at its end |
| `manoeuvre` | the reader clicked the ship, and it begins its manoeuvre | |
| `ship-lost` | wreckage hit the ship and it came apart; no `landed` follows | |
| `heading-home` | the flight home begins | `idle`, `pointer`, `host` (`home()`), `grounded` (the `grounded` prop) or `window` (too narrow to fly in now) |
| `go-around` | a scroll during the flight home: it climbs out again | |
| `landed` | the ship is on the pad | `caught`, or `snapped` (brought home at once: your panel opened, the tab was hidden) |
| `stack-ready` | the truck has set a stack down on the pad | |
| `section` | not a moment of the flight: the reader has reached a heading or a section you marked `data-rocket-cue` (see "Asking by attribute") | its name: the `data-rocket-mark` value, or the heading's words |

Without a booster there is no `staging`, `booster-caught`, `booster-on-barge` or `stack-ready`, and the ship does not go round the
planet: no `orbit` and nothing that happens there. The same goes for the orbit where there is no WebGL.

A flight has only some of them, and some more than once: a quiet stay is a few `quiet-lap`s and a `polar-turn`; a long one can have a
second `polar-turn` (`--rocket-turn-again`) and a second `satellites` (a later batch, into an empty orbit: `--rocket-batches`)
with its own `relay`, `rocks` and `debris`; a piece that is
let go of and sent again is `incoming` twice. What has no name of its own can be read from the others: a ship called home in the middle
of its climb is a `heading-home` with no `orbit` before it in that flight, and a grounded one a `heading-home` with `grounded`. A move
that is called off, the gear's own turns and each single satellite or piece are not told.

`html[data-rocket-phase]` is `pad`, `climb`, `orbit` or `home` while the flight is mounted, beside `html[data-rocket-flying]`.

The ref has three commands. Each returns false where it cannot be done now (the rocket is not there, your panel is open, motion is
reduced, or it is grounded and home), and true only where what it asks for will come of it. What can still call it off afterwards is in its row.
`ROCKET_CUES` lists the names `cue` takes, as `ROCKET_EVENTS` lists the events, and `RocketCue` is their type; import both lists from
`@thoughtleader/scroll-rocket/names`. (`./flight` exports them too, but a list imported from there brings the whole flight into the
page's first chunk: about 235 kB in a one-file host, against 2.5 kB from `./names`.) They are as new as the cues are and may still
change: build your own buttons from the list and a cue added later has its button.

| command | |
|---|---|
| `launch()` | lift off from the pad, also at the top of the page. If the truck is still at work the launch follows it, on a scrolled page. On a page that fits the window only with `--rocket-short-page: 1` |
| `home()` | fly home as it does after a long idle; a scroll still calls it back. False on the pad, and for a ship that has been struck (it comes apart, and a `ship-lost` follows). Asked while the booster is still up (under the ship, in the air or in the tower's arms), it is true and held: the booster comes down at its own pace, and the flight home begins once the pad is clear for the ship |
| `cue('satellites')` | one batch of satellites (3 or 4) at this flight's next chance in orbit. It keeps the 90 s between them and the turn up over the poles. False on the pad, on the way home, with a batch already asked for, and while any satellite of an earlier batch is still out: no more than one batch is ever out at once. It is kept for this flight only; a flight that heads home first drops it |
| `cue('rocks')` | two rocks at the satellites that are out. It only leaves word: the rocks come due 1.5 s after it is asked, and wait for what the flight's own rocks wait for: a relay through the satellites that is under way or may still be tried, the ship's own gear until it is in (30 s at most), and the hatch until it has shut behind the last satellite. Word left while a batch is coming out is met once the hatch has shut, and the flight's own rocks do not follow it. False unless the ship is in its orbit, not called home, with a satellite out that no rock is on its way to; and with rocks asked for that have not come yet. The cloud of wreckage they leave is dealt its card from the deck like any other (`--rocket-loss`): the next card in order, and none while an earlier cloud is still about |
| `cue('barge')` | the next booster that has room for the sea lands on the barge. This one is kept across flights, until a booster has taken it; it may be asked on the pad |
| `cue('gear')` | one turn of the ship's own gear: the dish, the probe and the arm, one after the other. The bay opens on its own terms: with a clear view of the whole turn, the hull at home, the hatch not spoken for by satellites, and no rocks or fresh wreckage about, so it can be most of a lap, or the length of the rocks and their cloud, before it does. False while the bay is in use (gear out, or the hatch open for satellites and until it has shut) and with a turn of the gear asked for |
| `cue('roll')`, `cue('look')` | one of a quiet lap's two moves (`quiet-lap` with `roll` or `look`) on the next lap that has room for it, whatever the deck would have dealt and without the rest between two moves. It waits for what any quiet lap waits for (nothing else under way, the page still, a clear view long enough, ten seconds since a world's own act), goes at the tuned pace, and is home before a hatch, a turn of the gear or a call home, as every such move is. Once it is taken, a small change of orbit waits for it (`--rocket-burn-waits`), and the ship's own gear starts no turn before it. False with the move tuned off, one of the two asked for, the hull already off its home angle, or while satellites, rocks or wreckage have the ship (its hatch open or satellites still to come, rocks due or on their way, a fresh cloud or a piece coming for it, a relay or a salvage). Each is also false where the move as it is tuned is too long for every pass this orbit has had: the roll's way out, its wait at the reach and its way home (`--rocket-orbit-roll`, `--rocket-orbit-reach`, `--rocket-orbit-dwell`), the look's turn and the wait at its end (`--rocket-lap-look`, `--rocket-lap-look-hold`). Before the orbit has shown what its passes are, the cue is taken |
| `cue('turn')` | the turn up over the poles (`polar-turn`). On a flight that has made its turn, the orbit goes back to where it turns from on its next pass in front of the planet that has nothing else under way, with the engine lit as for any change of orbit, and turns again, announced: two or three laps in all. On a flight that still owes its turn and waits with it for its satellites, the turn goes first. Satellites just let out keep it off for their 90 s all the same. False with the turn tuned off (`--rocket-polar-turn` 0), one asked for, or one announced or under way |
| `cue('salute')` | the ship rocks its wings once more (`salute` with `host`), wherever the page stands, at the next quiet moment in clear view with the engine dark. It does not use up the page's own salute, unless the page stands at its end with that one still owed: then the one salute is both. False with the salute tuned off, one asked for, or one being given |

The last five are for the ship's own acts in its orbit: each is false unless the ship is whole in its orbit and not called home, and
where the orbit is not drawn. Each only leaves word: nothing is hurried, and the act begins where the flight would begin it of itself.
Each is kept for this flight only; a flight that heads home first drops it. The long idle's call home waits for one that has been taken, for these and for
`satellites` and `rocks`, until it has been seen or `--rocket-ask-hold` seconds have passed since the call came due; `home()`, a pointer at the button and
`grounded` do not wait.

"Called home" counts from when the flight home is owed, not from its `heading-home`: a `home()` that is held for a booster still up, and
`grounded` switched on with the ship out, make every cue but `barge` false at once, though the ship goes on round until the pad is clear.

```tsx
const rocket = useRef<RocketHandle>(null);
<Rocket ref={rocket} onEvent={(e) => e.name === 'landed' && console.log('flight', e.flight, 'is home')} {...rest} />;
addEventListener('rocket:event', (e) => console.log((e as CustomEvent<RocketEvent>).detail.name));
```

### From anywhere: `./remote` (experimental)

A menu, a command palette, a script that never sees React: what has no `ref` to `<Rocket>` asks for the same things here. The names are new
and may still change.

```ts
import { cue, home, launch, on, phase } from '@thoughtleader/scroll-rocket/remote';

launch();                  // true or false, as the ref's answers
cue('satellites');
home();
phase();                   // 'pad', 'climb', 'orbit' or 'home'; null while no <Rocket> is mounted
const off = on('landed', (e) => console.log('flight', e.flight, 'is home'));
off();                     // heard no more
```

Each command is the ref's own, so the table above is its table too, and each is false while no `<Rocket>` is mounted. `on` takes a name from
`ROCKET_EVENTS` and may be called before the flight is up.

A button needs no script at all: see the next section.

The entry imports only types, so nothing of React, three or the flight comes with it. Use one copy of the package in a page: `<Rocket>` and
your code must load the same module to meet in it.

#### A flight plan: `fly` and `data-rocket-plan` (experimental)

A short list of acts, flown in order. Nothing new is drawn and nothing is forced: each step is asked of the flight as the ref's commands are.

```ts
import { fly, onPlan } from '@thoughtleader/scroll-rocket/remote';

const stop = fly(['launch', 'satellites', 'rocks', 'salute', 'home']);
const off = onPlan((n) => console.log(n.state, n.state === 'ended' ? n.why : n.step));
```

```html
<button type="button" data-rocket-plan="launch satellites 5 salute home">Fly it</button>
```

A step is `launch`, `home`, one of the names `cue` takes, or a number: a wait in seconds. In the attribute the steps are parted by spaces or
commas. Each is asked when the one before has been told as done:

| step | done at |
|---|---|
| `launch` | `liftoff`; at once if the ship is up |
| `satellites`, `rocks`, `turn`, `salute`, `roll`, `look` | the act's own moment (`satellites`, `rocks`, `polar-turn`, `salute` with `host`, `quiet-lap` with that move), which is its beginning |
| `gear`, `barge` | as soon as it is taken (no moment tells of them; follow `gear` with a number to give the bay its turn) |
| `home` | `landed`; at once on the pad, and nothing is asked of a ship already on its way. After an act it is asked only once that act has had its time (3 to 8 s), so the flight home does not cut it short |

- **Refused** steps are asked again about once a second. A step that has not been done `--rocket-plan-wait` seconds (60) after it was first
  asked, taken or not, is skipped, and the plan goes on. A step by any other name (a misspelt one) is skipped at once: `onPlan` says
  `skipped`, and outside production the console warns.
- **The satellites and the turn** keep 90 s between them, so a `turn` next to `satellites` in a plan, in either order, takes that long,
  and the turn is made at one of the orbit's own passes, which may be a minute away. While the flight keeps either step waiting for one of
  these its seconds do not run out: they run from when the wait is over (300 s after it is first asked at most), and the long idle's call
  home waits too.
- **The flight's rules stand.** A plan asks for one batch of satellites a stay: a second `satellites` is not asked, and is skipped at the limit.
  Once the ship is lost, or heads home by itself, the acts left for that flight are skipped. The long idle's call home waits for an act that
  has been taken (`--rocket-ask-hold`), not for one still refused.
- **It ends** when every step has had its turn, when its stop function is called, when a new plan is given, when the reader scrolls during the
  flight home, when the ship is brought home at once, when your panel is opened, when the tab is hidden and when `<Rocket>` unmounts. With the
  ship on the pad an opened panel is seen by `<RocketButton>`'s `data-open` mark; with a button of your own the steps are refused and skipped.
- **What it says.** `onPlan` (or the window event `rocket:plan`) gets `{ state: 'refused' | 'done' | 'skipped', at, step }`, `refused` once a
  step, and `{ state: 'ended', why }`: `flown`, `stopped`, `replaced`, `scrolled`, `snapped`, `panel`, `hidden` or `unmounted`.

The types are `RocketPlanStep`, `RocketPlanNote` and `RocketPlanEnd`, from `./remote` and `./names`. A plan may be given before the flight is
up. It runs no timer once it is over.

### Asking by attribute: `data-rocket-ask` and `data-rocket-cue` (experimental)

Two attributes ask the rocket for things with no script of yours: one on a button the reader presses, one on a heading the reader gets
to. Both are new and may still change, and both take the names `cue` takes (`ROCKET_CUES`, in the table above):

| name | what comes of it |
|---|---|
| `satellites` | a batch of satellites |
| `rocks` | two rocks at the satellites that are out |
| `barge` | the next booster lands on the barge |
| `gear` | a turn of the ship's own gear |
| `roll`, `look` | a quiet lap's slow roll, or its look at the planet |
| `turn` | the turn up over the poles |
| `salute` | the ship rocks its wings |

**`data-rocket-ask`**, on a button: `launch`, `home` or one of the names.

```html
<button type="button" data-rocket-ask="launch">Launch</button>
<button type="button" data-rocket-ask="home">Bring it home</button>
<button type="button" data-rocket-ask="satellites">Satellites</button>
```

One listener on `document` serves every such element, those added later too; it is there only while a `<Rocket>` is mounted. Use a
`<button>`, which the keyboard reaches and presses. A disabled one asks for nothing, and so does a press that your own code stops from
reaching the document (`stopPropagation`). The answer is not given back: where you need it, call the command. The button is yours to word,
style and disable; the package does not change it. Until the flight has mounted a press does nothing, so where that matters show your
buttons once `phase()` is not null (`<Rocket onMount>` tells you when).

**`data-rocket-cue`**, on a heading or a section: one of the names, or nothing (`data-rocket-cue=""`) for a section you only want to be
told of.

```html
<h2 data-rocket-cue="salute">Thank you</h2>
<section data-rocket-cue="look" data-rocket-mark="Where we work">…</section>
```

- **Reached.** The section the reader is in is the last marked one whose top is above the lowest quarter of the window. Reaching it sends the
  `section` event. One that a jump passes over is not reached. A last heading that the end of your page keeps in that lowest quarter is
  never reached.
- **Asked once.** Each marked section asks once in a page load, however often the reader comes back to it. Nothing is stored.
- **Your page may change.** Marked elements added, removed or replaced at any time are taken as they are then, so the words of a route may
  come after its `pathname`. One that stays through a change of `pathname` with the same name and value (the old words still on show, or a
  part of your layout) is the same section: it does not ask again. That goes too for an element your framework reuses for the next page with
  the same words; give it a `data-rocket-mark` of that page's where the two should count as two.
- **Kept.** The ship's acts belong to its orbit, so an ask made on the pad or in the climb is kept until the orbit has begun. One the
  rocket refuses there (it answers false while something else has the ship) is kept too, and asked again about once a second while the
  tab is in sight, until it has been refused 180 times (three minutes of orbit), and from then only as the flight does something new.
  So `rocks` waits for satellites to be out. `barge` is the booster's: it is asked once, as you reach it, and not again if refused
  (there is no booster to send, or no sea for one).
- **Dropped.** A kept ask is dropped when the reader is two marked sections further on, when the ship heads home, lands or is lost, when
  `pathname` changes, and when its element leaves the page. One made on the pad, or on the way home, is kept until then.
- **Satellites, once a flight.** After a batch has been out, its own or one a heading asked for, a heading's `satellites` is not asked
  until the next flight. (`cue('satellites')` and a button are not held to this.)
- **Where it does nothing.** Under reduced motion, while the rocket is grounded, on a touch screen, and with `--rocket-section-cues: 0`,
  the attributes are ignored: no `section` event and no ask. Switched back on, the section the reader is in is taken at once (set the
  switch by a style or a class on `<html>`; set by a stylesheet alone, it is seen at the next heading reached or moment of the flight). A page
  with no such element only waits for one to be added, with observers and listeners that run when something changes: no timer, and nothing by
  the frame. It does not need the section marks, and works with `--target-marks: 0`.

### Grounded, and on paper

`grounded` is a switch for your reader ("keep the rocket on its pad"). The package stores nothing: you keep the choice, and pass it.

Turned on while the ship is out, it flies home at its own pace, as after `home()` (`heading-home` with `grounded`), but no scroll calls
it back (a click on the ship gets its manoeuvre, and then it heads home again). A booster that is still up is not hurried. A ship that has been
struck is not sent home: it comes apart as it would (`ship-lost`), and the new stack the truck brings stays on its pad. Once the ship is down and the pad has
stood quiet for a beat, the flight sets `html[data-rocket-grounded]` and the page is as under reduced motion: the native scrollbar is
back, the planet, its marks and the stars are gone, the stack stands still on the button, and no timer or frame of the package runs.
The button keeps its size and place. Turned on with the ship at home, that comes as soon as the pad is quiet. Turned off, the mark
goes and the next scroll launches. The mark is the flight's to set and to take off: read it in your own styles (where you read
`TARGET_MQ` or `targetMedia()`, read it too: the planet is not drawn under it), and do not set it, with the one exception below. A host that passes
`grounded` from the first render can also leave out `deliver()`, so no truck drives in first.

If you keep the reader's choice across page loads, say it before the flight is up. The flight is loaded late and sets the mark only
after it has arrived, so without this a grounded reader's page starts with no scrollbar and steps sideways by the scrollbar's width when
it returns, on every load. Set the same mark on `<html>` yourself in the head, before the first paint, and pass `grounded` as true from
the flight's first render:

```tsx
<script>if (localStorage.getItem('grounded')) document.documentElement.setAttribute('data-rocket-grounded', '');</script>
<Rocket grounded={grounded} {...rest} />
```

(The first line is plain HTML for your document's head, and the storage key is yours.) The page then has its scrollbar from the first
frame and no planet, stars or truck, and nothing steps. When the flight comes up with `grounded` on it takes the mark for its own, with
no beat to wait, and takes it off when the reader turns the switch off. When it comes up with `grounded` off it takes the mark off at
once: after the first paint the prop decides. If the flight unmounts while still grounded, a mark you had set is left as it was found.

On paper the button with its pad, the planet and the stars are not printed (one `@media print` block in the stylesheet). Set
`html[data-rocket-print]` to print the page as the screen has it.

### Host switches

Three custom properties on `:root` are your say over the paints the rocket makes ahead of its first flight ("First paints" says what
they are and when each is made). They are read at each step, so each can be set or cleared at any time:

| | default | |
|---|---|---|
| `--rocket-prime` | 1 | 0: no primer. Set before the rocket mounts, it adds no listener and no timer; set later, it ends at the next step. The first flight then makes its own first paints, in motion. 2: the paints are made whatever is moving on the page (the reader being idle is enough): for a page with an animation that never rests |
| `--rocket-busy` | 0 | above 0 it holds the primer while your page is busy in a way the rocket cannot see (a canvas you draw each frame, a script-driven animation, a heavy load); set it back to 0 when the page is quiet |
| `--rocket-prime-wait` | 0 | 0: a video playing in the window is waited for as long as it plays, so a page with a loop in the window gets no paints ahead of its first flight (the flight then has a few long frames in its opening seconds). Above 0: how long, in ms, the video is waited for; after that the paints are made while it plays, 0.9 s apart instead of 0.45 s. Each holds the page still for a moment, and the video with it: about a tenth of a second, up to a third on a slow or busy machine, ten times over. Set it (1600 is a fair wait) only where those catches in your video matter less to you than the first flight's |

None of them changes what a command answers or when an event comes. What a command does to the primer matters only on a first flight that
began before its paints were made, when the two steps re-entry needs are still owed up in the orbit:

| command | the primer's steps in orbit |
|---|---|
| `home()` | none from the call on, held during the climb or not: the orbit is over. A flight called home before they were made makes those first paints itself on the way down, in motion, as it would with no primer |
| `cue('satellites')` | held while the batch comes out, the ship standing with its hatch open. Once it has closed up they are made beside the satellites, which only go round: a batch cued at `orbit` costs the flight none of them |
| `cue('rocks')` | held until the rocks and the wreckage are gone |
| `cue('barge')` | no difference. The sea's own step is made on the pad only, so a barge asked for before the primer was through has its sea's first paint in motion |
| `cue('turn')` | held while the turn is announced and made, as for the flight's own turn |
| `cue('gear')`, `cue('roll')`, `cue('look')`, `cue('salute')` | no difference |

### `<ScrollTarget>`

`pathname`, `anchors={{ pill }}` (the button the planet stays clear of), and optionally `resnapEvent` (a window event after which the
planet reads its custom properties again), `ignore` (a selector for your own overlays, which the star field clears no space round) and
`marks` (a selector for the headings the planet's lane is marked by; the default is `h2, [data-rocket-mark]`, `''` for none). All of
them but `pathname` are read once, when it mounts.

The section marks: each heading the selector finds gets a short dash at the window's right edge, at the height the planet has when that
heading is at the top of the window, so the planet passes a dash as its heading passes the top. A page with more than 24 headings keeps
every so-many-th dash; headings that share the last window of the page share one dash. The label reads the heading's
`data-rocket-mark` value if it has one, its text otherwise, and a heading's own `scroll-margin-top` is kept. A heading is marked where
it lies in the flow of the page: a sticky heading (or one in a sticky box) where it lies unstuck, however far the page is scrolled, and
a heading in a fixed box (a drawer, a side menu, a dialog) not at all. A click on a dash scrolls to that same place. The dashes are
not in the accessibility tree (the headings are), and cost nothing per frame: they are measured
with the planet's layout and updated on scroll. (A page with sticky headings has their `position` and offsets overridden through the
element's `style` object for the length of that one measurement, and put back before anything is painted.)

With the ship home there is no planet and no scrollbar, so on a scrolled page the dashes stay (`--target-marks-rest`, on by default),
and one short ink tick stands at the height the planet would have: the reader keeps a sign of where the page is and how long it is.
When the planet comes to its place the tick goes, over 180 ms, and it comes back as the planet leaves. Nothing of this is drawn at the
top of the page, on a page that cannot scroll, with `--target-marks: 0`, under reduced motion, while the rocket is grounded, or where
the flight failed to load and `html[data-rocket-failed]` is set (in the last two the scrollbar is back). `--target-marks-rest: 0` shows
the dashes only while the planet is in, as before.

## Styling and tuning

`styles.css` defines `--ink`, `--paper`, `--muted`, `--rule` and `--accent` with no specificity, so your own `:root` values win. It
positions the button in the lower right corner. It hides the native scrollbar where the rocket flies; set `data-rocket-failed` on
`<html>` if the flight fails to load, and the scrollbar returns in place of the section marks at rest (the demo does this). When `<ScrollTarget>` unmounts it sets
`data-rocket-gone` on `<html>` itself, which brings the scrollbar back the same way, and takes it off when it mounts again. A page that
has the stylesheet and never mounts the planet has to set `data-rocket-failed` itself.

Your colours: everything is painted from `--ink`, `--paper`, `--muted` and `--accent` (the planet's pink band also from
`--target-band-mix` and `--target-band-light`, the button's hairline from `--rule`). Set them on `:root`. They may change while the page
is open, for a page with a colour of its own or a picker: what the stylesheet draws follows at once, and what is painted on canvases
within about a second, with no resize and no reload. There is nothing to send: the planet, the stars and the sky compare those
properties a few times a second, not every frame, and repaint where they differ. The planet, the ship, the satellites and the stars
ease to the new colours over `--target-ink-fade` ms (400 as shipped, 0: at once); the clouds and the smoke take them in one step. This
is for light pages, not a dark mode. Not every colour is made from yours: the frost on the pad stays white, and the streak of a flight
home stays orange unless `--rocket-plasma-warm` says otherwise.

The rocket's behaviour is read from custom properties on `:root`. None has to be set. All of them, in the groups they are tuned in (the
pad, the climb, the orbit, the way home, the sky, the planet, and what a host decides for the whole thing). `min` and `max` are the ends
the code holds a value to; an end in brackets is not held, and is only where the demo's slider for it stops. `step` is that slider's
step. A value of 0 or 1 with a step of 1 is a switch.

| property | default | min | max | step | |
|---|---|---|---|---|---|
| `--rocket-size` | 24 | (12) | (48) | 1 | width of the flying rocket, px |
| `--rocket-pad-scale` | 0.86 | 0.3 | 1 | 0.01 | size on the pad |
| `--rocket-hover-dwell` | 2500 | (0) | (8000) | 100 | ms the pointer rests on the button before the countdown |
| `--rocket-count-t` | 800 | 100 | (2000) | 50 | length of each count of 3, 2, 1, ms |
| `--rocket-leave-grace` | 1000 | (0) | (4000) | 100 | how long the pointer may leave before the count is called off, ms |
| `--rocket-tower-pre` | 450 | 0 | (2000) | 50 | the tower rising before a scroll launch, ms (0: none) |
| `--rocket-tower-dur` | 520ms | (100) | (2000) | 20 | time the tower takes to rise or fold, ms |
| `--rocket-tower-delay` | 600 | (0) | (3000) | 50 | wait after it clears the pad before the tower is made ready, ms |
| `--rocket-stow-delay` | 600 | (0) | (3000) | 50 | wait after a catch before the tower folds, ms |
| `--rocket-vapor` | 1 | (0) | (3) | 0.1 | fuelling vapour under a resting pointer (0: none) |
| `--rocket-vapor-rate` | 3 | (0.2) | (10) | 0.1 | vapour puffs a second |
| `--rocket-vapor-fade` | 1000 | (100) | (4000) | 100 | time the vapour takes to fade, ms |
| `--rocket-pill-t` | 700ms | (0) | (3000) | 20 | time the button's shape takes to come in, ms |
| `--rocket-pill-delay` | 180ms | (0) | (2000) | 20 | wait before the button's shape comes in, ms |
| `--rocket-label-t` | 260ms | (0) | (2000) | 20 | time the button's words take to come in, ms |
| `--rocket-label-at` | 0.5 | (0) | (1) | 0.05 | how far into the shape's time the words begin |
| `--rocket-fade-t` | 200ms | (0) | (2000) | 20 | time the button fades in under reduced motion, ms |
| `--rocket-crew` | 50 | 0 | 100 | 1 | chance in percent of a pad crew visit per parked spell, 0 for none (nor any greeting, `--rocket-crew-back`) |
| `--rocket-crew-jobs` | 1 | 0 | 1 | 1 | what the visitor does, dealt from a shuffled deck of three and never the same twice running: it looks up and taps the booster; it stops a step short, turns to you and waves; or it crouches at the booster's foot, checks it, stands, steps back and points up at the ship. 0 for the taps every time, the greeting's too |
| `--rocket-crew-back` | 1 | 0 | 1 | 1 | back in the tab after 20 s or more away with the stack on the pad, the crew comes for certain and waves, once for each return, whether or not this stay on the pad has had its visit. 0 for only the visit by chance |
| `--rocket-truck-load` | 1 | 0 | 1.2 | 0.05 | how far a truck's tyres spread under what it carries: the caught booster it collects, and the booster or stack it brings to the pad (spread until the arms take the load, round again as it pulls away), 0 for not at all |
| `--rocket-truck-pace` | 2 | 1 | 3 | 0.25 | how unhurried the truck is that brings the next booster in under a caught ship while no launch is waiting: its visit takes this many times 1.18 s. At 2 it drives in over 0.9 s, stands 0.45 s while the arms set the ship down, and drives off over 0.8 s, slower than the ship is when it parts from its booster; 1 is the visit as it was (0.54 s in, 0.36 s out), up to 3. With a launch waiting the visit takes 0.47 s at any pace, as it always did: the ship always launches on a booster, and the truck never holds a launch up. The delivery at page load and the truck that collects a caught booster are not changed |
| `--rocket-reuse` | 5 | 0 | 8 | 1 | catches before a clean booster |
| `--rocket-smoke-edge` | 0 | 0 | 1 | 0.05 | how firm the edge of the launch smoke is, 0 to 1 (off as shipped; it was drawn at 0.5): the shade of each puff stays solid further out (a stamp of its own; the clouds keep the soft one and are the same at every value), the pale tops stay soft, differ from one puff to the next and are left off one in three; 0 for the soft smoke as it was |
| `--rocket-smoke-thin` | 1 | 0 | 1.5 | 0.05 | how much the launch smoke thins once the booster has parted. Until then every puff is as it was, so the tower is covered; over the next 1.5 s what hangs there loses its ink, 65 % of it at 1, so no dark bank is left standing beside a small tower. 0 for the smoke left as it was; at 1.5 next to none is left. With `--rocket-smoke-heads` above 0 the banks' puffs lose the same share, each starting at its own moment |
| `--rocket-smoke-heads` | 1 | 0 | 1 | 0.05 | the banks of the launch smoke as a low row of lumps. At 1 the heads of the left bank are thrown out less evenly (45 to 220 px/s, no faster than 145 in a window 820 px wide or less) and end smaller, so two or more rounded tops show; past the button's left edge a bank's floor levels off 5 to 21 px up instead of climbing away; and once the booster has parted the bank thins unevenly, each puff beginning at its own moment within 0.6 s and done 0.9 s later; from 1.5 s on it is as much there as the smoke without lumps, for as long (how much goes is `--rocket-smoke-thin`'s say, as for all the smoke). The right bank, where the tower stands, is thrown and grows as before. 0 for the banks as they were |
| `--rocket-smoke-column` | 1 | 0 | 1 | 0.05 | the smoke column under the flame as one trail: a new puff is half as tall again as wide and rounds off as it ages, their sizes differ more, the older ones spread and drift a little toward the side the clouds go, and about half have no pale top. 0 for the column as it was |
| `--rocket-flame` | 1 | (0) | (3) | 0.05 | length of the flame, times |
| `--rocket-flame-flick` | 1 | 0 | 4 | 0.1 | pace of the flame's flicker, times |
| `--rocket-flame-core` | 0.62 | 0.15 | 0.95 | 0.01 | width of the flame's hot core |
| `--rocket-flame-parts` | 1 | 0 | 3 | 0.1 | sparks in the flame, times |
| `--rocket-flame-decay` | 550 | 0 | 1500 | 50 | time the flame takes to die at cutoff, ms |
| `--rocket-flame-looks` | 1 | 0 | 1 | 0.05 | how much the flame changes shape by setting (first ignition, in air, above the clouds, braking, landing), 0 for one shape |
| `--rocket-flame-heart` | 0.7 | 0 | 1 | 0.05 | how much of a pale accent the flame's hot middle keeps where it used to burn out to paper white (a hole on a pale page): at 1 the full pale accent, a slightly deeper line down the first third of its axis and, in vacuum, a firm line of accent inside the plume's rim. 0 for the flame as it was |
| `--rocket-flame-close` | 0.7 | 0 | 1 | 0.05 | how far the booster's flame closes into one tongue: its pale core goes over into the flame's own colour down its length, in air and at the landing burn, and its sides are a little paler for it, so that it no longer reads as a two-pronged fork. 0 for the flame as it was |
| `--rocket-plume-bell` | 1 | 0 | 1 | 0.05 | how much the ship's plume above the clouds leaves the nozzle at the nozzle's own width and swells to its full width over its first third, round-shouldered, its rim line fading in; it is never wider than before. Goes with `--rocket-flame-looks`. 0 for the square-cornered plume as it was |
| `--rocket-fan` | 1 | 0 | 2 | 0.05 | the fan the lit bells spread along the button at liftoff: 1 is a low, pale mound under the bells that fades out before its ends and short of the tower, 2 the flat bar of accent it was (cut square at the tower), 0 none; values between blend. The landing burn's fan keeps its look and only loses its square end at the tower |
| `--rocket-stern` | 1 | 0 | 1 | 0.05 | the ship's stern seen from behind: three dark engine mouths in a lighter ring with a darker rim, 0 for the plain disc it was |
| `--rocket-cooling` | 1 | 0 | 1.5 | 0.05 | the glow left in the engine bells just after cutoff, 0 for none |
| `--rocket-cooling-hold` | 2.4 | 0.5 | 5 | 0.1 | how many times longer that glow lasts than its recorded two thirds of a second (0.5 to 5) |
| `--rocket-cooling-tint` | 0.8 | 0 | 1 | 0.05 | how much of the flame's colour the glow starts in before it pales to white, 0 for white throughout |
| `--rocket-smoke` | 1 | (0) | (3) | 0.05 | smoke, 0 for none |
| `--rocket-deluge` | 1 | 0 | 2 | 0.05 | the water that floods the pad from just before the engines light until the stack has left, 0 for none |
| `--rocket-frost` | 1 | 0 | 2 | 0.05 | the flakes of frost a stack sheds as it leaves the pad: 0 for none, under 1 fewer, up to 2 bigger |
| `--rocket-spool` | 3 | (0.2) | (8) | 0.1 | time the engine takes to reach full thrust, s |
| `--rocket-grow` | 1100 | (0) | (4000) | 50 | time it takes to grow to flying size, ms |
| `--rocket-roll` | 1 | (-2) | (2) | 0.5 | turns of the roll after liftoff (0: none) |
| `--rocket-roll-t` | 800 | (100) | (3000) | 50 | time that roll takes, ms |
| `--rocket-roll-delay` | 1400 | (0) | (5000) | 100 | wait after liftoff before the roll, ms |
| `--rocket-launch-zoom` | 1 | 1 | 3 | 0.05 | how far the view comes in on the stack at ignition (1: not at all) |
| `--rocket-stage-at` | 4000 | 400 | 8000 | 100 | ms after liftoff at which the ship parts from the booster: longer is a slower, heavier climb |
| `--rocket-stage-up` | 225 | 60 | 600 | 5 | how high above the pad they part, px |
| `--rocket-stage-lead` | 300 | 0 | 600 | 10 | throttle-down before the parting, ms |
| `--rocket-stage-light` | 1 | 0 | 1 | 0.05 | the white light inside the staging ring and its glint on the booster as the ship lights, 0 for none |
| `--rocket-stage-glint` | 1 | 0 | 2 | 0.05 | the glint that crosses the booster's steel under that light: a white streak with a band of shade either side, 0 for none, up to 2 for a darker edge |
| `--rocket-pad-far` | 0.55 | 0.4 | 1 | 0.05 | how small the pad looks from high up (1: it never recedes) |
| `--rocket-swell` | 0.7 | 0 | 1.2 | 0.05 | how much bigger the rocket gets halfway up, where its arc swings toward you |
| `--rocket-lean` | 5 | 0 | 25 | 0.5 | how far the whole stack leans over once past the tower, degrees |
| `--rocket-bow` | 75 | 0 | 140 | 5 | how far out the ship alone curves on its way to the planet, px (less in a window so tall that the full curve would run it into the edge of its canvas). On that way it is never seen faster than 1.25 times the speed it parted at (`--rocket-stage-up` and `--rocket-stage-at` set that speed): where the plan is faster, the way takes longer |
| `--rocket-nose-lead` | 1 | 0 | 1 | 0.05 | on the way from the parting to the planet, how far ahead of its path the nose is aimed, 0 to 1. At 1 it points the way the ship goes (within about 15 degrees from a third of a second after the parting, where it trailed its path by 27 to 59 degrees), turns at no more than 170 deg/s, and the sideways curve of `--rocket-bow` comes in over the first 350 ms instead of at once; 0 is the nose aimed at the path, trailing it, as before |
| `--rocket-join-keep` | 0.75 | 0 | 1 | 0.05 | the least share of its parting speed the ship still has as it joins its orbit, 0 to 1: the way reaches the orbit at speed and the orbit's braking passes take it off. 0 is the way braking over its last third of a second, joining at about 0.4 of the parting speed, as before. The 1.25 limit of `--rocket-bow` holds at any value |
| `--rocket-over-top` | 1 | 0 | 1 | 0.05 | with the planet low in the window the way up goes over a top, where the ship all but stopped in mid window (under 10 px/s at the page's end of a 1440 by 900 window). At 1 the sideways curve of `--rocket-bow` is widest sooner and wider, and where the way would have the ship slower than three quarters of its parting speed it is flown quicker, up to 2.5 times. The curve is changed less the higher the planet is, and nothing is where it is high. It is made for a window 900 px high or more: it fades out below that, to nothing at 600, where a window has no room over the parting for it. The 1.25 limit of `--rocket-bow` holds at any value. 0 is the way as before |
| `--rocket-over-push` | 1140 | 0 | 2400 | 60 | over that top, or the loop of a short window, the most the velocity the ship is seen at changes in a second, px/s² (1140 is 19 px/s from one frame to the next at 60 a second; some planet places changed it by 22 to 29). 0: no limit, as it was. A value above 0 and under 600 flies as 600: held to less, the ship cannot follow its way, runs into the edge of its canvas and stops there. Small values are not gentle ones |
| `--rocket-push-ease` | 1 | 0 | 1 | 0.05 | right after the parting, where the sideways curve swings out hardest, how much lower that limit is held, rising to it over the first 0.55 s: at 1 it starts 40 % lower, and the ship changes speed by about 15 px/s from one frame to the next there (19 before). 0: the same limit all the way, as it was |
| `--rocket-over-short` | 1 | 0 | 1 | 0.05 | in a window too short to go over the top in, the way to a planet standing hardly higher than the parting loops up over the join, times. Without it the ship all but stops in mid air on the way. It is all of it at 600 px of window height and under, less above that, none from 900, and only with `--rocket-over-top` on. 0: no loop, as it was |
| `--rocket-top-most` | 460 | 0 | 1200 | 20 | how high over the catch arms the top of the way up to a low planet may stand, px. It was half the window however tall: at 1080 px and more the ship climbed to the top of the window and over some planet places all but stood there (under half its parting speed, down to 1 px/s at 1440). With a limit a tall window has the way a 900 px one has, its small loop over the join included. A window up to 920 px high never reaches it. 0: no limit, as it was |
| `--rocket-lean-most` | 42 | 0 | 80 | 1 | the most the nose leans away from the planet right after the parting on the way to a low one, deg: it bends over from 10 under this and stays under it, where it reached 55 to 60. Held so for 0.8 s and back on its own nose by 1.2 s, the same from there on; being let go it goes a degree or two past (44 at the page's end at the default). Only the nose: path and speed are unchanged, so while held it points further from the way it goes. 0: not held, as it was |
| `--rocket-wide-arc` | 1 | 0 | 1 | 1 | to a planet low in the window the way from the parting could loop and cross its own path. At 1 it is one wide curve instead: up first, round over the top and down on the far side of the climb, and into the orbit from the left, with no crossing; it does not use the loop of `--rocket-over-short`, and just after the parting it holds the nose to a lean of its own, 42 deg, which `--rocket-lean-most` does not change. The planet counts as low from a little above the height of the parting down (with the shipped sizes: where the old way crossed itself, and in a short window also far down, where it did not cross but all but stopped). It takes longer than the loop in a short window. 0: the loop, as it was |
| `--rocket-keyline` | 0.6 | 0 | 1 | 0.05 | how strong the ink line round the booster is once it is small on the page: in the air on its way down, on the barge and in the far tower's arms (under a pixel wide, outside the hull); 0 for none, 1 for full ink |
| `--rocket-tower-far` | 0.7 | 0 | 1 | 0.05 | the pad's size under which the tower's lattice is drawn as two rails and a few even rungs on whole pixels (it fades from one to the other); 0 for never |
| `--rocket-home-pace` | 100 | 50 | 200 | 5 | time of the booster's way down, % of the scripted |
| `--rocket-booster-fall` | 0.5 | 0 | 1 | 0.05 | how far the booster's fall gathers speed: slow just after the parting, fastest early, while the booster is still large on the page, and back at the steady speed before it is small and its landing burn lights, in the same time; 0 for one steady speed all the way down, 1 for the most |
| `--rocket-booster-turn` | 150 | 0 | 300 | 10 | the fastest the booster turns onto its belly and back upright, in degrees a second (the ship's own turn out of orbit is held to 170). Each turn is given the time that takes where the fall has it: the flop may run to 1.3 s or 0.4 of the fall, the turn upright may begin up to 0.45 s sooner and ends when it did, before the bells reach the mast's top. The rocking on its belly gives way to both. The fall's time, its height, the landing burn and the arms' cue do not move; the two thruster puffs that stop the flop and start the turn upright go with the turns. 0 for no limit: the turns as they were, over 200 degrees a second on a short fall; up to 300 |
| `--rocket-booster-least` | 3.8 | 3 | 5 | 0.1 | the least time of the booster's way back to the arms, in seconds. A short fall is given this long and spends what it gains on its belly; the blast at the parting, the turn over and the speed it leaves the ship at are the same, and it is caught where it was. Longer falls take their own time, and so does the way to a barge. 3 for the time as it was; up to 5 |
| `--rocket-fin-steer` | 4 | 0 | 6 | 0.25 | how far the falling booster's grid fins swing just before it turns (0 to 6; at 4 they go from flat squares to thin dark bars, which is what shows at the page's size, and they never pass 75 degrees), 0 for fins that stay flat |
| `--rocket-booster-flip` | 1 | (0) | (1) | 1 | extra turn of the falling booster on a click |
| `--rocket-cam` | 0 | (0) | (1) | 1 | 1 opens a camera view beside the falling booster on hover |
| `--rocket-nearmiss` | 20 | 0 | 100 | 1 | catches in 100 that nearly miss |
| `--rocket-barge` | 35 | 0 | 100 | 1 | boosters in 100 that land on the barge at sea (never the first; only where there is room for the sea) |
| `--rocket-barge-drift` | 75 | 0 | 120 | 5 | how far the barge drifts to its place, in px, as it floats up and fades in with the water under it; with the booster aboard it drifts a little way back and sinks with the sea, so the booster is not cut by the fade at the open end. It is never over 60 px a second and is there before the booster's landing burn; where the sea is narrow or the booster is soon down, it drifts less. 0 for the barge as it was: in from the open end and back out to it |
| `--rocket-sea-react` | 1 | 0 | 2 | 0.05 | how strongly the sea answers a landing on the barge: a wash beside the deck, a crest off each end of the hull, a wake as it leaves, and the mast's lamp; 0 for none |
| `--rocket-sea-lamp` | 1.5 | 0.5 | 2.5 | 0.1 | how large the mast's lamp is lit once the booster is secured, in times its drawn size (0.5 to 2.5) |
| `--rocket-stiff` | 12 | (1) | (30) | 0.5 | the spring that first chased the planet: its stiffness (still read, not used by the flight now) |
| `--rocket-damp` | 4.5 | (0.5) | (12) | 0.5 | that spring's damping (still read, not used by the flight now) |
| `--rocket-grav` | 1400 | (400) | (3000) | 50 | gravity on the ship, px/s2 |
| `--rocket-drag` | 0.4 | (0) | (2) | 0.05 | drag on the ship |
| `--rocket-rcs` | 1500 | (300) | (4000) | 50 | push of the side thrusters, px/s2 |
| `--rocket-main` | 6500 | (2000) | (12000) | 100 | push of the main engine, px/s2 |
| `--rocket-vmax` | 380 | (100) | (900) | 10 | top speed, px/s |
| `--rocket-ramp` | 1.1 | (0.2) | (4) | 0.1 | time the main engine takes to throttle up, s |
| `--rocket-cough` | 1 | (0) | (3) | 0.1 | how often the engine coughs on a long burn (0: never) |
| `--rocket-band` | 22 | 4 | (80) | 1 | how near its place counts as there, px |
| `--rocket-burn-gap` | 2.5 | 0.2 | (8) | 0.1 | least time between two burns, s |
| `--rocket-hop` | 80 | 0 | (400) | 10 | a move longer than this is a flip and a burn, px |
| `--rocket-brk-ratio` | 1.6 | 1 | 4 | 0.1 | braking burn against the starting burn, times |
| `--rocket-elegance` | 0.7 | 0 | 1 | 0.05 | how unhurried its flips and burns are |
| `--rocket-flip-t` | 850 | 150 | 2000 | 50 | time of a flip at full elegance, ms |
| `--rocket-thr-ramp` | 200 | 10 | 600 | 10 | time the thrust comes up in at full elegance, ms |
| `--rocket-orbit` | 1 | 0 | (3) | 0.05 | size of its small loop at rest, times |
| `--rocket-orbit-speed` | 0.9 | 0.1 | 3 | 0.1 | speed of that loop, rad/s |
| `--rocket-moon-clear` | 22 | 0 | (60) | 1 | room it keeps from a moon, px |
| `--rocket-shy` | 90 | (0) | (250) | 5 | it steps away from a pointer this near, px (0: never) |
| `--rocket-dart` | 1 | (0) | (3) | 0.1 | how far it steps away from the pointer, times |
| `--rocket-3d-bank` | 1 | (0) | (1) | 1 | it banks into its moves |
| `--rocket-3d-depth` | 1 | (0) | (1) | 1 | it weaves toward the reader and away |
| `--rocket-3d-scale` | 1 | (0) | (1) | 1 | it is drawn smaller the farther off it is |
| `--rocket-3d-park` | 0.55 | 0 | 1 | 0.05 | how far toward the planet's depth it stays |
| `--rocket-3d-floor` | 12 | 4 | 30 | 1 | least height it is drawn at, px |
| `--rocket-3d-fade` | 0 | (0) | (1) | 1 | it pales with depth |
| `--rocket-polar-turn` | 1 | 0 | 1.3 | 0.05 | how much of its roll the ship shows as it turns its orbit up over the planet's poles (its steel side comes round, side jets start and stop it): 0 for a change with no announcement, up to 1.3 |
| `--rocket-polar-close` | 0 | 0 | 1 | 1 | 1 brings the first pass of that turn close in, in front of the ring, before it goes out to its orbit |
| `--rocket-turn-again` | 60 | 0 | 240 | 5 | on a long stay, once a flight, the orbit goes back to where it turns from and turns up over the poles once more, announced, as `cue('turn')` has it do: at the soonest this many seconds after the first turn (announced or not), after 20 s with nothing going on, once the flight's satellites have all been out and nothing of theirs or of any wreckage is left round the planet, and with the long idle's call home at least 30 s off. A turn a host asked for again counts as it. 0: one turn a flight |
| `--rocket-orbit-roll` | 28 | 0 | 40 | 1 | quiet laps: degrees a second at which the ship rolls about its long axis on a quiet lap: in clear view in front of its planet, with nothing out and nothing due. It rolls out from its home angle (window and black tiles toward the reader) as far as `--rocket-orbit-reach`, where it waits while the view lasts, and back, and is home 1.5 s before its clear view ends, so it goes round behind the planet, and meets its gear, its hatch, the turn up over the poles and a call home, with the window where it was. It takes 1.1 s to come up to the rate, and one begins only where the view is long enough to show all of its reach and its wait there (`--rocket-orbit-dwell`). 0: it never rolls, as it was; up to 40 |
| `--rocket-orbit-reach` | 35 | 0 | 50 | 1 | quiet laps: how far that roll goes out, degrees from the home angle. At 35 the window stays in sight all the way out and while it waits there. Up to 50, the reach it had at first: on part of the lap, where the hull comes nose up through the view, the window is then out of sight while it waits. 0: it never rolls |
| `--rocket-orbit-dwell` | 0.5 | 0 | 4 | 0.1 | quiet laps: the least time that roll waits at its reach, seconds. A roll begins only where the way out, this wait and the way home all fit in its clear view, and it begins as the ship comes into view rather than half a second later, so it is not out and straight back. A longer wait asks for a longer view: on a lap too short for it there is no roll. 0: none is kept, and a roll begins where 35 degrees of it can be shown, as it was |
| `--rocket-lap-deck` | 1 | 0 | 1 | 1 | quiet laps are dealt: each takes one of three moves, and none comes again until all three have been used: the roll out, a look at the planet (`--rocket-lap-look`), or a lap of rest on which the ship does nothing. Never the same move on two laps running, and never two rolls or two looks one after the other. A lap gets its move as the ship comes into view; a move with no room on that lap keeps its place in the deck. 0: every quiet lap with room rolls, as it was |
| `--rocket-lap-rest` | 25 | 0 | 120 | 1 | quiet laps: the least time between the end of one move and the start of the next, seconds; laps in between go by with nothing. 0: no rest is kept, as it was |
| `--rocket-burn-waits` | 2 | 0 | 4 | 1 | how many passes in a row a small change of orbit may wait, while a look or a roll a host cued is to come or under way, or while the dish, the probe or the arm is out; then it comes, whatever is going on. Only the small changes after the turn up over the poles wait: never the two braking burns, nor either burn that takes the orbit up over the poles. While a cued move waits, and while a change has the engine lit, the ship's own gear starts no turn. 0: a change comes when it is due, as it did |
| `--rocket-lap-look` | 18 | 0 | 24 | 1 | quiet laps: how far the nose turns toward the planet on a look, degrees. The orbit turns the hull by about 20 degrees a second of its own, so a small turn cannot be told from it: at 18 the nose points in at the planet, at 8 (as it was) it does not show. The hull keeps its side (window and black tiles toward the reader), the porthole opens wide as it does when wreckage goes by close, it waits `--rocket-lap-look-hold` and turns back, at no more than 10 degrees a second, and is home 1.5 s before its clear view ends; the bay stays shut meanwhile. A wider look takes longer and so needs a longer clear view (the two turns, the wait and 1.8 s: 7.2 s as shipped), and a lap whose view is shorter takes another move. Only with `--rocket-lap-deck` on. 0: no look, and the deck is the roll and the lap of rest |
| `--rocket-lap-look-hold` | 0.6 | 0 | 4 | 0.1 | quiet laps: how long the nose waits at the end of that turn before it turns back, seconds (it slows into the wait and out of it, so it is within 2 degrees of the end for a second longer than this). 1.6, as it was, shows the look for longer, but with a turn of 18 degrees it then needs 8.2 s of clear view, which the demo's orbit only has after it has gone up over the poles |
| `--rocket-lap-first` | 1 | 0 | 1 | 1 | quiet laps: a flight's first is dealt the roll or the look where there is room for either, and a lap of rest comes only from the second deal. 0: any of the three |
| `--rocket-salute` | 2 | 0 | 2 | 1 | when a page has come to rest within `--rocket-bottom` px of its end for 0.6 s and the ship is on a quiet lap in clear view with its engine dark, it rocks its wings: 20 degrees one way, 20 the other, level, with one small thruster puff a side. At 2 each page has its own, once for each page load (a page is its path, `location.pathname`, so a host that routes by the hash alone is one page; going back to a page does not repeat it), the bay is asked to stay shut while one is due, and it waits out a world's own act; 1: once a visit; 0: never. Never on a page shorter than two windows, or with gear, satellites or a turn under way |
| `--rocket-bottom` | 150 | (0) | (600) | 10 | how close to the page's end, px, counts as its end for the salute |
| `--rocket-puff-mark` | 1 | 0 | 1.5 | 0.05 | how plainly the thruster puffs that are there to be seen show at a reader's size (the two of the salute, and the retro puff of the turn out of orbit): at 1 each is a mid grey, twice as large and lasts about twice as long (half a second); 0: as pale, small and brief as every other thruster puff, as they were; up to 1.5 |
| `--rocket-echo` | 1 | 0 | 1 | 0.05 | the planet's reflection crossing the ship's steel side on a close pass, 0 for none |
| `--rocket-gear-jobs` | 1 | 0 | 1 | 1 | the gear works on real things: the dish follows a passing satellite and loses it behind the planet, the probe goes to a moon, looks it over and comes back, the arm looks over a wear mark on the hull. 0 for the gear as it was without |
| `--rocket-deploy` | 0 | (0) | (3) | 1 | gear the hatch puts out: 0 in turn, 1 dish, 2 probe, 3 arm |
| `--rocket-relay` | 35 | 0 | 100 | 1 | chance in percent, once the satellites are out, that a signal goes round: a short white pulse on the dish, on two satellites in turn, then in the porthole (0 for none) |
| `--rocket-relay-hold` | 4 | 1 | 6 | 0.5 | how many times longer each light of that signal stays on than it was recorded (1 to 6; they begin when they did, and no two are ever on at once) |
| `--rocket-strike` | 1 | 0 | 2 | 0.05 | how much harder the first rock's strike on a satellite flashes than the strikes after it, 0 for the same flash as the rest |
| `--rocket-strike-ring` | 0.4 | 0 | 1 | 0.05 | how heavy the ring of the first rock's strike is drawn: 1 is the closed band it was (18 % of its radius), lower values a thinner line in six strokes round the same circle, with gaps that are fully open from 0.4 down; at 0.4 the line is a twentieth of the radius, about a px and a half on the page. The ring's size and colour and the white flash inside it do not change (`--rocket-strike` still sets how much bigger and nearer ink that first flash is). 0 for no ring, the white flash alone |
| `--rocket-wreck-tone` | 0.7 | 0 | 1 | 0.05 | how far the plain shards of wreckage are drawn paler than the near ink they were, so that a cloud is not darker than the satellites it came from: at 1 the dark shade that every hull piece is drawn with is lifted from them, a silver shard's shade side is the satellite body's own grey, a quarter of a burst's shards are black where half were (at 0.7, five in sixteen), and every plain shard has paled to paper by the end of its life, from half way through it. The piece that comes for the ship goes back to full ink as it sets off, and the pieces that show what broke (a panel, a body, a fin) never leave it. Counts and lifetimes are the same at every value. 0 for the wreckage as it was |
| `--rocket-glint` | 5 | 0 | 50 | 1 | one satellite in this many catches the light on a panel as it unfolds (the third let out, then every fifth), 0 for none |
| `--rocket-loss` | 50 | 0 | 100 | 1 | what a cloud of wreckage brings the ship is dealt from a deck, one card to a cloud and none twice before all have come: a piece goes by close, a panel is salvaged, the ship steps aside, the ship is struck. This is the weight of the "struck" card against the other three when a deck is shuffled: the heavier, the sooner in each deck it comes. It is in every deck, and never the first cloud of a page load: in a visit's first deck it is the second or the third card, and a ship that gets home before the piece arrives meets it with the next cloud. 0 for never. 100 for no deck at all, as it was before there was one: the first cloud of every page load goes for the ship, and after a loss three later clouds in ten |
| `--rocket-near-pass` | 50 | 0 | 100 | 1 | the weight of the card on which a piece of wreckage goes by close: it comes down beside the hull and passes just outside the ship's reach; the ship makes no push, turns its nose a little toward it and opens its porthole wide. 0 for never |
| `--rocket-card-keep` | 1 | 0 | 1 | 1 | a cloud of wreckage that ends before anything of its card came to pass puts the card back for the next cloud: no piece was held to its way beside or past the ship, the arm went for no panel, and the ship was not struck. A ship that is not lost to the "struck" card puts it back at any value. Any other card is put back once a deck at most, and not where that would bring the ship's end after the deck's third cloud: the "struck" card first comes on a visit's second or third cloud, at either value. 0: only the "struck" card goes back, as it was |
| `--rocket-dodge` | 60 | 0 | 100 | 1 | the weight of the card on which the ship steps aside from the piece of wreckage that comes for it: side thrusters, a step off the piece's way, a slow way back. 0 for never: no card for it, and no try. (Of the pieces that end a ship one in four comes with a push that is too short, so that of all its tries one in five still falls short. With `--rocket-loss` at 100 this is the chance in percent that it tries, as it was: a ship that has stepped clear once is not let off again until one has been lost) |
| `--rocket-salvage` | 50 | 0 | 100 | 1 | the weight of the card on which the ship reaches for one of a broken satellite's panels as it drifts past and takes it aboard (once a flight; 0 for none). With `--rocket-loss` at 100: the chance in percent that a ship which outlives a broken satellite does |
| `--rocket-salvage-miss` | 30 | 0 | 100 | 1 | how many of those tries in 100 close on nothing |
| `--rocket-salvage-late` | 45 | 0 | 100 | 1 | a salvage after a cloud that did something else: of the clouds whose piece goes by close, or that the ship steps clear of, how many in 100 still leave a panel to go after once the piece has gone by. Only with `--rocket-salvage` above 0, and on a flight that has had no salvage yet. 0: the salvage comes with its own card only, as it was, and is seen on about a quarter of the flights that stay long enough (about half with the shipped value; it comes some two minutes after liftoff) |
| `--rocket-hit-view` | 2.5 | 0 | 5 | 0.1 | seconds of clear view the ship must have ahead before the piece that ends it with no step aside sets off, so that the strike and its flash are seen inside the window (the ship must also be 30 px inside the window, not 12; held back for 6 s with the ship in sight, the piece goes all the same). 0 for no wait, as it was |
| `--rocket-hit-lead` | 2.5 | 0 | 4 | 0.1 | seconds the piece that ends the ship with no step aside is seen coming (0 to 4): it is taken from at least 40 px off and in view, flies in to the hull in that time, and until it is there no other piece can strike; the porthole opens wide at it, and the ship's own gear stays in while rocks or a fresh cloud of wreckage are about. A piece that is let go of (the ship went out of sight) is sent again, and after 6 s of that the ship is ended the old way. 0 for as it was: the nearest piece, and the first one within reach strikes at once |
| `--rocket-act-hold` | 0 | 0 | 12 | 1 | seconds the long idle's call home may wait for a relay or a salvage that has begun (0 to 12). 0 for no wait, as it was. Either way a relay is begun only when that call leaves room for the whole of it (about 18 s, less this wait), and the rocks stay back until a relay that has begun is over. A pointer's call home is never held |
| `--rocket-sats-first` | 0 | 0 | 1 | 1 | 1 to show the satellites before the ship's own gear on a flight that opens with them: they come due 20 s into the slow orbit instead of 40, and the gear first comes out about 45 s in, once they are out. The stay is no longer for it, and there is still one batch; so a short stay can end with the rocks seen and no turn of the gear. 0, as shipped, for as it was: the gear first, the satellites at 40 s |
| `--rocket-ask-hold` | 60 | 0 | 120 | 1 | seconds the long idle's call home may wait for a cue the flight has accepted (`satellites`, `rocks`, `gear`, `roll`, `look`, `turn`, `salute`; a heading's too, once taken) that has not begun or is under way, counted from when the call came due: no cue, however many or late, keeps the ship up past it. Only the idle call waits: `home()`, a pointer at the button and `grounded` never do. 0 for no wait, as it was |
| `--rocket-batches` | 1 | 1 | 3 | 1 | how many batches of satellites one flight may have (1 to 3). 1 for one a flight, as it was. From 2 a long stay gets a second chapter: one more batch, let out only into an orbit that is empty again (no satellite, no piece of wreckage, no rock) and only when a minute and a half has gone by since anything last went on there (the satellites and what came of them, a relay or a salvage, the turn up over the poles). Two batches are never out at once, and the new batch's cloud of wreckage takes the deck's next card. A batch a host cues counts as one |
| `--rocket-opens` | 3 | 0 | 3 | 1 | what the first flight of a page load opens with. 3: by the page, from a hash of its path (the same page always opens the same way; the front page with the satellites), drawn from other bits of it than the page's world, so that every world opens either way. 2: by the page too, from the bit its world is drawn from, as it was, so a world always opens the same way. 1: by the reader's calendar day, the satellites one day and the turn up over the poles the next. 0: the satellites on every load, as it was. Nothing is stored for either. The flights after the first take turns as before |
| `--rocket-wait-jitter` | 1 | 0 | 1 | 0.05 | how far the wait before the ship's own gear first comes out varies from flight to flight: at 1 each flight draws a wait between 2.4 s and 12 s (8 s on a flight that opens with its satellites, so that the gear is in again before they come due). 0 for 2.4 s on every flight, as it was. The satellites' own waits (40 s and 90 s) are not drawn. Under `--rocket-sats-first` a flight that opens with its satellites draws none: they come at 20 s and the gear at 45 s |
| `--rocket-hit-size` | 6 | 0 | 10 | 0.5 | the least the piece that ends the ship is drawn across when it strikes, px at 1x (the ball it turns over in; its outline is about two thirds of that): a small shard is never the one. With no piece that big about, the strike waits for one, for no longer than `--rocket-hit-hold`. 0 for any piece, as it was |
| `--rocket-hit-hold` | 8 | 0 | 30 | 0.5 | the longest the strike is held back for a fit piece (big enough, and with a fair way of its own: `--rocket-hit-size`, `--rocket-hit-way`), s, counted while pieces are about and none of them is fit. After it a piece that is not fit goes, as soon as the ship's end can be seen: the largest that has a fair way, or with none the largest in reach, on a way of its own, at the same pace and with the same lines. Wreckage can always end a ship. 0 for no limit, as it was: the strike waits for as long as it takes, and a cloud that never has a fit piece ends no ship |
| `--rocket-hit-ink` | 1 | 0 | 1 | 1 | a piece that comes for the ship is drawn in the full ink while it does, the black of a satellite's panels, whatever it is a piece of; let go of, it leaves the ink again over a few frames. No new colour and no accent. 0 for as it was: darkened only as far as its own kind ever was, so a silver shard came in mid-grey |
| `--rocket-hit-way` | 1 | 0 | 1 | 0.05 | how far the piece that is seen coming flies a way of its own, to the place the ship will be when its time is up, at a steady pace (0 to 1). At 1 the piece itself closes over half of the way between the two as the window shows them, and it is the piece, of those big enough, that closes the most; it is taken from half as far off again as before (60 px, or six times the ship's reach) and closes at least that much itself; one that would have to go through the planet, out of view or faster than `--rocket-hit-pace` is not taken. With no such piece about the strike waits for one. 0 for as it was: the nearest piece, drawn onto the ship wherever it goes, so that the ship flew most of the way onto it. Needs `--rocket-hit-lead` above 0 |
| `--rocket-hit-pace` | 2 | 0 | 3 | 0.1 | the fastest the piece moves on that way, in the ship's own fastest pace over the time it is watched (at 2, under 90 px a second on the demo, where one piece of a cloud in four moves faster than 63 and a rock comes in at up to 170). A piece the limit would make late is not taken; one that the ship's own moving makes late strikes when it gets there, and is let go of a second after its time. 0 for no limit |
| `--rocket-hit-lines` | 1 | 0 | 1 | 0.05 | how strongly the motion lines behind a piece that comes for the ship are drawn (0 to 1): three fine strokes of ink trailing it along its way, as the speed lines of an ink sketch, the middle one the longest. They come in over the first 0.6 s of its way and go with the piece at the strike; one that is let go of loses them over a few frames. The piece that goes by close and the one the ship steps aside from have them too. Ink only: no colour and no accent. 0 for none, as it was |
| `--rocket-hit-line-len` | 0.4 | 0 | 1 | 0.05 | how long those lines are: what the piece goes on the page in this many seconds, so a slow piece has short lines and a fast one long ones (never over 30 px; a line that would be under 4 px is not drawn). 0 for none, as it was |
| `--rocket-hit-pale` | 0.5 | 0 | 1 | 0.05 | how far toward paper the other pieces between that piece and the ship are drawn while it comes (0 to 1), most on its way and none 30 px to the side of it, so that the one piece in full ink stands out among them. 0 for as they were |
| `--rocket-dodge-flinch` | 1 | 0 | 1 | 0.05 | how far the porthole's iris shuts for a moment as a dodge's alarm begins, before it opens wide (the wide opening alone is too small a change to see), 0 for an iris that only opens |
| `--rocket-alien` | 0 | 0 | 100 | 1 | chance in percent of the visitor in orbit per flight (off by default; it tries its beam on the ship, a satellite or a moon; the ship gets away) |
| `--rocket-idle` | 30000 | (0) | (120000) | 1000 | ms of stillness before it comes home (2.5 times that while it is in orbit; it may then wait for a cue or a job under way: `--rocket-ask-hold`, `--rocket-act-hold`) |
| `--rocket-stay` | 15000 | (0) | (60000) | 1000 | least time aloft before an idle call home, ms |
| `--rocket-home` | 150 | (0) | (400) | 10 | a pointer this near the button calls it home, px |
| `--rocket-deorbit` | 700 | 0 | 2000 | 50 | the turn out of orbit when the ship is called home, in ms (a pointer's call takes 450/700 of it): over the first 250 ms a short retro puff while the ship keeps the speed it came round at; over 600 ms that speed is bent into the fall with an eased blend, so nothing steps at the call (called from low down, the arch of `--rocket-low-arch` takes the blend's place); the nose comes round to belly first at no more than 170 deg/s, as drawn too (the small sway of the fall gives way while the nose swings fast); the glow of the fall starts at 400 ms, takes 900 ms to come up, and waits until the planet has begun to leave. A ship called home before it has an orbit (on its way up) has no such turn: it keeps the speed it has, coasts up a little, slows and falls, its speed changed no faster than gravity and the thrusters together can (`--rocket-grav` + `--rocket-rcs`), and its nose comes round the same unhurried way. 0 for none: it drops and glows at once, as it did |
| `--rocket-plasma-warm` | 1 | 0 | 1 | 0.05 | the colour of the re-entry glow beside the hull, in the stylesheet alone: 1 is the orange sheath, streaks and trail; 0 a paper-white core in a pale halo of the accent, with streaks and trail dots of light grey; between, a blend. The hull is white and grey either way (`--rocket-hull-light`) |
| `--rocket-hull-light` | 1 | 0 | 2 | 0.05 | the light on the ship's hull: the heat of a flight home, a pale glow (paper white and light grey, never orange: the plasma beside the hull keeps the warm colours) that travels along the belly and cools into that flight's mark, the hull coming out of the planet's shadow a surface at a time, a reflection or a cloud's shadow passing over it. 0 for none of it, under 1 fainter, up to 2 a brighter glow |
| `--rocket-low-arch` | 140 | 0 | 400 | 10 | the way home from low down, for a ship called out of its orbit with little room under it (all of it under 300 px over the button's catch, coming in from 380). It keeps the speed it came round at, one steady pull of this many px/s², eased in over 0.2 s, takes it down to the fall's speed, and the way across to the button is planned once, over the time to the flip, pushed no harder than 160 px/s² unless that would bring the ship to the flip off the button (a ship going fast past it), or to stop short of the window's edge. A ship called while still climbing fast is pulled harder, enough to stop 18 px higher (plus what it climbs while the pull comes on). 0 for the way down there was, which all but stops and then darts across; no effect with `--rocket-deorbit` 0. A value above 0 and under 100 flies as 100: a gentler pull left the ship hanging, up to 4 s longer on the way |
| `--rocket-home-over` | 1 | 0 | 1 | 1 | called home while going out past the window's right edge over the top of the far side of its orbit, the ship leaves from there, so that it is not out of sight while it goes round to the near side. 0: it goes round first, as it did |
| `--rocket-arch-way` | 61 | 0 | 120 | 1 | the least speed across that the ship takes over the top of that low way home, px/s, where it would otherwise all but stand there. A ship making for the pad faster than this when it is called, or going from it one and a half times as fast, is left as it was. 0: what it had |
| `--rocket-go-up` | 1 | 0 | 1 | 1 | called back by a scroll from just over the catch arms, the ship climbs straight out to where its orbit takes it, no faster than 1.25 times the speed it parted at and, once the flip it was in is braked, with its nose turned at no more than 170 deg/s. With the page at its end it otherwise swung its nose round at 340 to 460 deg/s or went up to 1.4 times that speed. 0: as before |
| `--rocket-handover` | 1 | 0 | 1 | 1 | no hitch where one part of the flight hands over to the next: back in orbit after a way home a scroll called off, the orbit's swing into a new lie gathers from rest (resumed at its old speed it moved the ship by up to 44 px/s in one frame), and the first frame of a way home keeps the beat of the frames before it. 0: as before |
| `--rocket-call-turn` | 1 | 0 | 1 | 1 | called home while it still brakes on its first lap, the ship lets go of that turn with its nose held to 170 deg/s (it swung back at over 400). 0: as before |
| `--rocket-fall-gather` | 1 | 0 | 1 | 0.05 | on the way home the belly-first fall gathers speed as it goes down, from 0.9 to as much as 1.5 times its one speed, and never past what the drop to the landing burn would reach. The way down from low down, which has its own arch (`--rocket-low-arch`), is not changed. 0: one speed all the way, as before |
| `--rocket-flip-turn` | 170 | 0 | 600 | 10 | the turn upright over the pad swings the nose no faster than this, in deg/s, and gathers that rate at no more than 1200 deg/s² (it swung at about 250). A very fast fall, faster than 200 px/s, turns faster in proportion, or the engine would light too low to stop it. A value too low for the height left is raised to what that height needs, never above 170, or the ship would reach the arms lying over: from the full height of the flip that is 90 to 170, the faster the drop the more, and from lower mostly 170. This is the flip before the landing burn, not the flip to brake on the way up. 0: as before |
| `--rocket-go-aim` | 1 | 0 | 1 | 1 | a way home called off by a scroll (a go-around) shows why the ship gathers speed. While it gains speed the orbit goes after its planet with 0.3 of its pull when the nose is 80 degrees or more off the way it goes, and with all of it from 30; the flame may light from 40 degrees off; where the orbit has no burn of its own, a small one shows for about half a second, soft at both ends, once the nose is within 15 degrees (never with the dish or the arm out). 0: as before |
| `--rocket-seen-cap` | 1 | 0 | 1 | 1 | in view, the ship in orbit is never seen faster than 1.25 times the speed it parted at: the quicker parts of a lap are kept to where it is past the window's right edge or behind the planet. 0: as before, when it reached 1.36 times that as it joined its orbit |
| `--rocket-fallt` | 5 | (0.5) | (10) | 0.1 | time of the belly-first fall, s |
| `--rocket-fliph` | 240 | (60) | (500) | 10 | height above the pad where it turns upright, px |
| `--rocket-burn-drop` | 1.6 | 1 | 3 | 0.1 | how much faster than its belly-first fall the ship may be going when its landing burn lights (it drops for a quarter of a second, engine out, as it turns upright; the burn itself only ever slows it); 1 for no speed-up and a longer burn, up to 3 |
| `--rocket-burn-even` | 1 | 0 | 1 | 0.05 | how evenly the landing burn sheds the ship's speed. At 0 the ship keeps the speed it lit at for up to a second and a half, flame at full, and brakes only over the last stretch; at 1 it slows at one even rate from the light to the touch, which takes up to a second and a quarter longer; between, a shorter hold and a gentler brake. A very low landing, one that begins no more than about 250 px over the button (well under the height where `--rocket-low-arch` comes in), already brakes from the light and is the same at every value |
| `--rocket-burn-smoke` | 1 | 0 | 1 | 0.05 | how the smoke of the landing burn leaves the ship. At 1 each puff leaves with the ship's own fall on top of its own 30 to 70 px/s and is pushed off the axis, harder as the burn goes on, so the ship does not fall through its own smoke; close over the button it is held back so that it ends short of it. 0 for the puffs as they were; values between blend |
| `--rocket-burn-soft` | 1 | 0 | 1 | 0.05 | the puffs of the landing burn as soft vapour. At 1 each is the smoke grey (the page's `--ink` on its `--paper`) fading to clear and 1.7 times as wide, so that it holds as much ink and no round outline shows, and it is held back further so that it still ends above the button. 0 for the flat rounds as they were; values between keep a solid middle. The thruster puffs, frost, steam and dust are the same at every value |
| `--rocket-bounce` | 0 | (0) | (12) | 0.5 | bounce on touchdown, px (0: none) |
| `--rocket-atmos` | 1 | 0 | 2 | 0.05 | the clouds over the pad, launch smoke and the shimmer the engines send through them, 0 for none |
| `--rocket-cloud-edge` | 24 | 0 | 120 | 2 | over how many px a cloud comes in at the window's right edge, from nothing as its own edge crosses it, so that the window never cuts one straight; 0 for the cut |
| `--rocket-birds` | 15 | 0 | 100 | 1 | chance in percent, per parked spell, that two birds cross the low sky (never in the first spell where the pad crew comes; 0 for none) |
| `--rocket-bird-size` | 1.5 | 0.5 | 2.5 | 0.1 | how large those birds are drawn, in times the size they were recorded at (0.5 to 2.5) |
| `--stars-on` | 1 | 0 | 1 | 1 | stars round the planet and the ship in flight |
| `--stars-density` | 1.2 | 0 | (4) | 0.1 | how many stars |
| `--stars-fall` | 1 | 0.2 | (3) | 0.1 | how far out the stars reach, times |
| `--stars-twinkle` | 1 | 0 | (4) | 0.1 | how often a star twinkles |
| `--stars-parallax` | 1 | 0 | (4) | 0.1 | how far the stars shift with the scroll |
| `--stars-pass` | 1 | 0 | 1 | 0.05 | how far a star on the ship's path brightens before the ship passes in front of it (once a flight at most), 0 for none |
| `--stars-meteor` | 20 | 0 | 100 | 1 | chance in percent that a flight with a long quiet orbit has a far meteor, 0 for none. It waits for a quiet lap with no act of the ship's or its planet's in the 10 s before and none due in the 10 s after (gear, satellites, the turn over the poles, the salute, a call home), and for a roll or a look to be home; a stay long enough may see a second, no sooner than 3 minutes after the first |
| `--target-size` | 92 | (40) | (200) | 2 | the planet's width, px |
| `--target-show` | 40 | 5 | 100 | 1 | share of it inside the window, % |
| `--target-scale` | 3 | 0 | 20 | 0.5 | how far its size swells and shrinks as it drifts, percent |
| `--target-follow` | 9 | 0.5 | (30) | 0.5 | how quickly it follows the scroll |
| `--target-in` | 700 | 1 | (3000) | 1 | time it takes to come in, ms |
| `--target-out` | 450 | 1 | (3000) | 1 | time it takes to leave, ms |
| `--target-drift` | 3 | 0 | (20) | 0.5 | its drift at rest, px |
| `--target-drift-speed` | 1 | 0 | (5) | 0.1 | pace of that drift, times |
| `--target-spin` | 3 | 0 | (30) | 0.5 | its spin at rest |
| `--target-spin-gain` | 1 | 0 | (5) | 0.1 | how much a scroll speeds its spin |
| `--target-churn` | 1 | 0 | (5) | 0.1 | how far the pink band's layers slide over each other |
| `--target-approach` | 1 | 0 | 1 | 1 | it comes nearer as the page goes down |
| `--target-approach-near` | 1.7 | 1 | 2.5 | 0.05 | its size at the page's end, times |
| `--target-approach-far` | 1 | 0.6 | 1.5 | 0.05 | its size at the top of the page, times |
| `--target-approach-curve` | 0.5 | 0 | 1 | 0.05 | how late in the page it comes nearer |
| `--target-light` | 35 | 0 | 90 | 1 | angle of its light, deg |
| `--target-day` | 1 | 0 | 1 | 0.05 | how far the planet's light follows the reader down the page: morning at the top, a night side that grows through the last third, a lit limb at the end; 0 keeps the fixed `--target-light` |
| `--target-moon-shadow` | 1 | 0 | 1.25 | 0.05 | how dark the small shadow is that a moon throws on the planet and its ring as it passes the light, 0 for none |
| `--target-day-edge` | 0.6 | 0 | 1 | 0.05 | the flat half-tone step the planet's lit side ends in, half way between its lit tone and its shade, where it used to end in one crisp line across the belts: 5 to 7 px wide on the planet at the end of a page at 0.6, wider up to 1; 0 for the one line as it was |
| `--target-moon-night` | 0.6 | 0 | 1 | 0.05 | how far the moons' night side is taken back from near black to a grey of their own, so that the ship is the one black shape beside the planet at the end of a page; the faces round a moon's outline keep the dark, one step, and a moon's night is never paler than the planet's own. 0 for the night as it was, up to 1 |
| `--target-toon` | 3 | 2 | 8 | 1 | steps of shade on it |
| `--target-ring-tilt` | 15 | 3 | 45 | 1 | how far the ring is opened, deg (the first world's) |
| `--target-ring-contrast` | 1 | 0 | 1.5 | 0.05 | contrast of the ring's bands |
| `--target-ring-solid` | 0.7 | 0 | 1 | 0.05 | how solid the near half of the ring is where it crosses the planet: at 1 it is the same greys there as against the page and the accent band stops cleanly at its two edges; 0 lets the planet show through it as before |
| `--target-ring-over-moon` | 0.7 | 0 | 1 | 0.05 | where a moon is behind the ring, how much paper is laid under the ring, as is done where the disc is behind it: the moon then shows faintly through the bands, and whole through an open gap. A moon in front of the ring is not touched. 0 draws the bands over the moon itself, as it was |
| `--target-shadow-soft` | 0.8 | 0 | 2 | 0.1 | how soft the edges of the ring's shadow on the planet are, in times the reach of one pixel: a thin band that lies almost along the light then draws as a line, where it broke into a row of dots; 0 for the fixed, fine edge as it was |
| `--target-ink-fade` | 400 | 0 | 2000 | 50 | ms the planet, the ship, the satellites and the stars take to colours of yours that have changed while the page is open ("Your colours"); 0 switches them at once. A page whose colours never change is the same at every value |
| `--target-3d-line` | 0.6 | 0 | 1 | 0.05 | the thin ink line round the planet's edge (one px at its far size, growing with the planet as the ring's own end line does; heavier on the shade side, fading out at the window's edge), so the body ends in a line as its ring does; 0 for the edge as it was, up to 1 |
| `--target-3d-persp` | 1 | 0 | 1 | 1 | 3D: perspective |
| `--target-3d-tilt` | 1 | 0 | 1 | 1 | 3D: its axis leans and nods |
| `--target-3d-term` | 1 | 0 | 1 | 1 | 3D: a night side |
| `--target-3d-shadow` | 1 | 0 | 1 | 1 | 3D: the ring's shadow on it, and its own on the ring |
| `--target-3d-limb` | 1 | 0 | 1 | 1 | 3D: a darker edge |
| `--target-3d-glint` | 1 | 0 | 1 | 1 | 3D: a glint on the ring |
| `--target-band-mix` | 55% | (8) | (96) | 1 | accent in the pink band, % |
| `--target-band-light` | 12% | (0) | (100) | 1 | white in the pink band, % |
| `--target-moons` | 1 | 0 | 1 | 1 | moons round the planet |
| `--target-moon-size` | 9 | 3 | 20 | 0.5 | size of a moon, px |
| `--target-orbit-in` | 60 | 50 | 72 | 1 | the near moon's orbit |
| `--target-orbit-out` | 92 | 80 | 100 | 1 | the far moon's orbit |
| `--target-moon-tilt` | 26 | 0 | 55 | 1 | tilt of the moons' orbits, deg |
| `--target-orbit-speed` | 1 | 0 | (5) | 0.1 | pace of the moons, times |
| `--moon-blast-count` | 16 | 12 | 20 | 1 | pieces a pressed moon breaks into |
| `--moon-blast-force` | 1 | 0.2 | 3 | 0.1 | how hard a pressed moon bursts |
| `--moon-reform` | 12 | 3 | 60 | 1 | time until a burst moon is whole again, s |
| `--target-orbit-clear` | 6 | 0 | 80 | 1 | how far above the corner button the ship stays on the lowest of its orbits, px: with a booster the planet's track ends that much higher than the button asks (about 39 px in the demo), and the section marks are laid along that shorter track, the page's last dash where the planet rests |
| `--target-button-clear` | 6 | 0 | 40 | 1 | the margin round the corner button that nothing going round the planet is drawn in, px (nor in the button's box itself): moons, rocks, wreckage, satellites, the salvage panel, the visitor |
| `--target-button-fade` | 12 | 0 | 60 | 1 | over how many px short of that margin a rock, a piece of wreckage or a satellite that comes by the button shrinks away to nothing: it passes behind the button and is never drawn bigger than the room it has there (0: only as small as it must be) |
| `--target-button-lead` | 160 | 0 | 600 | 10 | over how many px of the planet's way down to its rest the moons' orbits are drawn in to pass the button (the far moon's to about four fifths at the end of a page in the demo); 0 leaves it to the last moment, which is quicker than the planet itself moves |
| `--target-pad-keep` | 1 | 0 | 1.5 | 0.1 | how much of the far pad's place over the corner button the moons' orbits keep clear of, by the `--target-button-clear` margin: at 1 the whole height the pad and its tower stand to when seen from far off (the far moon's orbit is then drawn in to about three fifths at the end of a page in the demo); 0 keeps clear of the button alone, as it was; up to 1.5 |
| `--target-marks` | 2 | 0 | 2 | 1 | the section marks in the planet's lane: 2 for the dashes and the label beside a held planet, 1 for the dashes alone, 0 for none |
| `--target-marks-rest` | 1 | 0 | 1 | 1 | the marks while the ship is home on a scrolled page: 1 keeps the dashes at the window's edge, with a short ink tick at the height the planet would have; 0 shows them only while the planet is in |
| `--target-mark-len` | 10 | 2 | 40 | 1 | a dash's length in px (2 to 40); the current section's dash is half as long again |
| `--target-mark-lead` | 0.25 | 0 | 0.5 | 0.05 | how far down the window a heading already counts as reached, as a share of the window's height: the section with its heading in the top quarter is the current one (0: only once the heading is at the very top; at most 0.5) |
| `--target-mark-hold` | 150ms | (0) | (2000) | 10 | how long the label stays after the planet is let go |
| `--target-mark-fade` | 180ms | (0) | (2000) | 10 | how long the label takes to fade |
| `--target-world-apart` | 1 | 0 | 1 | 1 | the worlds told apart by outline, each ring turned its own way or none at all; 0 for the five as first made, all turned alike. The first world is the same either way |
| `--target-world-act` | 1 | 0 | 1 | 1 | the small act some worlds play on a quiet lap, once a flight: `fine` tips its ring to edge-on and back, `bare` has a storm in its pink cap, `broad` a bright sweep along its ring; 0 for none |
| `--target-pole-true` | 1 | 0 | 1 | 1 | the pink band's spot and pale clouds are as wide as their own latitude on the planet makes them, so on `bare`, where the band is a cap at the pole, the spot is a round storm and not a thin slash (it is also drawn a little smaller there); the clouds of `broad` come out a little longer; 0 as before. `home` looks the same either way |
| `--target-worlds` | 0 | 0 | 1 | 1 | 1 gives each page a planet of its own, chosen from five worlds by `pathname` (the front page keeps the first, the planet as it has always been); 0 is that one planet on every page |
| `--target-world` | -1 | -1 | 4 | 1 | holds one world on every page, by its number: 0 `home`, 1 `wide`, 2 `fine`, 3 `bare`, 4 `broad`; unset or below 0 holds none. A world sets the ring's opening itself, so `--target-ring-tilt` is the first world's only |
| `--rocket-minw` | 768 | (320) | (1920) | 16 | narrowest window it flies in, px |
| `--rocket-short-page` | 0 | 0 | 1 | 1 | whether it flies on a page that fits the window. 0: it does not, as it was: no count, and `launch()` is false. 1: the count and `launch()` work there (a page like that is always at its top, so `launch()` is false until the stack is set down, as it is at the top of any page), and the planet stands 40% down the window. With no scroll range it is no scrollbar: no grab cursor and no drag, though its moons can still be clicked. The ship comes home on the idle clock, or when the pointer goes to the button. A page that grows or shrinks past the limit in flight glides the planet to its new height. The planet reads it with its layout, so a host that changes it at run time sends the `resnapEvent` after. A page that scrolls is the same either way |
| `--rocket-3d` | 1 | (0) | (1) | 1 | 0 keeps the rocket's flat drawing |
| `--target-3d` | 1 | 0 | 1 | 1 | 0 keeps the planet's flat drawing |
| `--rocket-smooth` | 1 | 0 | 1 | 1 | even frames: the ship is drawn where it is at the frame's own time, between two of its physics steps (240 a second), so a steady flight moves the same distance in every frame on any display; 0 draws it at its last whole step, as it was (a frame then shows three, four or five steps' worth). The flight itself is the same either way |
| `--target-even` | 1 | 0 | 1 | 1 | the same for the planet's way in at a launch with a booster: how far it has come is read at the frame's own time, so it moves evenly from frame to frame; 0 reads it at the flight's last whole step, as it was. A switch of its own, whatever `--rocket-smooth` is |
| `--rocket-prime` | 1 | (0) | (2) | 1 | a host switch for the paints made ahead of the first flight: see "Host switches" |
| `--rocket-busy` | 0 | (0) | (1) | 1 | a host switch that holds those paints: see "Host switches" |
| `--rocket-section-cues` | 1 | 0 | 1 | 1 | headings and sections marked `data-rocket-cue` ask for their act as the reader reaches them: see "Asking by attribute"; 0 and the attributes are ignored |
| `--rocket-plan-wait` | 60 | 0 | 300 | 5 | s a step of a flight plan (`fly`, `data-rocket-plan`) is given before it is skipped, read as the plan starts; 0 and plans are ignored |
| `--rocket-prime-wait` | 0 | (0) | (10000) | 100 | ms a video playing in the window is waited for before those paints are made while it plays (0: they never are, it is waited for as long as it plays): see "Host switches" |

The table is written from the one in `src/core/tune.ts`, which is where the flight reads its defaults and its limits from (the dock's
steps and words are beside it, in `src/core/tuneDock.ts`); a test holds the two together, and holds that table against the code that reads the rest (`src/ScrollTarget.tsx`, `src/starfield3d.ts` and the
stylesheet). The button's easing as it comes in, `--rocket-pill-ease`, is not a number and is not in it.

### Tuning in the demo

`npm run dev`, then open the demo with `?tune`. A dock opens at the left edge, away from the planet and the button:

- a slider for every row of the table above, in its groups (each folds), with its value and a reset. Moving one writes the property on
  `:root` and shows on the page at once, in the middle of a flight too. On/off values are switches.
- "Copy CSS" gives only what you changed, as a `:root { }` block to paste into your own stylesheet; "Reset all" puts everything back.
- a button for each command of the rocket's ref (`launch()`, `home()`, and every `cue()` there is: the buttons are made from the
  list of cues), greyed out with the reason while the rocket would refuse it, as far as a host can tell.
- a "Grounded" switch: the rocket's `grounded` prop, the same value as the Menu's "Keep the rocket on its pad". Unlike the Menu, the
  dock can turn it on while the rocket is out, so the flight home it calls can be watched.
- the flight's phase (`html[data-rocket-phase]`) and the last few `rocket:event` names, each with its reason where it carries one.

The dock is the demo's own (`example/TunePanel.tsx`) and is not part of the package. The rocket reads its values again every half
second while it flies; the planet reads its own with its layout, so the demo gives `<ScrollTarget>` a `resnapEvent` and the dock
sends it after a change to a `--target-*` value. Do the same in your own page if you change those while it is open.

## First paints

The first time a browser paints a new kind of thing (a soft-edged gradient, a masked layer, a stroked shape) it builds what it needs to
paint that kind, and shows no new frame until it has: 0.05 to 0.25 s for each kind in Chrome. A first flight is full of such kinds, so
left alone it stops for a moment at liftoff, at staging and at re-entry. The rocket therefore paints each kind once ahead of time, as a
copy too faint to see (less than one level of a light page), at a moment when nothing on the page is moving. The cost is the same still,
moved to where no motion shows it:

| step | what it is for | still, ms, lowest to highest and the middle one (Chrome on Windows, 1440x900, 13 first visits) |
|---|---|---|
| 1 | the smoke puffs at liftoff and the dust at a landing | 171 to 245 (196) |
| 2 | the engines' fan on the deck, under the pad's rounded edge, fading out at the tower | 103 to 172 (120) |
| 3 | the engines' pulses through the smoke and the clouds | 97 to 163 (114) |
| 4 | layers drawn at an angle (the ship as it leans, a second after liftoff) | under 50 |
| 5 | the re-entry plasma's sheath | 136 to 210 (149) |
| 6 | the re-entry plasma's trail | 73 to 132 (87) |
| 7 | the landing burn's fan | none: step 2 has built it |
| 8 | the sea under the barge | 86 to 193 (96) |
| 9 | the barge coming out of that sea | none: step 2 has built it |

In all 0.7 to 1.1 s (0.76 s in the middle) in six stills, the first about 2 s and the last about 5 s after the page is ready, each
with nothing moving. Without the primer the first flight has the same stills while it moves, and the first barge landing one of 0.2 s.
A still is as long as the slowest kind in its step, not the sum, and it does not shrink with the copy's size (the copies are a few px
as it is), so no step can be split into smaller stills: it could only be split into more of them.

When a step is made:

- not before the planet is drawn, and not in the page's first 3 s;
- only when the reader has left the page alone for 0.8 s (no scroll, wheel, key, pointer or touch), 0.45 s or more after the step before;
- only in a tab that is seen, with the rocket at rest on its pad;
- not while an animation or a transition is running on your page (one that never ends counts only while it is in the window). The
  rocket's own pad crew does not count, and neither does an animation that goes by the scroll instead of the clock (`animation-timeline:
  scroll()` or `view()`, a reading-progress bar): it stands still while the page does;
- not while a video is playing in the window: each step would stop it for a moment. A video that plays on, a loop, keeps the paints back
  for as long as it plays, unless you say otherwise (`--rocket-prime-wait`: after that many ms they are made while it plays, one every 0.9 s).

It asks again every 0.8 s, and gives up after a minute of waiting on the pad. If a flight begins first, the steps that re-entry needs (the
plasma and the landing burn) are made 3 s into the long steady orbit, where the ship barely moves, and never at re-entry itself; the rest
wait until the rocket is home. Satellites that are out and only going round do not put those steps off; a batch coming out, rocks and
wreckage do. Under reduced motion, on a touch screen and under 768px there is no flight, and no primer; in a hidden
tab, and once the reader asks for less motion, it holds no timer.

Three custom properties on `:root` are your say over all of this, `--rocket-prime`, `--rocket-busy` and `--rocket-prime-wait`: see "Host
switches" under "Using it in your app".

## When it stays put

| condition | what you get |
|---|---|
| `prefers-reduced-motion: reduce` | no flight, planet or stars; the native scrollbar stays; on a wide window with a mouse the stack stands still on the button |
| touch screen (`hover: none`) | the icon in a plain button; no flight, pad or planet; the native scrollbar stays |
| window under 768px (`--rocket-minw`) | the same as touch |
| no WebGL | it still flies, with the flat SVG rocket and planet and no stars |
| your panel open (`open`) | the rocket is home and does not launch |
| a page that fits the window (nothing to scroll) | no count and no launch; with `--rocket-short-page: 1` it counts down and flies, and the planet stands still 40% down the window |
| `grounded` | a ship that is out flies home; then as under reduced motion, with the button as it was. From the first paint where the host set `html[data-rocket-grounded]` in the head |
| the flight failed to load (`html[data-rocket-failed]`, set by the host) | the native scrollbar; no section marks at rest beside it |
| printed | no button, pad, planet or stars, unless `html[data-rocket-print]` is set |

The 768px limit is `--rocket-minw`, on `:root`: the flight, the pad, the planet and the button's styles all follow it. It is read when the page loads
and when the window is resized; a value changed in between is taken up the next time the flight looks at the page (a scroll is enough), which sends
one `resize` event so that all of them change over together. Where it gives another answer than 768px in a window with a
mouse, `<html>` is marked `data-rocket-room="on"` (the flight is there, under 768px) or `"off"` (it is not, from 768px). At 768 nothing is marked.
A server-rendered page with another value shows the 768px layout until the script has run.

`TARGET_MQ` is a string and asks for 768px whatever the property says. To ask what the flight asks, use `targetMedia()`, from
`./target`, in the browser:

```ts
import { targetMedia } from '@thoughtleader/scroll-rocket/target';

const mq = targetMedia(), follow = () => console.log(mq.matches); // (the listener is given no event)
mq.addEventListener('change', follow); // and mq.removeEventListener('change', follow)
```

Under 768px with a lower limit (360, say) the flight takes less of the page: two or three clouds by the pad for five to seven, the pad's smoke and
clouds no farther than 120px left of the button's rocket, the planet about 30% in the window for 40, no barge or sea, and no star field. Touch
screens keep the plain button at every width.

## Browser support

Tested in Chrome only. Firefox and Safari have not been tried.

## For debugging

`window.__rocketTimeScale` slows the clock. In development builds `window.__rocket()`, `window.__booster()` and `window.__moon` report
what is going on.

## Licence

MIT, see `LICENSE`.
