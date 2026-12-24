// Accept the display format, a code without the PA prefix, or a prefix
// without its separator. Normalize common Japanese keyboard variants.
export function normalizeFriendId(value: string): string | null {
  const text = value.normalize("NFKC").toUpperCase()
    .replace(/\s+/g, "")
    .replace(/[‐‑‒–—−]/g, "-");
  const code = text.startsWith("PA-") ? text.slice(3)
    : text.length === 10 && text.startsWith("PA") ? text.slice(2) : text;
  return /^[2-9A-HJ-NP-Z]{8}$/.test(code) ? `PA-${code}` : null;
}
