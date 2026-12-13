import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  CloudSun,
  Compass,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  Mountain,
  Navigation,
  Route,
  X,
} from 'lucide-react';
import { formatDuration, type RoutePlanSummary } from '../services/routePlanner';
import type { PlaceSuggestion } from '../services/locationSearch';
import {
  NEARBY_CATEGORIES,
  fetchNearbyPlaces,
  pickRouteAnchors,
  type NearbyCategory,
  type NearbyPlace,
} from '../services/nearbyPlaces';
import {
  fetchPointWeather,
  fetchRouteElevation,
  pointToPolylineDistanceMeters,
  type ElevationSummary,
  type WeatherInfo,
} from '../services/geospatial';
import { LocationSearchInput } from './LocationSearchInput';

type MapLayerKey = 'standard' | 'satellite' | 'terrain';

const MAP_LAYERS: Record<
  MapLayerKey,
  { label: string; url: string; attribution: string; maxZoom: number }
> = {
  standard: {
    label: 'Standard',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap',
    maxZoom: 18,
  },
  satellite: {
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri',
    maxZoom: 18,
  },
  terrain: {
    label: 'Terrain',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenTopoMap (CC-BY-SA)',
    maxZoom: 17,
  },
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface RouteMapProps {
  routePlan: RoutePlanSummary;
  onAddWaypoint?: (place: { label: string; lat: number; lon: number }) => void;
}

export const RouteMap: React.FC<RouteMapProps> = ({ routePlan, onAddWaypoint }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const nearbyLayerRef = useRef<L.LayerGroup | null>(null);
  const selectedLayerRef = useRef<L.LayerGroup | null>(null);
  const gpsLayerRef = useRef<L.LayerGroup | null>(null);
  const polylineBoundsRef = useRef<L.LatLngBounds | null>(null);
  const nearbyAbortRef = useRef<AbortController | null>(null);
  const gpsWatchIdRef = useRef<number | null>(null);
  const onAddWaypointRef = useRef(onAddWaypoint);
  onAddWaypointRef.current = onAddWaypoint;

  const [expanded, setExpanded] = useState(false);
  const [mapLayer, setMapLayer] = useState<MapLayerKey>('standard');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlace, setSelectedPlace] = useState<PlaceSuggestion | null>(null);

  const [activeCategories, setActiveCategories] = useState<NearbyCategory[]>([]);
  const [loadingCategories, setLoadingCategories] = useState<Record<string, boolean>>({});
  const [placesByCategory, setPlacesByCategory] = useState<
    Partial<Record<NearbyCategory, NearbyPlace[]>>
  >({});
  const [nearbyError, setNearbyError] = useState<string | null>(null);
  const [scopeMode, setScopeMode] = useState<'route' | 'selected' | number>('route');
  const [radiusMeters, setRadiusMeters] = useState<number>(3000);
  const [mapZoom, setMapZoom] = useState<number>(10);

  const [gpsStatus, setGpsStatus] = useState<{
    lat: number;
    lon: number;
    deviationM: number;
    tracking: boolean;
  } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [showInsights, setShowInsights] = useState(false);
  const [showDirections, setShowDirections] = useState(false);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [elevation, setElevation] = useState<ElevationSummary | null>(null);
  const [weatherPoints, setWeatherPoints] = useState<WeatherInfo[]>([]);

  const waypoints = useMemo(() => routePlan.waypoints ?? [], [routePlan.waypoints]);
  const routeCoords = useMemo(() => routePlan.routeCoords ?? [], [routePlan.routeCoords]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || routeCoords.length === 0) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(el, {
      zoomControl: true,
      dragging: true,
      touchZoom: true,
      scrollWheelZoom: true,
      doubleClickZoom: true,
      boxZoom: true,
    });
    mapRef.current = map;

    const layerCfg = MAP_LAYERS[mapLayer];
    tileLayerRef.current = L.tileLayer(layerCfg.url, {
      attribution: layerCfg.attribution,
      maxZoom: layerCfg.maxZoom,
    }).addTo(map);

    const polyline = L.polyline(routeCoords, {
      color: '#1E40AF',
      weight: 4,
      opacity: 0.9,
    }).addTo(map);

    waypoints.forEach((wp, idx) => {
      const isStart = idx === 0;
      const isReturnEnd = routePlan.returnToStart && idx === waypoints.length - 1 && waypoints.length > 1;
      if (isReturnEnd) return; // Avoid duplicate pin on start when round-trip returns to start

      const isDest = !routePlan.returnToStart && idx === waypoints.length - 1 && waypoints.length > 1;
      const badge = isStart ? 'S' : isDest ? 'D' : String(idx);
      const bg = isStart ? '#0D1B3E' : isDest ? '#DC2626' : '#0D9488';
      const prefix = isStart ? 'Start: ' : isDest ? 'Destination: ' : `Stop ${idx}: `;

      const icon = L.divIcon({
        className: 'custom-route-pin',
        html: `<div style="background:${bg};color:#fff;width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${badge}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      L.marker([wp.lat, wp.lon], { icon })
        .bindPopup(`${prefix}${escapeHtml(wp.label)}`)
        .addTo(map);
    });

    (routePlan.tollPlazas ?? []).forEach((tp) => {
      const tollIcon = L.divIcon({
        className: 'custom-toll-pin',
        html: `<div style="background:#EA580C;color:#fff;width:20px;height:20px;border-radius:4px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;border:1.5px solid #fff;box-shadow:0 2px 4px rgba(0,0,0,0.3);">T</div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });
      L.marker([tp.lat, tp.lon], { icon: tollIcon })
        .bindPopup(`Toll: ${escapeHtml(tp.name)}`)
        .addTo(map);
    });

    nearbyLayerRef.current = L.layerGroup().addTo(map);
    selectedLayerRef.current = L.layerGroup().addTo(map);
    gpsLayerRef.current = L.layerGroup().addTo(map);

    const bounds = polyline.getBounds();
    polylineBoundsRef.current = bounds;
    map.fitBounds(bounds, { padding: [44, 44] });
    setMapZoom(map.getZoom());

    map.on('zoomend', () => {
      setMapZoom(map.getZoom());
    });

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      nearbyLayerRef.current = null;
      selectedLayerRef.current = null;
      gpsLayerRef.current = null;
      polylineBoundsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routePlan, routeCoords, waypoints]);

  // Switch tile layer without recreating the map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      tileLayerRef.current.remove();
    }
    const cfg = MAP_LAYERS[mapLayer];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);
    tileLayerRef.current.bringToBack();
  }, [mapLayer]);

  useEffect(() => {
    setPlacesByCategory({});
    setActiveCategories([]);
    setScopeMode('route');
    setNearbyError(null);
    setElevation(null);
    setWeatherPoints([]);
    setShowInsights(false);
  }, [routePlan]);

  useEffect(() => {
    const t = setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 100);
    return () => clearTimeout(t);
  }, [expanded]);

  useEffect(() => {
    return () => {
      if (gpsWatchIdRef.current != null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }
      nearbyAbortRef.current?.abort();
    };
  }, []);

  const renderSelectedMarker = useCallback((place: PlaceSuggestion | null) => {
    const layer = selectedLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();
    if (!place) return;

    const icon = L.divIcon({
      className: 'custom-selected-pin',
      html: `<div style="background:#7C3AED;color:#fff;width:28px;height:28px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,0.4);"><span style="transform:rotate(45deg);font-size:12px;font-weight:700;">★</span></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 28],
    });

    const container = document.createElement('div');
    container.style.minWidth = '170px';
    container.innerHTML = `
      <div style="font-size:10px;font-weight:700;color:#7C3AED;text-transform:uppercase;margin-bottom:2px;">${escapeHtml(place.category || 'Selected Location')}</div>
      <div style="font-weight:700;font-size:13px;color:#0f172a;margin-bottom:2px;">${escapeHtml(place.name || place.label)}</div>
      ${place.fullAddress ? `<div style="font-size:11px;color:#475569;margin-bottom:4px;">${escapeHtml(place.fullAddress)}</div>` : ''}
      <div style="font-size:10px;color:#64748b;margin-bottom:6px;">${place.lat.toFixed(5)}, ${place.lon.toFixed(5)}</div>
    `;

    if (onAddWaypointRef.current) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = '+ Add as Trip Waypoint';
      btn.style.cssText =
        'width:100%;padding:5px 8px;border:none;border-radius:6px;background:#1E40AF;color:#fff;font-size:11px;font-weight:600;cursor:pointer;';
      btn.onclick = () => {
        onAddWaypointRef.current?.({
          label: place.label,
          lat: place.lat,
          lon: place.lon,
        });
      };
      container.appendChild(btn);
    }

    const marker = L.marker([place.lat, place.lon], { icon })
      .bindPopup(container)
      .addTo(layer);
    map.setView([place.lat, place.lon], Math.max(map.getZoom(), 14), { animate: true });
    marker.openPopup();
  }, []);

  const handleSelectSearchPlace = (place: PlaceSuggestion) => {
    setSelectedPlace(place);
    renderSelectedMarker(place);
  };

  const getAnchorsForScope = (scope: 'route' | 'selected' | number) => {
    if (scope === 'selected' && selectedPlace) {
      return [{ lat: selectedPlace.lat, lon: selectedPlace.lon }];
    }
    if (typeof scope === 'number' && waypoints[scope]) {
      const wp = waypoints[scope];
      return [{ lat: wp.lat, lon: wp.lon }];
    }
    return pickRouteAnchors(waypoints, routeCoords, 4);
  };

  const loadCategory = async (
    category: NearbyCategory,
    scope: 'route' | 'selected' | number,
    radius: number
  ) => {
    const anchors = getAnchorsForScope(scope);
    setLoadingCategories((prev) => ({ ...prev, [category]: true }));
    setNearbyError(null);

    try {
      const items = await fetchNearbyPlaces(category, anchors, radius);
      setPlacesByCategory((prev) => ({ ...prev, [category]: items }));
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setNearbyError('Nearby places service busy. Please try again.');
    } finally {
      setLoadingCategories((prev) => ({ ...prev, [category]: false }));
    }
  };

  const toggleCategory = async (category: NearbyCategory) => {
    const isActive = activeCategories.includes(category);
    if (isActive) {
      setActiveCategories((prev) => prev.filter((c) => c !== category));
      return;
    }
    setActiveCategories((prev) => [...prev, category]);
    if (!placesByCategory[category]) {
      await loadCategory(category, scopeMode, radiusMeters);
    }
  };

  const handleScopeOrRadiusChange = async (
    nextScope: 'route' | 'selected' | number,
    nextRadius: number
  ) => {
    setScopeMode(nextScope);
    setRadiusMeters(nextRadius);
    setPlacesByCategory({});
    setNearbyError(null);

    const map = mapRef.current;
    if (map) {
      if (nextScope === 'selected' && selectedPlace) {
        map.setView([selectedPlace.lat, selectedPlace.lon], 13, { animate: true });
      } else if (typeof nextScope === 'number' && waypoints[nextScope]) {
        const wp = waypoints[nextScope];
        map.setView([wp.lat, wp.lon], 13, { animate: true });
      } else if (polylineBoundsRef.current) {
        map.fitBounds(polylineBoundsRef.current, { padding: [44, 44] });
      }
    }

    if (activeCategories.length > 0) {
      await Promise.all(
        activeCategories.map((cat) => loadCategory(cat, nextScope, nextRadius))
      );
    }
  };

  const clearNearby = () => {
    setActiveCategories([]);
    setNearbyError(null);
  };

  // Render nearby places with zoom-aware marker clustering
  useEffect(() => {
    const layer = nearbyLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;
    layer.clearLayers();

    interface MarkerItem {
      place: NearbyPlace;
      color: string;
      badge: string;
      catLabel: string;
    }

    const allItems: MarkerItem[] = [];
    for (const cat of activeCategories) {
      const cfg = NEARBY_CATEGORIES.find((c) => c.id === cat);
      const items = placesByCategory[cat] ?? [];
      if (!cfg) continue;
      for (const place of items) {
        allItems.push({
          place,
          color: cfg.color,
          badge: cfg.badge,
          catLabel: cfg.label,
        });
      }
    }

    if (allItems.length === 0) return;

    // Grid-based clustering (42px cells at current zoom) when zoom < 16
    const cellSize = 42;
    const clusters = new Map<string, MarkerItem[]>();
    if (mapZoom < 16 && allItems.length > 12) {
      for (const item of allItems) {
        const pt = map.project([item.place.lat, item.place.lon], mapZoom);
        const key = `${Math.floor(pt.x / cellSize)}:${Math.floor(pt.y / cellSize)}`;
        const bucket = clusters.get(key) ?? [];
        bucket.push(item);
        clusters.set(key, bucket);
      }
    } else {
      allItems.forEach((item, i) => clusters.set(`single-${i}`, [item]));
    }

    clusters.forEach((group) => {
      if (group.length === 1) {
        const { place, color, badge, catLabel } = group[0];
        const icon = L.divIcon({
          className: 'custom-nearby-pin',
          html: `<div style="background:${color};color:#fff;min-width:20px;height:20px;padding:0 4px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:10px;border:1.5px solid #fff;box-shadow:0 2px 5px rgba(0,0,0,0.35);">${badge}</div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });

        const popupEl = document.createElement('div');
        popupEl.style.minWidth = '165px';
        popupEl.innerHTML = `
          <div style="font-size:10px;font-weight:700;color:${color};text-transform:uppercase;margin-bottom:2px;">
            ${escapeHtml(catLabel)}${place.distanceKm != null ? ` • ${place.distanceKm} km` : ''}
          </div>
          <div style="font-weight:700;font-size:13px;color:#0f172a;margin-bottom:3px;">${escapeHtml(place.name)}</div>
          ${place.subtitle ? `<div style="font-size:11px;color:#475569;margin-bottom:5px;">${escapeHtml(place.subtitle)}</div>` : ''}
          <a href="${place.googleMapsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;font-size:11px;font-weight:600;color:#1e40af;text-decoration:none;margin-bottom:4px;">Open in Google Maps →</a>
        `;

        if (onAddWaypointRef.current) {
          const addBtn = document.createElement('button');
          addBtn.type = 'button';
          addBtn.textContent = '+ Add as Stop';
          addBtn.style.cssText =
            'display:block;width:100%;margin-top:4px;padding:4px 8px;border:none;border-radius:6px;background:#0D9488;color:#fff;font-size:11px;font-weight:600;cursor:pointer;';
          addBtn.onclick = () => {
            onAddWaypointRef.current?.({
              label: place.name,
              lat: place.lat,
              lon: place.lon,
            });
          };
          popupEl.appendChild(addBtn);
        }

        L.marker([place.lat, place.lon], { icon }).bindPopup(popupEl).addTo(layer);
      } else {
        const avgLat = group.reduce((s, g) => s + g.place.lat, 0) / group.length;
        const avgLon = group.reduce((s, g) => s + g.place.lon, 0) / group.length;
        const clusterIcon = L.divIcon({
          className: 'custom-cluster-pin',
          html: `<div style="background:#0D1B3E;color:#fff;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;border:2px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,0.4);">${group.length}</div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        });
        const m = L.marker([avgLat, avgLon], { icon: clusterIcon }).addTo(layer);
        m.on('click', () => {
          map.setView([avgLat, avgLon], Math.min(17, map.getZoom() + 2), { animate: true });
        });
      }
    });
  }, [activeCategories, placesByCategory, mapZoom]);

  const updateGpsMarker = useCallback(
    (lat: number, lon: number, tracking: boolean) => {
      const deviationM = Math.round(pointToPolylineDistanceMeters({ lat, lon }, routeCoords));
      setGpsStatus({ lat, lon, deviationM, tracking });

      const layer = gpsLayerRef.current;
      if (!layer) return;
      layer.clearLayers();
      const gpsIcon = L.divIcon({
        className: 'custom-gps-pin',
        html: `<div style="width:16px;height:16px;border-radius:50%;background:#2563EB;border:3px solid #fff;box-shadow:0 0 0 4px rgba(37,99,235,0.3);"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });
      L.marker([lat, lon], { icon: gpsIcon })
        .bindPopup(
          `Your GPS Location<br/>${deviationM > 500 ? `Off route by ${(deviationM / 1000).toFixed(2)} km` : `On route (${deviationM} m)`}`
        )
        .addTo(layer);
    },
    [routeCoords]
  );

  const handleLocateMe = () => {
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported by your browser.');
      return;
    }
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        updateGpsMarker(latitude, longitude, !!gpsWatchIdRef.current);
        mapRef.current?.setView([latitude, longitude], 14, { animate: true });
      },
      () => {
        setGpsError('Location permission denied or GPS unavailable.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const toggleLiveTracking = () => {
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported by your browser.');
      return;
    }
    if (gpsWatchIdRef.current != null) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
      setGpsStatus((prev) => (prev ? { ...prev, tracking: false } : null));
      return;
    }
    setGpsError(null);
    gpsWatchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        updateGpsMarker(pos.coords.latitude, pos.coords.longitude, true);
      },
      () => {
        setGpsError('Live GPS tracking unavailable.');
      },
      { enableHighAccuracy: true, maximumAge: 5000 }
    );
  };

  const toggleInsights = async () => {
    const next = !showInsights;
    setShowInsights(next);
    if (!next || elevation || insightsLoading) return;

    setInsightsLoading(true);
    try {
      const startWp = waypoints[0];
      const endWp = waypoints[waypoints.length - 1];
      const [elevRes, startW, endW] = await Promise.all([
        fetchRouteElevation(routeCoords),
        startWp ? fetchPointWeather(startWp.label.split(',')[0], startWp.lat, startWp.lon) : null,
        endWp && endWp !== startWp
          ? fetchPointWeather(endWp.label.split(',')[0], endWp.lat, endWp.lon)
          : null,
      ]);
      if (elevRes) setElevation(elevRes);
      setWeatherPoints([startW, endW].filter((w): w is WeatherInfo => w !== null));
    } finally {
      setInsightsLoading(false);
    }
  };

  if (routeCoords.length === 0) return null;

  const totalVisible = activeCategories.reduce(
    (sum, cat) => sum + (placesByCategory[cat]?.length ?? 0),
    0
  );

  const renderElevationSvg = (elev: ElevationSummary) => {
    const w = 240;
    const h = 44;
    const span = Math.max(1, elev.maxM - elev.minM);
    const pts = elev.points
      .map((p, idx) => {
        const x = (idx / Math.max(1, elev.points.length - 1)) * w;
        const y = h - 4 - ((p.elevationM - elev.minM) / span) * (h - 8);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    return (
      <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
        <polyline fill="none" stroke="#0D9488" strokeWidth="2" points={pts} />
      </svg>
    );
  };

  return (
    <div
      style={
        expanded
          ? {
              position: 'fixed',
              inset: 12,
              zIndex: 60,
              borderRadius: 14,
              overflow: 'hidden',
              border: '2px solid var(--navy)',
              background: 'var(--surface)',
              boxShadow: '0 12px 40px rgba(0,0,0,0.45)',
              display: 'flex',
              flexDirection: 'column',
            }
          : {
              borderRadius: 12,
              overflow: 'hidden',
              marginBottom: 10,
              border: '1px solid var(--border)',
              background: 'var(--surface)',
            }
      }
    >
      {/* Search + Layer & GPS Controls */}
      <div
        style={{
          padding: '8px 10px',
          background: 'var(--surface)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
        }}
      >
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 210px', minWidth: 0 }}>
            <LocationSearchInput
              compact
              value={searchQuery}
              onChange={setSearchQuery}
              onSelect={handleSelectSearchPlace}
              placeholder="Search places, temples, stations, hotels..."
            />
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleLocateMe}
              title="Locate Me (Current GPS)"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '5px 8px',
                borderRadius: 8,
                fontSize: 11,
                fontWeight: 600,
                border: '1px solid var(--border)',
                background: 'var(--surface-alt)',
                color: 'var(--text)',
                cursor: 'pointer',
              }}
            >
              <LocateFixed size={13} color="#2563EB" /> GPS
            </button>

            <button
              type="button"
              onClick={toggleLiveTracking}
              title="Live GPS Route Deviation Check"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '5px 8px',
                borderRadius: 8,
                fontSize: 11,
                fontWeight: 600,
                border: `1px solid ${gpsStatus?.tracking ? '#2563EB' : 'var(--border)'}`,
                background: gpsStatus?.tracking ? '#2563EB' : 'var(--surface-alt)',
                color: gpsStatus?.tracking ? '#fff' : 'var(--text)',
                cursor: 'pointer',
              }}
            >
              <Compass size={13} />
              {gpsStatus?.tracking ? 'Tracking' : 'Track'}
            </button>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                border: '1px solid var(--border)',
                borderRadius: 8,
                overflow: 'hidden',
              }}
            >
              <span
                style={{
                  padding: '5px 6px',
                  background: 'var(--surface-alt)',
                  color: 'var(--text-muted)',
                  display: 'inline-flex',
                }}
              >
                <Layers size={12} />
              </span>
              {(['standard', 'satellite', 'terrain'] as MapLayerKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMapLayer(key)}
                  style={{
                    padding: '5px 7px',
                    fontSize: 11,
                    fontWeight: 600,
                    border: 'none',
                    cursor: 'pointer',
                    background: mapLayer === key ? 'var(--navy)' : 'var(--surface)',
                    color: mapLayer === key ? '#fff' : 'var(--text)',
                  }}
                >
                  {MAP_LAYERS[key].label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* GPS Status / Selected Place Preview */}
        {(gpsStatus || gpsError || selectedPlace) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            {gpsStatus && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '3px 8px',
                  borderRadius: 999,
                  background: gpsStatus.deviationM > 500 ? '#FEE2E2' : '#DCFCE7',
                  color: gpsStatus.deviationM > 500 ? '#991B1B' : '#166534',
                }}
              >
                <Navigation size={10} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                {gpsStatus.deviationM > 500
                  ? `Off Route (${(gpsStatus.deviationM / 1000).toFixed(2)} km away)`
                  : `On Route (${gpsStatus.deviationM} m)`}
              </span>
            )}
            {gpsError && <span style={{ fontSize: 11, color: 'var(--error)' }}>{gpsError}</span>}
            {selectedPlace && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 11,
                  padding: '3px 8px',
                  borderRadius: 999,
                  background: '#EDE9FE',
                  color: '#5B21B6',
                  fontWeight: 600,
                }}
              >
                ★ {selectedPlace.name || selectedPlace.label}
                {onAddWaypoint && (
                  <button
                    type="button"
                    onClick={() =>
                      onAddWaypoint({
                        label: selectedPlace.label,
                        lat: selectedPlace.lat,
                        lon: selectedPlace.lon,
                      })
                    }
                    style={{
                      border: 'none',
                      borderRadius: 999,
                      padding: '1px 6px',
                      background: '#7C3AED',
                      color: '#fff',
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    + Add Stop
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Clear selected location"
                  onClick={() => {
                    setSelectedPlace(null);
                    renderSelectedMarker(null);
                  }}
                  style={{
                    border: 'none',
                    background: 'none',
                    color: '#5B21B6',
                    cursor: 'pointer',
                    padding: 0,
                    display: 'inline-flex',
                  }}
                >
                  <X size={12} />
                </button>
              </span>
            )}
          </div>
        )}

        {/* Smart Nearby Places Explorer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--text)',
            }}
          >
            <MapPin size={13} color="var(--royal)" />
            Smart Nearby Places
            {activeCategories.length > 0 && (
              <span style={{ fontWeight: 500, color: 'var(--text-muted)', fontSize: 11 }}>
                ({totalVisible} found)
              </span>
            )}
          </span>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <select
              aria-label="Nearby search radius"
              value={String(radiusMeters)}
              onChange={(e) => void handleScopeOrRadiusChange(scopeMode, Number(e.target.value))}
              style={{
                fontSize: 11,
                padding: '3px 6px',
                borderRadius: 6,
                border: '1px solid var(--border)',
                background: 'var(--surface-alt)',
                color: 'var(--text)',
              }}
            >
              <option value="1000">1 km</option>
              <option value="3000">3 km</option>
              <option value="5000">5 km</option>
              <option value="10000">10 km</option>
            </select>

            <select
              aria-label="Nearby places search area"
              value={scopeMode === 'route' || scopeMode === 'selected' ? scopeMode : String(scopeMode)}
              onChange={(e) => {
                const v = e.target.value;
                const next =
                  v === 'route' || v === 'selected' ? v : Number(v);
                void handleScopeOrRadiusChange(next, radiusMeters);
              }}
              style={{
                fontSize: 11,
                padding: '3px 6px',
                borderRadius: 6,
                border: '1px solid var(--border)',
                background: 'var(--surface-alt)',
                color: 'var(--text)',
                maxWidth: 165,
              }}
            >
              <option value="route">Along Entire Route</option>
              {selectedPlace && (
                <option value="selected">
                  Near Selected: {(selectedPlace.name || selectedPlace.label).split(',')[0]}
                </option>
              )}
              {waypoints.map((wp, idx) => (
                <option key={`${wp.label}-${idx}`} value={String(idx)}>
                  Near {idx === 0 ? 'Start' : `Stop ${idx}`}: {wp.label.split(',')[0]}
                </option>
              ))}
            </select>

            {activeCategories.length > 0 && (
              <button
                type="button"
                onClick={clearNearby}
                title="Clear nearby pins"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '3px 7px',
                  borderRadius: 6,
                  border: '1px solid var(--border)',
                  background: 'var(--surface-alt)',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                }}
              >
                <X size={11} /> Clear
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          {NEARBY_CATEGORIES.map((cat) => {
            const isActive = activeCategories.includes(cat.id);
            const isLoading = !!loadingCategories[cat.id];
            const count = placesByCategory[cat.id]?.length;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => void toggleCategory(cat.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '4px 9px',
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: `1px solid ${isActive ? cat.color : 'var(--border)'}`,
                  background: isActive ? cat.color : 'var(--surface-alt)',
                  color: isActive ? '#ffffff' : 'var(--text)',
                  transition: 'all 0.15s ease',
                }}
              >
                {isLoading ? (
                  <Loader2 size={11} className="spin" />
                ) : (
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: isActive ? '#ffffff' : cat.color,
                      display: 'inline-block',
                    }}
                  />
                )}
                {cat.label}
                {isActive && !isLoading && count != null ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>

        {nearbyError && (
          <div style={{ fontSize: 11, color: 'var(--error)' }}>{nearbyError}</div>
        )}
      </div>

      {/* Map Canvas */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: expanded ? 'auto' : 360,
          flex: expanded ? 1 : undefined,
          minHeight: expanded ? 0 : undefined,
        }}
      >
        <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
        <div
          style={{
            position: 'absolute',
            bottom: 10,
            left: 10,
            zIndex: 1000,
            background: 'rgba(13, 27, 62, 0.88)',
            color: '#fff',
            borderRadius: 8,
            padding: '4px 9px',
            fontSize: 11,
            fontWeight: 600,
            pointerEvents: 'none',
          }}
        >
          {routePlan.totalDistanceKm} km • {formatDuration(routePlan.totalDurationMinutes)}
          {routePlan.isOfflineEstimate ? ' (Est.)' : ''}
        </div>
        <div
          style={{
            position: 'absolute',
            top: 10,
            right: 10,
            zIndex: 1000,
            display: 'flex',
            gap: 6,
          }}
        >
          {(routePlan.instructions?.length ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => setShowDirections((v) => !v)}
              title="Turn-by-Turn Route Instructions"
              style={{
                background: showDirections ? '#1E40AF' : '#0D1B3E',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: '6px 9px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                fontWeight: 600,
              }}
            >
              <Route size={13} /> Steps
            </button>
          )}
          <button
            type="button"
            onClick={() => void toggleInsights()}
            title="Route Elevation & Weather"
            style={{
              background: showInsights ? '#0D9488' : '#0D1B3E',
              color: '#fff',
              border: 'none',
              borderRadius: 8,
              padding: '6px 9px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            <Mountain size={13} /> Insights
          </button>

          <button
            type="button"
            title={expanded ? 'Minimize Map' : 'Expand Map'}
            onClick={() => setExpanded(!expanded)}
            style={{
              background: '#0D1B3E',
              color: '#fff',
              border: 'none',
              borderRadius: 8,
              padding: '6px 10px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            {expanded ? 'Close' : 'Full Map'}
          </button>
        </div>
      </div>

      {/* Turn-by-Turn Route Instructions */}
      {showDirections && (routePlan.instructions?.length ?? 0) > 0 && (
        <div
          style={{
            padding: '8px 10px',
            borderTop: '1px solid var(--border)',
            background: 'var(--surface-alt)',
            maxHeight: 150,
            overflowY: 'auto',
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4, color: 'var(--text)' }}>
            Turn-by-Turn Directions ({routePlan.instructions!.length} steps)
          </div>
          <ol style={{ margin: 0, paddingLeft: 18, fontSize: 11, color: 'var(--text-muted)' }}>
            {routePlan.instructions!.map((step, i) => (
              <li key={i} style={{ marginBottom: 2 }}>
                {step}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Elevation Profile & Weather Bar */}
      {showInsights && (
        <div
          style={{
            padding: '8px 10px',
            borderTop: '1px solid var(--border)',
            background: 'var(--surface-alt)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {insightsLoading ? (
            <span style={{ fontSize: 11, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Loader2 size={12} className="spin" /> Loading elevation & weather...
            </span>
          ) : (
            <>
              {elevation && (
                <div style={{ flex: '1 1 200px', minWidth: 180 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 2, color: 'var(--text)' }}>
                    Elevation Profile (Min {elevation.minM}m • Max {elevation.maxM}m • Gain +{elevation.gainM}m)
                  </div>
                  {renderElevationSvg(elevation)}
                </div>
              )}
              {weatherPoints.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {weatherPoints.map((w, i) => (
                    <div
                      key={`${w.label}-${i}`}
                      style={{
                        padding: '5px 9px',
                        borderRadius: 8,
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        fontSize: 11,
                      }}
                    >
                      <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <CloudSun size={12} color="var(--royal)" /> {w.label}: {w.temperatureC}°C
                      </div>
                      <div style={{ color: 'var(--text-muted)', fontSize: 10 }}>
                        {w.condition} • Wind {w.windKmh} km/h
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {!elevation && weatherPoints.length === 0 && (
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Elevation & weather data unavailable right now.
                </span>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
