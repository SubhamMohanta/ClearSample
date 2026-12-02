import type { OfferStatus } from "@/generated/prisma/enums";
import type { LicensingRequest, Offer } from "@/hooks/use-licensing";
import { formatPrice } from "@/lib/money";

export const LICENSE_TYPE_LABELS = { NON_EXCLUSIVE: "Non-exclusive", EXCLUSIVE: "Exclusive" } as const;

const OFFER_STATUS: Record<OfferStatus, { label: string; className: string }> = {
  PENDING: { label: "Open · awaiting reply", className: "bg-signal-yellow text-on-signal" },
  ACCEPTED: { label: "Accepted", className: "bg-ink text-surface" },
  REJECTED: { label: "Closed", className: "text-muted" },
  SUPERSEDED: { label: "Replaced by a newer offer", className: "text-muted" },
};

export function formatDateTime(value: string): string {
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

/**
 * The negotiation, oldest first: the producer's original proposal, then every
 * offer and counteroffer. Offers carry a price and terms; the license type
 * is set once, on the request, and applies to every offer.
 */
export function OfferThread({ request, offers }: { request: LicensingRequest; offers: Offer[] }) {
  const licenseType = LICENSE_TYPE_LABELS[request.requestedLicenseType];

  return (
    <section aria-labelledby="offer-thread-title" className="space-y-3">
      <h2 id="offer-thread-title" className="caps">
        Negotiation
      </h2>
      <ol className="space-y-3">
        <li className="border-2 border-ink">
          <ThreadHeader
            who={`Producer · ${request.producer.displayName}`}
            what="Original request"
            when={request.createdAt}
          />
          <div className="space-y-2 p-4">
            <ThreadFacts amount={formatPrice(request.proposedPriceMinor, request.currency)} licenseType={licenseType} />
            <p className="text-sm whitespace-pre-line">{request.intendedUsage}</p>
          </div>
        </li>

        {offers.map((offer, index) => {
          const fromRightsHolder = offer.createdBy.role === "RIGHTS_HOLDER";
          const status = OFFER_STATUS[offer.status];
          return (
            <li key={offer.id} className="border-2 border-ink">
              <ThreadHeader
                who={`${fromRightsHolder ? "Rights holder" : "Producer"} · ${offer.createdBy.name}`}
                what={fromRightsHolder ? `Offer ${index + 1}` : `Counteroffer ${index + 1}`}
                when={offer.createdAt}
              />
              <div className="space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <ThreadFacts amount={formatPrice(offer.amountMinor, request.currency)} licenseType={licenseType} />
                  <span className={`border border-ink px-1.5 py-0.5 font-data text-[0.6875rem] uppercase ${status.className}`}>
                    {status.label}
                  </span>
                </div>
                <p className="text-sm whitespace-pre-line">{offer.terms}</p>
                {offer.respondedAt ? (
                  <p className="font-data text-xs text-muted">Settled {formatDateTime(offer.respondedAt)}</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      {offers.length === 0 ? (
        <p className="text-sm text-muted">No offers yet. The rights holder answers the original request first.</p>
      ) : null}
    </section>
  );
}

function ThreadHeader({ who, what, when }: { who: string; what: string; when: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-ink bg-default px-4 py-2">
      <p className="caps">
        {what} <span className="font-normal text-muted">· {who}</span>
      </p>
      <time dateTime={when} className="font-data text-xs text-muted">
        {formatDateTime(when)}
      </time>
    </div>
  );
}

function ThreadFacts({ amount, licenseType }: { amount: string; licenseType: string }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 font-data text-sm">
      <span>{amount}</span>
      <span className="text-muted">{licenseType}</span>
    </p>
  );
}
