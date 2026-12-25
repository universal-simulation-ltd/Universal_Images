// "Keep under this file size": quality goes first, then the picture's size, and
// an impossible limit is owned up to.
//
//   npm run test:fit-size

import assert from 'node:assert/strict'
import { encodeUnder } from '../src/lib/fitSize.ts'

// A pretend encoder: bytes grow with the pixels and with the quality.
const encode = async (w, h, q) => ({ size: Math.round(w * h * q) + 200 })
const base = { encode, width: 1000, height: 1000, quality: 0.85, lossy: true }

const roomy = await encodeUnder({ ...base, maxBytes: 900_000 })
assert.deepEqual([roomy.width, roomy.fits, roomy.blob.size], [1000, true, 850_200])

const quality = await encodeUnder({ ...base, maxBytes: 700_000 })
assert.equal(quality.width, 1000, 'quality alone is enough, so the size stays')
assert.ok(quality.blob.size <= 700_000 && quality.blob.size > 650_000, `close under: ${quality.blob.size}`)

const shrunk = await encodeUnder({ ...base, maxBytes: 100_000 })
assert.ok(shrunk.fits && shrunk.blob.size <= 100_000 && shrunk.width < 1000)
assert.equal(shrunk.width, shrunk.height, 'the shape is kept')

const png = await encodeUnder({ ...base, lossy: false, maxBytes: 100_000 })
assert.ok(png.fits && png.width < 1000)

const impossible = await encodeUnder({ ...base, maxBytes: 100 })
assert.equal(impossible.fits, false)

console.log('fit size: ok')
