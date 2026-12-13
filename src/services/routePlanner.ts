import { haversineKm } from './geospatial';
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
      row.map((val, j) =>
        val == null ? Math.round(((haversineKm(points[i], points[j]) * 1.3) / 45) * 60) : val / 60
      )
    );
    return { distancesKm, durationsMin, isOfflineEstimate: false };
  } catch {
    const distancesKm = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => (i === j ? 0 : haversineKm(points[i], points[j]) * 1.3))
    );
    const durationsMin = distancesKm.map((row) =>
      row.map((km) => Math.round((km / 45) * 60))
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
  highwaysUsed: string[];
  instructions: string[];
}> {
  const fallbackCoords: [number, number][] = orderedPoints.map((p) => [p.lat, p.lon]);
  try {
    const coords = orderedPoints.map((p) => `${p.lon},${p.lat}`).join(';');
    const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=simplified&geometries=geojson&steps=true`;
    const res = await fetch(url);
    if (!res.ok) return { routeCoords: fallbackCoords, highwaysUsed: [], instructions: [] };
    const json = (await res.json()) as {
      code: string;
      routes?: {
        geometry?: { coordinates?: [number, number][] };
        legs?: {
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
    if (!route) return { routeCoords: fallbackCoords, highwaysUsed: [], instructions: [] };

    const routeCoords: [number, number][] =
      route.geometry?.coordinates?.map(([lon, lat]) => [lat, lon]) ?? fallbackCoords;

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

    return {
      routeCoords,
      highwaysUsed: Array.from(hwSet).slice(0, 10),
      instructions: instructions.slice(0, 40),
    };
  } catch {
    return { routeCoords: fallbackCoords, highwaysUsed: [], instructions: [] };
  }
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
  const query = `[out:json][timeout:6];node["barrier"="toll_booth"](${minLat - pad},${minLon - pad},${maxLat + pad},${maxLon + pad});out body;`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: query,
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      elements?: { lat: number; lon: number; tags?: { name?: string } }[];
    };

    // Sample route points to filter toll booths within ~2.5 km of the actual route
    const step = Math.max(1, Math.floor(routeCoords.length / 80));
    const sampled = routeCoords.filter((_, i) => i % step === 0);
    const found: TollPlazaInfo[] = [];
    const seen = new Set<string>();

    for (const el of data.elements ?? []) {
      const near = sampled.some(
        ([rlat, rlon]) => haversineKm({ lat: rlat, lon: rlon }, { lat: el.lat, lon: el.lon }) <= 2.5
      );
      if (!near) continue;
      const name = el.tags?.name?.trim() || 'Highway Toll Plaza';
      const key = `${name}:${el.lat.toFixed(2)},${el.lon.toFixed(2)}`;
      if (!seen.has(key)) {
        seen.add(key);
        found.push({ name, lat: el.lat, lon: el.lon });
      }
    }
    return found.slice(0, 12);
  } catch {
    return [];
  }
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
  const totalKm = best.totalDistanceKm;
  const totalMin = best.totalDurationMinutes;
  const fuelLiters = best.estimatedFuelLiters;
  const petrolPaise = best.estimatedPetrolPaise;

  const orderedPoints = order.map((idx) => points[idx]);
  const { routeCoords, highwaysUsed, instructions } = await fetchDrivingGeometryAndHighways(orderedPoints);
  const tollPlazas = isOfflineEstimate ? [] : await fetchTollBoothsAlongRoute(routeCoords);
  const estimatedTollPaise = tollPlazas.length * 11500;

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
    alternatives,
    selectedOptionIndex: 0,
    originalOrderLabels: originalOrder.map((idx) => points[idx].label),
    originalDistanceKm: origKm,
    originalDurationMinutes: origMin,
    originalPetrolPaise: origPetrolPaise,
    savedKm: Math.max(0, Math.round((origKm - totalKm) * 10) / 10),
    savedMinutes: Math.max(0, origMin - totalMin),
    savedPetrolPaise: Math.max(0, origPetrolPaise - petrolPaise),
    routeCoords,
    waypoints: orderedPoints.map((p) => ({ label: p.label, lat: p.lat, lon: p.lon })),
    highwaysUsed,
    tollPlazas,
    estimatedTollPaise,
    googleMapsUrl,
    isOfflineEstimate,
    routePreference: preference,
    instructions,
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
  const { routeCoords, highwaysUsed, instructions } = await fetchDrivingGeometryAndHighways(orderedPoints);
  const tollPlazas = plan.isOfflineEstimate ? [] : await fetchTollBoothsAlongRoute(routeCoords);
  const estimatedTollPaise = tollPlazas.length * 11500;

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
    legs: opt.legs,
    totalDistanceKm: opt.totalDistanceKm,
    totalDurationMinutes: opt.totalDurationMinutes,
    estimatedFuelLiters: opt.estimatedFuelLiters,
    estimatedPetrolPaise: opt.estimatedPetrolPaise,
    selectedOptionIndex: optionIndex,
    savedKm: Math.max(0, Math.round((origKm - opt.totalDistanceKm) * 10) / 10),
    savedMinutes: Math.max(0, origMin - opt.totalDurationMinutes),
    savedPetrolPaise: Math.max(0, origPetrol - opt.estimatedPetrolPaise),
    routeCoords,
    waypoints: orderedPoints.map((p) => ({ label: p.label, lat: p.lat, lon: p.lon })),
    highwaysUsed,
    tollPlazas,
    estimatedTollPaise,
    googleMapsUrl,
    instructions,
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
