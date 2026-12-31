import { engineEnd } from '../assets/flames';
import { looks } from '../assets/looks';
import { fallLook } from './boosterPath';
import { clamp } from './math';

/** The tunable values, each read from a --rocket-* custom property on :root (a host may set them); these are the shipped ones. Accelerations are px/s^2. */
export const DEFAULTS = {
  size: 24, minW: 768, stiff: 12, damp: 4.5, flame: 1, cough: 1, smoke: 1,
  grav: 1400, drag: 0.4, rcs: 1500, main: 6500, fallT: 5, flipH: 240, bounce: 0,
  idle: 30000, stay: 15000, home: 150, bottom: 150, shy: 90, dart: 1, vmax: 380, ramp: 1.1, spool: 3,
  moonClear: 22, towerDelay: 600, towerDur: 520, stowDelay: 600, padScale: 0.86, growT: 1100,
  roll: 1, rollT: 800, rollDelay: 1400, vapor: 1, vaporRate: 3, vaporFade: 1000, dwell: 2500, countT: 800, grace: 1000, towerPre: 450,
  band: 22, burnGap: 2.5, orbit: 1, hop: 80, brkRatio: 1.6,
  elegance: 0.7, flipT: 850, thrRamp: 200, flameDecay: 550, orbSpd: 0.9,
  flameFlick: 1, flameCore: 0.62, flameParts: 1,
  // the booster: when it parts after liftoff (ms) and how high the stack has climbed by then (px; it creeps off the pad and gathers speed all the way), the throttle-down before (ms), and its flight home (% of the scripted time)
  stageAt: 4000, stageUp: 225,
  // how small the pad gets as the ship climbs away from it (its share of full size; 1: it never recedes)
  padFar: 0.55,
  // how much bigger the rocket gets as it swings toward you on the way up (px per drawing unit; it is about 0.6 on the pad), and the clouds, smoke and shock rings of the launch (0: none)
  swell: 0.7, lean: 5, bow: 75, atmos: 1, stageLead: 300, homePace: 100,
  // over how many px a cloud comes in at the window's right edge, from nothing as its own edge crosses it (0: it is cut by the window, as it was)
  cloudEdge: 24,
  // the booster's extras: catches until a clean one (0: never marked), how many flights in 100 nearly miss, and the extra turn on a click (1/0)
  reuse: 5, nearMiss: 20, barge: 35, boosterFlip: 1, launchZoom: 1,
  // the turn up over the poles (core/orbit): how much of its roll the ship shows as it makes it (1: the drawn 68 degrees; 0: the change comes unannounced), and 1 to bring its first pass in close, in front of the ring
  polarTurn: 1, polarClose: 0,
  // the porthole beside the falling booster (flight/boosterCam): 1 opens on the pointer, 0 off (off for now: the fall leaves little time to watch it)
  cam: 0,
  // the extras: the pad crew's chance of a visit per parked spell and the saucer's per flight (%, 0 = off)
  crew: 50, alien: 0,
  // the water that floods the pad from just before the engines light until the stack has left (0: none; the steam of the launch is thinner without it)
  deluge: 1,
  // the frost a stack sheds as it leaves the pad (0: none; under 1 fewer flakes, over 1 bigger ones)
  frost: 1,
  // the light on the ship's hull: the heat of a flight home that cools into its mark, the hull coming out of the planet's shadow a surface at a time, and the two
  // faint passing things (0: none of it, the ship lit and marked as it was without; under 1 fainter, up to 2 a hotter glow)
  hullLight: 1,
  // the satellites: how much harder the first rock's strike flashes than the rest (0: as the rest), and one satellite in this many catches the light as its panels open (0: none)
  strike: 1, glint: 5,
  // how often the ship tries to step aside from the piece of wreckage that comes for it, in percent (0: never, it is always struck; one try in five pushes too little and is struck all the same)
  dodge: 60,
  // the 3D looks: how far the booster's grid fins swing to steer (x: at 4 they go from flat squares to thin dark bars as it turns, which is the least a reader can tell at
  // the page's size), the white light in the staging ring, the flame's shape by setting and the engines' glow after cutoff (0: off)
  finSteer: 4, stageLight: 1, flameLooks: 1, cooling: 1,
  // what makes those looks readable at a reader's size: the steel's glint under the staging light (0: none, over 1 a darker edge), how many times longer the bells' glow
  // lasts than its recorded two thirds of a second and how much of the flame's colour it starts in before it pales to white (0: white throughout), and how far the
  // porthole's iris shuts for a moment as a dodge's alarm begins before it opens wide (0: it only opens)
  stageGlint: 1, coolHold: 2.4, coolTint: 0.8, dodgeFlinch: 1,
  // the engine end: how much of the pale accent the flame's hot middle keeps where it used to burn out to paper white, a hole on a pale page (0: as it was; 1: the
  // full pale accent, a deeper line down the axis and a firm edge in vacuum), the fan the lit bells spread along the button (0: none, 1: a soft mound that fades out
  // short of the tower, 2: the flat bar it was; read by the stylesheet), and the three engine mouths in the ship's stern seen from behind (0: a plain disc)
  flameHeart: 0.7, fan: 1, stern: 1,
  // the two birds that now and then cross the low sky while the rocket stands parked: their chance per parked spell (%, 0 = off)
  birds: 15,
  // how large those birds are drawn (x; 1 is the size they were recorded at), and how many times longer each light of a relay stays on than recorded (1: as recorded)
  birdSize: 1.5, relayHold: 4,
  // how strongly the sea answers a landing on the barge, the mast's lamp with it, and how far the truck's tyres spread under the booster it collects (0: not at all)
  seaReact: 1, truckLoad: 1,
  // how large the mast's lamp is lit (x its drawn size)
  seaLamp: 1.5,
  // what makes the catch readable at a reader's size: the ink line round the booster once it is small on the page (in the air, on the barge and in the far tower's
  // arms; 0: none, 1: full ink), and the pad's size under which the tower's lattice is drawn as two rails and a few even rungs on whole pixels (0: never)
  keyline: 0.6, towerFar: 0.7,
  // the gear's jobs: 1 has the dish follow a passing satellite, the probe visit a moon and the arm look over a wear mark where there is one (0: they work as they did
  // without); the chance that the satellites, once out, pass a signal on from the dish back to the porthole; the chance that a ship which outlives a broken satellite
  // goes for one of its panels, and how many of those tries in 100 miss (%, 0 = off)
  gearJobs: 1, relay: 35, salvage: 50, salvageMiss: 30,
  // the two falls: how much faster than its belly-first fall the ship may be going when its landing burn lights (1: no faster, and a longer burn; the burn itself
  // only ever slows it), and how far the booster's fall gathers speed on the way down (0: one steady speed from the parting to its brake; 1: slow at first, fastest as its burn lights)
  burnDrop: 1.6, boosterFall: 1,
  // what a cloud of wreckage brings the ship is dealt from a deck (core/swarm dealFate), a card to a cloud: the weight of the card that ends the ship (0: it never
  // comes; 100: no deck, the first cloud of a page load goes for the ship as it did before there was one) and of the one that sends a piece by close (0: never);
  // `dodge` and `salvage` above are the weights of the other two. And the seconds of clear view a ship must have ahead before the piece that ends it with no step
  // aside sets off (0: no wait, as it was)
  loss: 50, nearPass: 50, hitView: 2.5,
};
export type Tune = typeof DEFAULTS;

/** Where the tune is read into: the values themselves and the 3D flier's switches. */
export type Tuned = { tune: Tune; r3dCfg: number; r3dBankCfg: number; r3dDepthCfg: number; r3dScaleCfg: number; r3dPark: number; r3dFloor: number; r3dFadeCfg: number };

/** Read every value through `n` (the host reads the custom property; the fallback is the shipped one). */
export function readTune(n: (name: string, d: number) => number, world: Tuned) {
  const D = DEFAULTS;
  world.tune = {
    size: n('--rocket-size', D.size), minW: n('--rocket-minw', D.minW), stiff: n('--rocket-stiff', D.stiff), damp: n('--rocket-damp', D.damp),
    flame: n('--rocket-flame', D.flame), cough: n('--rocket-cough', D.cough), smoke: n('--rocket-smoke', D.smoke),
    grav: n('--rocket-grav', D.grav), drag: n('--rocket-drag', D.drag), rcs: n('--rocket-rcs', D.rcs), main: n('--rocket-main', D.main),
    fallT: n('--rocket-fallt', D.fallT), flipH: n('--rocket-fliph', D.flipH), bounce: n('--rocket-bounce', D.bounce),
    idle: n('--rocket-idle', D.idle), stay: n('--rocket-stay', D.stay), home: n('--rocket-home', D.home), bottom: n('--rocket-bottom', D.bottom), shy: n('--rocket-shy', D.shy), dart: n('--rocket-dart', D.dart),
    vmax: n('--rocket-vmax', D.vmax), ramp: n('--rocket-ramp', D.ramp), spool: n('--rocket-spool', D.spool),
    moonClear: Math.max(0, n('--rocket-moon-clear', D.moonClear)),
    towerDelay: n('--rocket-tower-delay', D.towerDelay), towerDur: n('--rocket-tower-dur', D.towerDur), stowDelay: n('--rocket-stow-delay', D.stowDelay),
    padScale: clamp(n('--rocket-pad-scale', D.padScale), 0.3, 1), growT: n('--rocket-grow', D.growT),
    roll: n('--rocket-roll', D.roll), rollT: n('--rocket-roll-t', D.rollT), rollDelay: n('--rocket-roll-delay', D.rollDelay),
    vapor: n('--rocket-vapor', D.vapor), vaporRate: n('--rocket-vapor-rate', D.vaporRate), vaporFade: n('--rocket-vapor-fade', D.vaporFade),
    dwell: n('--rocket-hover-dwell', D.dwell), countT: Math.max(100, n('--rocket-count-t', D.countT)), grace: n('--rocket-leave-grace', D.grace), towerPre: Math.max(0, n('--rocket-tower-pre', D.towerPre)),
    band: Math.max(4, n('--rocket-band', D.band)), burnGap: Math.max(0.2, n('--rocket-burn-gap', D.burnGap)), orbit: Math.max(0, n('--rocket-orbit', D.orbit)), hop: Math.max(0, n('--rocket-hop', D.hop)), brkRatio: clamp(n('--rocket-brk-ratio', D.brkRatio), 1, 4),
    elegance: clamp(n('--rocket-elegance', D.elegance), 0, 1), flipT: clamp(n('--rocket-flip-t', D.flipT), 150, 2000), thrRamp: clamp(n('--rocket-thr-ramp', D.thrRamp), 10, 600),
    flameDecay: clamp(n('--rocket-flame-decay', D.flameDecay), 0, 1500), orbSpd: clamp(n('--rocket-orbit-speed', D.orbSpd), 0.1, 3),
    stageAt: clamp(n('--rocket-stage-at', D.stageAt), 400, 8000), stageUp: clamp(n('--rocket-stage-up', D.stageUp), 60, 600), padFar: clamp(n('--rocket-pad-far', D.padFar), 0.4, 1), swell: clamp(n('--rocket-swell', D.swell), 0, 1.2), lean: clamp(n('--rocket-lean', D.lean), 0, 25), cloudEdge: clamp(n('--rocket-cloud-edge', D.cloudEdge), 0, 120), bow: clamp(n('--rocket-bow', D.bow), 0, 140), atmos: clamp(n('--rocket-atmos', D.atmos), 0, 2), stageLead: clamp(n('--rocket-stage-lead', D.stageLead), 0, 600), homePace: clamp(n('--rocket-home-pace', D.homePace), 50, 200),
    reuse: clamp(n('--rocket-reuse', D.reuse), 0, 8), nearMiss: clamp(n('--rocket-nearmiss', D.nearMiss), 0, 100), barge: clamp(n('--rocket-barge', D.barge), 0, 100), boosterFlip: n('--rocket-booster-flip', D.boosterFlip), launchZoom: clamp(n('--rocket-launch-zoom', D.launchZoom), 1, 3),
    polarTurn: clamp(n('--rocket-polar-turn', D.polarTurn), 0, 1.3), polarClose: n('--rocket-polar-close', D.polarClose) >= 0.5 ? 1 : 0,
    cam: n('--rocket-cam', D.cam),
    crew: clamp(n('--rocket-crew', D.crew), 0, 100), alien: clamp(n('--rocket-alien', D.alien), 0, 100),
    deluge: clamp(n('--rocket-deluge', D.deluge), 0, 2), frost: clamp(n('--rocket-frost', D.frost), 0, 2),
    hullLight: clamp(n('--rocket-hull-light', D.hullLight), 0, 2),
    finSteer: clamp(n('--rocket-fin-steer', D.finSteer), 0, 6), stageLight: clamp(n('--rocket-stage-light', D.stageLight), 0, 1),
    flameLooks: clamp(n('--rocket-flame-looks', D.flameLooks), 0, 1), cooling: clamp(n('--rocket-cooling', D.cooling), 0, 1.5),
    stageGlint: clamp(n('--rocket-stage-glint', D.stageGlint), 0, 2), coolHold: clamp(n('--rocket-cooling-hold', D.coolHold), 0.5, 5), coolTint: clamp(n('--rocket-cooling-tint', D.coolTint), 0, 1), dodgeFlinch: clamp(n('--rocket-dodge-flinch', D.dodgeFlinch), 0, 1),
    flameHeart: clamp(n('--rocket-flame-heart', D.flameHeart), 0, 1), fan: clamp(n('--rocket-fan', D.fan), 0, 2), stern: clamp(n('--rocket-stern', D.stern), 0, 1),
    birds: clamp(n('--rocket-birds', D.birds), 0, 100), birdSize: clamp(n('--rocket-bird-size', D.birdSize), 0.5, 2.5), relayHold: clamp(n('--rocket-relay-hold', D.relayHold), 1, 6),
    // (the sea and the pad's stage have no `world`: each reads its own when it starts, flight/sea and stage/padStage)
    seaReact: clamp(n('--rocket-sea-react', D.seaReact), 0, 2), truckLoad: clamp(n('--rocket-truck-load', D.truckLoad), 0, 1.2), seaLamp: clamp(n('--rocket-sea-lamp', D.seaLamp), 0.5, 2.5),
    keyline: clamp(n('--rocket-keyline', D.keyline), 0, 1), towerFar: clamp(n('--rocket-tower-far', D.towerFar), 0, 1),
    flameFlick: clamp(n('--rocket-flame-flick', D.flameFlick), 0, 4), flameCore: clamp(n('--rocket-flame-core', D.flameCore), 0.15, 0.95), flameParts: clamp(n('--rocket-flame-parts', D.flameParts), 0, 3),
    strike: clamp(n('--rocket-strike', D.strike), 0, 2), glint: clamp(n('--rocket-glint', D.glint), 0, 50), dodge: clamp(n('--rocket-dodge', D.dodge), 0, 100),
    gearJobs: n('--rocket-gear-jobs', D.gearJobs) >= 0.5 ? 1 : 0, relay: clamp(n('--rocket-relay', D.relay), 0, 100),
    salvage: clamp(n('--rocket-salvage', D.salvage), 0, 100), salvageMiss: clamp(n('--rocket-salvage-miss', D.salvageMiss), 0, 100),
    burnDrop: clamp(n('--rocket-burn-drop', D.burnDrop), 1, 3), boosterFall: clamp(n('--rocket-booster-fall', D.boosterFall), 0, 1),
    loss: clamp(n('--rocket-loss', D.loss), 0, 100), nearPass: clamp(n('--rocket-near-pass', D.nearPass), 0, 100), hitView: clamp(n('--rocket-hit-view', D.hitView), 0, 5),
  };
  looks.flame = world.tune.flameLooks; looks.cooling = world.tune.cooling; looks.coolHold = world.tune.coolHold; looks.coolTint = world.tune.coolTint; looks.keyline = world.tune.keyline;
  engineEnd.heart = world.tune.flameHeart; engineEnd.stern = world.tune.stern;
  // (the booster's path has no `world`: core/boosterPath reads its fall from here)
  fallLook.gather = world.tune.boosterFall;
  world.r3dCfg = n('--rocket-3d', 1); world.r3dBankCfg = n('--rocket-3d-bank', 1); world.r3dDepthCfg = n('--rocket-3d-depth', 1);
  world.r3dScaleCfg = n('--rocket-3d-scale', 1); world.r3dPark = clamp(n('--rocket-3d-park', 0.55), 0, 1); world.r3dFloor = clamp(n('--rocket-3d-floor', 12), 4, 30); world.r3dFadeCfg = n('--rocket-3d-fade', 0);
}

/**
 * The sky's small things, each a custom property on :root that a host may set, 0 = off: how far the planet's light follows the reader down the page
 * (--target-day, 0 to 1; 0 is the fixed --target-light), how dark the moons' shadows on the planet are (--target-moon-shadow), how strong the planet's
 * reflection on the ship's steel is (--rocket-echo), how far the star the ship passes in front of brightens (--stars-pass), and the far meteor's chance
 * in a flight with a long quiet orbit (--stars-meteor, %).
 */
export const SKY = { day: 1, moonShadow: 1, echo: 1, starPass: 1, meteor: 20 };
export type Sky = typeof SKY;
/** Read them through `n` into `out` (no new object: the readers ask a few times a second). */
export function readSky(n: (name: string, d: number) => number, out: Sky) {
  out.day = clamp(n('--target-day', SKY.day), 0, 1);
  out.moonShadow = clamp(n('--target-moon-shadow', SKY.moonShadow), 0, 1.25);
  out.echo = clamp(n('--rocket-echo', SKY.echo), 0, 1);
  out.starPass = clamp(n('--stars-pass', SKY.starPass), 0, 1);
  out.meteor = clamp(n('--stars-meteor', SKY.meteor), 0, 100);
  return out;
}
