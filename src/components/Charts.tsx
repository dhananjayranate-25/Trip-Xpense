import React from 'react';
import type { Expense } from '../types/models';
import { formatCurrency } from '../utils/currency';

const PALETTE = ['#0D1B3E', '#1E40AF', '#0D9488', '#EA580C', '#16A34A', '#0284C7', '#9333EA', '#DB2777'];

export const CategoryDonutChart: React.FC<{ expenses: Expense[]; currency: string }> = ({
  expenses,
  currency,
}) => {
  const totals: Record<string, number> = {};
  let grandTotal = 0;
  for (const e of expenses) {
    totals[e.category] = (totals[e.category] ?? 0) + e.amountPaise;
    grandTotal += e.amountPaise;
  }

  const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0 || grandTotal === 0) {
    return <p className="text-muted">Add expenses to view category breakdown.</p>;
  }

  let offset = 0;
  const radius = 42;
  const circumference = 2 * Math.PI * radius;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
      <svg width="120" height="120" viewBox="0 0 120 120">
        {entries.map(([cat, val], idx) => {
          const frac = val / grandTotal;
          const dash = frac * circumference;
          const el = (
            <circle
              key={cat}
              cx="60"
              cy="60"
              r={radius}
              fill="transparent"
              stroke={PALETTE[idx % PALETTE.length]}
              strokeWidth="20"
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 60 60)"
            />
          );
          offset += dash;
          return el;
        })}
      </svg>
      <div style={{ flex: 1, minWidth: 160 }}>
        {entries.map(([cat, val], idx) => (
          <div key={cat} className="row-between" style={{ marginBottom: 4, fontSize: 13 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 3,
                  background: PALETTE[idx % PALETTE.length],
                  display: 'inline-block',
                }}
              />
              <span style={{ textTransform: 'capitalize' }}>{cat}</span>
            </span>
            <strong>{formatCurrency(val, currency)}</strong>
          </div>
        ))}
      </div>
    </div>
  );
};
