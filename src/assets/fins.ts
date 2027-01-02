// ms on the scripted return clock. Turn = clockwise degrees per second.
export const lookAheadMs = 118
export const halfSampleMs = 8
export const finAzimuth = [0,180,-90,90] as const // right, left, front, back

// ms relative to burn cue, maximum deflection in degrees
export const authority = [
  [-480,18],[-315,20],[-190,28],[-105,34],[-55,33],[0,25],
  [120,14],[265,6],[440,0]
] as const
export const startupMs = [32,210] as const
export const rateDeadband = 4
export const rateScale = 112

function ease(k: number): number {
  const u = Math.min(1,Math.max(0,k))
  return u*u*(3-2*u)
}
export function authorityDeg(msToBurn: number): number {
  const t = -msToBurn
  let i=1
  while (i<authority.length-1 && authority[i]![0]<t) i++
  const a=authority[i-1]!, b=authority[i]!
  return a[1]+(b[1]-a[1])*ease((t-a[0])/(b[0]-a[0]))
}
// Pass the existing angleAt (seconds in, degrees out). Exclude click spin.
export function futureRate(angleAt: (s:number)=>number, ms: number, durationMs: number): number {
  const l=Math.max(0,Math.min(durationMs,ms+lookAheadMs-halfSampleMs))
  const h=Math.max(0,Math.min(durationMs,ms+lookAheadMs+halfSampleMs))
  return h<=l ? 0 : (angleAt(h*.001)-angleAt(l*.001))*1000/(h-l)
}
export function finDemand(rate: number, ms: number, burnMs: number): number {
  const air=ease((ms-startupMs[0])/(startupMs[1]-startupMs[0]))
  const speed=Math.max(0,Math.abs(rate)-rateDeadband)
  return -Math.sign(rate)*air*authorityDeg(burnMs-ms)*Math.tanh(speed/rateScale)
}
// Final local X rotation in degrees, including retraction. Apply fold attenuation once.
export function finAngle(tilt: number, index: 0|1|2|3, rollDeg: number, fold: number): number {
  return tilt*Math.cos((finAzimuth[index]+rollDeg)*Math.PI/180)*(1-fold)
}
