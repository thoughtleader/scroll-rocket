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
- click the rocket in flight, click one of the planet's moons, or drag the planet to scroll.

Add `?bare` to the address to see the rocket on the button alone, without booster and truck. Add `?long` for a page ten times as long.

Other scripts: `npm test`, `npm run typecheck`, `npm run build` (the demo, into `dist/`).

## Using it in your app

The package is not published to npm. Copy `src/` and `styles.css` into your project, or work from a clone. The entries are TypeScript
and TSX source, so your bundler has to compile them; the code reads `process.env.NODE_ENV`, which Vite replaces for you. It needs
React 19.3.1 or a later 19.x, and three 0.187 (the flight and the planet import it).

The names below are the package's own `exports`. If you copy the files instead, import them by path (`src/RocketArt`,
`src/ScrollTarget`, `src/stage/padStage`, `src/Rocket`, under wherever you put them) or add an alias for each name.

| entry | what | load it |
|---|---|---|
| `@thoughtleader/scroll-rocket/art` | the drawings: the icon, the catch tower, the pad | with the page |
| `@thoughtleader/scroll-rocket/target` | `<ScrollTarget>`, the planet | with the page |
| `@thoughtleader/scroll-rocket/pad` | `createPadStage`, the booster, truck and tower | with the page |
| `@thoughtleader/scroll-rocket/flight` | `<Rocket>`, the flight | with `import()`, after the page |
| `@thoughtleader/scroll-rocket/styles.css` | the styles | with the page |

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

`anchors`: `pill` (the button), `glyph` (the box the resting icon is drawn in), `count` (the countdown's three numbers, in order 3, 2,
1), `tower` (the catch tower inside the glyph), `icon` (the resting icon, or the whole stack with a booster), `grid` (your page's grid;
the width of its last column is the gutter the rocket may fly in), and `label` (not a selector: the word on your button, written on the
booster camera's picture of it).

### `<ScrollTarget>`

`pathname`, `anchors={{ pill }}` (the button the planet stays clear of), and optionally `resnapEvent` (a window event after which the
planet reads its custom properties again) and `ignore` (a selector for your own overlays, which the star field clears no space round).

## Styling and tuning

`styles.css` defines `--ink`, `--paper`, `--muted`, `--rule` and `--accent` with no specificity, so your own `:root` values win. It
positions the button in the lower right corner. It hides the native scrollbar where the rocket flies; set `data-rocket-failed` on
`<html>` if the flight fails to load, and the scrollbar returns (the demo does this).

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
| `--rocket-truck-load` | 1 | how far the truck's tyres spread under the caught booster it collects, 0 for not at all |
| `--rocket-launch-zoom` | 1 | how far the view comes in on the stack at ignition (1: not at all) |
| `--rocket-stage-at` | 4000ms | how long after liftoff the ship parts from the booster: longer is a slower, heavier climb |
| `--rocket-stage-up` | 225 | how high above the pad they part, px |
| `--rocket-pad-far` | 0.55 | how small the pad looks from high up (1: it never recedes) |
| `--rocket-swell` | 0.7 | how much bigger the rocket gets halfway up, where its arc swings toward you |
| `--rocket-lean` | 5 | how far the whole stack leans over once past the tower, degrees |
| `--rocket-bow` | 75 | how far out the ship alone curves on its way to the planet, px |
| `--rocket-polar-turn` | 1 | how much of its roll the ship shows as it turns its orbit up over the planet's poles (its steel side comes round, side jets start and stop it): 0 for a change with no announcement, up to 1.3 |
| `--rocket-polar-close` | 0 | 1 brings the first pass of that turn close in, in front of the ring, before it goes out to its orbit |
| `--rocket-atmos` | 1 | the clouds over the pad, launch smoke and the shimmer the engines send through them, 0 for none |
| `--rocket-deluge` | 1 | the water that floods the pad from just before the engines light until the stack has left, 0 for none |
| `--rocket-frost` | 1 | the flakes of frost a stack sheds as it leaves the pad: 0 for none, under 1 fewer, up to 2 bigger |
| `--rocket-hull-light` | 1 | the light on the ship's hull: the heat of a flight home, a pale glow (paper white and light grey, never orange: the plasma beside the hull keeps the warm colours) that travels along the belly and cools into that flight's mark, the hull coming out of the planet's shadow a surface at a time, a reflection or a cloud's shadow passing over it. 0 for none of it, under 1 fainter, up to 2 a brighter glow |
| `--rocket-strike` | 1 | how much harder the first rock's strike on a satellite flashes than the strikes after it, 0 for the same flash as the rest |
| `--rocket-glint` | 5 | one satellite in this many catches the light on a panel as it unfolds (the third let out, then every fifth), 0 for none |
| `--rocket-dodge` | 60 | chance in percent that the ship tries to step aside from the piece of wreckage that comes for it: side thrusters, a step off the piece's way, a slow way back (one try in five pushes too little and is struck all the same; a ship that has stepped clear once is not let off again until one has been lost). 0 for never: it is always struck |
| `--rocket-gear-jobs` | 1 | the gear works on real things: the dish follows a passing satellite and loses it behind the planet, the probe goes to a moon, looks it over and comes back, the arm looks over a wear mark on the hull. 0 for the gear as it was without |
| `--rocket-relay` | 35 | chance in percent, once the satellites are out, that a signal goes round: a short white pulse on the dish, on two satellites in turn, then in the porthole (0 for none) |
| `--rocket-salvage` | 50 | chance in percent that a ship which outlives a broken satellite reaches for one of its panels as it drifts past and takes it aboard (0 for none) |
| `--rocket-salvage-miss` | 30 | how many of those tries in 100 close on nothing |
| `--rocket-birds` | 15 | chance in percent, per parked spell, that two birds cross the low sky (never in the first spell where the pad crew comes; 0 for none) |
| `--rocket-reuse` | 5 | catches before a clean booster |
| `--rocket-nearmiss` | 20 | catches in 100 that nearly miss |
| `--rocket-cam` | 0 | 1 opens a camera view beside the falling booster on hover |
| `--rocket-fin-steer` | 1.7 | how far the falling booster's grid fins swing just before it turns, 0 for fins that stay flat |
| `--rocket-stage-light` | 1 | the white light inside the staging ring and its glint on the booster as the ship lights, 0 for none |
| `--rocket-flame-looks` | 1 | how much the flame changes shape by setting (first ignition, in air, above the clouds, braking, landing), 0 for one shape |
| `--rocket-cooling` | 1 | the glow left in the engine bells just after cutoff, 0 for none |
| `--target-size`, `--target-scale` | 92, 3 | the planet's size |
| `--target-3d`, `--rocket-3d` | 1, 1 | 0 keeps the flat drawings |
| `--target-day` | 1 | how far the planet's light follows the reader down the page: morning at the top, a night side that grows through the last third, a lit limb at the end; 0 keeps the fixed `--target-light` |
| `--target-moon-shadow` | 1 | how dark the small shadow is that a moon throws on the planet and its ring as it passes the light, 0 for none |
| `--rocket-echo` | 1 | the planet's reflection crossing the ship's steel side on a close pass, 0 for none |
| `--stars-pass` | 1 | how far a star on the ship's path brightens before the ship passes in front of it (once a flight at most), 0 for none |
| `--stars-meteor` | 20 | chance in percent of one far meteor in a flight with a long quiet orbit, 0 for none |

The full list is in `src/core/tune.ts` (`--rocket-*`), `src/ScrollTarget.tsx` and `src/starfield3d.ts` (`--target-*`, `--moon-*`,
`--stars-*`).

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
