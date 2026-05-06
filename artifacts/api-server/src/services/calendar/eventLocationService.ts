/**
 * Normalize / validate a location string supplied by Siri or the user.
 * We don't geocode here — just collapse whitespace, strip control chars,
 * cap length, and reject obvious junk so downstream URL builders are safe.
 */
const MAX_LOCATION_CHARS = 500;

export function normalizeLocation(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;
  return cleaned.slice(0, MAX_LOCATION_CHARS);
}

export function isValidLocation(raw?: string | null): boolean {
  const norm = normalizeLocation(raw);
  return !!norm && norm.length >= 2;
}
