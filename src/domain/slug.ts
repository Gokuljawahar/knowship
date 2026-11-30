/** "Payments / Webhooks" -> "payments-webhooks". Used for storage keys and area names. */
export function toSlug(value: string, maxLength = 60): string {
  let out = '';
  let lastWasDash = false;
  for (const ch of value.toLowerCase()) {
    const isAlnum = (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9');
    if (isAlnum) {
      out += ch;
      lastWasDash = false;
    } else if (!lastWasDash && out.length > 0) {
      out += '-';
      lastWasDash = true;
    }
  }
  if (out.endsWith('-')) out = out.slice(0, -1);
  return out.slice(0, maxLength) || 'general';
}
