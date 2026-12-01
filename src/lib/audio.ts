/**
 * Decides whether a stored file reference can be played in the browser.
 *
 * Samples store a *reference* to an audio file (for example
 * "samples/abc/preview.mp3"), not the file itself. Until a storage backend
 * serves those files, a bare reference has no URL to play. Only these count
 * as playable:
 *   - absolute http(s) URLs
 *   - root-relative paths on this site ("/media/preview.mp3")
 * Everything else (storage keys, "s3://..." and so on) returns null, so the
 * UI says the file isn't available instead of pretending to play it.
 */
export function getPlayableUrl(reference: string | null | undefined): string | null {
  const value = reference?.trim();
  if (!value) return null;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

/** 75 → "1:15". Unknown or invalid durations render as "–:––". */
export function formatDuration(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return "–:––";
  }
  const whole = Math.floor(totalSeconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
