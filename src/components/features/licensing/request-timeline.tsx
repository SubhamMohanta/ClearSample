import { isTerminalStatus } from "@/modules/licensing/state-machine";
import type { LicensingRequest, Offer } from "@/hooks/use-licensing";
import { formatDateTime } from "./offer-thread";

type TimelineEvent = { at: string; label: string; tone?: "done" | "next" };

/**
 * Key moments of a request, built from the dates the API returns (creation,
 * each offer, the license, the last update). The API does not expose a full
 * status-change history to participants, so steps without a date (such as
 * the moment the review started) are not invented here.
 */
export function buildTimeline(request: LicensingRequest, offers: Offer[]): TimelineEvent[] {
  const events: TimelineEvent[] = [{ at: request.createdAt, label: "Request sent" }];

  for (const offer of offers) {
    events.push({
      at: offer.createdAt,
      label: offer.createdBy.role === "RIGHTS_HOLDER" ? "Offer from the rights holder" : "Counteroffer from the producer",
    });
  }

  if (request.license) {
    events.push({ at: request.license.issuedAt, label: "Approved · license issued", tone: "done" });
  } else if (request.status === "REJECTED") {
    events.push({ at: request.updatedAt, label: "Rejected by the rights holder", tone: "done" });
  } else if (request.status === "CANCELLED") {
    events.push({ at: request.updatedAt, label: "Cancelled by the producer", tone: "done" });
  } else if (request.status === "EXPIRED") {
    events.push({ at: request.expiresAt, label: "Expired · nobody acted in time", tone: "done" });
  } else if (!isTerminalStatus(request.status)) {
    events.push({ at: request.expiresAt, label: "Expires if nobody acts by then", tone: "next" });
  }

  return events.sort((a, b) => a.at.localeCompare(b.at));
}

export function RequestTimeline({ request, offers }: { request: LicensingRequest; offers: Offer[] }) {
  const events = buildTimeline(request, offers);

  return (
    <section aria-labelledby="timeline-title" className="space-y-3">
      <h2 id="timeline-title" className="caps">
        Timeline
      </h2>
      <ol className="border-s-2 border-ink">
        {events.map((event) => (
          <li key={`${event.at}-${event.label}`} className="relative ps-5 pb-4 last:pb-0">
            <span
              aria-hidden="true"
              className={`absolute top-1 -start-[7px] size-3 border-2 border-ink ${
                event.tone === "next" ? "bg-surface" : event.tone === "done" ? "bg-ink" : "bg-signal-yellow"
              }`}
            />
            <p className="text-sm">{event.label}</p>
            <time dateTime={event.at} className="font-data text-xs text-muted">
              {formatDateTime(event.at)}
            </time>
          </li>
        ))}
      </ol>
    </section>
  );
}
