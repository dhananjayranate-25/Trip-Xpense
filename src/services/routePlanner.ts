export interface RouteLeg {
  from: string;
  to: string;
  distanceKm: number;
  durationMinutes: number;
}

export interface RoutePlanSummary {
  startSpot: string;
  stops: string[];
  returnToStart: boolean;
  mileageKmPerL: number;
  petrolPricePerL: number;
  legs: RouteLeg[];
  totalDistanceKm: number;
  totalDurationMinutes: number;
  estimatedFuelLiters: number;
  estimatedPetrolPaise: number;
  googleMapsUrl: string;
  isOfflineEstimate?: boolean;
}

interface GeoPoint {
  label: string;
  lat: number;
  lon: number;
}

export interface PlaceSuggestion {
  label: string;
  lat: number;
  lon: number;
}

const geoCache = new Map<string, GeoPoint>();

export function cacheSelectedPlace(place: PlaceSuggestion): void {
  geoCache.set(place.label.trim().toLowerCase(), {
    label: place.label.trim(),
    lat: place.lat,
    lon: place.lon,
  });
}

export async function searchPlaceSuggestions(query: string): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=in&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    const data = (await res.json()) as { lat: string; lon: string; display_name: string }[];
    return data.map((d) => ({
      label: d.display_name.split(',').slice(0, 3).join(',').trim(),
      lat: Number.parseFloat(d.lat),
      lon: Number.parseFloat(d.lon),
    }));
  } catch {
    return [];
  }
}

async function geocodePlace(query: string): Promise<GeoPoint> {
  const key = query.trim().toLowerCase();
  const cached = geoCache.get(key);
  if (cached) return cached;

  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query.trim())}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Could not look up "${query}"`);
  }
  const data = (await res.json()) as { lat: string; lon: string; display_name: string }[];
  if (!data || data.length === 0) {
    throw new Error(`Location not found: "${query}". Try adding city/state name.`);
  }
  const pt: GeoPoint = {
    label: query.trim(),
    lat: Number.parseFloat(data[0].lat),
    lon: Number.parseFloat(data[0].lon),
  };
  geoCache.set(key, pt);
  return pt;
}

function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s)) * 1.3;
}

async function fetchDistanceMatrix(points: GeoPoint[]): Promise<{
  distancesKm: number[][];
  durationsMin: number[][];
  isOfflineEstimate: boolean;
}> {
  const n = points.length;
  const coords = points.map((p) => `${p.lon},${p.lat}`).join(';');
  try {
    const url = `https://router.project-osrm.org/table/v1/driving/${coords}?annotations=distance,duration`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('OSRM unavailable');
    const json = (await res.json()) as {
      code: string;
      distances?: (number | null)[][];
      durations?: (number | null)[][];
    };
    if (json.code !== 'Ok' || !json.distances || !json.durations) {
      throw new Error('OSRM matrix error');
    }
    const distancesKm = json.distances.map((row, i) =>
      row.map((val, j) => (val == null ? haversineKm(points[i], points[j]) : val / 1000))
    );
    const durationsMin = json.durations.map((row, i) =>
      row.map((val, j) =>
        val == null ? Math.round((haversineKm(points[i], points[j]) / 45) * 60) : val / 60
      )
    );
    return { distancesKm, durationsMin, isOfflineEstimate: false };
  } catch {
    const distancesKm = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => (i === j ? 0 : haversineKm(points[i], points[j])))
    );
    const durationsMin = distancesKm.map((row) =>
      row.map((km) => Math.round((km / 45) * 60))
    );
    return { distancesKm, durationsMin, isOfflineEstimate: true };
  }
}

/// Solves shortest route starting at index 0. Uses exact search for <= 8 stops,
/// and nearest-neighbor for larger stop counts.
function findShortestOrder(distancesKm: number[][], returnToStart: boolean): number[] {
  const n = distancesKm.length;
  if (n <= 2) return returnToStart && n === 2 ? [0, 1, 0] : Array.from({ length: n }, (_, i) => i);

  const rest = Array.from({ length: n - 1 }, (_, i) => i + 1);

  if (rest.length <= 7) {
    let bestCost = Infinity;
    let bestPath: number[] = [];

    const permute = (current: number[], remaining: number[], cost: number) => {
      if (cost >= bestCost) return;
      if (remaining.length === 0) {
        const total = returnToStart
          ? cost + distancesKm[current[current.length - 1]][0]
          : cost;
        if (total < bestCost) {
          bestCost = total;
          bestPath = returnToStart ? [...current, 0] : [...current];
        }
        return;
      }
      const last = current[current.length - 1];
      for (let i = 0; i < remaining.length; i++) {
        const next = remaining[i];
        const nextRem = [...remaining.slice(0, i), ...remaining.slice(i + 1)];
        permute([...current, next], nextRem, cost + distancesKm[last][next]);
      }
    };

    permute([0], rest, 0);
    return bestPath;
  }

  // Nearest-neighbor fallback for > 7 stops
  const visited = new Set<number>([0]);
  const path = [0];
  while (visited.size < n) {
    const last = path[path.length - 1];
    let nearest = -1;
    let minD = Infinity;
    for (let i = 1; i < n; i++) {
      if (!visited.has(i) && distancesKm[last][i] < minD) {
        minD = distancesKm[last][i];
        nearest = i;
      }
    }
    if (nearest === -1) break;
    visited.add(nearest);
    path.push(nearest);
  }
  if (returnToStart) path.push(0);
  return path;
}

export async function computeShortestRoute(params: {
  startSpot: string;
  stops: string[];
  returnToStart: boolean;
  mileageKmPerL: number;
  petrolPricePerL: number;
}): Promise<RoutePlanSummary> {
  const cleanStart = params.startSpot.trim();
  const cleanStops = params.stops.map((s) => s.trim()).filter(Boolean);
  if (!cleanStart) throw new Error('Starting point is required.');
  if (cleanStops.length === 0) throw new Error('Add at least one spot to visit.');
  if (params.mileageKmPerL <= 0) throw new Error('Mileage must be greater than 0.');
  if (params.petrolPricePerL <= 0) throw new Error('Petrol price must be greater than 0.');

  const allLabels = [cleanStart, ...cleanStops];
  const points: GeoPoint[] = [];
  for (const lbl of allLabels) {
    points.push(await geocodePlace(lbl));
  }

  const { distancesKm, durationsMin, isOfflineEstimate } = await fetchDistanceMatrix(points);
  const order = findShortestOrder(distancesKm, params.returnToStart);

  const legs: RouteLeg[] = [];
  let totalKm = 0;
  let totalMin = 0;
  for (let i = 0; i < order.length - 1; i++) {
    const a = order[i];
    const b = order[i + 1];
    const km = Math.round(distancesKm[a][b] * 10) / 10;
    const mins = Math.round(durationsMin[a][b]);
    totalKm += km;
    totalMin += mins;
    legs.push({
      from: points[a].label,
      to: points[b].label,
      distanceKm: km,
      durationMinutes: mins,
    });
  }

  totalKm = Math.round(totalKm * 10) / 10;
  const fuelLiters = Math.round((totalKm / params.mileageKmPerL) * 10) / 10;
  const petrolPaise = Math.round((totalKm / params.mileageKmPerL) * params.petrolPricePerL * 100);

  const origin = encodeURIComponent(points[order[0]].label);
  const destination = encodeURIComponent(points[order[order.length - 1]].label);
  const midStops = order
    .slice(1, -1)
    .map((idx) => encodeURIComponent(points[idx].label))
    .join('|');
  const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${
    midStops ? `&waypoints=${midStops}` : ''
  }&travelmode=driving`;

  return {
    startSpot: cleanStart,
    stops: cleanStops,
    returnToStart: params.returnToStart,
    mileageKmPerL: params.mileageKmPerL,
    petrolPricePerL: params.petrolPricePerL,
    legs,
    totalDistanceKm: totalKm,
    totalDurationMinutes: totalMin,
    estimatedFuelLiters: fuelLiters,
    estimatedPetrolPaise: petrolPaise,
    googleMapsUrl,
    isOfflineEstimate,
  };
}

export function formatDuration(totalMinutes: number): string {
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hrs === 0) return `${mins} min`;
  if (mins === 0) return `${hrs} hr`;
  return `${hrs} hr ${mins} min`;
}
