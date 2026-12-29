/** Speeds in percent of the exam speed, at which a repetition takes its minimum time. */
export const NAMED_SPEEDS = [
  { speed: 50, name: 'Lerngeschwindigkeit', pace: 2 },
  { speed: 67, name: 'Übungsgeschwindigkeit', pace: 1.5 },
  { speed: 100, name: 'Prüfungsgeschwindigkeit', pace: 1 },
]
export const MIN_SPEED = 50
export const MAX_SPEED = 100
const SNAP_DISTANCE = 3

export function speedName(speed: number): string | undefined {
  return NAMED_SPEEDS.find((s) => s.speed === speed)?.name
}

/** Moves a speed that is close to a named one onto it. */
export function snapSpeed(speed: number): number {
  return NAMED_SPEEDS.find((s) => Math.abs(s.speed - speed) <= SNAP_DISTANCE)?.speed ?? speed
}

/** Factor for the time of a repetition. Named speeds have an exact one, for example 1.5 for 67 %. */
export function paceOf(speed: number): number {
  return NAMED_SPEEDS.find((s) => s.speed === speed)?.pace ?? 100 / speed
}
