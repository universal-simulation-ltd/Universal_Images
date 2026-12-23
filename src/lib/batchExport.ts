// The files behind "Download all as .zip": a name each, and no single image
// able to stop the rest. No imports, so `scripts/collage.test.mjs` can load it
// under Node.

/**
 * `name`, or `name (2)`, `name (3)`… before the extension when it is already
 * taken. A ZIP keeps only the last file given a name, so two images that come
 * out the same would become one. Case is ignored because Windows and macOS
 * ignore it: "Photo.jpg" and "photo.jpg" would overwrite each other on
 * extraction. Adds the result to `taken`.
 */
export function uniqueFilename(name: string, taken: Set<string>): string {
  const key = (s: string) => s.normalize('NFC').toLowerCase()
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  let unique = name
  for (let n = 2; taken.has(key(unique)); n++) unique = `${stem} (${n})${ext}`
  taken.add(key(unique))
  return unique
}

/**
 * Encode each image in turn. One that fails is skipped and its name returned
 * in `skipped`, so the others are still saved.
 */
export async function encodeBatch<T extends { name: string }>(
  images: T[],
  encode: (image: T) => Promise<{ name: string; blob: Blob }>
): Promise<{ files: { name: string; blob: Blob }[]; skipped: string[] }> {
  const taken = new Set<string>()
  const files: { name: string; blob: Blob }[] = []
  const skipped: string[] = []
  for (const image of images) {
    try {
      const { name, blob } = await encode(image)
      files.push({ name: uniqueFilename(name, taken), blob })
    } catch (err) {
      console.warn('Skipping image in batch export', image.name, err)
      skipped.push(image.name)
    }
  }
  return { files, skipped }
}
