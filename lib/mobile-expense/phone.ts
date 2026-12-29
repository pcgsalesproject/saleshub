/** Thai phone numbers are compared as digits only: "06 3818 1678", "063-818-1678" → "0638181678". */
export function normalizePhone(value: string | null | undefined): string | null {
  if (!value) return null;
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("66") && digits.length >= 11) digits = "0" + digits.slice(2); // +66 63 818 1678
  if (/^[689]\d{8}$/.test(digits)) digits = "0" + digits; // leading zero lost (e.g. saved as a number in Excel)
  return /^0\d{8,9}$/.test(digits) ? digits : null;
}

/** "0638181678" → "063-818-1678" for display. */
export function formatPhone(phone: string): string {
  if (phone.length === 10) return `${phone.slice(0, 3)}-${phone.slice(3, 6)}-${phone.slice(6)}`;
  if (phone.length === 9) return `${phone.slice(0, 2)}-${phone.slice(2, 5)}-${phone.slice(5)}`;
  return phone;
}
