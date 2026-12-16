import React from 'react';
import { formatDuration, type RoutePlanSummary } from '../services/routePlanner';
import { formatCurrency } from '../utils/currency';

function cleanHighways(raw: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    for (const part of item.split(/[;]/)) {
      const trimmed = part.trim();
      if (!trimmed || /^\d+$/.test(trimmed)) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(trimmed);
      }
    }
  }
  return out.slice(0, 8);
}

export const RouteSummaryDetails: React.FC<{
  routePlan: RoutePlanSummary;
  currency: string;
}> = ({ routePlan, currency }) => {
  const highways = cleanHighways(routePlan.highwaysUsed ?? []);

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 8, gap: 8 }}>
        <strong style={{ fontSize: 14 }}>
          {(routePlan.selectedOptionIndex ?? 0) === 0
            ? 'Best Route Order'
            : `Option ${(routePlan.selectedOptionIndex ?? 0) + 1} Route Order`}
        </strong>
        <span className="chip active" style={{ fontWeight: 700 }}>
          {routePlan.totalDistanceKm} km • {formatDuration(routePlan.totalDurationMinutes)}
        </span>
      </div>

      {routePlan.isOfflineEstimate && (
        <div className="text-muted" style={{ marginBottom: 8, fontSize: 12 }}>
          Estimated via coordinates (OSRM busy/offline)
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {routePlan.legs.map((leg, idx) => (
          <div
            key={idx}
            style={{
              padding: '10px 12px',
              borderRadius: 12,
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderLeft: '3.5px solid #0D9488',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              boxShadow: '0 1px 3px rgba(13, 27, 62, 0.04)',
            }}
          >
            <div style={{ flex: '1 1 220px', minWidth: 0 }}>
              <div
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: 0.5,
                  color: '#0D9488',
                  marginBottom: 6,
                }}
              >
                Leg {idx + 1}
              </div>
              <div style={{ display: 'flex', alignItems: 'stretch', gap: 9 }}>
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    paddingTop: 4,
                    paddingBottom: 4,
                  }}
                >
                  <span
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: '50%',
                      background: '#0D1B3E',
                      border: '2px solid #fff',
                      boxShadow: '0 0 0 1.5px #0D1B3E',
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      width: 0,
                      flex: 1,
                      minHeight: 14,
                      borderLeft: '1.5px dashed #94A3B8',
                      margin: '3px 0',
                    }}
                  />
                  <span
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: '50%',
                      background: '#DC2626',
                      border: '2px solid #fff',
                      boxShadow: '0 0 0 1.5px #DC2626',
                      flexShrink: 0,
                    }}
                  />
                </div>
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: 12.5,
                    lineHeight: 1.35,
                  }}
                >
                  <div>
                    <span className="text-muted" style={{ fontSize: 10.5, display: 'block' }}>
                      From
                    </span>
                    <strong>{leg.from}</strong>
                  </div>
                  <div>
                    <span className="text-muted" style={{ fontSize: 10.5, display: 'block' }}>
                      To
                    </span>
                    <strong>{leg.to}</strong>
                  </div>
                </div>
              </div>
            </div>

            <div
              style={{
                background: 'rgba(13, 148, 136, 0.1)',
                border: '1px solid rgba(13, 148, 136, 0.25)',
                padding: '7px 12px',
                borderRadius: 10,
                textAlign: 'right',
                whiteSpace: 'nowrap',
                minWidth: 96,
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 800, color: '#0F766E' }}>
                {leg.distanceKm} km
              </div>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)' }}>
                {formatDuration(leg.durationMinutes)}
              </div>
            </div>
          </div>
        ))}
      </div>

      {highways.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 4, color: 'var(--text-muted)' }}>
            HIGHWAYS & ROADS
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {highways.map((hw) => (
              <span
                key={hw}
                style={{
                  fontSize: 11,
                  padding: '2px 8px',
                  borderRadius: 6,
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                }}
              >
                {hw}
              </span>
            ))}
          </div>
        </div>
      )}

      <div
        className="row-between"
        style={{
          marginTop: 10,
          paddingTop: 8,
          borderTop: '1px solid var(--border)',
          fontSize: 13,
        }}
      >
        <span>
          Est. Fuel: <strong>{routePlan.estimatedFuelLiters} L</strong>
        </span>
        <strong className="text-teal">
          Petrol: {formatCurrency(routePlan.estimatedPetrolPaise, currency)}
        </strong>
      </div>
    </div>
  );
};
