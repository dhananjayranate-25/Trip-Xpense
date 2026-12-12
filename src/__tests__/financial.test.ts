import { describe, expect, it } from 'vitest';
import {
  computeMemberSummaries,
  computeTripSummary,
  optimizeSettlements,
} from '../domain/financialEngine';
import {
  customSplit,
  equalSplit,
  percentageSplit,
  unequalWeightSplit,
} from '../domain/splitCalculator';
import type { Account, AccountTransaction, Contribution, Expense, ExpenseSplit, TripMember } from '../types/models';
import { formatCurrency, parseToPaise } from '../utils/currency';

describe('Currency & SplitCalculator', () => {
  it('formats and parses paise accurately', () => {
    expect(formatCurrency(500000)).toBe('₹5,000');
    expect(formatCurrency(16667)).toBe('₹166.67');
    expect(parseToPaise('1,500.50')).toBe(150050);
  });

  it('splits ₹1,500 equally among 4 members = ₹375 each', () => {
    const splits = equalSplit(150000, ['dhanu', 'tejas', 'aditya', 'rahul']);
    expect(splits.map((s) => s.sharePaise)).toEqual([37500, 37500, 37500, 37500]);
  });

  it('splits ₹500 among 3 members with deterministic paise rounding = 50000 paise', () => {
    const splits = equalSplit(50000, ['dhanu', 'tejas', 'aditya']);
    expect(splits.map((s) => s.sharePaise)).toEqual([16667, 16667, 16666]);
    expect(splits.reduce((a, b) => a + b.sharePaise, 0)).toBe(50000);
  });

  it('validates custom, percentage, and unequal splits', () => {
    expect(customSplit(10000, { a: 6000, b: 4000 }).reduce((s, e) => s + e.sharePaise, 0)).toBe(
      10000
    );
    expect(() => customSplit(10000, { a: 5000, b: 4000 })).toThrow();

    expect(
      percentageSplit(10001, { a: 3333, b: 3333, c: 3334 }).reduce((s, e) => s + e.sharePaise, 0)
    ).toBe(10001);
    expect(() => percentageSplit(10000, { a: 5000, b: 4000 })).toThrow();

    expect(unequalWeightSplit(10000, { a: 2, b: 1 }).map((s) => s.sharePaise)).toEqual([
      6667, 3333,
    ]);
  });
});

describe('FinancialEngine & SettlementOptimizer', () => {
  it('reconciles cash, online, extra contribution, and expenses accurately', () => {
    const now = 1700000000000;
    const tripId = 'trip-1';
    const members: TripMember[] = ['dhanu', 'tejas', 'aditya', 'rahul'].map((id, i) => ({
      id,
      tripId,
      fullName: id,
      role: i === 0 ? 'owner' : 'member',
      isActive: true,
      isDeleted: false,
      syncStatus: 'saved_locally',
      createdAt: now,
      updatedAt: now,
    }));

    const accounts: Account[] = [
      {
        id: 'cash',
        tripId,
        name: 'Common Cash',
        accountType: 'common_cash',
        balancePaise: 550000,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'online',
        tripId,
        name: 'Common Online',
        accountType: 'common_online',
        balancePaise: 850000,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
    ];

    const contributions: Contribution[] = [
      {
        id: 'c1',
        tripId,
        memberId: 'dhanu',
        destinationAccountId: 'cash',
        amountPaise: 500000,
        paymentMethod: 'cash',
        isInitial: true,
        description: 'Initial Cash',
        contributedAt: now,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'c2',
        tripId,
        memberId: 'tejas',
        destinationAccountId: 'online',
        amountPaise: 1000000,
        paymentMethod: 'gpay',
        isInitial: true,
        description: 'Initial Online',
        contributedAt: now,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'c3',
        tripId,
        memberId: 'dhanu',
        destinationAccountId: 'cash',
        amountPaise: 100000,
        paymentMethod: 'cash',
        isInitial: false,
        description: 'Extra Cash',
        contributedAt: now,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
    ];

    const expenses: Expense[] = [
      {
        id: 'e1',
        tripId,
        title: 'Food',
        category: 'food',
        amountPaise: 50000,
        paymentMethod: 'cash',
        paymentSource: 'common_fund',
        sourceAccountId: 'cash',
        splitMethod: 'equal',
        expenseDate: now,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'e2',
        tripId,
        title: 'Hotel',
        category: 'hotel',
        amountPaise: 150000,
        paymentMethod: 'gpay',
        paymentSource: 'common_fund',
        sourceAccountId: 'online',
        splitMethod: 'equal',
        expenseDate: now,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
    ];

    const splits: ExpenseSplit[] = [
      ...equalSplit(50000, ['dhanu', 'tejas', 'aditya', 'rahul']).map((s) => ({
        id: `s1-${s.memberId}`,
        expenseId: 'e1',
        tripId,
        memberId: s.memberId,
        sharePaise: s.sharePaise,
        isDeleted: false,
        syncStatus: 'saved_locally' as const,
        createdAt: now,
        updatedAt: now,
      })),
    ];

    const transactions: AccountTransaction[] = [
      {
        id: 't1',
        tripId,
        transactionType: 'contribution',
        destinationAccountId: 'cash',
        amountPaise: 500000,
        paymentMethod: 'cash',
        description: 'Init Cash',
        occurredAt: now,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 't2',
        tripId,
        transactionType: 'contribution',
        destinationAccountId: 'online',
        amountPaise: 1000000,
        paymentMethod: 'gpay',
        description: 'Init Online',
        occurredAt: now,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 't3',
        tripId,
        transactionType: 'contribution',
        destinationAccountId: 'cash',
        amountPaise: 100000,
        paymentMethod: 'cash',
        description: 'Extra Cash',
        occurredAt: now,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 't4',
        tripId,
        transactionType: 'expense',
        sourceAccountId: 'cash',
        amountPaise: 50000,
        paymentMethod: 'cash',
        description: 'Food',
        occurredAt: now,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 't5',
        tripId,
        transactionType: 'expense',
        sourceAccountId: 'online',
        amountPaise: 150000,
        paymentMethod: 'gpay',
        description: 'Hotel',
        occurredAt: now,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
    ];

    const ms = computeMemberSummaries({
      members,
      contributions,
      expenses,
      splits,
      settlements: [],
    });
    const ts = computeTripSummary({
      contributions,
      expenses,
      accounts,
      transactions,
      memberSummaries: ms,
    });

    expect(ts.availableCommonCashPaise).toBe(550000);
    expect(ts.availableCommonOnlinePaise).toBe(850000);
    expect(ts.remainingGroupFundPaise).toBe(1400000);
    expect(ts.isReconciled).toBe(true);
  });

  it('optimizes settlements with minimum cash flow', () => {
    const suggestions = optimizeSettlements([
      {
        memberId: 'dhanu',
        fullName: 'Dhanu',
        role: 'owner',
        isActive: true,
        initialContributionPaise: 0,
        extraContributionPaise: 0,
        totalContributionPaise: 0,
        cashContributionPaise: 0,
        onlineContributionPaise: 0,
        personalPaymentsMadePaise: 100000,
        totalExpenseSharePaise: 0,
        remainingBudgetPaise: 0,
        settlementsPaidPaise: 0,
        settlementsReceivedPaise: 0,
        netBalancePaise: 100000,
        amountToReceivePaise: 100000,
        amountToPayPaise: 0,
        settlementStatus: 'pending',
      },
      {
        memberId: 'tejas',
        fullName: 'Tejas',
        role: 'member',
        isActive: true,
        initialContributionPaise: 0,
        extraContributionPaise: 0,
        totalContributionPaise: 0,
        cashContributionPaise: 0,
        onlineContributionPaise: 0,
        personalPaymentsMadePaise: 0,
        totalExpenseSharePaise: 50000,
        remainingBudgetPaise: 0,
        settlementsPaidPaise: 0,
        settlementsReceivedPaise: 0,
        netBalancePaise: -50000,
        amountToReceivePaise: 0,
        amountToPayPaise: 50000,
        settlementStatus: 'pending',
      },
      {
        memberId: 'aditya',
        fullName: 'Aditya',
        role: 'member',
        isActive: true,
        initialContributionPaise: 0,
        extraContributionPaise: 0,
        totalContributionPaise: 0,
        cashContributionPaise: 0,
        onlineContributionPaise: 0,
        personalPaymentsMadePaise: 0,
        totalExpenseSharePaise: 50000,
        remainingBudgetPaise: 0,
        settlementsPaidPaise: 0,
        settlementsReceivedPaise: 0,
        netBalancePaise: -50000,
        amountToReceivePaise: 0,
        amountToPayPaise: 50000,
        settlementStatus: 'pending',
      },
    ]);

    expect(suggestions).toEqual([
      {
        fromMemberId: 'tejas',
        fromMemberName: 'Tejas',
        toMemberId: 'dhanu',
        toMemberName: 'Dhanu',
        amountPaise: 50000,
      },
      {
        fromMemberId: 'aditya',
        fromMemberName: 'Aditya',
        toMemberId: 'dhanu',
        toMemberName: 'Dhanu',
        amountPaise: 50000,
      },
    ]);
  });

  it('handles 5 members where 3 pay (400, 600, 500) and 2 pay 0', () => {
    const now = 1700000000000;
    const tripId = 'trip-5';
    const ids = ['dhanu', 'aditya', 'tejas', 'm4', 'm5'];
    const members: TripMember[] = ids.map((id, i) => ({
      id,
      tripId,
      fullName: id,
      role: i === 0 ? 'owner' : 'member',
      isActive: true,
      isDeleted: false,
      syncStatus: 'saved_locally',
      createdAt: now,
      updatedAt: now,
    }));

    const expenses: Expense[] = [
      {
        id: 'e1',
        tripId,
        title: 'Food',
        category: 'food',
        amountPaise: 40000,
        paidByMemberId: 'dhanu',
        paymentMethod: 'gpay',
        paymentSource: 'personal_member',
        sourceAccountId: 'acct-d',
        splitMethod: 'equal',
        expenseDate: now,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'e2',
        tripId,
        title: 'Hotel',
        category: 'hotel',
        amountPaise: 60000,
        paidByMemberId: 'aditya',
        paymentMethod: 'gpay',
        paymentSource: 'personal_member',
        sourceAccountId: 'acct-a',
        splitMethod: 'equal',
        expenseDate: now,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'e3',
        tripId,
        title: 'Petrol',
        category: 'petrol',
        amountPaise: 50000,
        paidByMemberId: 'tejas',
        paymentMethod: 'cash',
        paymentSource: 'personal_member',
        sourceAccountId: 'acct-t',
        splitMethod: 'equal',
        expenseDate: now,
        isDeleted: false,
        syncStatus: 'saved_locally',
        createdAt: now,
        updatedAt: now,
      },
    ];

    const splits: ExpenseSplit[] = expenses.flatMap((e) =>
      equalSplit(e.amountPaise, ids).map((s) => ({
        id: `${e.id}-${s.memberId}`,
        expenseId: e.id,
        tripId,
        memberId: s.memberId,
        sharePaise: s.sharePaise,
        isDeleted: false,
        syncStatus: 'saved_locally' as const,
        createdAt: now,
        updatedAt: now,
      }))
    );

    const ms = computeMemberSummaries({
      members,
      contributions: [],
      expenses,
      splits,
      settlements: [],
    });

    expect(ms.find((m) => m.memberId === 'dhanu')?.netBalancePaise).toBe(10000);
    expect(ms.find((m) => m.memberId === 'aditya')?.netBalancePaise).toBe(30000);
    expect(ms.find((m) => m.memberId === 'tejas')?.netBalancePaise).toBe(20000);
    expect(ms.find((m) => m.memberId === 'm4')?.netBalancePaise).toBe(-30000);
    expect(ms.find((m) => m.memberId === 'm5')?.netBalancePaise).toBe(-30000);

    const suggestions = optimizeSettlements(ms);
    const totalSettled = suggestions.reduce((s, x) => s + x.amountPaise, 0);
    expect(totalSettled).toBe(60000); // ₹300 + ₹200 + ₹100 = ₹600
  });
});
