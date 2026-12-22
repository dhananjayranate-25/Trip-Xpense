import React, { useState } from 'react';
import { ArrowLeft, FileDown, Info, Share2 } from 'lucide-react';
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
  memberNameById?: Record<string, string>;
  onBack: () => void;
}> = ({ trip, member, contributions, expenses, splits, memberNameById = {}, onBack }) => {
  const [expandedSplitExpenseId, setExpandedSplitExpenseId] = useState<string | null>(null);
  const cur = trip.currency;
  const memberContribs = contributions.filter((c) => c.memberId === member.memberId);
  const personalExpenses = expenses.filter(
    (e) => e.paymentSource === 'personal_member' && e.paidByMemberId === member.memberId
  );
  const expenseById = Object.fromEntries(expenses.map((e) => [e.id, e]));
  const activeExpenses = expenses
    .filter((e) => !e.isDeleted)
    .sort((a, b) => a.expenseDate - b.expenseDate);
  const memberSplits = splits.filter(
    (s) => s.memberId === member.memberId && !s.isDeleted && Boolean(expenseById[s.expenseId])
  );
  const memberShareByExpenseId = new Map<string, number>();
  for (const s of memberSplits) {
    memberShareByExpenseId.set(
      s.expenseId,
      (memberShareByExpenseId.get(s.expenseId) ?? 0) + s.sharePaise
    );
  }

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
                allSplits: splits,
                memberNameById,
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
                allSplits: splits,
                memberNameById,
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
        {activeExpenses.length === 0 ? (
          <div className="card text-muted">No expense shares allocated yet.</div>
        ) : (
          activeExpenses.map((exp) => {
            const expSplits = splits.filter(
              (x) => x.expenseId === exp.id && !x.isDeleted && x.sharePaise > 0
            );
            const myShare = memberShareByExpenseId.get(exp.id) ?? 0;
            const isExpanded = expandedSplitExpenseId === exp.id;
            return (
              <div key={exp.id} className="card">
                <div className="row-between">
                  <div>
                    <strong>{exp.title}</strong>
                    <div
                      className="text-muted"
                      style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
                    >
                      <span>{new Date(exp.expenseDate).toLocaleDateString()}</span>
                      <span>•</span>
                      <span>
                        Total Bill:{' '}
                        {expSplits.length > 0
                          ? `${formatCurrency(exp.amountPaise, cur)} / ${expSplits.length}`
                          : formatCurrency(exp.amountPaise, cur)}
                      </span>
                      {expSplits.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          style={{ padding: '2px 6px', fontSize: 11 }}
                          title="Show included members"
                          onClick={() =>
                            setExpandedSplitExpenseId(isExpanded ? null : exp.id)
                          }
                        >
                          <Info size={12} /> {expSplits.length}
                        </button>
                      )}
                    </div>
                  </div>
                  <strong>{formatCurrency(myShare, cur)}</strong>
                </div>
                {isExpanded && expSplits.length > 0 && (
                  <div
                    className="text-muted"
                    style={{
                      marginTop: 8,
                      paddingTop: 8,
                      borderTop: '1px solid var(--border)',
                      fontSize: 12,
                    }}
                  >
                    <strong>Included ({expSplits.length}): </strong>
                    {expSplits
                      .map(
                        (x) =>
                          `${memberNameById[x.memberId] ?? 'Member'} (${formatCurrency(x.sharePaise, cur)})`
                      )
                      .join(', ')}
                  </div>
                )}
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
        <footer className="app-footer">
          Trip Xpense &bull; Created by <strong>Dhananjay Ranate</strong>
        </footer>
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
