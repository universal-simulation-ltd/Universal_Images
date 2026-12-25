// Rotating and flipping a picture: the arithmetic only, with no imports, so
// `scripts/orient.test.mjs` can load it under Node.

export type TurnOp = 'left' | 'right' | 'flipH' | 'flipV'

/** Flipped left to right first (if `flipped`), then `quarters` turns clockwise. */
export interface Turn {
  quarters: 0 | 1 | 2 | 3
  flipped: boolean
}

export const NO_TURN: Turn = { quarters: 0, flipped: false }

const quarter = (n: number) => (((n % 4) + 4) % 4) as Turn['quarters']

/** `turn` followed by one more press of a button, as seen on screen. */
export function addTurn(turn: Turn, op: TurnOp): Turn {
  const { quarters, flipped } = turn
  if (op === 'right') return { quarters: quarter(quarters + 1), flipped }
  if (op === 'left') return { quarters: quarter(quarters - 1), flipped }
  // A flip after a rotation is the opposite rotation after a flip.
  if (op === 'flipH') return { quarters: quarter(-quarters), flipped: !flipped }
  return { quarters: quarter(2 - quarters), flipped: !flipped }
}

export function isUnturned(turn: Turn): boolean {
  return turn.quarters === 0 && !turn.flipped
}

export const swapsSides = (op: TurnOp) => op === 'left' || op === 'right'

/** Where a rectangle on a `width` × `height` picture lands after `op`. */
export function turnRect<T extends { x: number; y: number; width: number; height: number }>(
  rect: T,
  op: TurnOp,
  width: number,
  height: number
): T {
  if (op === 'right') return { ...rect, x: height - rect.y - rect.height, y: rect.x, width: rect.height, height: rect.width }
  if (op === 'left') return { ...rect, x: rect.y, y: width - rect.x - rect.width, width: rect.height, height: rect.width }
  if (op === 'flipH') return { ...rect, x: width - rect.x - rect.width }
  return { ...rect, y: height - rect.y - rect.height }
}

/** Shrink or grow a rectangle with its picture, staying on whole pixels. */
export function scaleRect<T extends { x: number; y: number; width: number; height: number }>(rect: T, k: number): T {
  if (k === 1) return rect
  return {
    ...rect,
    x: Math.round(rect.x * k),
    y: Math.round(rect.y * k),
    width: Math.max(1, Math.round(rect.width * k)),
    height: Math.max(1, Math.round(rect.height * k))
  }
}
