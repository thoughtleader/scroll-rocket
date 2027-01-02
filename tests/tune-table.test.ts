import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { cueWhy, cssBlock, moment, shown } from '../example/TunePanel';
import { LAP_MOST } from '../src/core/arc';
import { IN_MAX, IN_MIN, OUT_MAX, OUT_MIN } from '../src/core/moons';
import { debrisLook, DEFAULTS, PAGE_END, readPageEnd, readSky, readTune, readWorlds, SKY, tuneHeld, tuneNames, tuneRow, WORLD_SET, WORLDS, type Tuned } from '../src/core/tune';
import { TUNE, TUNE_GROUPS, tuneResnaps, type TuneRow } from '../src/core/tuneDock';
import { BLAST } from '../src/moonBlast';

const root = join(__dirname, '..');
const read = (f: string) => readFileSync(join(root, f), 'utf8');
const byName = new Map(TUNE.map((r) => [r.name, r]));
const row = (name: string) => { const r = byName.get(name); if (!r) throw new Error(`no row for ${name}`); return r; };

/*
 * What the readers did before there was a table, written down from the code as it stood then: each property the flight and the sky read, where the value
 * went (the flight's tune, the 3D flier's switches on the world, the sky), its shipped value, and what was done with a value outside its range ('free':
 * taken as it is; 'floor': held to a least value; 'range': held between two; 'switch': 1 from 0.5 up, else 0). Not one of them may change.
 */
type Was = [name: string, where: 'tune' | 'world' | 'sky' | 'end', key: string, def: number, hold: 'free' | 'floor' | 'range' | 'switch', lo?: number, hi?: number];
const WAS: Was[] = [
  ['--rocket-size', 'tune', 'size', 24, 'free'],
  ['--rocket-minw', 'tune', 'minW', 768, 'free'],
  ['--rocket-stiff', 'tune', 'stiff', 12, 'free'],
  ['--rocket-damp', 'tune', 'damp', 4.5, 'free'],
  ['--rocket-flame', 'tune', 'flame', 1, 'free'],
  ['--rocket-cough', 'tune', 'cough', 1, 'free'],
  ['--rocket-smoke', 'tune', 'smoke', 1, 'free'],
  ['--rocket-grav', 'tune', 'grav', 1400, 'free'],
  ['--rocket-drag', 'tune', 'drag', 0.4, 'free'],
  ['--rocket-rcs', 'tune', 'rcs', 1500, 'free'],
  ['--rocket-main', 'tune', 'main', 6500, 'free'],
  ['--rocket-fallt', 'tune', 'fallT', 5, 'free'],
  ['--rocket-fliph', 'tune', 'flipH', 240, 'free'],
  ['--rocket-bounce', 'tune', 'bounce', 0, 'free'],
  ['--rocket-idle', 'tune', 'idle', 30000, 'free'],
  ['--rocket-stay', 'tune', 'stay', 15000, 'free'],
  ['--rocket-home', 'tune', 'home', 150, 'free'],
  ['--rocket-bottom', 'tune', 'bottom', 150, 'free'],
  ['--rocket-shy', 'tune', 'shy', 90, 'free'],
  ['--rocket-dart', 'tune', 'dart', 1, 'free'],
  ['--rocket-vmax', 'tune', 'vmax', 380, 'free'],
  ['--rocket-ramp', 'tune', 'ramp', 1.1, 'free'],
  ['--rocket-spool', 'tune', 'spool', 3, 'free'],
  ['--rocket-moon-clear', 'tune', 'moonClear', 22, 'floor', 0],
  ['--rocket-tower-delay', 'tune', 'towerDelay', 600, 'free'],
  ['--rocket-tower-dur', 'tune', 'towerDur', 520, 'free'],
  ['--rocket-stow-delay', 'tune', 'stowDelay', 600, 'free'],
  ['--rocket-pad-scale', 'tune', 'padScale', 0.86, 'range', 0.3, 1],
  ['--rocket-grow', 'tune', 'growT', 1100, 'free'],
  ['--rocket-roll', 'tune', 'roll', 1, 'free'],
  ['--rocket-roll-t', 'tune', 'rollT', 800, 'free'],
  ['--rocket-roll-delay', 'tune', 'rollDelay', 1400, 'free'],
  ['--rocket-vapor', 'tune', 'vapor', 1, 'free'],
  ['--rocket-vapor-rate', 'tune', 'vaporRate', 3, 'free'],
  ['--rocket-vapor-fade', 'tune', 'vaporFade', 1000, 'free'],
  ['--rocket-hover-dwell', 'tune', 'dwell', 2500, 'free'],
  ['--rocket-count-t', 'tune', 'countT', 800, 'floor', 100],
  ['--rocket-leave-grace', 'tune', 'grace', 1000, 'free'],
  ['--rocket-tower-pre', 'tune', 'towerPre', 450, 'floor', 0],
  ['--rocket-band', 'tune', 'band', 22, 'floor', 4],
  ['--rocket-burn-gap', 'tune', 'burnGap', 2.5, 'floor', 0.2],
  ['--rocket-orbit', 'tune', 'orbit', 1, 'floor', 0],
  ['--rocket-hop', 'tune', 'hop', 80, 'floor', 0],
  ['--rocket-brk-ratio', 'tune', 'brkRatio', 1.6, 'range', 1, 4],
  ['--rocket-elegance', 'tune', 'elegance', 0.7, 'range', 0, 1],
  ['--rocket-flip-t', 'tune', 'flipT', 850, 'range', 150, 2000],
  ['--rocket-thr-ramp', 'tune', 'thrRamp', 200, 'range', 10, 600],
  ['--rocket-flame-decay', 'tune', 'flameDecay', 550, 'range', 0, 1500],
  ['--rocket-orbit-speed', 'tune', 'orbSpd', 0.9, 'range', 0.1, 3],
  ['--rocket-stage-at', 'tune', 'stageAt', 4000, 'range', 400, 8000],
  ['--rocket-stage-up', 'tune', 'stageUp', 225, 'range', 60, 600],
  ['--rocket-pad-far', 'tune', 'padFar', 0.55, 'range', 0.4, 1],
  ['--rocket-swell', 'tune', 'swell', 0.7, 'range', 0, 1.2],
  ['--rocket-lean', 'tune', 'lean', 5, 'range', 0, 25],
  ['--rocket-cloud-edge', 'tune', 'cloudEdge', 24, 'range', 0, 120],
  ['--rocket-bow', 'tune', 'bow', 75, 'range', 0, 140],
  ['--rocket-atmos', 'tune', 'atmos', 1, 'range', 0, 2],
  ['--rocket-stage-lead', 'tune', 'stageLead', 300, 'range', 0, 600],
  ['--rocket-home-pace', 'tune', 'homePace', 100, 'range', 50, 200],
  ['--rocket-reuse', 'tune', 'reuse', 5, 'range', 0, 8],
  ['--rocket-nearmiss', 'tune', 'nearMiss', 20, 'range', 0, 100],
  ['--rocket-barge', 'tune', 'barge', 35, 'range', 0, 100],
  ['--rocket-booster-flip', 'tune', 'boosterFlip', 1, 'free'],
  ['--rocket-launch-zoom', 'tune', 'launchZoom', 1, 'range', 1, 3],
  ['--rocket-polar-turn', 'tune', 'polarTurn', 1, 'range', 0, 1.3],
  ['--rocket-polar-close', 'tune', 'polarClose', 0, 'switch'],
  ['--rocket-cam', 'tune', 'cam', 0, 'free'],
  ['--rocket-crew', 'tune', 'crew', 50, 'range', 0, 100],
  ['--rocket-alien', 'tune', 'alien', 0, 'range', 0, 100],
  ['--rocket-deluge', 'tune', 'deluge', 1, 'range', 0, 2],
  ['--rocket-frost', 'tune', 'frost', 1, 'range', 0, 2],
  ['--rocket-hull-light', 'tune', 'hullLight', 1, 'range', 0, 2],
  ['--rocket-fin-steer', 'tune', 'finSteer', 4, 'range', 0, 6],
  ['--rocket-stage-light', 'tune', 'stageLight', 1, 'range', 0, 1],
  ['--rocket-flame-looks', 'tune', 'flameLooks', 1, 'range', 0, 1],
  ['--rocket-cooling', 'tune', 'cooling', 1, 'range', 0, 1.5],
  ['--rocket-stage-glint', 'tune', 'stageGlint', 1, 'range', 0, 2],
  ['--rocket-cooling-hold', 'tune', 'coolHold', 2.4, 'range', 0.5, 5],
  ['--rocket-cooling-tint', 'tune', 'coolTint', 0.8, 'range', 0, 1],
  ['--rocket-dodge-flinch', 'tune', 'dodgeFlinch', 1, 'range', 0, 1],
  ['--rocket-flame-heart', 'tune', 'flameHeart', 0.7, 'range', 0, 1],
  ['--rocket-fan', 'tune', 'fan', 1, 'range', 0, 2],
  ['--rocket-stern', 'tune', 'stern', 1, 'range', 0, 1],
  ['--rocket-birds', 'tune', 'birds', 15, 'range', 0, 100],
  ['--rocket-bird-size', 'tune', 'birdSize', 1.5, 'range', 0.5, 2.5],
  ['--rocket-relay-hold', 'tune', 'relayHold', 4, 'range', 1, 6],
  ['--rocket-sea-react', 'tune', 'seaReact', 1, 'range', 0, 2],
  ['--rocket-truck-load', 'tune', 'truckLoad', 1, 'range', 0, 1.2],
  ['--rocket-sea-lamp', 'tune', 'seaLamp', 1.5, 'range', 0.5, 2.5],
  ['--rocket-keyline', 'tune', 'keyline', 0.6, 'range', 0, 1],
  ['--rocket-tower-far', 'tune', 'towerFar', 0.7, 'range', 0, 1],
  ['--rocket-flame-flick', 'tune', 'flameFlick', 1, 'range', 0, 4],
  ['--rocket-flame-core', 'tune', 'flameCore', 0.62, 'range', 0.15, 0.95],
  ['--rocket-flame-parts', 'tune', 'flameParts', 1, 'range', 0, 3],
  ['--rocket-strike', 'tune', 'strike', 1, 'range', 0, 2],
  ['--rocket-glint', 'tune', 'glint', 5, 'range', 0, 50],
  ['--rocket-dodge', 'tune', 'dodge', 60, 'range', 0, 100],
  ['--rocket-gear-jobs', 'tune', 'gearJobs', 1, 'switch'],
  ['--rocket-relay', 'tune', 'relay', 35, 'range', 0, 100],
  ['--rocket-salvage', 'tune', 'salvage', 50, 'range', 0, 100],
  ['--rocket-salvage-miss', 'tune', 'salvageMiss', 30, 'range', 0, 100],
  ['--rocket-burn-drop', 'tune', 'burnDrop', 1.6, 'range', 1, 3],
  ['--rocket-booster-fall', 'tune', 'boosterFall', 0.5, 'range', 0, 1],
  ['--rocket-loss', 'tune', 'loss', 50, 'range', 0, 100],
  ['--rocket-near-pass', 'tune', 'nearPass', 50, 'range', 0, 100],
  ['--rocket-hit-view', 'tune', 'hitView', 2.5, 'range', 0, 5],
  ['--rocket-smooth', 'tune', 'smooth', 1, 'switch'],
  ['--rocket-orbit-roll', 'tune', 'orbitRoll', 28, 'range', 0, 40],
  ['--rocket-orbit-reach', 'tune', 'orbitReach', 35, 'range', 0, 50],
  ['--rocket-salute', 'tune', 'salute', 2, 'range', 0, 2], // (a switch until the salute was given once a page)
  ['--rocket-puff-mark', 'tune', 'puffMark', 1, 'range', 0, 1.5],
  ['--rocket-deorbit', 'tune', 'deorbit', 700, 'range', 0, 2000],
  ['--rocket-3d', 'world', 'r3dCfg', 1, 'free'],
  ['--rocket-3d-bank', 'world', 'r3dBankCfg', 1, 'free'],
  ['--rocket-3d-depth', 'world', 'r3dDepthCfg', 1, 'free'],
  ['--rocket-3d-scale', 'world', 'r3dScaleCfg', 1, 'free'],
  ['--rocket-3d-park', 'world', 'r3dPark', 0.55, 'range', 0, 1],
  ['--rocket-3d-floor', 'world', 'r3dFloor', 12, 'range', 4, 30],
  ['--rocket-3d-fade', 'world', 'r3dFadeCfg', 0, 'free'],
  ['--target-day', 'sky', 'day', 1, 'range', 0, 1],
  ['--target-moon-shadow', 'sky', 'moonShadow', 1, 'range', 0, 1.25],
  ['--rocket-echo', 'sky', 'echo', 1, 'range', 0, 1],
  ['--stars-pass', 'sky', 'starPass', 1, 'range', 0, 1],
  ['--stars-meteor', 'sky', 'meteor', 20, 'range', 0, 100],
];
/* The shipped tune as it was, key for key. */
const DEFAULTS_WAS = {
  size: 24, minW: 768, stiff: 12, damp: 4.5, flame: 1, cough: 1, smoke: 1, grav: 1400, drag: 0.4, rcs: 1500, main: 6500, fallT: 5, flipH: 240, bounce: 0, idle: 30000,
  stay: 15000, home: 150, bottom: 150, shy: 90, dart: 1, vmax: 380, ramp: 1.1, spool: 3, moonClear: 22, towerDelay: 600, towerDur: 520, stowDelay: 600, padScale: 0.86,
  growT: 1100, roll: 1, rollT: 800, rollDelay: 1400, vapor: 1, vaporRate: 3, vaporFade: 1000, dwell: 2500, countT: 800, grace: 1000, towerPre: 450, band: 22,
  burnGap: 2.5, orbit: 1, hop: 80, brkRatio: 1.6, elegance: 0.7, flipT: 850, thrRamp: 200, flameDecay: 550, orbSpd: 0.9, flameFlick: 1, flameCore: 0.62, flameParts: 1,
  stageAt: 4000, stageUp: 225, padFar: 0.55, swell: 0.7, lean: 5, bow: 75, atmos: 1, stageLead: 300, homePace: 100, cloudEdge: 24, reuse: 5, nearMiss: 20, barge: 35,
  boosterFlip: 1, launchZoom: 1, polarTurn: 1, polarClose: 0, cam: 0, crew: 50, alien: 0, deluge: 1, frost: 1, hullLight: 1, strike: 1, glint: 5, dodge: 60, finSteer: 4,
  stageLight: 1, flameLooks: 1, cooling: 1, stageGlint: 1, coolHold: 2.4, coolTint: 0.8, dodgeFlinch: 1, flameHeart: 0.7, fan: 1, stern: 1, birds: 15, birdSize: 1.5,
  relayHold: 4, seaReact: 1, truckLoad: 1, seaLamp: 1.5, keyline: 0.6, towerFar: 0.7, gearJobs: 1, relay: 35, salvage: 50, salvageMiss: 30, burnDrop: 1.6,
  boosterFall: 0.5, loss: 50, nearPass: 50, hitView: 2.5, smooth: 1, orbitRoll: 28, orbitReach: 35, salute: 2, puffMark: 1, deorbit: 700,
};
/*
 * What has been added since: each was a row of the table from its first day, so what is written here is what was decided for it, and it is held the same
 * way as the rest: its shipped value, where the flight finds it, the range a value is held to, and the slider's step and group.
 */
type Added = [...was: Required<Was>, step: number, group: string];
const ADDED: Added[] = [
  ['--rocket-burn-even', 'tune', 'burnEven', 1, 'range', 0, 1, 0.05, 'home'],
  ['--rocket-nose-lead', 'tune', 'noseLead', 1, 'range', 0, 1, 0.05, 'climb'],
  ['--rocket-join-keep', 'tune', 'joinKeep', 0.75, 'range', 0, 1, 0.05, 'climb'],
  ['--rocket-over-top', 'tune', 'overTop', 1, 'range', 0, 1, 0.05, 'climb'],
  ['--rocket-over-push', 'tune', 'overPush', 1140, 'range', 0, 2400, 60, 'climb'],
  ['--rocket-over-short', 'tune', 'overShort', 1, 'range', 0, 1, 0.05, 'climb'],
  ['--rocket-push-ease', 'tune', 'pushEase', 1, 'range', 0, 1, 0.05, 'climb'],
  ['--rocket-top-most', 'tune', 'topMost', 460, 'range', 0, 1200, 20, 'climb'],
  ['--rocket-lean-most', 'tune', 'leanMost', 42, 'range', 0, 80, 1, 'climb'],
  ['--rocket-wide-arc', 'tune', 'wideArc', 1, 'switch', 0, 1, 1, 'climb'],
  ['--rocket-home-over', 'tune', 'homeOver', 1, 'switch', 0, 1, 1, 'home'],
  ['--rocket-arch-way', 'tune', 'archWay', 61, 'range', 0, 120, 1, 'home'],
  ['--rocket-go-up', 'tune', 'goUp', 1, 'switch', 0, 1, 1, 'home'],
  ['--rocket-handover', 'tune', 'handover', 1, 'switch', 0, 1, 1, 'home'],
  ['--rocket-call-turn', 'tune', 'callTurn', 1, 'switch', 0, 1, 1, 'home'],
  ['--rocket-fall-gather', 'tune', 'fallGather', 1, 'range', 0, 1, 0.05, 'home'],
  ['--rocket-flip-turn', 'tune', 'flipTurn', 170, 'range', 0, 600, 10, 'home'],
  ['--rocket-go-aim', 'tune', 'goAim', 1, 'switch', 0, 1, 1, 'home'],
  ['--rocket-seen-cap', 'tune', 'seenCap', 1, 'switch', 0, 1, 1, 'orbit'],
  ['--rocket-truck-pace', 'tune', 'truckPace', 2, 'range', 1, 3, 0.25, 'pad'],
  ['--rocket-booster-turn', 'tune', 'boosterTurn', 150, 'range', 0, 300, 10, 'climb'],
  ['--rocket-hit-lead', 'tune', 'hitLead', 2.5, 'range', 0, 4, 0.1, 'orbit'],
  ['--rocket-act-hold', 'tune', 'actHold', 0, 'range', 0, 12, 1, 'orbit'],
  ['--rocket-batches', 'tune', 'batches', 1, 'range', 1, 3, 1, 'orbit'],
  ['--rocket-opens', 'tune', 'opens', 3, 'range', 0, 3, 1, 'orbit'],
  ['--rocket-wait-jitter', 'tune', 'waitJitter', 1, 'range', 0, 1, 0.05, 'orbit'],
  ['--rocket-strike-ring', 'tune', 'strikeRing', 0.4, 'range', 0, 1, 0.05, 'orbit'],
  ['--rocket-orbit-dwell', 'tune', 'orbitDwell', 0.5, 'range', 0, 4, 0.1, 'orbit'],
  ['--rocket-lap-deck', 'tune', 'lapDeck', 1, 'switch', 0, 1, 1, 'orbit'],
  ['--rocket-lap-rest', 'tune', 'lapRest', 25, 'range', 0, 120, 1, 'orbit'],
  ['--rocket-lap-look', 'tune', 'lapLook', 18, 'range', 0, 24, 1, 'orbit'],
  ['--rocket-wreck-tone', 'tune', 'wreckTone', 0.7, 'range', 0, 1, 0.05, 'orbit'],
  ['--target-day-edge', 'end', 'dayEdge', 0.6, 'range', 0, 1, 0.05, 'planet'],
  ['--target-moon-night', 'end', 'moonNight', 0.6, 'range', 0, 1, 0.05, 'planet'],
  ['--target-pad-keep', 'end', 'padKeep', 1, 'range', 0, 1.5, 0.1, 'planet'],
  ['--rocket-smoke-edge', 'tune', 'smokeEdge', 0, 'range', 0, 1, 0.05, 'pad'],
  ['--rocket-hit-size', 'tune', 'hitSize', 6, 'range', 0, 10, 0.5, 'orbit'],
  ['--rocket-hit-ink', 'tune', 'hitInk', 1, 'switch', 0, 1, 1, 'orbit'],
  ['--rocket-hit-way', 'tune', 'hitWay', 1, 'range', 0, 1, 0.05, 'orbit'],
  ['--rocket-hit-pace', 'tune', 'hitPace', 2, 'range', 0, 3, 0.1, 'orbit'],
  ['--rocket-hit-lines', 'tune', 'hitLines', 1, 'range', 0, 1, 0.05, 'orbit'],
  ['--rocket-hit-line-len', 'tune', 'hitLineLen', 0.4, 'range', 0, 1, 0.05, 'orbit'],
  ['--rocket-hit-pale', 'tune', 'hitPale', 0.5, 'range', 0, 1, 0.05, 'orbit'],
  ['--rocket-lap-look-hold', 'tune', 'lapLookHold', 0.6, 'range', 0, 4, 0.1, 'orbit'],
  ['--rocket-hit-hold', 'tune', 'hitHold', 8, 'range', 0, 30, 0.5, 'orbit'],
  ['--rocket-flame-close', 'tune', 'flameClose', 0.7, 'range', 0, 1, 0.05, 'climb'],
  ['--rocket-plume-bell', 'tune', 'plumeBell', 1, 'range', 0, 1, 0.05, 'climb'],
  ['--rocket-burn-smoke', 'tune', 'burnSmoke', 1, 'range', 0, 1, 0.05, 'home'],
  ['--rocket-burn-soft', 'tune', 'burnSoft', 1, 'range', 0, 1, 0.05, 'home'],
  ['--rocket-smoke-thin', 'tune', 'smokeThin', 1, 'range', 0, 1.5, 0.05, 'pad'],
  ['--rocket-smoke-heads', 'tune', 'smokeHeads', 1, 'range', 0, 1, 0.05, 'pad'],
  ['--rocket-smoke-column', 'tune', 'smokeColumn', 1, 'range', 0, 1, 0.05, 'pad'],
  ['--rocket-burn-waits', 'tune', 'burnWaits', 2, 'range', 0, 4, 1, 'orbit'],
  ['--rocket-card-keep', 'tune', 'cardKeep', 1, 'switch', 0, 1, 1, 'orbit'],
  ['--rocket-low-arch', 'tune', 'lowArch', 140, 'range', 0, 400, 10, 'home'],
  ['--rocket-short-page', 'tune', 'shortPage', 0, 'switch', 0, 1, 1, 'host'],
  ['--rocket-section-cues', 'tune', 'sectionCues', 1, 'switch', 0, 1, 1, 'host'],
  ['--target-even', 'tune', 'targetEven', 1, 'switch', 0, 1, 1, 'planet'],
  ['--rocket-salvage-late', 'tune', 'salvageLate', 45, 'range', 0, 100, 1, 'orbit'],
  ['--rocket-crew-jobs', 'tune', 'crewJobs', 1, 'switch', 0, 1, 1, 'pad'],
  ['--rocket-crew-back', 'tune', 'crewBack', 1, 'switch', 0, 1, 1, 'pad'],
  ['--rocket-sats-first', 'tune', 'satsFirst', 0, 'switch', 0, 1, 1, 'orbit'],
  ['--rocket-ask-hold', 'tune', 'askHold', 60, 'range', 0, 120, 1, 'orbit'],
  ['--rocket-barge-drift', 'tune', 'bargeDrift', 75, 'range', 0, 120, 5, 'climb'],
  ['--rocket-booster-least', 'tune', 'boosterLeast', 3.8, 'range', 3, 5, 0.1, 'climb'],
  ['--rocket-turn-again', 'tune', 'turnAgain', 60, 'range', 0, 240, 5, 'orbit'],
  ['--rocket-lap-first', 'tune', 'lapFirst', 1, 'switch', 0, 1, 1, 'orbit'],
]; // (the end of what was added)
/*
 * Added since and read where it is used, not by the readers above (the planet with its own layout, the primer): its shipped value, how it is held, the
 * slider's ends, step and group.
 */
const ADDED_APART: [name: string, def: number, hold: TuneRow['hold'], lo: number, hi: number, step: number, group: string][] = [
  ['--rocket-prime-wait', 0, 'free', 0, 10000, 100, 'host'],
  ['--target-marks-rest', 1, 'switch', 0, 1, 1, 'planet'],
  ['--target-world-apart', 1, 'switch', 0, 1, 1, 'planet'],
  ['--target-shadow-soft', 0.8, 'range', 0, 2, 0.1, 'planet'],
  ['--target-ink-fade', 400, 'range', 0, 2000, 50, 'planet'],
  ['--target-ring-over-moon', 0.7, 'range', 0, 1, 0.05, 'planet'],
  ['--target-world-act', 1, 'switch', 0, 1, 1, 'planet'],
  ['--target-pole-true', 1, 'switch', 0, 1, 1, 'planet'],
  ['--rocket-plan-wait', 60, 'range', 0, 300, 5, 'host'],
]; // (the end of what was added apart)
/* The rows there were before any was added. A new row is one line in one of the two lists above; this number stays. */
const ROWS_BEFORE = 188;
const SINCE: Was[] = ADDED.map((a) => a.slice(0, 7) as Was);
const ALL = [...WAS, ...SINCE];
const DEFAULTS_NOW = { ...DEFAULTS_WAS, ...Object.fromEntries(SINCE.filter((w) => w[1] === 'tune').map((w) => [w[2], w[3]])) };
const heldWas = ([, , , , hold, lo = 0, hi = 0]: Was, x: number) => (hold === 'free' ? x : hold === 'floor' ? Math.max(lo, x) : hold === 'range' ? Math.min(hi, Math.max(lo, x)) : x >= 0.5 ? 1 : 0);
/* Values a host might set: far outside, at each side of a switch's 0.5, in between, and round the usual ends. */
const TRIES = [-1e9, 1e9, -1, 0, 0.123456, 0.49, 0.5, 1, 1.3, 2.4, 7, 33.3, 150, 4321];
const world = (): Tuned => ({ tune: { ...DEFAULTS }, r3dCfg: NaN, r3dBankCfg: NaN, r3dDepthCfg: NaN, r3dScaleCfg: NaN, r3dPark: NaN, r3dFloor: NaN, r3dFadeCfg: NaN });
const readAt = (set: Record<string, number>) => {
  const n = (name: string, d: number) => (Object.hasOwn(set, name) ? set[name] : d);
  const w = world(); readTune(n, w);
  const sky = readSky(n, { ...SKY }), end = readPageEnd(n, { ...PAGE_END });
  return (where: Was[1], key: string) => (where === 'tune' ? (w.tune as Record<string, number>)[key] : where === 'world' ? (w as unknown as Record<string, number>)[key] : ((where === 'end' ? end : sky) as Record<string, number>)[key]);
};

describe('the tune table against the readers as they were', () => {
  it('has a row with the same default and the same limits for every property the flight and the sky read', () => {
    expect(WAS.length).toBe(124);
    for (const was of ALL) {
      const [name, , , def, hold, lo, hi] = was, r = row(name);
      expect(r.def, name).toBe(def);
      expect(r.hold, name).toBe(hold);
      if (hold === 'floor' || hold === 'range') expect(r.min, name).toBe(lo);
      if (hold === 'range') expect(r.max, name).toBe(hi);
      if (hold === 'switch') expect([r.min, r.max, r.step], name).toEqual([0, 1, 1]);
    }
    expect(row('--rocket-orbit-reach').max).toBe(LAP_MOST);
  });

  it('has each row added since as it was decided, down to its slider', () => {
    expect(TUNE.length).toBe(ROWS_BEFORE + ADDED.length + ADDED_APART.length);
    for (const [name, , , def, hold, lo, hi, step, group] of ADDED) expect(row(name), name).toMatchObject({ def, hold, min: lo, max: hi, step, group });
    for (const [name, def, hold, lo, hi, step, group] of ADDED_APART) expect(row(name), name).toMatchObject({ def, hold, min: lo, max: hi, step, group });
    expect(new Set(ALL.map((w) => w[0])).size).toBe(ALL.length);
  });

  it('ships the same tune, key for key', () => {
    expect(DEFAULTS).toEqual(DEFAULTS_NOW);
    expect(Object.keys(DEFAULTS).sort()).toEqual(ALL.filter((w) => w[1] === 'tune').map((w) => w[2]).sort());
    for (const [key, v] of Object.entries(DEFAULTS_WAS)) expect((DEFAULTS as Record<string, number>)[key], key).toBe(v);
    expect(SKY).toEqual({ day: 1, moonShadow: 1, echo: 1, starPass: 1, meteor: 20 });
    expect(WORLD_SET).toEqual({ on: 0, pin: -1 });
    expect(PAGE_END).toEqual({ dayEdge: 0.6, moonNight: 0.6, padKeep: 1 });
  });

  it('reads each property as it did: the shipped value where none is set, and the same answer to any value a host sets', () => {
    const unset = readAt({});
    for (const [name, where, key, def] of ALL) expect(unset(where, key), name).toBe(def);
    for (const x of TRIES) {
      // (every property set to the one value at once: each reader takes only its own)
      const at = readAt(Object.fromEntries(ALL.map((w) => [w[0], x])));
      for (const was of ALL) expect(at(was[1], was[2]), `${was[0]} set to ${x}`).toBe(heldWas(was, x));
    }
    // (and one property alone leaves the rest at their shipped values)
    const one = readAt({ '--rocket-flame': 2.5 });
    for (const [name, where, key, def] of ALL) expect(one(where, key), name).toBe(name === '--rocket-flame' ? 2.5 : def);
  });

  it('passes the looks and the engine end on as it did', async () => {
    const { looks } = await import('../src/assets/looks');
    const { engineEnd } = await import('../src/assets/flames');
    const { fallLook, turnLook } = await import('../src/core/boosterPath');
    const set: Record<string, number> = { '--rocket-hit-lines': 0.3, '--rocket-hit-line-len': 0.8, '--rocket-hit-pale': 0.2, '--rocket-flame-looks': 0.4, '--rocket-cooling': 1.2, '--rocket-cooling-hold': 3, '--rocket-cooling-tint': 0.3, '--rocket-keyline': 0.2, '--rocket-flame-heart': 0.1, '--rocket-stern': 0.5, '--rocket-booster-fall': 0.9, '--rocket-booster-turn': 90, '--rocket-wreck-tone': 0.25, '--rocket-strike-ring': 0.9, '--rocket-hit-ink': 0 };
    readTune((name, d) => set[name] ?? d, world());
    expect({ ...looks }).toMatchObject({ flame: 0.4, cooling: 1.2, coolHold: 3, coolTint: 0.3, keyline: 0.2 });
    expect([engineEnd.heart, engineEnd.stern, fallLook.gather]).toEqual([0.1, 0.5, 0.9]);
    expect(turnLook.rate).toBe(90);
    expect(debrisLook).toEqual({ tone: 0.25, ring: 0.9, hitInk: 0, lines: 0.3, lineLen: 0.8, pale: 0.2 });
    readTune((_, d) => d, world());
    expect({ ...looks }).toMatchObject({ flame: 1, cooling: 1, coolHold: 2.4, coolTint: 0.8, keyline: 0.6 });
    expect([engineEnd.heart, engineEnd.stern, fallLook.gather]).toEqual([0.7, 1, 0.5]);
    expect(turnLook.rate).toBe(150);
    expect(debrisLook).toEqual({ tone: 0.7, ring: 0.4, hitInk: 1, lines: 1, lineLen: 0.4, pale: 0.5 });
  });

  it('reads the worlds\' two switches as it did', () => {
    const worlds = (set: Record<string, number>) => readWorlds((name, d) => set[name] ?? d, { ...WORLD_SET });
    expect(worlds({})).toEqual({ on: 0, pin: -1 });
    for (const [x, on] of [[-1e9, 0], [0.49, 0], [0.5, 1], [1, 1], [1e9, 1]]) expect(worlds({ '--target-worlds': x }).on, `${x}`).toBe(on);
    for (const [x, pin] of [[-1e9, -1], [-1, -1], [-0.5, -1], [-0.4, 0], [0.123456, 0], [0.49, 0], [0.5, 1], [1.4, 1], [3, 3], [4, 4], [99, 4], [1e9, 4]]) expect(worlds({ '--target-world': x }).pin + 0, `${x}`).toBe(pin);
    const pin = row('--target-world');
    expect([pin.min, pin.max, pin.def]).toEqual([-1, WORLDS.length - 1, -1]);
    expect(row('--target-worlds')).toMatchObject({ def: 0, hold: 'switch' });
  });
});

/*
 * The properties read outside the table's own readers: the planet's, the star field's, the primer's and the stylesheet's. Their code keeps its own
 * numbers, so each is read out of the source text here and held against its row.
 */
describe('the tune table against the code that reads its own properties', () => {
  const NAMED: Record<string, number> = { IN_MIN, IN_MAX, OUT_MIN, OUT_MAX, 'BLAST.maxShards': BLAST.maxShards };
  const end = (s: string) => (s in NAMED ? NAMED[s] : Number(s));
  /* Every `num('--name', default)` of a file, with what is done to it: `clamp(…, lo, hi)`, `Math.max(lo, …)`, `… >= 0.5`, or nothing. */
  const reads = (text: string) => {
    const out: { name: string; def: number; hold: TuneRow['hold']; lo?: number; hi?: number }[] = [];
    const re = /(clamp\((?:Math\.round\()?|Math\.max\(([\d.]+), )?num\(['"](--[\w-]+)['"], (-?[\d.]+)\)(?:\)?, ([\w.]+), ([\w.]+)\)| (>= 0\.5))?/g;
    for (const m of text.matchAll(re)) {
      const [, pre, lo, name, def, a, b, sw] = m;
      if (pre?.startsWith('clamp')) out.push({ name, def: +def, hold: 'range', lo: end(a), hi: end(b) });
      else if (pre) out.push({ name, def: +def, hold: 'floor', lo: +lo });
      else out.push({ name, def: +def, hold: sw ? 'switch' : 'free' });
    }
    return out;
  };
  const same = (got: ReturnType<typeof reads>[number]) => {
    const r = row(got.name);
    expect(r.def, got.name).toBe(got.def);
    expect(r.hold, got.name).toBe(got.hold);
    if (got.hold !== 'free' && got.hold !== 'switch') expect(r.min, got.name).toBe(got.lo);
    if (got.hold === 'range') expect(r.max, got.name).toBe(got.hi);
  };

  it('the planet: every value it reads with its layout', () => {
    const text = read('src/ScrollTarget.tsx'), got = reads(text);
    // (two of them are the flight's: the size of the far pad, whose place the moons keep clear of, and the switch for a page with no scroll range)
    expect(got.length).toBe(41);
    expect(got.filter((g) => !/^--(target|moon)-/.test(g.name)).map((g) => g.name)).toEqual(['--rocket-pad-far', '--rocket-short-page']);
    for (const g of got) same(g);
    // its switches that are on unless set off
    const on = [...text.matchAll(/\bsw\('(--[\w-]+)'\)/g)].map((m) => m[1]);
    expect(on.length).toBe(8);
    for (const name of on) expect(row(name), name).toMatchObject({ def: 1, hold: 'switch' });
    // the section marks, read with their own layout
    const marks = row('--target-marks'), len = row('--target-mark-len'), lead = row('--target-mark-lead');
    expect(text).toContain(`Number.isFinite(m) ? clamp(Math.round(m), ${marks.min}, ${marks.max}) : ${marks.def};`);
    expect(text).toContain(`Number.isFinite(l) ? clamp(l, ${len.min}, ${len.max}) : ${len.def};`);
    expect(text).toContain(`Number.isFinite(ld) ? clamp(ld, ${lead.min}, ${lead.max}) : ${lead.def},`);
    for (const r of [marks, len, lead]) expect(r.hold, r.name).toBe('range');
  });

  it('the star field and the primer', () => {
    const stars = reads(read('src/starfield3d.ts'));
    expect(stars.map((g) => g.name)).toEqual(['--stars-on', '--stars-density', '--stars-fall', '--stars-twinkle', '--stars-parallax', '--target-ink-fade']);
    for (const g of stars) same(g);
    const prime = [...read('src/flight/prime.ts').matchAll(/\btune\('(--[\w-]+)', (-?[\d.]+)\)/g)];
    expect(new Set(prime.map((m) => m[1]))).toEqual(new Set(['--rocket-prime', '--rocket-busy', '--rocket-prime-wait']));
    for (const [, name, def] of prime) expect(row(name).def, name).toBe(+def);
  });

  it('the stylesheet: the fallback of every `var()` is the row\'s default, in the row\'s unit', () => {
    const uses = [...read('styles.css').matchAll(/var\((--(?:rocket|target|stars|moon)-[\w-]+), (-?[\d.]+)(ms|%)?\)/g)];
    expect(new Set(uses.map((m) => m[1])).size).toBe(14);
    for (const [, name, def, unit] of uses) { expect(row(name).def, name).toBe(+def); expect(row(name).unit, name).toBe(unit); }
    // (and no row has a unit the stylesheet does not ask for)
    const united = new Set(uses.filter((m) => m[3]).map((m) => m[1]));
    expect(TUNE.filter((r) => r.unit).map((r) => r.name).sort()).toEqual([...united].sort());
  });

  it('the rest of the package: each number written beside a property is the row\'s', () => {
    expect(read('src/stage/padStage.ts')).toContain(`parseFloat(cs.getPropertyValue('--rocket-pad-scale')) || ${row('--rocket-pad-scale').def};`);
    expect(read('src/stage/padStage.ts')).toContain(`Math.max(${row('--rocket-count-t').min}, tuned('--rocket-count-t', DEFAULTS.countT))`);
    expect(read('src/rocketParts3d.ts')).toContain(`getPropertyValue('--rocket-deploy')) || ${row('--rocket-deploy').def};`);
    const pace = row('--rocket-truck-pace');
    expect(read('src/stage/padStage.ts')).toContain(`pace = clamp(Number.isFinite(paced) ? paced : DEFAULTS.truckPace, ${pace.min}, ${pace.max});`);
    const plan = row('--rocket-plan-wait');
    expect(read('src/remote.ts')).toContain(`const WAIT = ${plan.def}, WAIT_MOST = ${plan.max};`);
    expect(read('src/core/boosterPath.ts')).toContain(`export const turnLook = { rate: ${row('--rocket-booster-turn').def} };`);
  });

  /* Names in the source that are not tune values: what the package writes for itself, an easing (not a number), and a prefix a comment speaks of. */
  const NOT_TUNE = ['--booster-wear', '--rocket-stand-room', '--rocket-pill-ease', '--target-band-'];
  it('every property the package names has a row, and every row is a property the package reads', () => {
    const files = (readdirSync(join(root, 'src'), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => join('src', f));
    const seen = new Set<string>();
    for (const f of [...files, 'styles.css']) {
      const text = /tune(Dock)?\.ts$/.test(f) ? '' : read(f);
      for (const m of text.matchAll(/--(?:rocket|target|stars|moon|booster)-[a-z0-9-]+/g)) seen.add(m[0]);
    }
    // (the flight's and the sky's own are read in the table's file, by the names the first test lists)
    for (const [name] of ALL) seen.add(name);
    for (const name of ['--target-worlds', '--target-world']) seen.add(name);
    for (const name of NOT_TUNE) { expect(seen.has(name), name).toBe(true); seen.delete(name); }
    expect([...seen].sort()).toEqual(TUNE.map((r) => r.name).sort());
  });
});

describe('the tune table as a slider reads it', () => {
  const whole = (x: number) => Math.abs(x - Math.round(x)) < 1e-6;
  it('gives every row a group, one plain line, and a range whose steps reach its default and its far end', () => {
    expect(new Set(TUNE.map((r) => r.name)).size).toBe(TUNE.length);
    for (const r of TUNE) {
      expect(TUNE_GROUPS, r.name).toContain(r.group);
      expect(r.label, r.name).toMatch(/^[A-Z3][^\n]{3,74}[^.\s]$/);
      expect(r.step, r.name).toBeGreaterThan(0);
      expect(r.min, r.name).toBeLessThan(r.max);
      expect(r.def >= r.min && r.def <= r.max, r.name).toBe(true);
      // (a slider's steps are counted from its min)
      expect(whole((r.def - r.min) / r.step), `${r.name}: its default is on a step`).toBe(true);
      expect(whole((r.max - r.min) / r.step), `${r.name}: its max is on a step`).toBe(true);
      expect(tuneHeld(r, r.def), r.name).toBe(r.def);
      // (the row as the code reads it is the same row, less what only a slider needs)
      expect(r, r.name).toEqual({ ...tuneRow(r.name), step: r.step, label: r.label, unit: r.unit });
    }
    for (const g of TUNE_GROUPS) expect(TUNE.some((r) => r.group === g), g).toBe(true);
    // a group's rows are together, in the order of the groups
    const order = TUNE.map((r) => TUNE_GROUPS.indexOf(r.group)).filter((g, i, a) => g !== a[i - 1]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
    expect(tuneRow('--rocket-nothing')).toBeUndefined();
    expect(tuneRow('toString')).toBeUndefined();
  });

  it('holds a value as each kind of row says', () => {
    expect(tuneHeld(row('--rocket-pad-scale'), 5)).toBe(1);
    expect(tuneHeld(row('--rocket-pad-scale'), -5)).toBe(0.3);
    expect(tuneHeld(row('--rocket-band'), 1)).toBe(4);
    expect(tuneHeld(row('--rocket-band'), 900)).toBe(900);
    expect(tuneHeld(row('--rocket-size'), -3)).toBe(-3);
    expect([0.49, 0.5].map((x) => tuneHeld(row('--rocket-smooth'), x))).toEqual([0, 1]);
  });

  it('says which properties the planet has to be told of', () => {
    for (const r of TUNE) expect(tuneResnaps(r.name), r.name).toBe(/^--(target|moon)-/.test(r.name) || ['--rocket-echo', '--stars-pass', '--stars-meteor', '--rocket-pad-far', '--rocket-short-page'].includes(r.name));
    expect(TUNE.filter((r) => tuneResnaps(r.name)).length).toBeGreaterThan(50);
    expect(tuneResnaps('--rocket-flame')).toBe(false);
  });
});

/*
 * What a page carries. The rows are in three tables by who reads them, and every shipped value is written out beside them, so that a bundler can leave out
 * of a page the rows of code it has not loaded: the pad's stage and the planet are in a page's first code, the flight is not.
 */
describe('the tune table in a page', () => {
  const asked = (go: (n: (name: string, d: number) => number) => void) => { const names: string[] = []; go((name, d) => { names.push(name); return d; }); return names; };

  it('has each row in one table, the table of the reader that takes it', () => {
    const { flight, sky, own } = tuneNames();
    const all = [...flight, ...sky, ...own];
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(TUNE.map((r) => r.name).sort());
    expect(asked((n) => readTune(n, world())).sort()).toEqual([...flight].sort());
    expect(asked((n) => { readSky(n, { ...SKY }); readPageEnd(n, { ...PAGE_END }); readWorlds(n, { ...WORLD_SET }); }).sort()).toEqual([...sky].sort());
    // (what is left is read where it is used: the tests above hold each of those to its row)
    expect(own.length).toBe(71);
  });

  it('ships the values its rows have: what is written out is what a reader gets where nothing is set', async () => {
    // (the wreckage's look as the file has it, before any read has written to it)
    vi.resetModules();
    const first = await import('../src/core/tune');
    expect(first.debrisLook).toEqual({ tone: DEFAULTS.wreckTone, ring: DEFAULTS.strikeRing, hitInk: DEFAULTS.hitInk, lines: DEFAULTS.hitLines, lineLen: DEFAULTS.hitLineLen, pale: DEFAULTS.hitPale });
    const shipped = (_: string, d: number) => d, w = world();
    readTune(shipped, w);
    expect(w.tune).toEqual(DEFAULTS);
    expect(Object.keys(w.tune)).toEqual(Object.keys(DEFAULTS));
    const none = { day: NaN, moonShadow: NaN, echo: NaN, starPass: NaN, meteor: NaN };
    expect(readSky(shipped, none)).toEqual(SKY);
    expect(readPageEnd(shipped, { dayEdge: NaN, moonNight: NaN, padKeep: NaN })).toEqual(PAGE_END);
    expect(readWorlds(shipped, { on: NaN, pin: NaN })).toEqual(WORLD_SET);
    expect([row('--target-worlds').def, row('--target-world').def]).toEqual([WORLD_SET.on, WORLD_SET.pin]);
    for (const [key, name] of [['day', '--target-day'], ['moonShadow', '--target-moon-shadow'], ['echo', '--rocket-echo'], ['starPass', '--stars-pass'], ['meteor', '--stars-meteor']] as const) expect(row(name).def, name).toBe(SKY[key]);
    for (const [key, name] of [['dayEdge', '--target-day-edge'], ['moonNight', '--target-moon-night'], ['padKeep', '--target-pad-keep']] as const) expect(row(name).def, name).toBe(PAGE_END[key]);
  });

  it('keeps what only a slider needs out of the package: nothing under src imports the dock\'s table, and the tune has nothing to run when it loads', () => {
    const files = (readdirSync(join(root, 'src'), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('tuneDock.ts'));
    expect(files.filter((f) => /['"/]tuneDock['"]/.test(read(join('src', f))))).toEqual([]);
    // (a table or a shipped value made by a call, or read out of another table, stays in every page that loads this file)
    const text = read('src/core/tune.ts');
    for (const made of text.matchAll(/^(?:export )?const (\w+) = (.*)$/gm)) {
      const [, name, value] = made;
      if (/=>/.test(value)) continue;
      expect(value, name).toMatch(/^(\{|\[|-?[\d.]+[,;])/);
      expect(value, name).not.toMatch(/\w\(|\w\[/);
    }
  });
});

/* A cell of the README's table: an end the code does not hold a value to is only where the demo's slider stops, and is written in brackets. */
const cells = (r: TuneRow) => {
  const lo = r.hold === 'free' ? `(${r.min})` : `${r.min}`, hi = r.hold === 'range' || r.hold === 'switch' ? `${r.max}` : `(${r.max})`;
  return [`${r.def}${r.unit ?? ''}`, lo, hi, `${r.step}`];
};
describe('the README\'s tune table', () => {
  const text = read('README.md');
  const part = text.slice(text.indexOf('\n## Styling and tuning'), text.indexOf('\n## ', text.indexOf('\n## Styling and tuning') + 4));
  const lines = part.split('\n').filter((l) => l.startsWith('| `--'));
  const listed = lines.map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));

  it('lists every row of the code\'s table and nothing else, one property to a line', () => {
    expect(part).toContain('| property | default | min | max | step | |');
    const names = listed.map((c) => c[0].replace(/`/g, ''));
    expect(names.filter((n) => !byName.has(n)), 'in the README, not in the table').toEqual([]);
    expect(TUNE.map((r) => r.name).filter((n) => !names.includes(n)), 'in the table, not in the README').toEqual([]);
    expect(names.length).toBe(TUNE.length);
  });

  it('gives each its default, min, max and step as the code has them, and a line of words', () => {
    for (const c of listed) {
      const name = c[0].replace(/`/g, '');
      expect(c.length, name).toBe(6);
      expect(c.slice(1, 5), name).toEqual(cells(row(name)));
      expect(c[5].length, name).toBeGreaterThan(8);
    }
  });

  it('names no property anywhere that has no row', () => {
    const named = new Set([...text.matchAll(/--(?:rocket|target|stars|moon)-[a-z0-9-]+/g)].map((m) => m[0]));
    // (but the one it says is not in the table: the button's easing, which is not a number)
    expect([...named].filter((n) => !byName.has(n))).toEqual(['--rocket-pill-ease']);
  });
});

describe('the demo\'s dock (?tune)', () => {
  it('writes a value as the stylesheet needs it', () => {
    expect(shown(row('--rocket-flame'), 1.5)).toBe('1.5');
    expect(shown(row('--rocket-flame'), 0.30000000000000004)).toBe('0.3');
    expect(shown(row('--rocket-tower-dur'), 640)).toBe('640ms');
    expect(shown(row('--target-band-mix'), 70)).toBe('70%');
    expect(shown(row('--rocket-idle'), 30000)).toBe('30000');
  });

  it('copies only what was changed, as one :root block in the table\'s order', () => {
    expect(cssBlock(new Map())).toBe('');
    const set = new Map([['--target-light', '50'], ['--rocket-tower-dur', '640ms'], ['--rocket-flame', '1.5']]);
    expect(cssBlock(set)).toBe(':root {\n  --rocket-tower-dur: 640ms;\n  --rocket-flame: 1.5;\n  --target-light: 50;\n}\n');
  });

  it('says why the rocket would refuse a command, from what a host can see', () => {
    const pad = { phase: 'pad', lost: false, sats: false, asked: false, hit: false, menu: false, booster: true, still: false, grounded: false } as const;
    const orbit = { ...pad, phase: 'orbit' } as const;
    expect(cueWhy('launch', pad)).toBe('');
    expect(cueWhy('launch', orbit)).toBe('in flight');
    expect(cueWhy('launch', { ...pad, menu: true })).toBe('menu open');
    expect(cueWhy('launch', { ...pad, still: true })).toBe('reduced motion');
    expect(cueWhy('home', pad)).toBe('on the pad');
    expect(cueWhy('home', { ...pad, phase: 'climb' })).toBe('');
    expect(cueWhy('home', orbit)).toBe('');
    expect(cueWhy('home', { ...pad, phase: 'home' })).toBe('coming home');
    expect(cueWhy('home', { ...orbit, lost: true })).toBe('ship lost');
    expect(cueWhy('satellites', pad)).toBe('on the pad');
    expect(cueWhy('satellites', { ...pad, phase: 'climb' })).toBe('');
    expect(cueWhy('satellites', { ...orbit, asked: true })).toBe('asked');
    expect(cueWhy('satellites', { ...orbit, sats: true })).toBe('already out');
    expect(cueWhy('satellites', { ...orbit, booster: false })).toBe('no booster');
    // (rocks thrown at a batch: how many are left cannot be seen, so neither is said to be refused)
    expect(cueWhy('satellites', { ...orbit, sats: true, hit: true })).toBe('');
    expect(cueWhy('rocks', { ...orbit, sats: true, hit: true })).toBe('');
    expect(cueWhy('rocks', orbit)).toBe('no satellites');
    expect(cueWhy('rocks', { ...orbit, sats: true })).toBe('');
    expect(cueWhy('rocks', { ...pad, phase: 'climb', sats: true })).toBe('orbit only');
    expect(cueWhy('rocks', { ...orbit, sats: true, lost: true })).toBe('ship lost');
    expect(cueWhy('barge', pad)).toBe('');
    expect(cueWhy('barge', orbit)).toBe('');
    expect(cueWhy('barge', { ...pad, booster: false })).toBe('no booster');
  });

  it('says a grounded rocket is grounded: on its pad it launches nothing, and out it is asked for nothing new on its way home', () => {
    const pad = { phase: 'pad', lost: false, sats: false, asked: false, hit: false, menu: false, booster: true, still: false, grounded: true } as const;
    const orbit = { ...pad, phase: 'orbit' } as const;
    expect(cueWhy('launch', pad)).toBe('grounded');
    expect(cueWhy('barge', pad)).toBe('grounded');
    // (what comes first is what would hold it anyway)
    expect(cueWhy('launch', { ...pad, menu: true })).toBe('menu open');
    expect(cueWhy('launch', { ...pad, still: true })).toBe('reduced motion');
    expect(cueWhy('barge', { ...pad, booster: false })).toBe('no booster');
    expect(cueWhy('home', pad)).toBe('on the pad');
    expect(cueWhy('satellites', pad)).toBe('on the pad');
    expect(cueWhy('rocks', pad)).toBe('on the pad');
    // out: a flight home may still be asked for (it is on its way to one), nothing else
    for (const phase of ['climb', 'orbit'] as const) {
      expect(cueWhy('home', { ...pad, phase })).toBe('');
      expect(cueWhy('satellites', { ...pad, phase })).toBe('grounded');
      expect(cueWhy('rocks', { ...pad, phase, sats: true })).toBe('grounded');
    }
    expect(cueWhy('barge', orbit)).toBe('');
    expect(cueWhy('launch', orbit)).toBe('in flight');
    expect(cueWhy('home', { ...orbit, lost: true })).toBe('ship lost');
    expect(cueWhy('satellites', { ...pad, phase: 'home' })).toBe('coming home');
    expect(cueWhy('rocks', { ...pad, phase: 'home', sats: true })).toBe('orbit only');
  });

  it('shows a moment with its reason where it carries one', () => {
    expect(moment('liftoff')).toBe('liftoff');
    expect(moment('heading-home', 'grounded')).toBe('heading-home (grounded)');
  });
});
