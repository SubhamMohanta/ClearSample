"use client";

import { AudioLines, FileAudio, Pause, Play } from "lucide-react";
import { useRef, useState } from "react";
import { formatDuration, getPlayableUrl } from "@/lib/audio";

type AudioPreviewBarProps = {
  title: string;
  previewFileReference: string | null | undefined;
  /** Only present for the sample's owner and admins; used when no preview exists. */
  audioFileReference?: string | null;
  /** Length stored with the sample, shown before the file's own metadata loads. */
  durationSeconds?: number | null;
  /** One-line version for catalogue cards. */
  compact?: boolean;
};

/**
 * Plays a sample's preview when there is a real file URL, and says so plainly
 * when there isn't.
 *
 * Uploads and file storage are not implemented in the backend yet, so today
 * every sample lands in one of the two "not available" states. Once storage
 * returns playable URLs, the player below works without code changes.
 */
export function AudioPreviewBar({
  title,
  previewFileReference,
  audioFileReference,
  durationSeconds,
  compact = false,
}: AudioPreviewBarProps) {
  const reference = previewFileReference || audioFileReference || null;
  const playableUrl = getPlayableUrl(reference);

  if (!playableUrl) {
    return <UnavailablePreview reference={reference} durationSeconds={durationSeconds} compact={compact} />;
  }

  return (
    <Player
      key={playableUrl}
      url={playableUrl}
      title={title}
      durationSeconds={durationSeconds}
      compact={compact}
    />
  );
}

function UnavailablePreview({
  reference,
  durationSeconds,
  compact,
}: {
  reference: string | null;
  durationSeconds?: number | null;
  compact: boolean;
}) {
  const heading = reference ? "Preview file not yet uploaded" : "No preview available";
  const detail = reference
    ? "A file reference is recorded, but audio storage isn't connected yet, so it can't be played."
    : "The rights holder hasn't added a preview file for this sample.";

  if (compact) {
    return (
      <p className="flex items-center gap-2 border-2 border-dashed border-ink px-3 py-2 text-xs text-muted">
        <FileAudio aria-hidden="true" className="size-4 shrink-0" />
        {heading}
      </p>
    );
  }

  return (
    <div role="status" className="space-y-2 border-2 border-dashed border-ink p-4">
      <p className="flex items-center gap-2 caps">
        <FileAudio aria-hidden="true" className="size-4 shrink-0" />
        {heading}
      </p>
      <p className="text-sm text-muted">{detail}</p>
      <dl className="flex flex-wrap gap-x-6 gap-y-1 font-data text-xs text-muted">
        {reference ? (
          <div className="flex min-w-0 gap-2">
            <dt>File reference</dt>
            <dd className="truncate text-foreground">{reference}</dd>
          </div>
        ) : null}
        {durationSeconds ? (
          <div className="flex gap-2">
            <dt>Length</dt>
            <dd className="text-foreground">{formatDuration(durationSeconds)}</dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}

function Player({
  url,
  title,
  durationSeconds,
  compact,
}: {
  url: string;
  title: string;
  durationSeconds?: number | null;
  compact: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number | null>(durationSeconds ?? null);
  const [hasError, setError] = useState(false);

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      try {
        await audio.play();
      } catch {
        setError(true);
      }
    } else {
      audio.pause();
    }
  };

  if (hasError) {
    return (
      <p role="status" className="flex items-center gap-2 border-2 border-dashed border-ink px-3 py-2 text-xs text-muted">
        <FileAudio aria-hidden="true" className="size-4 shrink-0" />
        The preview couldn&apos;t be loaded.
      </p>
    );
  }

  return (
    <div className={`flex items-center gap-3 border-2 border-ink ${compact ? "p-2" : "p-3"}`}>
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => {
          const value = event.currentTarget.duration;
          if (Number.isFinite(value)) setDuration(value);
        }}
        onError={() => setError(true)}
      />
      <button
        type="button"
        onClick={() => void toggle()}
        aria-label={isPlaying ? `Pause preview of ${title}` : `Play preview of ${title}`}
        className="flex size-9 shrink-0 items-center justify-center bg-ink text-surface outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
      >
        {isPlaying ? <Pause aria-hidden="true" className="size-4" /> : <Play aria-hidden="true" className="size-4" />}
      </button>
      {compact ? null : <AudioLines aria-hidden="true" className="size-4 shrink-0 text-muted" />}
      <input
        type="range"
        min={0}
        max={duration ?? 0}
        step={0.1}
        value={Math.min(currentTime, duration ?? 0)}
        disabled={!duration}
        aria-label={`Seek within preview of ${title}`}
        aria-valuetext={`${formatDuration(currentTime)} of ${formatDuration(duration)}`}
        onChange={(event) => {
          const audio = audioRef.current;
          if (audio) audio.currentTime = Number(event.target.value);
        }}
        className="h-1 min-w-0 flex-1 cursor-pointer accent-[var(--ink)]"
      />
      <span className="shrink-0 font-data text-xs text-muted">
        {formatDuration(currentTime)} / {formatDuration(duration)}
      </span>
    </div>
  );
}
