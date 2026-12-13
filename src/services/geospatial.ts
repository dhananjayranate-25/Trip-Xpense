export interface LatLon {
  lat: number;
  lon: number;
}

export function haversineMeters(a: LatLon, b: LatLon): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

export function haversineKm(a: LatLon, b: LatLon): number {
  return haversineMeters(a, b) / 1000;
}

/**
 * Computes minimum distance (in meters) from a GPS point to a polyline of [lat, lon] pairs.
 * Uses local equirectangular projection per segment, accurate for route deviation checks.
 */
export function pointToPolylineDistanceMeters(
  point: LatLon,
  polyline: [number, number][]
): number {
  if (polyline.length === 0) return Infinity;
  if (polyline.length === 1) {
    return haversineMeters(point, { lat: polyline[0][0], lon: polyline[0][1] });
  }

  const cosLat = Math.cos((point.lat * Math.PI) / 180);
  const metersPerDegLat = 111132.92;
  const metersPerDegLon = 111412.84 * cosLat;

  const px = point.lon * metersPerDegLon;
  const py = point.lat * metersPerDegLat;

  let minDistSq = Infinity;

  for (let i = 0; i < polyline.length - 1; i++) {
    const [lat1, lon1] = polyline[i];
    const [lat2, lon2] = polyline[i + 1];

    const ax = lon1 * metersPerDegLon;
    const ay = lat1 * metersPerDegLat;
    const bx = lon2 * metersPerDegLon;
    const by = lat2 * metersPerDegLat;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;

    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    }

    const projX = ax + t * dx;
    const projY = ay + t * dy;
    const distSq = (px - projX) ** 2 + (py - projY) ** 2;
    if (distSq < minDistSq) minDistSq = distSq;
  }

  return Math.sqrt(minDistSq);
}

export interface ElevationPoint {
  lat: number;
  lon: number;
  elevationM: number;
}

export interface ElevationSummary {
  points: ElevationPoint[];
  minM: number;
  maxM: number;
  gainM: number;
}

const elevationCache = new Map<string, ElevationSummary>();

export async function fetchRouteElevation(
  routeCoords: [number, number][]
): Promise<ElevationSummary | null> {
  if (routeCoords.length < 2) return null;

  const sampleCount = Math.min(24, routeCoords.length);
  const sampled: [number, number][] = [];
  for (let i = 0; i < sampleCount; i++) {
    const idx = Math.min(
      routeCoords.length - 1,
      Math.round((i * (routeCoords.length - 1)) / (sampleCount - 1))
    );
    sampled.push(routeCoords[idx]);
  }

  const key = sampled.map(([lat, lon]) => `${lat.toFixed(2)},${lon.toFixed(2)}`).join('|');
  const cached = elevationCache.get(key);
  if (cached) return cached;

  const lats = sampled.map(([lat]) => lat.toFixed(5)).join(',');
  const lons = sampled.map(([, lon]) => lon.toFixed(5)).join(',');

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(
      `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;

    const json = (await res.json()) as { elevation?: number[] };
    const elevs = json.elevation;
    if (!elevs || elevs.length === 0) return null;

    const points: ElevationPoint[] = sampled.map(([lat, lon], idx) => ({
      lat,
      lon,
      elevationM: Math.round(elevs[idx] ?? 0),
    }));

    let minM = Infinity;
    let maxM = -Infinity;
    let gainM = 0;

    for (let i = 0; i < points.length; i++) {
      const e = points[i].elevationM;
      if (e < minM) minM = e;
      if (e > maxM) maxM = e;
      if (i > 0 && e > points[i - 1].elevationM) {
        gainM += e - points[i - 1].elevationM;
      }
    }

    const summary: ElevationSummary = { points, minM, maxM, gainM };
    elevationCache.set(key, summary);
    return summary;
  } catch {
    return null;
  }
}

export interface WeatherInfo {
  label: string;
  temperatureC: number;
  windKmh: number;
  condition: string;
}

function describeWmoWeatherCode(code: number): string {
  if (code === 0) return 'Clear Sky';
  if (code <= 3) return 'Partly Cloudy';
  if (code <= 48) return 'Foggy';
  if (code <= 57) return 'Drizzle';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Cloudy';
}

export async function fetchPointWeather(
  label: string,
  lat: number,
  lon: number
): Promise<WeatherInfo | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,weather_code,wind_speed_10m`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;

    const json = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        weather_code?: number;
        wind_speed_10m?: number;
      };
    };

    if (!json.current || json.current.temperature_2m == null) return null;
    return {
      label,
      temperatureC: Math.round(json.current.temperature_2m),
      windKmh: Math.round(json.current.wind_speed_10m ?? 0),
      condition: describeWmoWeatherCode(json.current.weather_code ?? 0),
    };
  } catch {
    return null;
  }
}
