"use client";

import { Button, Disclosure } from "@heroui/react";
import { FlaskConical } from "lucide-react";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "./demo-accounts";

/**
 * A collapsible list of the seeded development accounts. Choosing one fills
 * the login form; it does not sign in by itself.
 */
export function DemoAccountsPanel({
  onPick,
}: {
  onPick: (account: { email: string; password: string }) => void;
}) {
  return (
    <Disclosure className="border-2 border-dashed border-ink">
      <Disclosure.Heading>
        <Disclosure.Trigger className="flex w-full items-center justify-between gap-3 px-4 py-3 caps outline-none focus-visible:bg-default">
          <span className="flex items-center gap-2">
            <FlaskConical aria-hidden="true" className="size-4" />
            Local demo accounts
          </span>
          <Disclosure.Indicator />
        </Disclosure.Trigger>
      </Disclosure.Heading>
      <Disclosure.Content>
        <Disclosure.Body className="border-t-2 border-dashed border-ink">
          <p className="px-4 py-3 text-xs leading-relaxed text-muted">
            For local development only. These accounts come from the seed script and share the
            password <span className="font-data text-foreground">{DEMO_PASSWORD}</span>.
          </p>
          <ul>
            {DEMO_ACCOUNTS.map((account) => (
              <li
                key={account.email}
                className="flex items-center justify-between gap-3 border-t-2 border-dashed border-ink px-4 py-3"
              >
                <span className="min-w-0">
                  <span className="block caps">
                    {account.role} <span className="font-normal text-muted">· {account.note}</span>
                  </span>
                  <span className="block truncate font-data text-xs text-muted">{account.email}</span>
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Fill in ${account.role}, ${account.note}`}
                  onPress={() => onPick({ email: account.email, password: DEMO_PASSWORD })}
                >
                  Use
                </Button>
              </li>
            ))}
          </ul>
        </Disclosure.Body>
      </Disclosure.Content>
    </Disclosure>
  );
}
