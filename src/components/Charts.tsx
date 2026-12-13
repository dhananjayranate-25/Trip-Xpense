import React from 'react';
import type { MemberFinancialSummary } from '../domain/financialEngine';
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
    const cat = e.category.trim() || 'Uncategorized';
    totals[cat] = (totals[cat] ?? 0) + e.amountPaise;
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

export const MemberBarChart: React.FC<{
  members: MemberFinancialSummary[];
  currency: string;
}> = ({ members, currency }) => {
  if (members.length === 0) {
    return <p className="text-muted">Add members to view contribution vs share chart.</p>;
  }
  const maxVal = Math.max(
    1,
    ...members.map((m) =>
      Math.max(m.totalContributionPaise + m.personalPaymentsMadePaise, m.totalExpenseSharePaise)
    )
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', gap: 14, fontSize: 11 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: '#0D9488' }} />
          Contributed / Paid
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: '#1E40AF' }} />
          Expense Share
        </span>
      </div>
      {members.map((m) => {
        const paidTotal = m.totalContributionPaise + m.personalPaymentsMadePaise;
        const paidPct = Math.round((paidTotal / maxVal) * 100);
        const sharePct = Math.round((m.totalExpenseSharePaise / maxVal) * 100);
        return (
          <div key={m.memberId}>
            <div className="row-between" style={{ fontSize: 12, marginBottom: 3 }}>
              <strong>{m.fullName}</strong>
              <span className="text-muted">
                {formatCurrency(paidTotal, currency)} / {formatCurrency(m.totalExpenseSharePaise, currency)}
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{ height: 7, background: 'var(--border)', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ width: `${paidPct}%`, height: '100%', background: '#0D9488' }} />
              </div>
              <div style={{ height: 7, background: 'var(--border)', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ width: `${sharePct}%`, height: '100%', background: '#1E40AF' }} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const DailyTrendChart: React.FC<{ expenses: Expense[]; currency: string }> = ({
  expenses,
  currency,
}) => {
  const byDay: Record<string, number> = {};
  for (const e of expenses) {
    const key = new Date(e.expenseDate).toISOString().slice(0, 10);
    byDay[key] = (byDay[key] ?? 0) + e.amountPaise;
  }
  const days = Object.entries(byDay).sort((a, b) => a[0].localeCompare(b[0]));
  if (days.length === 0) {
    return <p className="text-muted">Add expenses to view daily spending trend.</p>;
  }
  const maxDay = Math.max(1, ...days.map((d) => d[1]));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {days.map(([day, amt]) => {
        const pct = Math.round((amt / maxDay) * 100);
        const label = new Date(day).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
        return (
          <div key={day}>
            <div className="row-between" style={{ fontSize: 12, marginBottom: 3 }}>
              <span>{label}</span>
              <strong>{formatCurrency(amt, currency)}</strong>
            </div>
            <div style={{ height: 8, background: 'var(--border)', borderRadius: 6, overflow: 'hidden' }}>
              <div style={{ width: `${pct}%`, height: '100%', background: '#EA580C' }} />
            </div>
          </div>
        );
      })}
    </div>
  );
};
