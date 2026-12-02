/*
 * Prices are stored as whole numbers of a currency's minor unit
 * (paise for INR): 49900 means ₹499.00. These helpers convert between that
 * stored form and what people read and type.
 */

/** How many decimal places a currency uses (2 for INR and USD, 0 for JPY). */
export function currencyFractionDigits(currency: string): number {
  try {
    return (
      new Intl.NumberFormat("en-IN", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

/** Formats a stored minor-unit amount for display, for example 75000 → "₹750". */
export function formatPrice(amountMinor: number, currency = "INR"): string {
  const digits = currencyFractionDigits(currency);
  const major = amountMinor / 10 ** digits;
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      // Whole amounts read better without ".00"; fractional ones keep their paise.
      minimumFractionDigits: Number.isInteger(major) ? 0 : digits,
      maximumFractionDigits: digits,
    }).format(major);
  } catch {
    return `${major.toFixed(digits)} ${currency}`;
  }
}

/** Converts an amount someone typed (₹750.50) into stored minor units (75050). */
export function toMinorUnits(amountMajor: number, currency = "INR"): number {
  return Math.round(amountMajor * 10 ** currencyFractionDigits(currency));
}

/** Converts stored minor units into the major amount (75050 → 750.5). */
export function fromMinorUnits(amountMinor: number, currency = "INR"): number {
  return amountMinor / 10 ** currencyFractionDigits(currency);
}
