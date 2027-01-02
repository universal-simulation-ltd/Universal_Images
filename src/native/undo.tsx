import { useEffect, useRef } from 'react'
import { UndoChip, useUndo } from '@unisim/sdk'
import { useNT } from './strings'

// "Delete offers Undo" (BRANDING.md ▸ "A deletable row swipes: delete one way,
// a second action the other"): a picture swiped out of the grid can be put
// back for six seconds, with its edits. The countdown is the SDK phone
// kit's `useUndo`, the bar its `<UndoChip>` (swiped any way, it goes early).
//
// It lives with the phone chrome, not with the grid, because the grid can go
// with the picture: taking the last one out closes the grid's page and opens
// the landing page, and the Undo has to outlast that.

export interface UndoOffer {
  /** The picture's name, for "Removed …". */
  name: string
  /** Put it back. */
  restore: () => void
  /** The Undo has gone without being used (timed out, or the next one came): free what it kept. */
  forget?: () => void
}

let offerTo: ((offer: UndoOffer) => void) | null = null

/** A row has gone: offer it back (a no-op until the toast is mounted). */
export function offerUndo(offer: UndoOffer): void {
  if (offerTo) offerTo(offer)
  else offer.forget?.()
}

/** Mounted once, with the phone chrome. */
export function UndoToast() {
  const t = useNT()
  const restored = useRef(new WeakSet<UndoOffer>())
  const undo = useUndo<UndoOffer>((offer) => {
    restored.current.add(offer)
    offer.restore()
  })
  const live = useRef(undo)
  live.current = undo
  useEffect(() => {
    offerTo = (offer) => live.current.deleted(offer)
    return () => {
      offerTo = null
    }
  }, [])
  // An offer that leaves without its Undo (six seconds up, or replaced by the
  // next) is forgotten: the picture's preview and snapshots are freed then.
  const shown = useRef<UndoOffer | null>(null)
  useEffect(() => {
    const was = shown.current
    if (was && was !== undo.item && !restored.current.has(was)) was.forget?.()
    shown.current = undo.item
  }, [undo.item])
  if (!undo.item) return null
  return (
    <UndoChip
      of={undo.item}
      onUndo={() => void undo.undo()}
      onDismiss={undo.dismiss}
      onHold={undo.hold}
      // Over the grid's page, which stays open when a picture is taken out,
      // and under any sheet over it (the kit stacks from 1200, two apart).
      style={{ zIndex: 1201 }}
    >
      {t('app.removed_named', { name: undo.item.name })}
    </UndoChip>
  )
}
