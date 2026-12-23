/**
 * An error whose message is this app's own, already in the person's language,
 * so it can go on screen as it is.
 *
 * Everything else that gets thrown (a library, the browser's own "Failed to
 * fetch") speaks English, whatever the app's language.
 */
export class AppError extends Error {}

/**
 * What to show for `err` when it stands on its own: our own words when it is
 * ours, `fallback` when it is not. The foreign message goes to the console.
 */
export function errorText(err: unknown, fallback: string): string {
  if (err instanceof AppError && err.message) return err.message
  console.error(err)
  return fallback
}
