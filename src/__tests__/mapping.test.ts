import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  haversineKm,
  pointToPolylineDistanceMeters,
} from '../services/geospatial';
import { NEARBY_CATEGORIES, pickRouteAnchors } from '../services/nearbyPlaces';
import { searchLocations } from '../services/locationSearch';

describe('Geospatial & Mapping Utilities', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('computes accurate Haversine distance between Pune and Mumbai', () => {
    const pune = { lat: 18.5204, lon: 73.8567 };
    const mumbai = { lat: 19.076, lon: 72.8777 };
    const km = haversineKm(pune, mumbai);
    expect(km).toBeGreaterThan(115);
    expect(km).toBeLessThan(125);
  });

  it('detects route deviation distance accurately', () => {
    const route: [number, number][] = [
      [18.52, 73.85],
      [18.55, 73.85],
      [18.6, 73.85],
    ];
    const onRoute = pointToPolylineDistanceMeters({ lat: 18.56, lon: 73.85 }, route);
    expect(onRoute).toBeLessThan(5);

    const offRoute = pointToPolylineDistanceMeters({ lat: 18.56, lon: 73.87 }, route);
    expect(offRoute).toBeGreaterThan(1500);
  });

  it('provides all 10 required nearby place categories', () => {
    const ids = NEARBY_CATEGORIES.map((c) => c.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'restaurant',
        'hotel',
        'petrol',
        'ev',
        'hospital',
        'attraction',
        'temple',
        'railway',
        'parking',
        'atm',
      ])
    );
  });

  it('picks deduplicated route anchors up to maxAnchors', () => {
    const waypoints = [
      { lat: 18.52, lon: 73.85 },
      { lat: 19.07, lon: 72.87 },
    ];
    const routeCoords: [number, number][] = [
      [18.52, 73.85],
      [18.7, 73.6],
      [18.85, 73.3],
      [19.0, 73.0],
      [19.07, 72.87],
    ];
    const anchors = pickRouteAnchors(waypoints, routeCoords, 4);
    expect(anchors.length).toBeLessThanOrEqual(4);
    expect(anchors.length).toBeGreaterThanOrEqual(2);
  });

  it('searches and deduplicates locations via Photon API for key queries', async () => {
    const sampleQueries = [
      'Ujjain',
      'Mahakaleshwar Temple',
      'Ram Ghat',
      'Pune Railway Station',
      'Nashik',
      'Mumbai Airport',
      'Goa Beach',
      'Petrol Pump',
      'Hospital near Ujjain',
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const q = decodeURIComponent(url.split('q=')[1]?.split('&')[0] || 'Place');
        return new Response(
          JSON.stringify({
            features: [
              {
                geometry: { coordinates: [75.7849, 23.1765] },
                properties: {
                  name: q,
                  city: 'Ujjain',
                  state: 'Madhya Pradesh',
                  country: 'India',
                  countrycode: 'IN',
                  osm_key: 'tourism',
                  osm_value: 'attraction',
                },
              },
              {
                // Duplicate coordinate + name should be deduplicated
                geometry: { coordinates: [75.7849, 23.1765] },
                properties: {
                  name: q,
                  city: 'Ujjain',
                  state: 'Madhya Pradesh',
                  country: 'India',
                  countrycode: 'IN',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    for (const q of sampleQueries) {
      const res = await searchLocations(q);
      expect(res.length).toBeGreaterThanOrEqual(1);
      expect(res[0].name).toBe(q);
      expect(res[0].lat).toBeCloseTo(23.1765, 3);
      expect(res[0].lon).toBeCloseTo(75.7849, 3);
    }
  });

  it('recovers from adjacent-letter typos like "omakr" -> "omkar" (Omkareshwar)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const q = decodeURIComponent(url.split('q=')[1]?.split('&')[0] || '');
        if (q.toLowerCase() === 'omkar') {
          return new Response(
            JSON.stringify({
              features: [
                {
                  geometry: { coordinates: [76.1511, 22.2456] },
                  properties: {
                    name: 'Omkareshwar',
                    state: 'Madhya Pradesh',
                    country: 'India',
                    countrycode: 'IN',
                    osm_key: 'place',
                    osm_value: 'town',
                  },
                },
                {
                  geometry: { coordinates: [76.1508, 22.2452] },
                  properties: {
                    name: 'Omkareshwar Jyotirlinga',
                    city: 'Mandhata',
                    state: 'Madhya Pradesh',
                    country: 'India',
                    countrycode: 'IN',
                    osm_key: 'amenity',
                    osm_value: 'place_of_worship',
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ features: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      })
    );

    const res = await searchLocations('omakr');
    expect(res.length).toBeGreaterThanOrEqual(2);
    expect(res.map((r) => r.name)).toEqual(
      expect.arrayContaining(['Omkareshwar', 'Omkareshwar Jyotirlinga'])
    );
  });
});
