// Legacy open_limit values (including the default 1) did not cap total opens.
// Reserve negative values for explicit per-player lifetime caps. Zero disables a cap.
export function encodePackLimit(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) return null;
  return value === 0 ? 0 : -value;
}
