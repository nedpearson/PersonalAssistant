/**
 * Geocoding pass-through stub. We deliberately do NOT call any external
 * geocoder right now — we only return whatever lat/lng the caller already
 * has and let the deep-link builders fall back to the address string.
 *
 * This is the integration point if/when a real geocoder is wired up later.
 */
export interface GeocodeResult {
  address: string;
  latitude: number | null;
  longitude: number | null;
}

export async function geocode(input: {
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}): Promise<GeocodeResult | null> {
  const address = input.address?.trim();
  if (!address && (input.latitude == null || input.longitude == null)) {
    return null;
  }
  return {
    address: address ?? "",
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
  };
}
