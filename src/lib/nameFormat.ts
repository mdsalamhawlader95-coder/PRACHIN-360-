/**
 * Formats a customer name cleanly in professional Title Case for Latin/English words
 * (first letter uppercase, remaining letters lowercase) while keeping Bangla and other scripts intact.
 *
 * Examples:
 * - "shahjahan bhandari"  -> "Shahjahan Bhandari"
 * - "PRACHIN CARE LTD"    -> "Prachin Care Ltd"
 * - "md. salam hawlader"  -> "Md. Salam Hawlader"
 * - "হাকিম আব্দুস সালাম"    -> "হাকিম আব্দুস সালাম"
 */
export function formatProfessionalName(raw: string | null | undefined): string {
  const cleaned = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';

  return cleaned
    .split(' ')
    .map((word) =>
      word
        .split(/(-|'|’)/)
        .map((part) => {
          if (part === '-' || part === "'" || part === '’' || !part) return part;
          if (/^[A-Za-z]/.test(part)) {
            return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
          }
          return part;
        })
        .join(''),
    )
    .join(' ');
}
