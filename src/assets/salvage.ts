/**
 * The salvage: a panel of a broken satellite drifts past, the ship turns a little toward it, reaches out with the arm, grips it and draws it in to
 * the hatch; or the claw closes on nothing and it folds away. Tables and curves as the design pack gave them, without the pack's other half (the
 * ship's dodge, which is not drawn here). rocketParts3d runs them; flight/sats says when and keeps the panel out of the swarm meanwhile.
 */
// Window and swarm +Y down. Arm-root +Y toward the nose. All clocks in ms.
type Keys = readonly (readonly number[])[];

export function debrisEase(ms: number, from: number, to: number): number {
  const u = Math.max(0, Math.min(1, (ms - from) / (to - from)));
  return u * u * (3 - 2 * u);
}

export function debrisAt(keys: Keys, ms: number, column = 1, linear = false): number {
  for (let i = 1; i < keys.length; ++i) {
    const b = keys[i]!;
    if (ms <= b[0]!) {
      const a = keys[i - 1]!;
      const s = linear ? Math.max(0, (ms - a[0]!) / (b[0]! - a[0]!)) : debrisEase(ms, a[0]!, b[0]!);
      return a[column]! + (b[column]! - a[column]!) * s;
    }
  }
  return keys[keys.length - 1]![column]!;
}

// ms, heading delta in degrees, hatchK, depK, target weight, prong radians.
// Mirror heading when reaching to the left. Leave the hull roll alone.
export const salvage = {
  keys: [
    [    0,  0, 0, 0, 0, 0],
    [ 1300, 11, 1, 0, 0, 0],
    [ 1620, 11, 1, 0, 0, 0],
    [ 3820, 11, 1, 1, 0, 0.53],
    [ 4280, 11, 1, 1, 1, 0.53],
    [ 4460, 11, 1, 1, 1, 0.04],
    [ 4690, 11, 1, 1, 1, 0.04],
    [ 6310,  3, 1, 1, 0, 0.04],
    [ 6480,  3, 1, 1, 0, 0.5],
    [ 7400,  3, 1, 1, 0, 0.5],
    [ 9400,  0, 1, 0, 0, 0],
    [10500,  0, 0, 0, 0, 0],
  ],
  // Arm-root coordinates. Carry to the open throat, release down the centre.
  standbyX: 10, standbyY: 10, releaseX: 0.8, releaseY: 15, insideY: -2,
  closingMs: 4280, gripMs: 4460, drawMs: 4690, letGoMs: 6480, insideMs: 7400,
  minLifeMs: 16000, maxRelativePxS: 12, tolerancePx: 1.4,
  // On a miss, retreat to standby instead of carrying anything.
  // ms, target weight, prong radians, depK, hatchK, heading delta.
  miss: [
    [4460, 1, 0.04, 1, 1, 11],
    [5030, 0, 0.40, 1, 1,  9],
    [7030, 0, 0,    0, 1,  0],
    [8130, 0, 0,    0, 0,  0],
  ],
} as const;

// The prongs rotate about their own centres. Solve for their actual midpoint,
// measured from the elbow. The unmodified link has nominal length 9.5.
export function gripLink(openRad: number): number {
  return 7.5 + 0.75 + 0.75 * Math.cos(openRad);
}

export function canGrip(dx: number, dy: number, dz: number, speedPxS: number): boolean {
  return speedPxS <= salvage.maxRelativePxS &&
    dx * dx + dy * dy + dz * dz <= salvage.tolerancePx * salvage.tolerancePx;
}

// Clock resets on a real scroll, a stow request, loss of park or a call home.
// ms, remaining heading, remaining depK, remaining hatchK, claw opening (rad).
export const abandon = [
  [  0, 1, 1, 1, 0],
  [ 90, 1, 1, 1, 0.48],
  [450, 0, 0, 1, 0],
  [750, 0, 0, 0, 0],
] as const;

// Bow clear of the arm on the camera side before entering the narrow lip.
// Returns the offset in arm-root units, along the plane's local +Z.
export function deliveryDepth(ms: number): number {
  const k = debrisEase(ms, salvage.letGoMs, salvage.insideMs);
  return 2.4 * 4 * k * (1 - k);
}
