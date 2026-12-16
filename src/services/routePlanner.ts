import { haversineKm } from './geospatial';
import { INDIAN_TOLL_PLAZAS } from '../data/indianTollPlazas';
import {
  searchLocations,
  saveRecentSearch,
  type PlaceSuggestion,
} from './locationSearch';

export type { PlaceSuggestion };

export type RoutePreference = 'shortest' | 'fastest';

export interface RouteLeg {
  from: string;
  to: string;
  distanceKm: number;
  durationMinutes: number;
}

export interface RouteWaypoint {
  label: string;
  lat: number;
  lon: number;
}

export interface TollPlazaInfo {
  name: string;
  lat: number;
  lon: number;
  feePaise?: number;
}

export interface RouteOption {
  label: string;
  orderIndices: number[];
  legs: RouteLeg[];
  totalDistanceKm: number;
  totalDurationMinutes: number;
  estimatedFuelLiters: number;
  estimatedPetrolPaise: number;
}

export const CURRENT_ROUTE_VERSION = 5;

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
  alternatives?: RouteOption[];
  selectedOptionIndex?: number;
  originalOrderLabels?: string[];
  originalDistanceKm?: number;
  originalDurationMinutes?: number;
  originalPetrolPaise?: number;
  savedKm?: number;
  savedMinutes?: number;
  savedPetrolPaise?: number;
  routeCoords?: [number, number][];
  waypoints?: RouteWaypoint[];
  highwaysUsed?: string[];
  tollPlazas?: TollPlazaInfo[];
  estimatedTollPaise?: number;
  googleMapsUrl: string;
  isOfflineEstimate?: boolean;
  routePreference?: RoutePreference;
  instructions?: string[];
  routeVersion?: number;
}

interface GeoPoint {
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
  saveRecentSearch(place);
}

export async function searchPlaceSuggestions(
  query: string,
  signal?: AbortSignal
): Promise<PlaceSuggestion[]> {
  return searchLocations(query, { signal });
}

async function geocodePlace(query: string): Promise<GeoPoint> {
  const key = query.trim().toLowerCase();
  const cached = geoCache.get(key);
  if (cached) return cached;

  const results = await searchLocations(query.trim());
  if (!results || results.length === 0) {
    throw new Error(`Location not found: "${query}". Try adding city/state name.`);
  }
  const best = results[0];
  const pt: GeoPoint = {
    label: query.trim(),
    lat: best.lat,
    lon: best.lon,
  };
  geoCache.set(key, pt);
  return pt;
}

function calibrateDurationMin(distanceKm: number, rawSeconds: number): number {
  const rawMin = rawSeconds / 60;
  if (rawMin <= 0 || distanceKm <= 0) return Math.round(rawMin);
  const rawSpeed = distanceKm / (rawMin / 60);
  // If OSRM already models slow roads (<=50 km/h), apply minimal congestion factor (1.22x).
  // For high-speed OSRM segments (>=65 km/h), apply 1.42x on long highways (>=200 km) or 1.50x on shorter routes.
  const highFactor = distanceKm >= 200 ? 1.42 : 1.5;
  let factor: number;
  if (rawSpeed <= 50) {
    factor = 1.22;
  } else if (rawSpeed >= 65) {
    factor = highFactor;
  } else {
    const t = (rawSpeed - 50) / 15;
    factor = 1.22 + t * (highFactor - 1.22);
  }
  return Math.round(rawMin * factor);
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
      row.map((val, j) => (val == null ? haversineKm(points[i], points[j]) * 1.3 : val / 1000))
    );
    const durationsMin = json.durations.map((row, i) =>
      row.map((val, j) => {
        if (i === j) return 0;
        if (val == null) return Math.round(((haversineKm(points[i], points[j]) * 1.3) / 45) * 60);
        return calibrateDurationMin(distancesKm[i][j], val);
      })
    );
    return { distancesKm, durationsMin, isOfflineEstimate: false };
  } catch {
    const distancesKm = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => (i === j ? 0 : haversineKm(points[i], points[j]) * 1.3))
    );
    const durationsMin = distancesKm.map((row) =>
      row.map((km) => Math.round((km / 42) * 60))
    );
    return { distancesKm, durationsMin, isOfflineEstimate: true };
  }
}

function findTopRouteOrders(
  distancesKm: number[][],
  returnToStart: boolean,
  maxOptions = 3
): number[][] {
  const n = distancesKm.length;
  if (n <= 2) {
    return [returnToStart && n === 2 ? [0, 1, 0] : Array.from({ length: n }, (_, i) => i)];
  }

  const rest = Array.from({ length: n - 1 }, (_, i) => i + 1);

  if (rest.length <= 7) {
    const candidates: { order: number[]; cost: number }[] = [];

    const permute = (current: number[], remaining: number[], cost: number) => {
      if (remaining.length === 0) {
        const total = returnToStart
          ? cost + distancesKm[current[current.length - 1]][0]
          : cost;
        candidates.push({
          order: returnToStart ? [...current, 0] : [...current],
          cost: total,
        });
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
    candidates.sort((a, b) => a.cost - b.cost);

    const picked: number[][] = [];
    const seenKeys = new Set<string>();
    for (const c of candidates) {
      const key = c.order.join('-');
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        picked.push(c.order);
        if (picked.length >= maxOptions) break;
      }
    }
    return picked;
  }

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
  return [path];
}

async function fetchDrivingGeometryAndHighways(orderedPoints: GeoPoint[]): Promise<{
  routeCoords: [number, number][];
  fullRouteCoords: [number, number][];
  highwaysUsed: string[];
  instructions: string[];
  legMetrics?: { distanceKm: number; durationMinutes: number }[];
}> {
  const fallbackCoords: [number, number][] = orderedPoints.map((p) => [p.lat, p.lon]);
  try {
    const coords = orderedPoints.map((p) => `${p.lon},${p.lat}`).join(';');
    const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true`;
    const res = await fetch(url);
    if (!res.ok) {
      return { routeCoords: fallbackCoords, fullRouteCoords: fallbackCoords, highwaysUsed: [], instructions: [] };
    }
    const json = (await res.json()) as {
      code: string;
      routes?: {
        geometry?: { coordinates?: [number, number][] };
        legs?: {
          distance?: number;
          duration?: number;
          steps?: {
            name?: string;
            ref?: string;
            distance?: number;
            maneuver?: { type?: string; modifier?: string };
          }[];
        }[];
      }[];
    };
    const route = json.routes?.[0];
    if (!route) {
      return { routeCoords: fallbackCoords, fullRouteCoords: fallbackCoords, highwaysUsed: [], instructions: [] };
    }

    const fullRouteCoords: [number, number][] =
      route.geometry?.coordinates?.map(([lon, lat]) => [lat, lon]) ?? fallbackCoords;
    const routeCoords = downsampleCoords(fullRouteCoords, 1500);

    const hwSet = new Set<string>();
    const instructions: string[] = [];
    for (const leg of route.legs ?? []) {
      for (const st of leg.steps ?? []) {
        const ref = st.ref?.trim();
        const name = st.name?.trim();
        if (ref) hwSet.add(ref);
        else if (
          name &&
          /highway|expressway|nh\s*\d+|sh\s*\d+|marg|bypass/i.test(name)
        ) {
          hwSet.add(name);
        }

        const mType = st.maneuver?.type?.replace(/_/g, ' ') || 'continue';
        const mMod = st.maneuver?.modifier ? ` ${st.maneuver.modifier}` : '';
        const road = name || ref || '';
        const distM = st.distance ?? 0;
        if (distM >= 50 || mType === 'arrive' || mType === 'depart') {
          const distLabel =
            distM >= 1000 ? `${(distM / 1000).toFixed(1)} km` : `${Math.round(distM)} m`;
          const action = `${mType.charAt(0).toUpperCase() + mType.slice(1)}${mMod}`;
          instructions.push(
            road ? `${action} onto ${road} (${distLabel})` : `${action} (${distLabel})`
          );
        }
      }
    }

    const legMetrics = (route.legs ?? []).map((leg) => {
      const km = Math.round(((leg.distance ?? 0) / 1000) * 10) / 10;
      return {
        distanceKm: km,
        durationMinutes: calibrateDurationMin(km, leg.duration ?? 0),
      };
    });

    return {
      routeCoords,
      fullRouteCoords,
      highwaysUsed: Array.from(hwSet).slice(0, 10),
      instructions: instructions.slice(0, 40),
      legMetrics: legMetrics.length > 0 ? legMetrics : undefined,
    };
  } catch {
    return { routeCoords: fallbackCoords, fullRouteCoords: fallbackCoords, highwaysUsed: [], instructions: [] };
  }
}

function downsampleCoords(coords: [number, number][], maxPoints: number): [number, number][] {
  if (coords.length <= maxPoints) return coords;
  const out: [number, number][] = [coords[0]];
  const step = (coords.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i++) {
    out.push(coords[Math.round(i * step)]);
  }
  out.push(coords[coords.length - 1]);
  return out;
}

function pointToSegmentKm(
  p: { lat: number; lon: number },
  a: [number, number],
  b: [number, number]
): { distKm: number; t: number } {
  const cosLat = Math.cos(((a[0] + b[0]) / 2) * (Math.PI / 180));
  const kmPerLat = 111.32;
  const kmPerLon = 111.32 * cosLat;
  const bx = (b[1] - a[1]) * kmPerLon;
  const by = (b[0] - a[0]) * kmPerLat;
  const px = (p.lon - a[1]) * kmPerLon;
  const py = (p.lat - a[0]) * kmPerLat;
  const len2 = bx * bx + by * by;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
  return { distKm: Math.hypot(px - t * bx, py - t * by), t };
}

function closestRouteSegment(
  p: { lat: number; lon: number },
  routeCoords: [number, number][]
): { distKm: number; progress: number } {
  let bestDist = Infinity;
  let bestProgress = 0;
  for (let i = 0; i < routeCoords.length - 1; i++) {
    const { distKm, t } = pointToSegmentKm(p, routeCoords[i], routeCoords[i + 1]);
    if (distKm < bestDist) {
      bestDist = distKm;
      bestProgress = i + t;
    }
  }
  return { distKm: bestDist, progress: bestProgress };
}

const OVERPASS_ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

interface OverpassTollElement {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  feePaise?: number;
  tags?: {
    name?: string;
    'name:en'?: string;
    operator?: string;
    ref?: string;
  };
}

export function matchTollElementsToRoute(
  elements: OverpassTollElement[],
  routeCoords: [number, number][],
  maxDistKm = 0.6
): TollPlazaInfo[] {
  if (routeCoords.length < 2) return [];

  const matched: (TollPlazaInfo & { progress: number })[] = [];

  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (lat == null || lon == null) continue;

    const { distKm, progress } = closestRouteSegment({ lat, lon }, routeCoords);
    if (distKm > maxDistKm) continue;

    const rawName =
      el.tags?.name?.trim() ||
      el.tags?.['name:en']?.trim() ||
      el.tags?.operator?.trim() ||
      el.tags?.ref?.trim() ||
      '';
    const name = rawName || 'Highway Toll Plaza';

    // Deduplicate opposite-carriageway booths at the same plaza (~0.8 km radius)
    const dupIdx = matched.findIndex(
      (existing) => haversineKm(existing, { lat, lon }) < 0.8
    );
    if (dupIdx !== -1) {
      if (matched[dupIdx].name === 'Highway Toll Plaza' && rawName) {
        matched[dupIdx].name = rawName;
      }
      if (matched[dupIdx].feePaise == null && el.feePaise != null) {
        matched[dupIdx].feePaise = el.feePaise;
      }
      continue;
    }

    matched.push({ name, lat, lon, feePaise: el.feePaise, progress });
  }

  matched.sort((a, b) => a.progress - b.progress);
  return matched.slice(0, 12).map(({ name, lat, lon, feePaise }) => ({
    name,
    lat,
    lon,
    ...(feePaise != null ? { feePaise } : {}),
  }));
}

const tollAreaCache = new Map<string, string>();

async function lookupTollArea(lat: number, lon: number): Promise<string> {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const cached = tollAreaCache.get(key);
  if (cached !== undefined) return cached;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=14`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return '';
    const data = (await res.json()) as {
      address?: {
        suburb?: string;
        village?: string;
        town?: string;
        city?: string;
        county?: string;
        state_district?: string;
      };
    };
    const addr = data.address;
    if (!addr) return '';
    const place = addr.suburb || addr.village || addr.town || addr.city || '';
    const region = addr.county || addr.state_district || '';
    const parts = [place, region && region !== place ? region : ''].filter(Boolean);
    const area = parts.join(', ');
    tollAreaCache.set(key, area);
    return area;
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

async function enrichTollPlazaAreas(plazas: TollPlazaInfo[]): Promise<TollPlazaInfo[]> {
  if (plazas.length === 0) return plazas;
  const targets = plazas.slice(0, 6);
  const areas = await Promise.all(
    targets.map((tp) => (tp.name === 'Highway Toll Plaza' ? lookupTollArea(tp.lat, tp.lon) : Promise.resolve('')))
  );
  return plazas.map((tp, idx) => {
    const area = idx < areas.length ? areas[idx] : '';
    if (!area) return tp;
    if (tp.name === 'Highway Toll Plaza') {
      return { ...tp, name: `Toll Plaza (${area})` };
    }
    return tp;
  });
}

async function fetchTollBoothsAlongRoute(
  routeCoords: [number, number][]
): Promise<TollPlazaInfo[]> {
  if (routeCoords.length < 2) return [];
  let minLat = 90;
  let maxLat = -90;
  let minLon = 180;
  let maxLon = -180;
  for (const [lat, lon] of routeCoords) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }

  // Avoid huge Overpass bbox queries
  if (maxLat - minLat > 8 || maxLon - minLon > 8) return [];

  const pad = 0.05;
  const minLa = minLat - pad;
  const maxLa = maxLat + pad;
  const minLo = minLon - pad;
  const maxLo = maxLon + pad;

  // Instant built-in Indian toll plaza candidates within bbox (immune to Overpass 504/429)
  const localElements: OverpassTollElement[] = [];
  for (const entry of INDIAN_TOLL_PLAZAS) {
    const [lat, lon, name, feeRs] = entry;
    if (lat >= minLa && lat <= maxLa && lon >= minLo && lon <= maxLo) {
      localElements.push({
        lat,
        lon,
        feePaise: feeRs != null ? Math.round(feeRs * 100) : undefined,
        tags: name ? { name } : undefined,
      });
    }
  }

  const bbox = `${minLa},${minLo},${maxLa},${maxLo}`;
  const query = `[out:json][timeout:6];(node["barrier"="toll_booth"](${bbox});way["barrier"="toll_booth"](${bbox});node["highway"="toll_gantry"](${bbox}););out center;`;

  let liveElements: OverpassTollElement[] = [];
  for (const endpoint of OVERPASS_ENDPOINTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        error?: string;
        elements?: OverpassTollElement[];
      };
      if (data.error || !Array.isArray(data.elements)) continue;
      liveElements = data.elements;
      break;
    } catch {
      // Try next Overpass mirror
    } finally {
      clearTimeout(timer);
    }
  }

  const matched = matchTollElementsToRoute([...localElements, ...liveElements], routeCoords);
  return enrichTollPlazaAreas(matched);
}

export async function computeShortestRoute(params: {
  startSpot: string;
  stops: string[];
  returnToStart: boolean;
  mileageKmPerL: number;
  petrolPricePerL: number;
  routePreference?: RoutePreference;
}): Promise<RoutePlanSummary> {
  const preference: RoutePreference = params.routePreference ?? 'shortest';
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

  // 1. Original typed order
  const originalOrder = Array.from({ length: points.length }, (_, i) => i);
  if (params.returnToStart) originalOrder.push(0);
  let origKm = 0;
  let origMin = 0;
  for (let i = 0; i < originalOrder.length - 1; i++) {
    origKm += distancesKm[originalOrder[i]][originalOrder[i + 1]];
    origMin += durationsMin[originalOrder[i]][originalOrder[i + 1]];
  }
  origKm = Math.round(origKm * 10) / 10;
  origMin = Math.round(origMin);
  const origPetrolPaise = Math.round(
    (origKm / params.mileageKmPerL) * params.petrolPricePerL * 100
  );

  // 2. Top 3 route orders (Option 1 = Best by shortest distance or fastest time, Option 2 & 3 = Alternates)
  const costMatrix = preference === 'fastest' ? durationsMin : distancesKm;
  const topOrders = findTopRouteOrders(costMatrix, params.returnToStart, 3);
  const buildOption = (ord: number[], idx: number): RouteOption => {
    const oLegs: RouteLeg[] = [];
    let oKm = 0;
    let oMin = 0;
    for (let i = 0; i < ord.length - 1; i++) {
      const a = ord[i];
      const b = ord[i + 1];
      const km = Math.round(distancesKm[a][b] * 10) / 10;
      const mins = Math.round(durationsMin[a][b]);
      oKm += km;
      oMin += mins;
      oLegs.push({
        from: points[a].label,
        to: points[b].label,
        distanceKm: km,
        durationMinutes: mins,
      });
    }
    oKm = Math.round(oKm * 10) / 10;
    return {
      label:
        idx === 0
          ? preference === 'fastest'
            ? 'Option 1 (Fastest Route)'
            : 'Option 1 (Best Shortest)'
          : `Option ${idx + 1} (Alternate)`,
      orderIndices: ord,
      legs: oLegs,
      totalDistanceKm: oKm,
      totalDurationMinutes: oMin,
      estimatedFuelLiters: Math.round((oKm / params.mileageKmPerL) * 10) / 10,
      estimatedPetrolPaise: Math.round(
        (oKm / params.mileageKmPerL) * params.petrolPricePerL * 100
      ),
    };
  };

  const alternatives = topOrders.map((ord, idx) => buildOption(ord, idx));
  const best = alternatives[0];
  const order = best.orderIndices;
  const legs = best.legs;

  const orderedPoints = order.map((idx) => points[idx]);
  const { routeCoords, fullRouteCoords, highwaysUsed, instructions, legMetrics } =
    await fetchDrivingGeometryAndHighways(orderedPoints);
  const tollPlazas = isOfflineEstimate ? [] : await fetchTollBoothsAlongRoute(fullRouteCoords);
  const oneWayTollPaise = tollPlazas.reduce((sum, tp) => sum + (tp.feePaise ?? 11500), 0);
  const estimatedTollPaise = (params.returnToStart ? 2 : 1) * oneWayTollPaise;
  const tollDelayMin = tollPlazas.length * 3;

  const syncedLegs =
    legMetrics && legMetrics.length === legs.length
      ? legs.map((l, i) => ({
          ...l,
          distanceKm: legMetrics[i].distanceKm || l.distanceKm,
          durationMinutes: (legMetrics[i].durationMinutes || l.durationMinutes) + (i === 0 ? tollDelayMin : 0),
        }))
      : legs.map((l, i) => ({
          ...l,
          durationMinutes: l.durationMinutes + (i === 0 ? tollDelayMin : 0),
        }));
  const finalKm = Math.round(syncedLegs.reduce((s, l) => s + l.distanceKm, 0) * 10) / 10;
  const finalMin = syncedLegs.reduce((s, l) => s + l.durationMinutes, 0);
  const finalFuelLiters = Math.round((finalKm / params.mileageKmPerL) * 10) / 10;
  const finalPetrolPaise = Math.round((finalKm / params.mileageKmPerL) * params.petrolPricePerL * 100);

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
    legs: syncedLegs,
    totalDistanceKm: finalKm,
    totalDurationMinutes: finalMin,
    estimatedFuelLiters: finalFuelLiters,
    estimatedPetrolPaise: finalPetrolPaise,
    alternatives,
    selectedOptionIndex: 0,
    originalOrderLabels: originalOrder.map((idx) => points[idx].label),
    originalDistanceKm: origKm,
    originalDurationMinutes: origMin,
    originalPetrolPaise: origPetrolPaise,
    savedKm: Math.max(0, Math.round((origKm - finalKm) * 10) / 10),
    savedMinutes: Math.max(0, origMin - finalMin),
    savedPetrolPaise: Math.max(0, origPetrolPaise - finalPetrolPaise),
    routeCoords,
    waypoints: orderedPoints.map((p) => ({ label: p.label, lat: p.lat, lon: p.lon })),
    highwaysUsed,
    tollPlazas,
    estimatedTollPaise,
    googleMapsUrl,
    isOfflineEstimate,
    routePreference: preference,
    instructions,
    routeVersion: CURRENT_ROUTE_VERSION,
  };
}

export async function switchRouteOption(
  plan: RoutePlanSummary,
  optionIndex: number
): Promise<RoutePlanSummary> {
  const opt = plan.alternatives?.[optionIndex];
  if (!opt) return plan;

  const allLabels = [plan.startSpot, ...plan.stops];
  const points: GeoPoint[] = [];
  for (const lbl of allLabels) {
    points.push(await geocodePlace(lbl));
  }

  const orderedPoints = opt.orderIndices.map((idx) => points[idx]);
  const { routeCoords, fullRouteCoords, highwaysUsed, instructions, legMetrics } =
    await fetchDrivingGeometryAndHighways(orderedPoints);
  const tollPlazas = plan.isOfflineEstimate ? [] : await fetchTollBoothsAlongRoute(fullRouteCoords);
  const oneWayTollPaise = tollPlazas.reduce((sum, tp) => sum + (tp.feePaise ?? 11500), 0);
  const estimatedTollPaise = (plan.returnToStart ? 2 : 1) * oneWayTollPaise;
  const tollDelayMin = tollPlazas.length * 3;

  const syncedLegs =
    legMetrics && legMetrics.length === opt.legs.length
      ? opt.legs.map((l, i) => ({
          ...l,
          distanceKm: legMetrics[i].distanceKm || l.distanceKm,
          durationMinutes: (legMetrics[i].durationMinutes || l.durationMinutes) + (i === 0 ? tollDelayMin : 0),
        }))
      : opt.legs.map((l, i) => ({
          ...l,
          durationMinutes: l.durationMinutes + (i === 0 ? tollDelayMin : 0),
        }));
  const finalKm = Math.round(syncedLegs.reduce((s, l) => s + l.distanceKm, 0) * 10) / 10;
  const finalMin = syncedLegs.reduce((s, l) => s + l.durationMinutes, 0);
  const finalFuelLiters = Math.round((finalKm / plan.mileageKmPerL) * 10) / 10;
  const finalPetrolPaise = Math.round((finalKm / plan.mileageKmPerL) * plan.petrolPricePerL * 100);

  const origin = encodeURIComponent(orderedPoints[0].label);
  const destination = encodeURIComponent(orderedPoints[orderedPoints.length - 1].label);
  const midStops = orderedPoints
    .slice(1, -1)
    .map((p) => encodeURIComponent(p.label))
    .join('|');
  const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${
    midStops ? `&waypoints=${midStops}` : ''
  }&travelmode=driving`;

  const origKm = plan.originalDistanceKm ?? opt.totalDistanceKm;
  const origMin = plan.originalDurationMinutes ?? opt.totalDurationMinutes;
  const origPetrol = plan.originalPetrolPaise ?? opt.estimatedPetrolPaise;

  return {
    ...plan,
    legs: syncedLegs,
    totalDistanceKm: finalKm,
    totalDurationMinutes: finalMin,
    estimatedFuelLiters: finalFuelLiters,
    estimatedPetrolPaise: finalPetrolPaise,
    selectedOptionIndex: optionIndex,
    savedKm: Math.max(0, Math.round((origKm - finalKm) * 10) / 10),
    savedMinutes: Math.max(0, origMin - finalMin),
    savedPetrolPaise: Math.max(0, origPetrol - finalPetrolPaise),
    routeCoords,
    waypoints: orderedPoints.map((p) => ({ label: p.label, lat: p.lat, lon: p.lon })),
    highwaysUsed,
    tollPlazas,
    estimatedTollPaise,
    googleMapsUrl,
    instructions,
    routeVersion: CURRENT_ROUTE_VERSION,
  };
}

export function recalculateRouteFuel(
  plan: RoutePlanSummary,
  mileageKmPerL: number,
  petrolPricePerL: number
): RoutePlanSummary {
  if (mileageKmPerL <= 0) throw new Error('Mileage must be greater than 0.');
  if (petrolPricePerL <= 0) throw new Error('Petrol price must be greater than 0.');

  const calcFuel = (km: number) => Math.round((km / mileageKmPerL) * 10) / 10;
  const calcPaise = (km: number) => Math.round((km / mileageKmPerL) * petrolPricePerL * 100);

  const estimatedFuelLiters = calcFuel(plan.totalDistanceKm);
  const estimatedPetrolPaise = calcPaise(plan.totalDistanceKm);
  const origPetrolPaise =
    plan.originalDistanceKm != null
      ? calcPaise(plan.originalDistanceKm)
      : plan.originalPetrolPaise;

  return {
    ...plan,
    mileageKmPerL,
    petrolPricePerL,
    estimatedFuelLiters,
    estimatedPetrolPaise,
    originalPetrolPaise: origPetrolPaise,
    savedPetrolPaise:
      origPetrolPaise != null ? Math.max(0, origPetrolPaise - estimatedPetrolPaise) : plan.savedPetrolPaise,
    alternatives: plan.alternatives?.map((opt) => ({
      ...opt,
      estimatedFuelLiters: calcFuel(opt.totalDistanceKm),
      estimatedPetrolPaise: calcPaise(opt.totalDistanceKm),
    })),
  };
}

export function formatDuration(totalMinutes: number): string {
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hrs === 0) return `${mins} min`;
  if (mins === 0) return `${hrs} hr`;
  return `${hrs} hr ${mins} min`;
}
