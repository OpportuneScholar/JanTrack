export interface LocalityCandidate {
  id: string;
  name: string;
  district?: string;
  state?: string;
  pincodes?: string[];
  center?: { coordinates?: number[] } | null;
}

export interface ReverseGeocodedPlace {
  lat: number;
  lng: number;
  area?: string;
  district?: string;
  state?: string;
  pincode?: string;
}

function normalize(value: string | undefined | null): string {
  return (value || '')
    .normalize('NFKD')
    .replace(/[’'".,()-]/g, ' ')
    .replace(/\\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function sameAdministrativeArea(
  place: ReverseGeocodedPlace,
  locality: LocalityCandidate,
  requireDistrict = false
): boolean {
  const placeDistrict = normalize(place.district);
  const localityDistrict = normalize(locality.district);
  const placeState = normalize(place.state);
  const localityState = normalize(locality.state);

  if (requireDistrict && (!placeDistrict || !localityDistrict || placeDistrict !== localityDistrict)) return false;
  if (placeDistrict && localityDistrict && placeDistrict !== localityDistrict) return false;
  if (placeState && localityState && placeState !== localityState) return false;
  return true;
}

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(lat2 - lat1);
  const dLng = radians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Resolves a GPS place to an active JanTrack locality.
 * Exact name and PIN matches are preferred. A nearby match is only allowed
 * within the same district/state and a small radius around the locality centre.
 * GPS is a convenience for suggesting a ward, never proof of residence.
 */
export function findMatchingLocality(
  place: ReverseGeocodedPlace,
  localities: LocalityCandidate[],
  maxDistanceKm = 4
): LocalityCandidate | null {
  const placeArea = normalize(place.area);
  const placePin = (place.pincode || '').trim();

  const exactMatches = localities.filter(
    (locality) =>
      normalize(locality.name) === placeArea &&
      sameAdministrativeArea(place, locality)
  );
  if (exactMatches.length === 1) return exactMatches[0];

  if (placePin) {
    const pinMatches = localities.filter(
      (locality) =>
        (locality.pincodes || []).includes(placePin) &&
        sameAdministrativeArea(place, locality)
    );
    if (pinMatches.length === 1) return pinMatches[0];
  }

  if (placeArea) {
    const areaMatches = localities.filter((locality) => {
      const localityName = normalize(locality.name);
      const isNeighbourhoodAlias =
        placeArea.startsWith(`${localityName} `) ||
        localityName.startsWith(`${placeArea} `);
      return (
        isNeighbourhoodAlias &&
        sameAdministrativeArea(place, locality)
      );
    });
    if (areaMatches.length === 1) return areaMatches[0];
  }

  // Use coordinates only when the reverse geocoder also identifies the
  // same district. This avoids choosing an unrelated locality in the same state.
  if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng) || !normalize(place.district)) {
    return null;
  }

  const nearby = localities
    .filter((locality) => {
      const coordinates = locality.center?.coordinates;
      return (
        coordinates &&
        coordinates.length >= 2 &&
        Number.isFinite(coordinates[0]) &&
        Number.isFinite(coordinates[1]) &&
        sameAdministrativeArea(place, locality, true)
      );
    })
    .map((locality) => {
      const [lng, lat] = locality.center!.coordinates!;
      return { locality, distance: distanceKm(place.lat, place.lng, lat, lng) };
    })
    .sort((a, b) => a.distance - b.distance);

  if (!nearby.length || nearby[0].distance > maxDistanceKm) return null;
  // If two configured wards are almost equally close, ask the citizen to choose.
  if (nearby[1] && nearby[1].distance - nearby[0].distance < 0.5) return null;
  return nearby[0].locality;
}
