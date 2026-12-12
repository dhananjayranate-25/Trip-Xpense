import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { RoutePlanSummary } from '../services/routePlanner';

export const RouteMap: React.FC<{ routePlan: RoutePlanSummary }> = ({ routePlan }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !routePlan.routeCoords || routePlan.routeCoords.length === 0) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(el, { zoomControl: true });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 18,
    }).addTo(map);

    const polyline = L.polyline(routePlan.routeCoords, {
      color: '#1E40AF',
      weight: 4,
      opacity: 0.9,
    }).addTo(map);

    // Numbered waypoint markers
    (routePlan.waypoints ?? []).forEach((wp, idx) => {
      const isStart = idx === 0;
      const badge = isStart ? 'S' : String(idx);
      const icon = L.divIcon({
        className: 'custom-route-pin',
        html: `<div style="background:${isStart ? '#0D1B3E' : '#0D9488'};color:#fff;width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${badge}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      L.marker([wp.lat, wp.lon], { icon }).bindPopup(wp.label).addTo(map);
    });

    // Toll plaza markers
    (routePlan.tollPlazas ?? []).forEach((tp) => {
      const tollIcon = L.divIcon({
        className: 'custom-toll-pin',
        html: `<div style="background:#EA580C;color:#fff;width:20px;height:20px;border-radius:4px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;border:1.5px solid #fff;box-shadow:0 2px 4px rgba(0,0,0,0.3);">T</div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });
      L.marker([tp.lat, tp.lon], { icon: tollIcon })
        .bindPopup(`Toll: ${tp.name}`)
        .addTo(map);
    });

    map.fitBounds(polyline.getBounds(), { padding: [24, 24] });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [routePlan]);

  if (!routePlan.routeCoords || routePlan.routeCoords.length === 0) return null;

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: 260,
        borderRadius: 12,
        overflow: 'hidden',
        marginBottom: 10,
        border: '1px solid var(--border)',
      }}
    />
  );
};
