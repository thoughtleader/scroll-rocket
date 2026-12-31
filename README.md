# scroll-rocket

A small rocket that stands on a button in the corner of a page. A truck brings it in on a booster. Scroll, and it lifts off, the booster
parts and flies back to be caught by the launch tower, and the ship goes into orbit round a ringed planet that stands in for the scrollbar. Then it
comes home, belly first, flips and lands on the button.

A few clouds drift over the pad the whole time. A ship that has been in orbit a good while turns upright, opens its nose and lets out three
or four satellites; rocks are pulled into their orbit and break them up, and the pieces stay there and can hit more, the ship included (a new
one is then brought to the pad). The ship also turns its orbit up over the planet's poles, its steel side rolling into view. The satellites
and that turn take turns to come first, flight by flight, and keep a minute and a half apart: a short flight shows one of them, a long stay both. A white visitor that tries its beam on the ship, a satellite or a moon is there too, off unless you set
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
  its heading. While you hold the planet, a small label beside it names the section you would land in.

Add `?bare` to the address to see the rocket on the button alone, without booster and truck. Add `?long` for a page ten times as long.
Add `?worlds` to give each of the demo's two pages (the links at the top) a planet of its own, or `?world=2` to hold one world (0 to 4) on
both.

Other scripts: `npm test`, `npm run typecheck`, `npm run build` (the demo, into `dist/`). The type-check runs twice: as the package has
it, and as a host has it that was made from Vite's React starter (`tsconfig.host.json`: its strict settings, `types: ["vite/client"]`
and no Node types), over the four entries.

## Using it in your app

The package is not published to npm. Copy `src/` and `styles.css` into your project, or work from a clone. The entries are TypeScript
and TSX source, so your bundler has to compile them; the code reads `process.env.NODE_ENV`, which Vite replaces for you. Your own
type-check passes over them without Node's types: that one name is declared in `src/env.d.ts`, which each entry refers to. It needs
React 19.3.1 or a later 19.x, and three 0.187 (the flight and the planet import it).

The names below are the package's own `exports`. If you copy the files instead, import them by path (`src/RocketArt`,
`src/ScrollTarget`, `src/stage/padStage`, `src/Rocket`, under wherever you put them) or add an alias for each name.

| entry | what | load it |
|---|---|---|
| `@thoughtleader/scroll-rocket/art` | the drawings: the icon, the catch tower, the pad | with the page |
| `@thoughtleader/scroll-rocket/target` | `<ScrollTarget>`, the planet, and `TARGET_MQ`, the media query it is drawn under | with the page |
| `@thoughtleader/scroll-rocket/pad` | `createPadStage`, the booster, truck and tower | with the page |
| `@thoughtleader/scroll-rocket/flight` | `<Rocket>`, the flight | with `import()`, after the page |
| `@thoughtleader/scroll-rocket/styles.css` | the styles | with the page |

What this page names is what is public. An entry exports a few other names that its own parts talk through (`scrollTarget` on
`./target` is one, marked `@internal`): they change without notice.

`example/Demo.tsx` is a complete host and the best thing to copy. The steps:

1. Render your button with the classes and boxes the stylesheet expects (`.rocket-pill` and the elements in it), with `data-booster`
   on the button: the pad takes its size from it.
2. In a layout effect call `createPadStage(button, { glyph, ship })`, then call `stage.deliver({ delay, ms })` in an animation frame.
   It returns false where nothing is driven in (narrow or touch screen, reduced motion).
3. Set `data-pill` on the button from `off` to `grow` once the icon has arrived, and to `on` when the growth has ended.
4. Render `<ScrollTarget>` once.
5. `import()` the flight and render `<Rocket>` with `pad={stage.host}`. `Rocket` reads `pad` and `anchors` once, so render it after the
   stage exists.

For the rocket without a booster, leave out `createPadStage`, `pad` and `data-booster`, and put `<CatchTower />` beside the icon.

Use one rocket per page. The components keep shared state in modules and use fixed SVG ids.

A planet for each page (off as shipped): with `--target-worlds: 1` on `:root` the planet is chosen by `pathname`, the same page always
getting the same one. There are five worlds, all drawn by the one planet in the same greys with the one accent band: `home` (0, the planet
as it has always been, and the front page's), `wide` (1, a ring opened wide with a broad division), `fine` (2, a thin outer ring nearly
edge on, fine belts, one moon), `bare` (3, no ring, a deeper grey, heavy belts) and `broad` (4, a broad dense ring, one moon). When the
page changes while the ship is out, the planet gathers in what goes round it and leaves to the top right as it does when a flight ends;
the other page's planet then comes in from far off at the same place, and what the flight had out comes back out from behind it with
its moons. With the ship home the planet is out of sight and simply is the other one at the next launch. `--target-world` holds one
world on every page. The flat planet (`--target-3d: 0`, or no WebGL) keeps its one drawing; only its moons and spin follow the world.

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
| `satellites` | the hatch is open and the first satellite of a batch is out of it; the others follow one by one | |
| `polar-turn` | the turn up over the poles is made | |
| `ship-lost` | wreckage hit the ship and it came apart; no `landed` follows | |
| `heading-home` | the flight home begins | `idle`, `pointer`, `host` (`home()`) or `window` (too narrow to fly in now) |
| `go-around` | a scroll during the flight home: it climbs out again | |
| `landed` | the ship is on the pad | `caught`, or `snapped` (brought home at once: your panel opened, the tab was hidden) |
| `stack-ready` | the truck has set a stack down on the pad | |

Without a booster there is no `staging`, `booster-caught`, `booster-on-barge` or `stack-ready`, and the ship does not go round the
planet: no `orbit` and nothing that happens there. The same goes for the orbit where there is no WebGL.

`html[data-rocket-phase]` is `pad`, `climb`, `orbit` or `home` while the flight is mounted, beside `html[data-rocket-flying]`.

The ref has three commands. Each returns false where it cannot be done now (the rocket is not there, your panel is open, motion is
reduced), and true only where what it asks for will come of it. What can still call it off afterwards is in its row.

| command | |
|---|---|
| `launch()` | lift off from the pad, also at the top of the page. If the truck is still at work the launch follows it, on a scrolled page |
| `home()` | fly home as it does after a long idle; a scroll still calls it back. False on the pad. Asked while the booster is still up (under the ship, in the air or in the tower's arms), it is true and held: the booster comes down at its own pace, and the flight home begins once the pad is clear for the ship |
| `cue('satellites')` | one batch of satellites (3 or 4) at this flight's next chance in orbit. It keeps the 90 s between them and the turn up over the poles. False on the pad, on the way home, with a batch already asked for, and while any satellite of an earlier batch is still out: no more than one batch is ever out at once. It is kept for this flight only; a flight that heads home first drops it |
| `cue('rocks')` | two rocks at the satellites that are out. False unless the ship is in its orbit, not called home, with satellites out. The cloud of wreckage they leave is dealt its card from the deck like any other (`--rocket-loss`): the next card in order, and none while an earlier cloud is still about |
| `cue('barge')` | the next booster that has room for the sea lands on the barge. This one is kept across flights, until a booster has taken it; it may be asked on the pad |

```tsx
const rocket = useRef<RocketHandle>(null);
<Rocket ref={rocket} onEvent={(e) => e.name === 'landed' && console.log('flight', e.flight, 'is home')} {...rest} />;
addEventListener('rocket:event', (e) => console.log((e as CustomEvent<RocketEvent>).detail.name));
```

### Host switches

Two custom properties on `:root` are your say over the paints the rocket makes ahead of its first flight ("First paints" says what
they are and when each is made). They are read at each step, so either can be set or cleared at any time:

| | default | |
|---|---|---|
| `--rocket-prime` | 1 | 0: no primer. Set before the rocket mounts, it adds no listener and no timer; set later, it ends at the next step. The first flight then makes its own first paints, in motion. 2: the paints are made whatever is moving on the page (the reader being idle is enough): for a page with an animation that never rests |
| `--rocket-busy` | 0 | above 0 it holds the primer while your page is busy in a way the rocket cannot see (a canvas you draw each frame, a script-driven animation, a heavy load); set it back to 0 when the page is quiet |

Neither changes what a command answers or when an event comes. What a command does to the primer matters only on a first flight that
began before its paints were made, when the two steps re-entry needs are still owed up in the orbit:

| command | the primer's steps in orbit |
|---|---|
| `home()` | none from the call on, held during the climb or not: the orbit is over. A flight called home before they were made makes those first paints itself on the way down, in motion, as it would with no primer |
| `cue('satellites')` | held while the batch comes out, the ship standing with its hatch open. Once it has closed up they are made beside the satellites, which only go round: a batch cued at `orbit` costs the flight none of them |
| `cue('rocks')` | held until the rocks and the wreckage are gone |
| `cue('barge')` | no difference. The sea's own step is made on the pad only, so a barge asked for before the primer was through has its sea's first paint in motion |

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
there only while the planet is, are not in the accessibility tree (the headings are), and cost nothing per frame: they are measured
with the planet's layout and updated on scroll. (A page with sticky headings has their `position` and offsets overridden through the
element's `style` object for the length of that one measurement, and put back before anything is painted.)

## Styling and tuning

`styles.css` defines `--ink`, `--paper`, `--muted`, `--rule` and `--accent` with no specificity, so your own `:root` values win. It
positions the button in the lower right corner. It hides the native scrollbar where the rocket flies; set `data-rocket-failed` on
`<html>` if the flight fails to load, and the scrollbar returns (the demo does this). When `<ScrollTarget>` unmounts it sets
`data-rocket-gone` on `<html>` itself, which brings the scrollbar back the same way, and takes it off when it mounts again. A page that
has the stylesheet and never mounts the planet has to set `data-rocket-failed` itself.

The rocket's behaviour is read from custom properties on `:root`. None has to be set. Some of them:

| property | default | |
|---|---|---|
| `--rocket-size` | 24 | width of the flying rocket, px |
| `--rocket-pad-scale` | 0.86 | size on the pad |
| `--rocket-idle` | 30000 | ms of stillness before it comes home (2.5 times that while it is in orbit) |
| `--rocket-hover-dwell` | 2500 | ms the pointer rests on the button before the countdown |
| `--rocket-stiff`, `--rocket-damp` | 12, 4.5 | the spring that chases the planet |
| `--rocket-smoke` | 1 | smoke, 0 for none |
| `--rocket-crew`, `--rocket-alien` | 50, 0 | chance in percent of a pad visitor and of the visitor in orbit (off by default; it tries its beam on the ship, a satellite or a moon; the ship gets away) |
| `--rocket-barge` | 35 | boosters in 100 that land on the barge at sea (never the first; only where there is room for the sea) |
| `--rocket-sea-react` | 1 | how strongly the sea answers a landing on the barge: a wash beside the deck, a crest off each end of the hull, a wake as it leaves, and the mast's lamp; 0 for none |
| `--rocket-sea-lamp` | 1.5 | how large the mast's lamp is lit once the booster is secured, in times its drawn size (0.5 to 2.5) |
| `--rocket-truck-load` | 1 | how far a truck's tyres spread under what it carries: the caught booster it collects, and the booster or stack it brings to the pad (spread until the arms take the load, round again as it pulls away), 0 for not at all |
| `--rocket-launch-zoom` | 1 | how far the view comes in on the stack at ignition (1: not at all) |
| `--rocket-stage-at` | 4000ms | how long after liftoff the ship parts from the booster: longer is a slower, heavier climb |
| `--rocket-stage-up` | 225 | how high above the pad they part, px |
| `--rocket-pad-far` | 0.55 | how small the pad looks from high up (1: it never recedes) |
| `--rocket-keyline` | 0.6 | how strong the ink line round the booster is once it is small on the page: in the air on its way down, on the barge and in the far tower's arms (under a pixel wide, outside the hull); 0 for none, 1 for full ink |
| `--rocket-tower-far` | 0.7 | the pad's size under which the tower's lattice is drawn as two rails and a few even rungs on whole pixels (it fades from one to the other); 0 for never |
| `--rocket-swell` | 0.7 | how much bigger the rocket gets halfway up, where its arc swings toward you |
| `--rocket-lean` | 5 | how far the whole stack leans over once past the tower, degrees |
| `--rocket-bow` | 75 | how far out the ship alone curves on its way to the planet, px (less in a window so tall that the full curve would run it into the edge of its canvas). On that way it is never seen faster than 1.25 times the speed it parted at (`--rocket-stage-up` and `--rocket-stage-at` set that speed): where the plan is faster, the way takes longer |
| `--rocket-polar-turn` | 1 | how much of its roll the ship shows as it turns its orbit up over the planet's poles (its steel side comes round, side jets start and stop it): 0 for a change with no announcement, up to 1.3 |
| `--rocket-polar-close` | 0 | 1 brings the first pass of that turn close in, in front of the ring, before it goes out to its orbit |
| `--rocket-atmos` | 1 | the clouds over the pad, launch smoke and the shimmer the engines send through them, 0 for none |
| `--rocket-cloud-edge` | 24 | over how many px a cloud comes in at the window's right edge, from nothing as its own edge crosses it, so that the window never cuts one straight; 0 for the cut |
| `--rocket-deluge` | 1 | the water that floods the pad from just before the engines light until the stack has left, 0 for none |
| `--rocket-frost` | 1 | the flakes of frost a stack sheds as it leaves the pad: 0 for none, under 1 fewer, up to 2 bigger |
| `--rocket-hull-light` | 1 | the light on the ship's hull: the heat of a flight home, a pale glow (paper white and light grey, never orange: the plasma beside the hull keeps the warm colours) that travels along the belly and cools into that flight's mark, the hull coming out of the planet's shadow a surface at a time, a reflection or a cloud's shadow passing over it. 0 for none of it, under 1 fainter, up to 2 a brighter glow |
| `--rocket-deorbit` | 700 | the turn out of orbit when the ship is called home, in ms (a pointer's call takes 450/700 of it): over the first 250 ms a short retro puff while the ship keeps the speed it came round at; over 600 ms that speed is bent into the fall with an eased blend, so nothing steps at the call; the nose comes round to belly first at no more than 170 deg/s, as drawn too (the small sway of the fall gives way while the nose swings fast); the glow of the fall starts at 400 ms, takes 900 ms to come up, and waits until the planet has begun to leave. 0 for none: it drops and glows at once, as it did |
| `--rocket-plasma-warm` | 1 | the colour of the re-entry glow beside the hull, in the stylesheet alone: 1 is the orange sheath, streaks and trail; 0 a paper-white core in a pale halo of the accent, with streaks and trail dots of light grey; between, a blend. The hull is white and grey either way (`--rocket-hull-light`) |
| `--rocket-strike` | 1 | how much harder the first rock's strike on a satellite flashes than the strikes after it, 0 for the same flash as the rest |
| `--rocket-glint` | 5 | one satellite in this many catches the light on a panel as it unfolds (the third let out, then every fifth), 0 for none |
| `--rocket-loss` | 50 | what a cloud of wreckage brings the ship is dealt from a deck, one card to a cloud and none twice before all have come: a piece goes by close, a panel is salvaged, the ship steps aside, the ship is struck. This is the weight of the "struck" card against the other three when a deck is shuffled: the heavier, the sooner in each deck it comes. It is in every deck, and never the first cloud of a page load: in a visit's first deck it is the second or the third card, and a ship that gets home before the piece arrives meets it with the next cloud. 0 for never. 100 for no deck at all, as it was before there was one: the first cloud of every page load goes for the ship, and after a loss three later clouds in ten |
| `--rocket-near-pass` | 50 | the weight of the card on which a piece of wreckage goes by close: it comes down beside the hull and passes just outside the ship's reach; the ship makes no push, turns its nose a little toward it and opens its porthole wide. 0 for never |
| `--rocket-hit-view` | 2.5 | seconds of clear view the ship must have ahead before the piece that ends it with no step aside sets off, so that the strike and its flash are seen inside the window (the ship must also be 30 px inside the window, not 12; held back for 6 s with the ship in sight, the piece goes all the same). 0 for no wait, as it was |
| `--rocket-dodge` | 60 | the weight of the card on which the ship steps aside from the piece of wreckage that comes for it: side thrusters, a step off the piece's way, a slow way back. 0 for never: no card for it, and no try. (Of the pieces that end a ship one in four comes with a push that is too short, so that of all its tries one in five still falls short. With `--rocket-loss` at 100 this is the chance in percent that it tries, as it was: a ship that has stepped clear once is not let off again until one has been lost) |
| `--rocket-dodge-flinch` | 1 | how far the porthole's iris shuts for a moment as a dodge's alarm begins, before it opens wide (the wide opening alone is too small a change to see), 0 for an iris that only opens |
| `--rocket-gear-jobs` | 1 | the gear works on real things: the dish follows a passing satellite and loses it behind the planet, the probe goes to a moon, looks it over and comes back, the arm looks over a wear mark on the hull. 0 for the gear as it was without |
| `--rocket-relay` | 35 | chance in percent, once the satellites are out, that a signal goes round: a short white pulse on the dish, on two satellites in turn, then in the porthole (0 for none) |
| `--rocket-relay-hold` | 4 | how many times longer each light of that signal stays on than it was recorded (1 to 6; they begin when they did, and no two are ever on at once) |
| `--rocket-salvage` | 50 | the weight of the card on which the ship reaches for one of a broken satellite's panels as it drifts past and takes it aboard (once a flight; 0 for none). With `--rocket-loss` at 100: the chance in percent that a ship which outlives a broken satellite does |
| `--rocket-salvage-miss` | 30 | how many of those tries in 100 close on nothing |
| `--rocket-birds` | 15 | chance in percent, per parked spell, that two birds cross the low sky (never in the first spell where the pad crew comes; 0 for none) |
| `--rocket-bird-size` | 1.5 | how large those birds are drawn, in times the size they were recorded at (0.5 to 2.5) |
| `--rocket-reuse` | 5 | catches before a clean booster |
| `--rocket-nearmiss` | 20 | catches in 100 that nearly miss |
| `--rocket-booster-fall` | 0.5 | how far the booster's fall gathers speed: slow just after the parting, fastest early, while the booster is still large on the page, and back at the steady speed before it is small and its landing burn lights, in the same time; 0 for one steady speed all the way down, 1 for the most |
| `--rocket-burn-drop` | 1.6 | how much faster than its belly-first fall the ship may be going when its landing burn lights (it drops for a quarter of a second, engine out, as it turns upright; the burn itself only ever slows it); 1 for no speed-up and a longer burn, up to 3 |
| `--rocket-cam` | 0 | 1 opens a camera view beside the falling booster on hover |
| `--rocket-fin-steer` | 4 | how far the falling booster's grid fins swing just before it turns (0 to 6; at 4 they go from flat squares to thin dark bars, which is what shows at the page's size, and they never pass 75 degrees), 0 for fins that stay flat |
| `--rocket-stage-light` | 1 | the white light inside the staging ring and its glint on the booster as the ship lights, 0 for none |
| `--rocket-stage-glint` | 1 | the glint that crosses the booster's steel under that light: a white streak with a band of shade either side, 0 for none, up to 2 for a darker edge |
| `--rocket-flame-looks` | 1 | how much the flame changes shape by setting (first ignition, in air, above the clouds, braking, landing), 0 for one shape |
| `--rocket-cooling` | 1 | the glow left in the engine bells just after cutoff, 0 for none |
| `--rocket-cooling-hold` | 2.4 | how many times longer that glow lasts than its recorded two thirds of a second (0.5 to 5) |
| `--rocket-cooling-tint` | 0.8 | how much of the flame's colour the glow starts in before it pales to white, 0 for white throughout |
| `--rocket-flame-heart` | 0.7 | how much of a pale accent the flame's hot middle keeps where it used to burn out to paper white (a hole on a pale page): at 1 the full pale accent, a slightly deeper line down the first third of its axis and, in vacuum, a firm line of accent inside the plume's rim. 0 for the flame as it was |
| `--rocket-fan` | 1 | the fan the lit bells spread along the button at liftoff: 1 is a low, pale mound under the bells that fades out before its ends and short of the tower, 2 the flat bar of accent it was (cut square at the tower), 0 none; values between blend. The landing burn's fan keeps its look and only loses its square end at the tower |
| `--rocket-stern` | 1 | the ship's stern seen from behind: three dark engine mouths in a lighter ring with a darker rim, 0 for the plain disc it was |
| `--rocket-smooth` | 1 | even frames: the ship is drawn where it is at the frame's own time, between two of its physics steps (240 a second), so a steady flight moves the same distance in every frame on any display; 0 draws it at its last whole step, as it was (a frame then shows three, four or five steps' worth). The flight itself is the same either way |
| `--rocket-orbit-roll` | 28 | quiet laps: degrees a second at which the ship rolls about its long axis on a quiet lap: in clear view in front of its planet, with nothing out and nothing due. It rolls out from its home angle (window and black tiles toward the reader) as far as `--rocket-orbit-reach`, where it waits while the view lasts, and back, and is home 1.5 s before its clear view ends, so it goes round behind the planet, and meets its gear, its hatch, the turn up over the poles and a call home, with the window where it was. It takes 1.1 s to come up to the rate, and one begins only where the view is long enough to show all of its reach, or 35 degrees of a longer one (about 6.5 s at 28). 0: it never rolls, as it was; up to 40 |
| `--rocket-orbit-reach` | 35 | quiet laps: how far that roll goes out, degrees from the home angle. At 35 the window stays in sight all the way out and while it waits there. Up to 50, the reach it had at first: on part of the lap, where the hull comes nose up through the view, the window is then out of sight while it waits. 0: it never rolls |
| `--rocket-salute` | 1 | once a visit, when the page has come to rest within `--rocket-bottom` px of its end for 0.6 s and the ship is on a quiet lap in clear view with its engine dark, it rocks its wings: 20 degrees one way, 20 the other, level, with one small thruster puff a side. Never on a page shorter than two windows, or with gear, satellites or a turn under way. 0: never |
| `--rocket-puff-mark` | 1 | how plainly the thruster puffs that are there to be seen show at a reader's size (the two of the salute, and the retro puff of the turn out of orbit): at 1 each is a mid grey, twice as large and lasts about twice as long (half a second); 0: as pale, small and brief as every other thruster puff, as they were; up to 1.5 |
| `--rocket-bottom` | 150 | how close to the page's end, px, counts as its end for the salute |
| `--target-size`, `--target-scale` | 92, 3 | the planet's size |
| `--target-orbit-clear` | 6 | how far above the corner button the ship stays on the lowest of its orbits, px: with a booster the planet's track ends that much higher than the button asks (about 39 px in the demo), and the section marks are laid along that shorter track, the page's last dash where the planet rests |
| `--target-button-clear` | 6 | the margin round the corner button that nothing going round the planet is drawn in, px (nor in the button's box itself): moons, rocks, wreckage, satellites, the salvage panel, the visitor |
| `--target-button-fade` | 12 | over how many px short of that margin a rock, a piece of wreckage or a satellite that comes by the button shrinks away to nothing: it passes behind the button and is never drawn bigger than the room it has there (0: only as small as it must be) |
| `--target-button-lead` | 160 | over how many px of the planet's way down to its rest the moons' orbits are drawn in to pass the button (the far moon's to about four fifths at the end of a page in the demo); 0 leaves it to the last moment, which is quicker than the planet itself moves |
| `--target-3d`, `--rocket-3d` | 1, 1 | 0 keeps the flat drawings |
| `--target-marks` | 2 | the section marks in the planet's lane: 2 for the dashes and the label beside a held planet, 1 for the dashes alone, 0 for none |
| `--target-mark-len` | 10 | a dash's length in px (2 to 40); the current section's dash is half as long again |
| `--target-mark-lead` | 0.25 | how far down the window a heading already counts as reached, as a share of the window's height: the section with its heading in the top quarter is the current one (0: only once the heading is at the very top; at most 0.5) |
| `--target-mark-hold`, `--target-mark-fade` | 150ms, 180ms | how long the label stays after the planet is let go, and how long it takes to fade |
| `--target-day` | 1 | how far the planet's light follows the reader down the page: morning at the top, a night side that grows through the last third, a lit limb at the end; 0 keeps the fixed `--target-light` |
| `--target-moon-shadow` | 1 | how dark the small shadow is that a moon throws on the planet and its ring as it passes the light, 0 for none |
| `--target-3d-line` | 0.6 | the thin ink line round the planet's edge (one px at its far size, growing with the planet as the ring's own end line does; heavier on the shade side, fading out at the window's edge), so the body ends in a line as its ring does; 0 for the edge as it was, up to 1 |
| `--target-ring-solid` | 0.7 | how solid the near half of the ring is where it crosses the planet: at 1 it is the same greys there as against the page and the accent band stops cleanly at its two edges; 0 lets the planet show through it as before |
| `--target-worlds` | 0 | 1 gives each page a planet of its own, chosen from five worlds by `pathname` (the front page keeps the first, the planet as it has always been); 0 is that one planet on every page |
| `--target-world` | none | holds one world on every page, by its number: 0 `home`, 1 `wide`, 2 `fine`, 3 `bare`, 4 `broad`; unset or below 0 holds none. A world sets the ring's opening itself, so `--target-ring-tilt` is the first world's only |
| `--rocket-echo` | 1 | the planet's reflection crossing the ship's steel side on a close pass, 0 for none |
| `--stars-pass` | 1 | how far a star on the ship's path brightens before the ship passes in front of it (once a flight at most), 0 for none |
| `--stars-meteor` | 20 | chance in percent of one far meteor in a flight with a long quiet orbit, 0 for none |
| `--rocket-prime` | 1 | a host switch for the paints made ahead of the first flight: see "Host switches" |
| `--rocket-busy` | 0 | a host switch that holds those paints: see "Host switches" |

The full list is in `src/core/tune.ts` (`--rocket-*`), `src/ScrollTarget.tsx` and `src/starfield3d.ts` (`--target-*`, `--moon-*`,
`--stars-*`).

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
- not while an animation or a transition is running on your page (one that never ends counts only while it is in the window), and not
  while a video is playing in the window. The rocket's own pad crew does not count.

It asks again every 0.8 s, and gives up after a minute of waiting on the pad. If a flight begins first, the steps that re-entry needs (the
plasma and the landing burn) are made 3 s into the long steady orbit, where the ship barely moves, and never at re-entry itself; the rest
wait until the rocket is home. Satellites that are out and only going round do not put those steps off; a batch coming out, rocks and
wreckage do. Under reduced motion, on a touch screen and under 768px there is no flight, and no primer; in a hidden
tab, and once the reader asks for less motion, it holds no timer.

Two custom properties on `:root` are your say over all of this, `--rocket-prime` and `--rocket-busy`: see "Host switches" under "Using it
in your app".

## When it stays put

| condition | what you get |
|---|---|
| `prefers-reduced-motion: reduce` | no flight, planet or stars; the native scrollbar stays; on a wide window with a mouse the stack stands still on the button |
| touch screen (`hover: none`) | the icon in a plain button; no flight, pad or planet; the native scrollbar stays |
| window under 768px | the same as touch |
| no WebGL | it still flies, with the flat SVG rocket and planet and no stars |
| your panel open (`open`) | the rocket is home and does not launch |

The 768px limit of the flight alone can be changed with `--rocket-minw`; the stylesheet, the pad and the planet use 768px media queries.

## Browser support

Tested in Chrome only. Firefox and Safari have not been tried.

## For debugging

`window.__rocketTimeScale` slows the clock. In development builds `window.__rocket()`, `window.__booster()` and `window.__moon` report
what is going on.

## Licence

MIT, see `LICENSE`.
