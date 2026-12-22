import type {
  Account,
  AccountTransaction,
  Contribution,
  Expense,
  ExpenseSplit,
  MemberRole,
  Settlement,
  TripMember,
} from '../types/models';

export interface MemberFinancialSummary {
  memberId: string;
  fullName: string;
  role: MemberRole;
  isActive: boolean;
  initialContributionPaise: number;
  extraContributionPaise: number;
  totalContributionPaise: number;
  cashContributionPaise: number;
  onlineContributionPaise: number;
  personalPaymentsMadePaise: number;
  totalExpenseSharePaise: number;
  remainingBudgetPaise: number;
  settlementsPaidPaise: number;
  settlementsReceivedPaise: number;
  netBalancePaise: number;
  amountToReceivePaise: number;
  amountToPayPaise: number;
  settlementStatus: 'settled' | 'partial' | 'pending';
}

export interface TripFinancialSummary {
  totalContributionsPaise: number;
  totalExpensesPaise: number;
  commonFundExpensesPaise: number;
  personalMemberExpensesPaise: number;
  availableCommonCashPaise: number;
  availableCommonOnlinePaise: number;
  remainingGroupFundPaise: number;
  totalPendingSettlementsPaise: number;
  isReconciled: boolean;
  reconciliationDiscrepancyPaise: number;
}

export interface SettlementSuggestion {
  fromMemberId: string;
  fromMemberName: string;
  toMemberId: string;
  toMemberName: string;
  amountPaise: number;
}

export function computeMemberSummaries(params: {
  members: TripMember[];
  contributions: Contribution[];
  expenses: Expense[];
  splits: ExpenseSplit[];
  settlements: Settlement[];
}): MemberFinancialSummary[] {
  const activeContribs = params.contributions.filter((c) => !c.isDeleted);
  const activeExpenses = params.expenses.filter((e) => !e.isDeleted);
  const activeExpenseIds = new Set(activeExpenses.map((e) => e.id));
  const activeSplits = params.splits.filter(
    (s) => !s.isDeleted && activeExpenseIds.has(s.expenseId)
  );
  const activeSettlements = params.settlements.filter((s) => !s.isDeleted);

  return params.members
    .filter((m) => !m.isDeleted)
    .map((m) => {
      let initialContrib = 0;
      let extraContrib = 0;
      let cashContrib = 0;
      let onlineContrib = 0;

      for (const c of activeContribs) {
        if (c.memberId !== m.id) continue;
        if (c.isInitial) initialContrib += c.amountPaise;
        else extraContrib += c.amountPaise;

        if (c.paymentMethod === 'cash') cashContrib += c.amountPaise;
        else onlineContrib += c.amountPaise;
      }

      const totalContrib = initialContrib + extraContrib;

      let personalPayments = 0;
      for (const e of activeExpenses) {
        if (e.paymentSource === 'personal_member' && e.paidByMemberId === m.id) {
          personalPayments += e.amountPaise;
        }
      }

      let totalShare = 0;
      for (const s of activeSplits) {
        if (s.memberId === m.id) totalShare += s.sharePaise;
      }

      let settlementsPaid = 0;
      let settlementsReceived = 0;
      for (const st of activeSettlements) {
        if (st.fromMemberId === m.id) settlementsPaid += st.amountPaise;
        if (st.toMemberId === m.id) settlementsReceived += st.amountPaise;
      }

      const netBalance =
        totalContrib + personalPayments + settlementsPaid - (totalShare + settlementsReceived);

      const amountToReceive = netBalance > 0 ? netBalance : 0;
      const amountToPay = netBalance < 0 ? -netBalance : 0;
      const settlementStatus =
        netBalance === 0
          ? 'settled'
          : settlementsPaid > 0 || settlementsReceived > 0
            ? 'partial'
            : 'pending';

      return {
        memberId: m.id,
        fullName: m.fullName,
        role: m.role,
        isActive: m.isActive,
        initialContributionPaise: initialContrib,
        extraContributionPaise: extraContrib,
        totalContributionPaise: totalContrib,
        cashContributionPaise: cashContrib,
        onlineContributionPaise: onlineContrib,
        personalPaymentsMadePaise: personalPayments,
        totalExpenseSharePaise: totalShare,
        remainingBudgetPaise: totalContrib - totalShare,
        settlementsPaidPaise: settlementsPaid,
        settlementsReceivedPaise: settlementsReceived,
        netBalancePaise: netBalance,
        amountToReceivePaise: amountToReceive,
        amountToPayPaise: amountToPay,
        settlementStatus,
      };
    });
}

export function computeTripSummary(params: {
  contributions: Contribution[];
  expenses: Expense[];
  accounts: Account[];
  transactions: AccountTransaction[];
  memberSummaries: MemberFinancialSummary[];
  manualCashPaise?: number;
  manualOnlinePaise?: number;
  manualCashOnlineSetAt?: number;
}): TripFinancialSummary {
  const activeContribs = params.contributions.filter((c) => !c.isDeleted);
  const activeExpenses = params.expenses.filter((e) => !e.isDeleted);
  const activeAccounts = params.accounts.filter((a) => !a.isDeleted);
  const activeTx = params.transactions.filter((t) => !t.isDeleted);

  const totalContributions = activeContribs.reduce((s, c) => s + c.amountPaise, 0);

  let totalExpenses = 0;
  let commonFundExpenses = 0;
  let personalExpenses = 0;
  for (const e of activeExpenses) {
    totalExpenses += e.amountPaise;
    if (e.paymentSource === 'common_fund') commonFundExpenses += e.amountPaise;
    else personalExpenses += e.amountPaise;
  }

  const commonCashIds = new Set(
    activeAccounts.filter((a) => a.accountType === 'common_cash').map((a) => a.id)
  );
  const commonOnlineIds = new Set(
    activeAccounts.filter((a) => a.accountType === 'common_online').map((a) => a.id)
  );

  // Derive cash & online directly from real contributions and common-fund expenses
  // plus explicit internal transfers, so stale/orphan ledger rows never corrupt totals.
  let derivedCash = 0;
  let derivedOnline = 0;
  for (const c of activeContribs) {
    if (c.paymentMethod === 'cash') derivedCash += c.amountPaise;
    else derivedOnline += c.amountPaise;
  }
  for (const e of activeExpenses) {
    if (e.paymentSource !== 'common_fund') continue;
    if (e.paymentMethod === 'cash') derivedCash -= e.amountPaise;
    else derivedOnline -= e.amountPaise;
  }
  for (const tx of activeTx) {
    if (tx.transactionType !== 'internal_transfer') continue;
    if (tx.destinationAccountId) {
      if (commonCashIds.has(tx.destinationAccountId)) derivedCash += tx.amountPaise;
      else if (commonOnlineIds.has(tx.destinationAccountId)) derivedOnline += tx.amountPaise;
    }
    if (tx.sourceAccountId) {
      if (commonCashIds.has(tx.sourceAccountId)) derivedCash -= tx.amountPaise;
      else if (commonOnlineIds.has(tx.sourceAccountId)) derivedOnline -= tx.amountPaise;
    }
  }

  const hasManualSplit =
    params.manualCashPaise !== undefined || params.manualOnlinePaise !== undefined;
  let availableCash = derivedCash;
  let availableOnline = derivedOnline;

  if (hasManualSplit) {
    availableCash = params.manualCashPaise ?? 0;
    availableOnline = params.manualOnlinePaise ?? 0;
    if (params.manualCashOnlineSetAt !== undefined) {
      const setAt = params.manualCashOnlineSetAt;
      for (const c of activeContribs) {
        if (c.createdAt <= setAt) continue;
        if (c.paymentMethod === 'cash') availableCash += c.amountPaise;
        else availableOnline += c.amountPaise;
      }
      for (const e of activeExpenses) {
        if (e.paymentSource !== 'common_fund' || e.createdAt <= setAt) continue;
        if (e.paymentMethod === 'cash') availableCash -= e.amountPaise;
        else availableOnline -= e.amountPaise;
      }
      // Prevent manual Cash/Online from dropping below ₹0 when not yet funded
      availableCash = Math.max(0, availableCash);
      availableOnline = Math.max(0, availableOnline);
    }
  }

  const expectedRemaining = totalContributions - commonFundExpenses;
  const remainingGroupFund = expectedRemaining;
  const discrepancy = hasManualSplit
    ? availableCash + availableOnline - expectedRemaining
    : 0;

  const pendingSettlements = params.memberSummaries.reduce(
    (s, m) => s + m.amountToPayPaise,
    0
  );

  return {
    totalContributionsPaise: totalContributions,
    totalExpensesPaise: totalExpenses,
    commonFundExpensesPaise: commonFundExpenses,
    personalMemberExpensesPaise: personalExpenses,
    availableCommonCashPaise: availableCash,
    availableCommonOnlinePaise: availableOnline,
    remainingGroupFundPaise: remainingGroupFund,
    totalPendingSettlementsPaise: pendingSettlements,
    isReconciled: discrepancy === 0,
    reconciliationDiscrepancyPaise: discrepancy,
  };
}

export function optimizeSettlements(
  members: MemberFinancialSummary[]
): SettlementSuggestion[] {
  const debtors = members
    .filter((m) => m.netBalancePaise < 0)
    .map((m) => ({
      memberId: m.memberId,
      fullName: m.fullName,
      amountPaise: -m.netBalancePaise,
    }))
    .sort((a, b) => b.amountPaise - a.amountPaise);

  const creditors = members
    .filter((m) => m.netBalancePaise > 0)
    .map((m) => ({
      memberId: m.memberId,
      fullName: m.fullName,
      amountPaise: m.netBalancePaise,
    }))
    .sort((a, b) => b.amountPaise - a.amountPaise);

  const suggestions: SettlementSuggestion[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const transfer = Math.min(d.amountPaise, c.amountPaise);
    if (transfer > 0) {
      suggestions.push({
        fromMemberId: d.memberId,
        fromMemberName: d.fullName,
        toMemberId: c.memberId,
        toMemberName: c.fullName,
        amountPaise: transfer,
      });
    }
    d.amountPaise -= transfer;
    c.amountPaise -= transfer;
    if (d.amountPaise === 0) i++;
    if (c.amountPaise === 0) j++;
  }

  return suggestions;
}
