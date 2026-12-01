/**
 * A single strip with the one rule everyone must know before using the tool,
 * plus a yellow cell saying the catalogue is open without an account.
 */
export function NoticeStrip() {
  return (
    <div className="grid border-b-2 border-ink md:grid-cols-[1fr_auto]">
      <p className="px-5 py-6 caps text-sm sm:px-8">
        Silence is not consent.
        <br />
        <span className="text-muted">Only an approved request creates a license.</span>
      </p>
      <p className="flex items-end justify-between gap-8 border-t-2 border-ink bg-signal-yellow px-5 py-6 caps text-on-signal sm:px-8 md:min-w-72 md:border-s-2 md:border-t-0">
        Browse without
        <br />
        an account
        <span aria-hidden="true" className="size-3 rounded-full bg-on-signal" />
      </p>
    </div>
  );
}
