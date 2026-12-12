import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Maximize2, Minimize2 } from 'lucide-react';
import type { RoutePlanSummary } from '../services/routePlanner';

export const RouteMap: React.FC<{ routePlan: RoutePlanSummary }> = ({ routePlan }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !routePlan.routeCoords || routePlan.routeCoords.length === 0) return;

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

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 18,
    }).addTo(map);

    const polyline = L.polyline(routePlan.routeCoords, {
      color: '#1E40AF',
      weight: 4,
      opacity: 0.9,
    }).addTo(map);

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

    map.fitBounds(polyline.getBounds(), { padding: [44, 44] });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [routePlan]);

  useEffect(() => {
    const t = setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 100);
    return () => clearTimeout(t);
  }, [expanded]);

  if (!routePlan.routeCoords || routePlan.routeCoords.length === 0) return null;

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
              background: '#fff',
              boxShadow: '0 12px 40px rgba(0,0,0,0.45)',
            }
          : {
              position: 'relative',
              width: '100%',
              height: 340,
              borderRadius: 12,
              overflow: 'hidden',
              marginBottom: 10,
              border: '1px solid var(--border)',
            }
      }
    >
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      <button
        type="button"
        title={expanded ? 'Minimize Map' : 'Expand Map'}
        onClick={() => setExpanded(!expanded)}
        style={{
          position: 'absolute',
          top: 10,
          right: 10,
          zIndex: 1000,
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
  );
};
