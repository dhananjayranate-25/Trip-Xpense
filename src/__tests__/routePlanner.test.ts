import { describe, it, expect } from 'vitest';
import { INDIAN_TOLL_PLAZAS } from '../data/indianTollPlazas';
import { matchTollElementsToRoute } from '../services/routePlanner';

describe('matchTollElementsToRoute', () => {
  it('detects toll booths along route segments even between sparse vertices', () => {
    // Route going roughly north along 74.08E from 19.00N to 19.60N (~66 km apart)
    const routeCoords: [number, number][] = [
      [19.0, 74.08],
      [19.6, 74.08],
    ];

    const elements = [
      // Midpoint between vertices (~33 km from each endpoint, but 0 km from the segment)
      { lat: 19.3, lon: 74.08, tags: { name: 'Chalakwadi Toll Plaza' } },
      // Way/area element using center
      { center: { lat: 19.51, lon: 74.08 }, tags: { 'name:en': 'Hivargaon Pawsa Toll' } },
      // Off-route toll booth (> 2 km away)
      { lat: 19.3, lon: 74.12, tags: { name: 'Off-Route Toll' } },
    ];

    const result = matchTollElementsToRoute(elements, routeCoords);
    expect(result).toHaveLength(2);
    expect(result[0].name).toBe('Chalakwadi Toll Plaza');
    expect(result[1].name).toBe('Hivargaon Pawsa Toll');
  });

  it('deduplicates opposite-carriageway booths and sorts in route order', () => {
    const routeCoords: [number, number][] = [
      [18.52, 73.85],
      [19.17, 74.07],
      [19.52, 74.20],
    ];

    const elements = [
      // Second plaza first in input array
      { lat: 19.516, lon: 74.201, tags: {} },
      { lat: 19.514, lon: 74.200, tags: { name: 'Hivargaon Pawsa Toll' } },
      // First plaza (split carriageways straddling 0.01 deg boundary)
      { lat: 19.174, lon: 74.076, tags: {} },
      { lat: 19.176, lon: 74.075, tags: {} },
    ];

    const result = matchTollElementsToRoute(elements, routeCoords);
    expect(result).toHaveLength(2);
    expect(result[0].name).toBe('Highway Toll Plaza');
    expect(result[0].lat).toBeCloseTo(19.174, 3);
    expect(result[1].name).toBe('Hivargaon Pawsa Toll');
  });

  it('detects Pune-Sangamner NH60 toll plazas from built-in Indian index', () => {
    const routeCoords: [number, number][] = [
      [18.5164, 73.8561], // Dagdusheth, Pune
      [18.8400, 73.8800], // Rajgurunagar
      [19.1724, 74.0769], // Chalakwadi
      [19.5164, 74.2015], // Hivargaon Pawsa
      [19.5663, 74.2113], // Sangamner
    ];
    const elements = INDIAN_TOLL_PLAZAS.map(([lat, lon, name, feeRs]) => ({
      lat,
      lon,
      feePaise: feeRs != null ? Math.round(feeRs * 100) : undefined,
      tags: name ? { name } : undefined,
    }));
    const result = matchTollElementsToRoute(elements, routeCoords);
    expect(result.length).toBeGreaterThanOrEqual(2);
    const chalakwadi = result.find((t) => Math.abs(t.lat - 19.1724) < 0.01 && Math.abs(t.lon - 74.0769) < 0.01);
    const hivargaon = result.find((t) => Math.abs(t.lat - 19.5164) < 0.01 && Math.abs(t.lon - 74.2015) < 0.01);
    expect(chalakwadi?.name).toBe('Chalakwadi Toll Plaza');
    expect(chalakwadi?.feePaise).toBe(13500);
    expect(hivargaon?.name).toBe('Hivargaon Pawasa Toll Plaza');
    expect(hivargaon?.feePaise).toBe(11500);
  });
});
