export interface PlaceSuggestion {
  label: string;
  lat: number;
  lon: number;
  name?: string;
  category?: string;
  fullAddress?: string;
  countryCode?: string;
}

const searchCache = new Map<string, PlaceSuggestion[]>();
const RECENT_STORAGE_KEY = 'tx_recent_place_searches_v1';
const MAX_RECENT = 8;

function formatPhotonCategory(osmKey?: string, osmValue?: string, type?: string): string {
  const v = (osmValue || type || '').replace(/_/g, ' ').trim();
  const k = (osmKey || '').toLowerCase();

  if (osmValue === 'place_of_worship') return 'Temple / Religious';
  if (osmValue === 'fuel') return 'Petrol Pump';
  if (osmValue === 'charging_station') return 'EV Charging';
  if (osmValue === 'station' || osmValue === 'halt') return 'Railway Station';
  if (osmValue === 'aerodrome' || osmValue === 'airport') return 'Airport';
  if (osmValue === 'beach') return 'Beach';
  if (osmValue === 'peak' || osmValue === 'mountain_pass') return 'Mountain / Peak';
  if (osmValue === 'viewpoint') return 'Viewpoint';
  if (osmValue === 'attraction' || osmValue === 'museum' || osmValue === 'monument') {
    return 'Tourist Attraction';
  }
  if (osmValue === 'hotel' || osmValue === 'resort' || osmValue === 'guest_house') {
    return 'Hotel / Resort';
  }
  if (osmValue === 'restaurant' || osmValue === 'cafe' || osmValue === 'fast_food') {
    return 'Restaurant / Cafe';
  }
  if (osmValue === 'hospital' || osmValue === 'clinic' || osmValue === 'pharmacy') {
    return 'Hospital / Medical';
  }
  if (osmValue === 'atm' || osmValue === 'bank') return 'ATM / Bank';
  if (osmValue === 'parking') return 'Parking';
  if (k === 'place' && v) return v.charAt(0).toUpperCase() + v.slice(1);
  if (v) return v.charAt(0).toUpperCase() + v.slice(1);
  return 'Location';
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    street?: string;
    housenumber?: string;
    locality?: string;
    district?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
    countrycode?: string;
    osm_key?: string;
    osm_value?: string;
    type?: string;
  };
}

function normalizeText(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function bigramSimilarity(a: string, b: string): number {
  const s1 = normalizeText(a);
  const s2 = normalizeText(b);
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s1.length < 2 || s2.length < 2) return 0;

  const bigrams1 = new Set<string>();
  for (let i = 0; i < s1.length - 1; i++) bigrams1.add(s1.slice(i, i + 2));
  let matches = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    if (bigrams1.has(s2.slice(i, i + 2))) matches++;
  }
  return (2 * matches) / (s1.length - 1 + (s2.length - 1));
}

function generateQueryVariants(query: string): string[] {
  const q = query.trim();
  if (q.length < 3) return [];

  const variants = new Set<string>();
  const lower = q.toLowerCase();

  // 1. Common Indian spelling / phonetic normalizations
  const phoneticPairs: [RegExp, string][] = [
    [/si/g, 'shi'],
    [/sh/g, 's'],
    [/v/g, 'w'],
    [/w/g, 'v'],
    [/ee/g, 'i'],
    [/oo/g, 'u'],
    [/aa/g, 'a'],
    [/lonavla/gi, 'lonavala'],
    [/nasik/gi, 'nashik'],
    [/mahableshwar/gi, 'mahabaleshwar'],
  ];
  for (const [pattern, rep] of phoneticPairs) {
    const next = lower.replace(pattern, rep);
    if (next !== lower) variants.add(next);
  }

  // 2. Adjacent character transpositions (e.g. "omakr" -> "omkar", keeping first char priority)
  const words = lower.split(/\s+/);
  const firstWord = words[0];
  if (firstWord.length >= 4 && firstWord.length <= 14) {
    for (let i = 1; i < firstWord.length - 1; i++) {
      const swapped =
        firstWord.slice(0, i) +
        firstWord[i + 1] +
        firstWord[i] +
        firstWord.slice(i + 2);
      variants.add([swapped, ...words.slice(1)].join(' '));
    }
    // Also try swapping index 0 and 1 last
    const swap0 = firstWord[1] + firstWord[0] + firstWord.slice(2);
    variants.add([swap0, ...words.slice(1)].join(' '));
  }

  // 3. Single-character deletion in middle/end for accidental extra keystrokes
  if (firstWord.length >= 5 && firstWord.length <= 14) {
    for (let i = 2; i < firstWord.length; i++) {
      const deleted = firstWord.slice(0, i) + firstWord.slice(i + 1);
      variants.add([deleted, ...words.slice(1)].join(' '));
    }
  }

  variants.delete(lower);
  return Array.from(variants).slice(0, 4);
}

function scoreSuggestion(item: PlaceSuggestion, query: string): number {
  const q = normalizeText(query);
  const name = normalizeText(item.name || item.label);
  const full = normalizeText(item.fullAddress || item.label);

  let score = 0;
  if (name === q) score += 100;
  else if (name.startsWith(q)) score += 60;
  else if (name.includes(q)) score += 35;
  else if (full.includes(q)) score += 15;
  else {
    // Fuzzy bigram similarity for typo-recovered matches (e.g., "omakr" -> "Omkareshwar")
    score += Math.round(bigramSimilarity(q, name.slice(0, Math.max(q.length + 2, 6))) * 40);
  }

  // Prefer major populated places (city/town) over small villages and administrative boundaries
  const cat = (item.category || '').toLowerCase();
  if (cat === 'administrative' || cat === 'county') {
    score -= 20;
  } else if (cat === 'city') {
    score += 35;
  } else if (cat === 'town') {
    score += 28;
  } else if (cat === 'suburb' || cat === 'locality') {
    score += 20;
  } else if (cat === 'village') {
    score += 10;
  } else if (cat === 'hamlet') {
    score += 5;
  }

  // Boost Indian locations slightly for Trip Xpense's primary audience without excluding global searches
  if (item.countryCode?.toLowerCase() === 'in') score += 12;

  return score;
}

function deduplicateSuggestions(items: PlaceSuggestion[]): PlaceSuggestion[] {
  const seen = new Set<string>();
  const out: PlaceSuggestion[] = [];
  for (const item of items) {
    const key = `${normalizeText(item.name || item.label)}:${item.lat.toFixed(2)},${item.lon.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

async function searchPhoton(
  query: string,
  signal?: AbortSignal
): Promise<PlaceSuggestion[]> {
  // Bias toward India center (lat=20.59, lon=78.96) so Indian temples/cities/stations rank first
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=20.5937&lon=78.9629&limit=10&lang=en`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) throw new Error('Photon search failed');

  const json = (await res.json()) as { features?: PhotonFeature[] };
  const features = json.features ?? [];

  const mapped: PlaceSuggestion[] = [];
  for (const f of features) {
    const coords = f.geometry?.coordinates;
    const p = f.properties;
    if (!coords || coords.length < 2 || !p) continue;
    const [lon, lat] = coords;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const streetPart = [p.housenumber, p.street].filter(Boolean).join(' ').trim();
    const cityPart = p.city || p.locality || p.district || p.county;
    const primaryName =
      p.name?.trim() || streetPart || cityPart || p.state || 'Unnamed Place';

    const addressParts = [
      streetPart && streetPart !== primaryName ? streetPart : '',
      p.locality && p.locality !== primaryName ? p.locality : '',
      cityPart && cityPart !== primaryName ? cityPart : '',
      p.state && p.state !== primaryName ? p.state : '',
      p.country || '',
    ].filter(Boolean);

    const uniqueAddress = Array.from(new Set(addressParts)).join(', ');
    const label = uniqueAddress ? `${primaryName}, ${uniqueAddress}` : primaryName;

    mapped.push({
      label,
      name: primaryName,
      category: formatPhotonCategory(p.osm_key, p.osm_value, p.type),
      fullAddress: uniqueAddress || primaryName,
      lat,
      lon,
      countryCode: p.countrycode,
    });
  }

  return mapped;
}

async function searchNominatim(
  query: string,
  signal?: AbortSignal
): Promise<PlaceSuggestion[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=7&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) throw new Error('Nominatim search failed');

  const data = (await res.json()) as {
    lat: string;
    lon: string;
    display_name: string;
    name?: string;
    class?: string;
    type?: string;
    address?: { country_code?: string };
  }[];

  return data
    .map((d) => {
      const lat = Number.parseFloat(d.lat);
      const lon = Number.parseFloat(d.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
      const parts = d.display_name.split(',').map((s) => s.trim()).filter(Boolean);
      const name = d.name?.trim() || parts[0] || d.display_name;
      const fullAddress = parts.slice(0, 4).join(', ');
      return {
        label: fullAddress,
        name,
        category: formatPhotonCategory(d.class, d.type),
        fullAddress,
        lat,
        lon,
        countryCode: d.address?.country_code,
      } as PlaceSuggestion;
    })
    .filter((x): x is PlaceSuggestion => x !== null);
}

export async function searchLocations(
  query: string,
  options?: { signal?: AbortSignal }
): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const cacheKey = q.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;

  let results: PlaceSuggestion[] = [];
  let photonFailed = false;

  try {
    results = await searchPhoton(q, options?.signal);
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    photonFailed = true;
  }

  // Fallback or supplement with Nominatim if Photon failed or returned too few results
  if (photonFailed || results.length < 3) {
    try {
      const nomResults = await searchNominatim(q, options?.signal);
      results = [...results, ...nomResults];
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      if (photonFailed && results.length === 0) {
        throw new Error('Location search unavailable. Check your connection.');
      }
    }
  }

  // Typo / spelling-variation recovery (e.g. "omakr" -> "omkar" -> Omkareshwar)
  if (results.length < 2) {
    const variants = generateQueryVariants(q);
    if (variants.length > 0) {
      const variantResults = await Promise.allSettled(
        variants.map((v) => searchPhoton(v, options?.signal))
      );
      for (const r of variantResults) {
        if (r.status === 'fulfilled') {
          results.push(...r.value);
        } else if ((r.reason as Error)?.name === 'AbortError') {
          throw r.reason;
        }
      }
    }
  }

  const deduped = deduplicateSuggestions(results);
  deduped.sort((a, b) => scoreSuggestion(b, q) - scoreSuggestion(a, q));

  const finalResults = deduped.slice(0, 8);
  if (finalResults.length > 0) {
    searchCache.set(cacheKey, finalResults);
  }
  return finalResults;
}

export function getRecentSearches(): PlaceSuggestion[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PlaceSuggestion[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(place: PlaceSuggestion): void {
  try {
    const current = getRecentSearches().filter(
      (p) =>
        !(
          normalizeText(p.label) === normalizeText(place.label) &&
          Math.abs(p.lat - place.lat) < 0.01 &&
          Math.abs(p.lon - place.lon) < 0.01
        )
    );
    const updated = [place, ...current].slice(0, MAX_RECENT);
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
}
