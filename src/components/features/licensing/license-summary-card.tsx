"use client";

import { Button } from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { Download, Printer } from "lucide-react";
import NextLink from "next/link";
import { useRef } from "react";
import { VerificationBadge } from "@/components/ui/verification-badge";
import type { LicensingRequest } from "@/hooks/use-licensing";
import { formatPrice } from "@/lib/money";
import { ROUTES } from "@/lib/routes";
import { formatDateTime, LICENSE_TYPE_LABELS } from "./offer-thread";

export const LICENSE_DISCLAIMER =
  "ClearSample records the licensing workflow between these parties. It is not legal advice, and " +
  "this record does not on its own prove who owns the rights or form a legally sufficient agreement.";

/**
 * An issued license: what was agreed, for which sample, between whom, and when.
 *
 * "Print / Save summary" prints only this card (choose "Save as PDF" in the
 * print dialog to keep a file). "Download record" fetches the plain-text
 * license record the API generates from the stored license.
 */
export function LicenseSummaryCard({ request }: { request: LicensingRequest }) {
  const cardRef = useRef<HTMLElement>(null);
  const license = request.license;
  if (!license) return null;

  const printThisCard = () => {
    const card = cardRef.current;
    if (!card) return;
    // globals.css hides the rest of the page while printing and, with these
    // markers, every other license card too.
    card.setAttribute("data-print-target", "");
    document.body.setAttribute("data-printing", "");
    const cleanUp = () => {
      card.removeAttribute("data-print-target");
      document.body.removeAttribute("data-printing");
      window.removeEventListener("afterprint", cleanUp);
    };
    window.addEventListener("afterprint", cleanUp);
    window.print();
  };

  const titleId = `license-${license.id}`;

  return (
    <article ref={cardRef} aria-labelledby={titleId} className="license-card border-2 border-ink bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-ink bg-ink px-4 py-2 text-surface">
        <p className="caps">License record</p>
        <p className="font-data text-xs">{license.id}</p>
      </div>

      <div className="space-y-5 p-4 sm:p-5">
        <div className="space-y-1">
          <h3 id={titleId} className="text-display text-3xl">
            <NextLink href={ROUTES.sample(request.sample.id)} className="hover:underline focus-visible:underline">
              {request.sample.title}
            </NextLink>
          </h3>
          <p className="font-data text-xs text-muted">Issued {formatDateTime(license.issuedAt)}</p>
        </div>

        <dl className="grid border-s-2 border-t-2 border-ink sm:grid-cols-3">
          <Fact label="Agreed price">
            <span className="font-data text-lg">{formatPrice(license.agreedPriceMinor, license.currency)}</span>
          </Fact>
          <Fact label="License type">{LICENSE_TYPE_LABELS[license.licenseType]}</Fact>
          <Fact label="Status">{license.status === "ACTIVE" ? "Active" : "Revoked"}</Fact>
          <Fact label="Licensor (rights holder)">
            <span className="block">{request.sample.rightsHolder.organizationName}</span>
            <VerificationBadge status={request.sample.rightsHolder.verificationStatus} />
          </Fact>
          <Fact label="Licensee (producer)">{request.producer.displayName}</Fact>
          <Fact label="Request">
            <span className="font-data text-xs break-all">{request.id}</span>
          </Fact>
        </dl>

        <div className="space-y-1">
          <p className="caps text-muted">Intended use</p>
          <p className="text-sm whitespace-pre-line">{request.intendedUsage}</p>
        </div>
        <div className="space-y-1">
          <p className="caps text-muted">Agreed terms</p>
          <p className="border-2 border-ink p-3 text-sm whitespace-pre-line">{license.licenseTerms}</p>
        </div>

        <p className="border-s-4 border-signal-yellow ps-3 text-xs">{LICENSE_DISCLAIMER}</p>

        <div className="no-print flex flex-wrap gap-3">
          <Button variant="secondary" onPress={printThisCard}>
            <Printer aria-hidden="true" className="size-4" />
            Print / Save summary
          </Button>
          {/* A same-origin download; the session cookie authorises it. */}
          <a
            href={`/api/v1/licensing-requests/${request.id}/license-document`}
            className={buttonVariants({ variant: "secondary" })}
            download
          >
            <Download aria-hidden="true" className="size-4" />
            Download record (.txt)
          </a>
        </div>
      </div>
    </article>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1 border-e-2 border-b-2 border-ink p-3">
      <dt className="caps text-muted">{label}</dt>
      <dd className="space-y-1 text-sm">{children}</dd>
    </div>
  );
}
