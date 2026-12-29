/** Money is handled as integer satang (cents) in code and NUMERIC(12,2) in the database; never as float. */
export function toCents(text: string): number {
  const clean = text.replace(/,/g, "").trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(clean)) throw new Error(`Invalid amount: ${text}`);
  const negative = clean.startsWith("-");
  const [whole, frac = ""] = clean.replace("-", "").split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return negative ? -cents : cents;
}

export function centsToDecimal(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** excess = MAX(amount − allowance, 0), identical to the database generated column. */
export function excessCents(amountCents: number, allowanceCents: number): number {
  return Math.max(amountCents - allowanceCents, 0);
}
