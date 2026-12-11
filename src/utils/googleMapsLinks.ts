export interface GoogleMapsDirectionsTarget {
  destLat?: number | null;
  destLng?: number | null;
  destLabel: string;
  originLat?: number | null;
  originLng?: number | null;
}

let cachedUserGps: { lat: number; lng: number } | null = null;
let gpsPrimeAttempted = false;

export function setCachedUserGps(lat: number, lng: number): void {
  if (Number.isFinite(lat) && Number.isFinite(lng) && (Math.abs(lat) > 0.001 || Math.abs(lng) > 0.001)) {
    cachedUserGps = { lat, lng };
  }
}

export function getCachedUserGps(): { lat: number; lng: number } | null {
  return cachedUserGps;
}

/**
 * Quietly warms cachedUserGps from the browser/WebView GPS when already permitted
 * (or when user enables nearby discovery) so map direction clicks remain synchronous.
 */
export function primeUserGpsLocation(): void {
  if (cachedUserGps || gpsPrimeAttempted || typeof navigator === 'undefined' || !navigator.geolocation) {
    return;
  }
  gpsPrimeAttempted = true;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      setCachedUserGps(pos.coords.latitude, pos.coords.longitude);
    },
    () => {
      // Allow re-attempt later if user explicitly clicks a nearby button
      gpsPrimeAttempted = false;
    },
    { enableHighAccuracy: false, timeout: 5000, maximumAge: 120_000 }
  );
}

function isValidCoord(lat?: number | null, lng?: number | null): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    (Math.abs(lat) > 0.001 || Math.abs(lng) > 0.001)
  );
}

/**
 * Builds a Google Maps Directions URL from the user's current GPS (or Google Maps
 * auto "Your location" when origin is omitted) to the exact station/stop coordinates.
 */
export function buildGoogleMapsDirectionsUrl(target: GoogleMapsDirectionsTarget): string {
  const params = new URLSearchParams({ api: '1' });

  const resolvedOriginLat = isValidCoord(target.originLat, target.originLng)
    ? target.originLat!
    : cachedUserGps?.lat;
  const resolvedOriginLng = isValidCoord(target.originLat, target.originLng)
    ? target.originLng!
    : cachedUserGps?.lng;

  if (isValidCoord(resolvedOriginLat, resolvedOriginLng)) {
    params.set('origin', `${resolvedOriginLat!.toFixed(6)},${resolvedOriginLng!.toFixed(6)}`);
  }

  if (isValidCoord(target.destLat, target.destLng)) {
    params.set('destination', `${target.destLat!.toFixed(6)},${target.destLng!.toFixed(6)}`);
  } else {
    params.set('destination', target.destLabel.trim());
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function openGoogleMapsDirections(target: GoogleMapsDirectionsTarget): void {
  const url = buildGoogleMapsDirectionsUrl(target);
  window.open(url, '_blank', 'noopener,noreferrer');
}
