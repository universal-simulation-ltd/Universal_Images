import { useEffect, useRef } from 'react'
import { revealExpanded } from '@unisim/sdk'
import { useNT } from '../../native/strings'

/**
 * The images "Download all" could not save. The rest are in the ZIP. Same look
 * as `LoadErrorNotice`, but beside the button that was pressed.
 */
export default function BatchSkippedNotice({ names, onDismiss }: { names: string[]; onDismiss: () => void }) {
  const t = useNT()
  const ref = useRef<HTMLDivElement>(null)

  // The export card is the last thing in its column, so this can open below the
  // fold. `useRevealOnOpen` only acts within seconds of a click, and a big batch
  // takes longer than that.
  useEffect(() => {
    if (ref.current) revealExpanded(ref.current)
  }, [names])

  return (
    <div
      ref={ref}
      role="alert"
      data-batch-skipped
      className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="mt-px">⚠</span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{t('app.batch_skipped')}</p>
          {/* Keyed by position: two images can share a name. */}
          <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto text-amber-800 dark:text-amber-300">
            {names.map((name, i) => (
              <li key={i} className="break-words">{name}</li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t('app.dismiss')}
          className="shrink-0 rounded px-1.5 text-amber-700 hover:bg-amber-100 hover:text-amber-900 dark:text-amber-300 dark:hover:bg-amber-900/40 dark:hover:text-amber-100 transition-colors"
        >
          <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
            <path d="m4 4 8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>
    </div>
  )
}
