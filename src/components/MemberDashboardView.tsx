import React from 'react';
import { ArrowLeft, FileDown, Share2 } from 'lucide-react';
import type { MemberFinancialSummary } from '../domain/financialEngine';
import { exportMemberPdf } from '../services/pdfReports';
import type { Contribution, Expense, ExpenseSplit, Trip } from '../types/models';
import { formatCurrency } from '../utils/currency';

export const MemberDashboardView: React.FC<{
  trip: Trip;
  member: MemberFinancialSummary;
  contributions: Contribution[];
  expenses: Expense[];
  splits: ExpenseSplit[];
  onBack: () => void;
}> = ({ trip, member, contributions, expenses, splits, onBack }) => {
  const cur = trip.currency;
  const memberContribs = contributions.filter((c) => c.memberId === member.memberId);
  const personalExpenses = expenses.filter(
    (e) => e.paymentSource === 'personal_member' && e.paidByMemberId === member.memberId
  );
  const memberSplits = splits.filter((s) => s.memberId === member.memberId);
  const expenseById = Object.fromEntries(expenses.map((e) => [e.id, e]));

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button className="icon-btn" onClick={onBack} aria-label="Back">
            <ArrowLeft size={20} />
          </button>
          <div className="top-bar-title">
            <h1>{member.fullName}</h1>
            <span>
              {member.role.toUpperCase()} • {member.isActive ? 'Active' : 'Removed (History Kept)'}
            </span>
          </div>
        </div>
        <div className="top-actions">
          <button
            className="icon-btn"
            title="Download Member PDF"
            onClick={() =>
              exportMemberPdf({
                trip,
                member,
                contributions: memberContribs,
                splits: memberSplits,
                expenseById,
                action: 'download',
              })
            }
          >
            <FileDown size={19} />
          </button>
          <button
            className="icon-btn"
            title="Share Member PDF"
            onClick={() =>
              exportMemberPdf({
                trip,
                member,
                contributions: memberContribs,
                splits: memberSplits,
                expenseById,
                action: 'share',
              })
            }
          >
            <Share2 size={19} />
          </button>
        </div>
      </header>

      <main className="content">
        <div className="card">
          <div className="row-between" style={{ marginBottom: 10 }}>
            <strong>Member Financial Summary</strong>
            <span className="chip active">{member.settlementStatus.toUpperCase()}</span>
          </div>
          <StatLine label="Initial Contribution" value={formatCurrency(member.initialContributionPaise, cur)} />
          <StatLine label="Extra Contributions" value={formatCurrency(member.extraContributionPaise, cur)} />
          <StatLine label="Total Contribution" value={formatCurrency(member.totalContributionPaise, cur)} bold />
          <StatLine label="  • Cash Contribution" value={formatCurrency(member.cashContributionPaise, cur)} />
          <StatLine label="  • Online Contribution" value={formatCurrency(member.onlineContributionPaise, cur)} />
          <hr style={{ borderColor: 'var(--border)', opacity: 0.4 }} />
          <StatLine
            label="Personal Payments Made (Report A)"
            value={formatCurrency(member.personalPaymentsMadePaise, cur)}
          />
          <StatLine
            label="Total Expense Share (Report B)"
            value={formatCurrency(member.totalExpenseSharePaise, cur)}
          />
          <StatLine label="Remaining Budget" value={formatCurrency(member.remainingBudgetPaise, cur)} />
          <hr style={{ borderColor: 'var(--border)', opacity: 0.4 }} />
          {member.amountToReceivePaise > 0 ? (
            <StatLine
              label="Amount to Receive"
              value={formatCurrency(member.amountToReceivePaise, cur)}
              color="var(--success)"
              bold
            />
          ) : member.amountToPayPaise > 0 ? (
            <StatLine
              label="Amount to Pay"
              value={formatCurrency(member.amountToPayPaise, cur)}
              color="var(--error)"
              bold
            />
          ) : (
            <StatLine label="Net Balance" value="Settled (0)" color="var(--teal)" bold />
          )}
        </div>

        <h3 style={{ margin: '14px 0 8px' }}>A. Personal Payment Report</h3>
        {personalExpenses.length === 0 ? (
          <div className="card text-muted">No direct personal payments made.</div>
        ) : (
          personalExpenses.map((e) => (
            <div key={e.id} className="card row-between">
              <div>
                <strong>{e.title}</strong>
                <div className="text-muted">
                  {new Date(e.expenseDate).toLocaleDateString()} • {e.paymentMethod}
                </div>
              </div>
              <strong>{formatCurrency(e.amountPaise, cur)}</strong>
            </div>
          ))
        )}

        <h3 style={{ margin: '14px 0 8px' }}>B. Expense Share Report</h3>
        {memberSplits.length === 0 ? (
          <div className="card text-muted">No expense shares allocated yet.</div>
        ) : (
          memberSplits.map((s) => {
            const exp = expenseById[s.expenseId];
            return (
              <div key={s.id} className="card row-between">
                <div>
                  <strong>{exp?.title ?? 'Expense'}</strong>
                  <div className="text-muted">
                    Total Bill: {exp ? formatCurrency(exp.amountPaise, cur) : '-'}
                  </div>
                </div>
                <strong>{formatCurrency(s.sharePaise, cur)}</strong>
              </div>
            );
          })
        )}

        <h3 style={{ margin: '14px 0 8px' }}>Contribution History</h3>
        {memberContribs.map((c) => (
          <div key={c.id} className="card row-between">
            <div>
              <strong>{c.description}</strong>
              <div className="text-muted">
                {new Date(c.contributedAt).toLocaleDateString()} • {c.paymentMethod}
              </div>
            </div>
            <strong className="text-success">{formatCurrency(c.amountPaise, cur)}</strong>
          </div>
        ))}
      </main>
    </div>
  );
};

const StatLine: React.FC<{ label: string; value: string; bold?: boolean; color?: string }> = ({
  label,
  value,
  bold,
  color,
}) => (
  <div className="row-between" style={{ padding: '4px 0', fontSize: 14 }}>
    <span style={{ fontWeight: bold ? 700 : 400 }}>{label}</span>
    <span style={{ fontWeight: bold ? 800 : 600, color }}>{value}</span>
  </div>
);
