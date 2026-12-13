import { haversineKm } from './geospatial';

export type NearbyCategory =
  | 'restaurant'
  | 'hotel'
  | 'petrol'
  | 'ev'
  | 'hospital'
  | 'attraction'
  | 'temple'
  | 'railway'
  | 'parking'
  | 'atm';

export interface NearbyCategoryConfig {
  id: NearbyCategory;
  label: string;
  color: string;
  badge: string;
  osmFilters: string[];
}

export const NEARBY_CATEGORIES: NearbyCategoryConfig[] = [
  {
    id: 'restaurant',
    label: 'Restaurants',
    color: '#F59E0B',
    badge: 'R',
    osmFilters: ['["amenity"="restaurant"]', '["amenity"="cafe"]'],
  },
  {
    id: 'hotel',
    label: 'Hotels',
    color: '#8B5CF6',
    badge: 'H',
    osmFilters: [
      '["tourism"="hotel"]',
      '["tourism"="guest_house"]',
      '["tourism"="motel"]',
    ],
  },
  {
    id: 'petrol',
    label: 'Petrol Pumps',
    color: '#EF4444',
    badge: 'P',
    osmFilters: ['["amenity"="fuel"]'],
  },
  {
    id: 'ev',
    label: 'EV Charging',
    color: '#10B981',
    badge: 'EV',
    osmFilters: ['["amenity"="charging_station"]'],
  },
  {
    id: 'hospital',
    label: 'Hospitals',
    color: '#EC4899',
    badge: '+',
    osmFilters: ['["amenity"="hospital"]', '["amenity"="clinic"]', '["amenity"="pharmacy"]'],
  },
  {
    id: 'attraction',
    label: 'Attractions',
    color: '#0EA5E9',
    badge: '★',
    osmFilters: [
      '["tourism"="attraction"]',
      '["tourism"="viewpoint"]',
      '["tourism"="museum"]',
      '["natural"="beach"]',
    ],
  },
  {
    id: 'temple',
    label: 'Temples',
    color: '#D97706',
    badge: 'ॐ',
    osmFilters: ['["amenity"="place_of_worship"]'],
  },
  {
    id: 'railway',
    label: 'Railway Stations',
    color: '#6366F1',
    badge: 'RL',
    osmFilters: ['["railway"="station"]', '["railway"="halt"]'],
  },
  {
    id: 'parking',
    label: 'Parking',
    color: '#475569',
    badge: 'PK',
    osmFilters: ['["amenity"="parking"]'],
  },
  {
    id: 'atm',
    label: 'ATMs',
    color: '#0D9488',
    badge: '₹',
    osmFilters: ['["amenity"="atm"]', '["amenity"="bank"]'],
  },
];

export interface NearbyPlace {
  id: string;
  category: NearbyCategory;
  name: string;
  lat: number;
  lon: number;
  distanceKm?: number;
  subtitle?: string;
  googleMapsUrl: string;
}

const nearbyCache = new Map<string, NearbyPlace[]>();

export function pickRouteAnchors(
  waypoints: { lat: number; lon: number }[],
  routeCoords: [number, number][],
  maxAnchors = 4
): { lat: number; lon: number }[] {
  const anchors: { lat: number; lon: number }[] = [];
  const pushUnique = (lat: number, lon: number) => {
    const exists = anchors.some(
      (a) => Math.abs(a.lat - lat) < 0.02 && Math.abs(a.lon - lon) < 0.02
    );
    if (!exists) anchors.push({ lat, lon });
  };

  for (const wp of waypoints) {
    if (anchors.length >= maxAnchors) break;
    pushUnique(wp.lat, wp.lon);
  }

  if (anchors.length < maxAnchors && routeCoords.length > 2) {
    const remaining = maxAnchors - anchors.length;
    const step = Math.max(1, Math.floor(routeCoords.length / (remaining + 1)));
    for (let i = step; i < routeCoords.length && anchors.length < maxAnchors; i += step) {
      pushUnique(routeCoords[i][0], routeCoords[i][1]);
    }
  }

  return anchors;
}

export async function fetchNearbyPlaces(
  category: NearbyCategory,
  anchors: { lat: number; lon: number }[],
  radiusMeters = 3000,
  signal?: AbortSignal
): Promise<NearbyPlace[]> {
  if (anchors.length === 0) return [];

  const cfg = NEARBY_CATEGORIES.find((c) => c.id === category);
  if (!cfg) return [];

  const anchorKey = anchors
    .map((a) => `${a.lat.toFixed(3)},${a.lon.toFixed(3)}`)
    .join('|');
  const cacheKey = `${category}:${radiusMeters}:${anchorKey}`;
  const cached = nearbyCache.get(cacheKey);
  if (cached) return cached;

  const statements: string[] = [];
  for (const pt of anchors) {
    for (const filter of cfg.osmFilters) {
      statements.push(`node${filter}(around:${radiusMeters},${pt.lat},${pt.lon});`);
      statements.push(`way${filter}(around:${radiusMeters},${pt.lat},${pt.lon});`);
    }
  }

  const query = `[out:json][timeout:12];(${statements.join('')});out center 45;`;

  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);
  const timer = setTimeout(() => controller.abort(), 13000);

  try {
    let res: Response | null = null;
    for (const endpoint of endpoints) {
      try {
        const attempt = await fetch(endpoint, {
          method: 'POST',
          body: query,
          signal: controller.signal,
        });
        if (attempt.ok) {
          res = attempt;
          break;
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') throw err;
      }
    }
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    if (!res || !res.ok) {
      throw new Error('Nearby search unavailable');
    }

    const data = (await res.json()) as {
      elements?: {
        id: number;
        type: string;
        lat?: number;
        lon?: number;
        center?: { lat: number; lon: number };
        tags?: Record<string, string>;
      }[];
    };

    const places: NearbyPlace[] = [];
    const seen = new Set<string>();

    for (const el of data.elements ?? []) {
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      if (lat == null || lon == null) continue;

      const tags = el.tags ?? {};
      const rawName = tags.name?.trim() || tags.brand?.trim() || tags.operator?.trim();
      const name = rawName || cfg.label.replace(/s$/, '');
      const dedupKey = `${name.toLowerCase()}:${lat.toFixed(3)},${lon.toFixed(3)}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      const minDistKm = Math.min(
        ...anchors.map((a) => haversineKm(a, { lat, lon }))
      );

      const address = [
        tags['addr:housenumber'],
        tags['addr:street'],
        tags['addr:suburb'] || tags['addr:locality'],
        tags['addr:city'],
      ]
        .filter(Boolean)
        .join(', ');

      const details = [
        address,
        tags.brand && tags.brand !== name ? tags.brand : '',
        tags.cuisine ? tags.cuisine.replace(/;/g, ', ') : '',
        tags.opening_hours ? `Hours: ${tags.opening_hours}` : '',
        tags.phone || tags['contact:phone'] || '',
      ]
        .filter(Boolean)
        .slice(0, 2)
        .join(' • ');

      places.push({
        id: `${el.type}-${el.id}`,
        category,
        name,
        lat,
        lon,
        distanceKm: Math.round(minDistKm * 10) / 10,
        subtitle: details || undefined,
        googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`,
      });
    }

    places.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
    const trimmed = places.slice(0, 45);
    nearbyCache.set(cacheKey, trimmed);
    return trimmed;
  } catch (err) {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    throw err;
  }
}
