import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { TripRepository } from '../data/tripRepository';
import { resetDbCacheForTests } from '../db/indexedDb';
import { computeMemberSummaries, computeTripSummary } from '../domain/financialEngine';
import { equalSplit } from '../domain/splitCalculator';

describe('IndexedDB Offline Persistence & Repository Workflow', () => {
  beforeEach(() => {
    resetDbCacheForTests();
  });

  it('persists trip, 4 members, contributions, cash/online expenses, transfers & sync queue', async () => {
    const tripId = await TripRepository.createTrip({
      name: 'Goa Trip',
      destination: 'Goa',
      startDate: 1700000000000,
      endDate: 1700300000000,
      description: 'Friends getaway',
      currency: 'INR',
      createdByUserId: 'u1',
      creatorName: 'Dhanu',
    });

    const dhanuId = await TripRepository.addMember({
      tripId,
      fullName: 'Dhanu',
      role: 'owner',
      initialContributionPaise: 500000,
      initialPaymentMethod: 'cash',
      actorUserId: 'u1',
    });

    // 3 more members contributing ₹5,000 online each (total ₹20,000)
    const tejasId = await TripRepository.addMember({
      tripId,
      fullName: 'Tejas',
      role: 'member',
      initialContributionPaise: 500000,
      initialPaymentMethod: 'gpay',
      actorUserId: 'u1',
    });
    const adityaId = await TripRepository.addMember({
      tripId,
      fullName: 'Aditya',
      role: 'member',
      initialContributionPaise: 500000,
      initialPaymentMethod: 'phonepe',
      actorUserId: 'u1',
    });
    const rahulId = await TripRepository.addMember({
      tripId,
      fullName: 'Rahul',
      role: 'member',
      initialContributionPaise: 500000,
      initialPaymentMethod: 'paytm',
      actorUserId: 'u1',
    });

    // Food ₹500 cash, Hotel ₹1,500 online
    const allIds = [dhanuId, tejasId, adityaId, rahulId];
    await TripRepository.addExpense({
      tripId,
      title: 'Food',
      category: 'food',
      amountPaise: 50000,
      paymentMethod: 'cash',
      paymentSource: 'common_fund',
      splitMethod: 'equal',
      splits: equalSplit(50000, allIds),
      actorUserId: 'u1',
    });
    await TripRepository.addExpense({
      tripId,
      title: 'Hotel',
      category: 'hotel',
      amountPaise: 150000,
      paymentMethod: 'gpay',
      paymentSource: 'common_fund',
      splitMethod: 'equal',
      splits: equalSplit(150000, allIds),
      actorUserId: 'u1',
    });

    // Additional ₹1,000 cash contribution
    await TripRepository.addContribution({
      tripId,
      memberId: dhanuId,
      amountPaise: 100000,
      paymentMethod: 'cash',
      description: 'Extra Cash',
      actorUserId: 'u1',
    });

    // Simulate app restart by resetting cached DB handle
    resetDbCacheForTests();
    const reopened = await TripRepository.getTripBundle(tripId);
    expect(reopened.trip?.name).toBe('Goa Trip');
    expect(reopened.members.length).toBe(4);
    expect(reopened.expenses.length).toBe(2);

    const ms = computeMemberSummaries({
      members: reopened.members,
      contributions: reopened.contributions,
      expenses: reopened.expenses,
      splits: reopened.splits,
      settlements: reopened.settlements,
    });
    const ts = computeTripSummary({
      contributions: reopened.contributions,
      expenses: reopened.expenses,
      accounts: reopened.accounts,
      transactions: reopened.transactions,
      memberSummaries: ms,
    });

    expect(ts.totalContributionsPaise).toBe(2100000);
    expect(ts.totalExpensesPaise).toBe(200000);
    expect(ts.availableCommonCashPaise).toBe(550000);
    expect(ts.availableCommonOnlinePaise).toBe(1350000);
    expect(ts.remainingGroupFundPaise).toBe(1900000);
    expect(ts.isReconciled).toBe(true);

    const pendingCount = await TripRepository.getPendingSyncCount();
    expect(pendingCount).toBeGreaterThan(0);
  });
});
