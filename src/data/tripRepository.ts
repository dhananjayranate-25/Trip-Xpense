import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/indexedDb';
import { equalSplit, type SplitAllocation } from '../domain/splitCalculator';
import { formatCurrency } from '../utils/currency';
import type {
  Account,
  AccountTransaction,
  AppSettings,
  AppUser,
  AuditLog,
  BudgetPlan,
  Contribution,
  Expense,
  ExpenseCategory,
  ExpenseSplit,
  MemberRole,
  PaymentMethod,
  PaymentSource,
  ReceiptRecord,
  Settlement,
  SplitMethod,
  Trip,
  TripMember,
  TripStatus,
} from '../types/models';

const nowMs = () => Date.now();

async function enqueueSync(
  entityType: string,
  entityId: string,
  operation: 'upsert' | 'delete',
  payload: Record<string, unknown>,
  tripId?: string
): Promise<void> {
  const db = await getDb();
  const now = nowMs();
  await db.put('sync_queue', {
    id: `${entityType}:${entityId}`,
    tripId,
    entityType,
    entityId,
    operation,
    payload,
    status: 'pending',
    retryCount: 0,
    createdAt: now,
    updatedAt: now,
  });
}

async function logAudit(
  tripId: string,
  entityType: string,
  entityId: string,
  action: string,
  actorUserId: string,
  summary: string
): Promise<void> {
  const db = await getDb();
  const entry: AuditLog = {
    id: uuidv4(),
    tripId,
    entityType,
    entityId,
    action,
    actorUserId,
    summary,
    createdAt: nowMs(),
  };
  await db.put('audit_logs', entry);
  await enqueueSync('audit_logs', entry.id, 'upsert', { ...entry, updatedAt: entry.createdAt }, tripId);
}

export const TripRepository = {
  async saveUser(user: AppUser): Promise<void> {
    const db = await getDb();
    await db.put('users', user);
  },

  async getSettings(): Promise<AppSettings> {
    const db = await getDb();
    const existing = await db.get('settings', 'app_settings');
    if (existing) return existing;
    const defaults: AppSettings = {
      id: 'app_settings',
      theme: 'system',
      defaultCurrency: 'INR',
      updatedAt: nowMs(),
    };
    await db.put('settings', defaults);
    return defaults;
  },

  async saveSettings(settings: Partial<AppSettings>): Promise<AppSettings> {
    const db = await getDb();
    const current = await this.getSettings();
    const updated: AppSettings = {
      ...current,
      ...settings,
      id: 'app_settings',
      updatedAt: nowMs(),
    };
    await db.put('settings', updated);
    return updated;
  },

  async updateAdminCredentials(newId: string, newPassword: string): Promise<void> {
    if (!newId.trim()) throw new Error('Admin ID cannot be empty.');
    if (newPassword.length < 4) throw new Error('Password must be at least 4 characters.');
    const db = await getDb();
    const current = await this.getSettings();
    const updated: AppSettings = {
      ...current,
      adminId: newId.trim(),
      adminPassword: newPassword,
      updatedAt: nowMs(),
    };
    await db.put('settings', updated);
    await enqueueSync('settings', 'app_settings', 'upsert', {
      id: 'app_settings',
      adminId: updated.adminId,
      adminPassword: updated.adminPassword,
      defaultCurrency: updated.defaultCurrency,
      theme: updated.theme,
      homeNotepadItems: updated.homeNotepadItems,
      updatedAt: updated.updatedAt,
    });
  },

  async saveHomeNotepadItems(items: Trip['notepadItems']): Promise<void> {
    const updated = await this.saveSettings({ homeNotepadItems: items ?? [] });
    await enqueueSync('settings', 'app_settings', 'upsert', {
      id: 'app_settings',
      adminId: updated.adminId,
      adminPassword: updated.adminPassword,
      defaultCurrency: updated.defaultCurrency,
      theme: updated.theme,
      homeNotepadItems: updated.homeNotepadItems,
      updatedAt: updated.updatedAt,
    });
  },

  async getTrips(includeDeleted = false): Promise<Trip[]> {
    const db = await getDb();
    const all = await db.getAll('trips');
    return all
      .filter((t) => (includeDeleted ? true : !t.isDeleted))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async getTripBundle(tripId: string) {
    const db = await getDb();
    const [
      trip,
      members,
      accounts,
      contributions,
      transactions,
      expenses,
      splits,
      settlements,
      receipts,
      auditLogs,
    ] = await Promise.all([
      db.get('trips', tripId),
      db.getAllFromIndex('trip_members', 'by-trip', tripId),
      db.getAllFromIndex('accounts', 'by-trip', tripId),
      db.getAllFromIndex('contributions', 'by-trip', tripId),
      db.getAllFromIndex('account_transactions', 'by-trip', tripId),
      db.getAllFromIndex('expenses', 'by-trip', tripId),
      db.getAllFromIndex('expense_splits', 'by-trip', tripId),
      db.getAllFromIndex('settlements', 'by-trip', tripId),
      db.getAllFromIndex('receipts', 'by-trip', tripId),
      db.getAllFromIndex('audit_logs', 'by-trip', tripId),
    ]);

    return {
      trip,
      members: members.filter((m) => !m.isDeleted).sort((a, b) => a.createdAt - b.createdAt),
      accounts: accounts.filter((a) => !a.isDeleted),
      contributions: contributions
        .filter((c) => !c.isDeleted)
        .sort((a, b) => b.contributedAt - a.contributedAt),
      transactions: transactions
        .filter((t) => !t.isDeleted)
        .sort((a, b) => b.occurredAt - a.occurredAt),
      expenses: expenses
        .filter((e) => !e.isDeleted)
        .sort((a, b) => b.expenseDate - a.expenseDate),
      splits: splits.filter((s) => !s.isDeleted),
      settlements: settlements
        .filter((s) => !s.isDeleted)
        .sort((a, b) => b.createdAt - a.createdAt),
      receipts: receipts.filter((r) => !r.isDeleted),
      auditLogs: auditLogs.sort((a, b) => b.createdAt - a.createdAt),
    };
  },

  async createTrip(params: {
    name: string;
    destination: string;
    startDate: number;
    endDate: number;
    description: string;
    currency: string;
    budgetPaise?: number;
    createdByUserId: string;
    creatorName: string;
  }): Promise<string> {
    if (!params.name.trim()) throw new Error('Trip name is required.');
    if (params.endDate < params.startDate) {
      throw new Error('Ending date cannot be before starting date.');
    }

    const db = await getDb();
    const tripId = uuidv4();
    const now = nowMs();

    const trip: Trip = {
      id: tripId,
      name: params.name.trim(),
      destination: params.destination.trim(),
      startDate: params.startDate,
      endDate: params.endDate,
      description: params.description.trim(),
      currency: params.currency,
      status: 'upcoming',
      budgetPaise: params.budgetPaise,
      isArchived: false,
      isLocked: false,
      isDeleted: false,
      createdBy: params.createdByUserId,
      syncStatus: 'sync_pending',
      createdAt: now,
      updatedAt: now,
    };

    const cashAccount: Account = {
      id: uuidv4(),
      tripId,
      name: 'Common Group Cash',
      accountType: 'common_cash',
      balancePaise: 0,
      isDeleted: false,
      syncStatus: 'sync_pending',
      createdAt: now,
      updatedAt: now,
    };

    const onlineAccount: Account = {
      id: uuidv4(),
      tripId,
      name: 'Common Group Online',
      accountType: 'common_online',
      balancePaise: 0,
      isDeleted: false,
      syncStatus: 'sync_pending',
      createdAt: now,
      updatedAt: now,
    };

    await db.put('trips', trip);
    await db.put('accounts', cashAccount);
    await db.put('accounts', onlineAccount);

    await logAudit(
      tripId,
      'trip',
      tripId,
      'create',
      params.createdByUserId,
      `Created trip "${trip.name}" to ${trip.destination}`
    );
    await enqueueSync('trips', tripId, 'upsert', { ...trip }, tripId);
    await enqueueSync('accounts', cashAccount.id, 'upsert', { ...cashAccount }, tripId);
    await enqueueSync('accounts', onlineAccount.id, 'upsert', { ...onlineAccount }, tripId);

    return tripId;
  },

  async updateTrip(
    tripId: string,
    patch: Partial<
      Pick<
        Trip,
        | 'name'
        | 'destination'
        | 'startDate'
        | 'endDate'
        | 'description'
        | 'currency'
        | 'budgetPaise'
        | 'plannedBudgetItems'
        | 'plannedRoutePlan'
        | 'notepadItems'
        | 'status'
        | 'isArchived'
        | 'isLocked'
      >
    >,
    actorUserId: string
  ): Promise<void> {
    const db = await getDb();
    const trip = await db.get('trips', tripId);
    if (!trip) throw new Error('Trip not found.');
    const updated: Trip = {
      ...trip,
      ...patch,
      isLocked: patch.status ? patch.status === 'settled' : (patch.isLocked ?? trip.isLocked),
      syncStatus: 'sync_pending',
      updatedAt: nowMs(),
    };
    await db.put('trips', updated);
    await logAudit(tripId, 'trip', tripId, 'update', actorUserId, `Updated trip "${updated.name}"`);
    await enqueueSync('trips', tripId, 'upsert', { ...updated }, tripId);
  },

  async updateTripCashOnline(params: {
    tripId: string;
    cashPaise?: number;
    onlinePaise?: number;
    actorUserId: string;
  }): Promise<void> {
    const db = await getDb();
    const trip = await db.get('trips', params.tripId);
    if (!trip) throw new Error('Trip not found.');
    const isReset = params.cashPaise === undefined && params.onlinePaise === undefined;
    const updated: Trip = {
      ...trip,
      manualCashPaise: params.cashPaise,
      manualOnlinePaise: params.onlinePaise,
      manualCashOnlineSetAt: isReset ? undefined : nowMs(),
      syncStatus: 'sync_pending',
      updatedAt: nowMs(),
    };
    await db.put('trips', updated);
    await logAudit(
      params.tripId,
      'trip',
      params.tripId,
      'update_cash_online',
      params.actorUserId,
      params.cashPaise === undefined && params.onlinePaise === undefined
        ? 'Reset Cash/Online balance to auto-calculated'
        : `Set Cash: ${formatCurrency(params.cashPaise ?? 0, trip.currency)}, Online: ${formatCurrency(params.onlinePaise ?? 0, trip.currency)}`
    );
    await enqueueSync('trips', params.tripId, 'upsert', { ...updated }, params.tripId);
  },

  async softDeleteTrip(tripId: string, actorUserId: string): Promise<void> {
    const db = await getDb();
    const trip = await db.get('trips', tripId);
    if (!trip) return;
    const updated: Trip = {
      ...trip,
      isDeleted: true,
      deletedAt: nowMs(),
      syncStatus: 'sync_pending',
      updatedAt: nowMs(),
    };
    await db.put('trips', updated);
    await logAudit(tripId, 'trip', tripId, 'soft_delete', actorUserId, `Deleted trip "${trip.name}"`);
    await enqueueSync('trips', tripId, 'upsert', { ...updated }, tripId);
  },

  async restoreTrip(tripId: string, actorUserId: string): Promise<void> {
    const db = await getDb();
    const trip = await db.get('trips', tripId);
    if (!trip) return;
    const updated: Trip = {
      ...trip,
      isDeleted: false,
      deletedAt: undefined,
      syncStatus: 'sync_pending',
      updatedAt: nowMs(),
    };
    await db.put('trips', updated);
    await logAudit(tripId, 'trip', tripId, 'restore', actorUserId, `Restored trip "${trip.name}"`);
    await enqueueSync('trips', tripId, 'upsert', { ...updated }, tripId);
  },

  async addMember(params: {
    tripId: string;
    fullName: string;
    phone?: string;
    email?: string;
    role: MemberRole;
    initialContributionPaise: number;
    initialPaymentMethod: PaymentMethod;
    actorUserId: string;
  }): Promise<string> {
    if (!params.fullName.trim()) throw new Error('Member name is required.');
    const db = await getDb();
    const trip = await db.get('trips', params.tripId);
    if (!trip) throw new Error('Trip not found.');
    if (trip.isLocked) throw new Error('Trip is locked/settled.');

    if (params.role === 'owner') {
      const existingMembers = await db.getAllFromIndex('trip_members', 'by-trip', params.tripId);
      const hasOwner = existingMembers.some(
        (m) => !m.isDeleted && m.isActive && m.role === 'owner'
      );
      if (hasOwner) {
        throw new Error('This trip already has an Owner.');
      }
    }

    if (params.role === 'admin') {
      const existingMembers = await db.getAllFromIndex('trip_members', 'by-trip', params.tripId);
      const hasAdmin = existingMembers.some(
        (m) => !m.isDeleted && m.isActive && m.role === 'admin'
      );
      if (hasAdmin) {
        throw new Error('This trip already has an Admin.');
      }
    }

    const memberId = uuidv4();
    const now = nowMs();
    const member: TripMember = {
      id: memberId,
      tripId: params.tripId,
      fullName: params.fullName.trim(),
      phone: params.phone?.trim(),
      email: params.email?.trim(),
      role: params.role,
      isActive: true,
      isDeleted: false,
      syncStatus: 'sync_pending',
      createdAt: now,
      updatedAt: now,
    };

    const memberCash: Account = {
      id: uuidv4(),
      tripId: params.tripId,
      memberId,
      name: `${member.fullName} Cash`,
      accountType: 'member_cash',
      balancePaise: 0,
      isDeleted: false,
      syncStatus: 'sync_pending',
      createdAt: now,
      updatedAt: now,
    };

    const memberOnline: Account = {
      id: uuidv4(),
      tripId: params.tripId,
      memberId,
      name: `${member.fullName} Online`,
      accountType: 'member_online',
      balancePaise: 0,
      isDeleted: false,
      syncStatus: 'sync_pending',
      createdAt: now,
      updatedAt: now,
    };

    await db.put('trip_members', member);
    await db.put('accounts', memberCash);
    await db.put('accounts', memberOnline);
    await logAudit(
      params.tripId,
      'member',
      memberId,
      'create',
      params.actorUserId,
      `Added member "${member.fullName}" (${member.role})`
    );
    await enqueueSync('trip_members', memberId, 'upsert', { ...member }, params.tripId);

    if (params.initialContributionPaise > 0) {
      await this.addContribution({
        tripId: params.tripId,
        memberId,
        amountPaise: params.initialContributionPaise,
        paymentMethod: params.initialPaymentMethod,
        isInitial: true,
        description: 'Initial Contribution',
        actorUserId: params.actorUserId,
      });
    }

    return memberId;
  },

  async removeMember(tripId: string, memberId: string, actorUserId: string): Promise<void> {
    const db = await getDb();
    const m = await db.get('trip_members', memberId);
    if (!m) return;
    const [contribs, expenses, splits] = await Promise.all([
      db.getAllFromIndex('contributions', 'by-trip', tripId),
      db.getAllFromIndex('expenses', 'by-trip', tripId),
      db.getAllFromIndex('expense_splits', 'by-trip', tripId),
    ]);
    const hasHistory =
      contribs.some((c) => !c.isDeleted && c.memberId === memberId) ||
      expenses.some((e) => !e.isDeleted && e.paidByMemberId === memberId) ||
      splits.some((s) => !s.isDeleted && s.memberId === memberId);

    const updated: TripMember = {
      ...m,
      isActive: false,
      isDeleted: !hasHistory,
      syncStatus: 'sync_pending',
      updatedAt: nowMs(),
    };
    await db.put('trip_members', updated);
    await logAudit(
      tripId,
      'member',
      memberId,
      'soft_delete',
      actorUserId,
      `Deactivated member "${m.fullName}" (financial history preserved)`
    );
    await enqueueSync('trip_members', memberId, 'upsert', { ...updated }, tripId);
  },

  async updateMember(params: {
    tripId: string;
    memberId: string;
    fullName: string;
    phone?: string;
    role: MemberRole;
    actorUserId: string;
  }): Promise<void> {
    if (!params.fullName.trim()) throw new Error('Member name is required.');
    const db = await getDb();
    const m = await db.get('trip_members', params.memberId);
    if (!m || m.isDeleted) throw new Error('Member not found.');

    if (params.role !== m.role && (params.role === 'owner' || params.role === 'admin')) {
      const all = await db.getAllFromIndex('trip_members', 'by-trip', params.tripId);
      const conflict = all.some(
        (x) => !x.isDeleted && x.isActive && x.id !== m.id && x.role === params.role
      );
      if (conflict) throw new Error(`This trip already has a ${params.role}.`);
    }

    const updated: TripMember = {
      ...m,
      fullName: params.fullName.trim(),
      phone: params.phone?.trim(),
      role: params.role,
      syncStatus: 'sync_pending',
      updatedAt: nowMs(),
    };
    await db.put('trip_members', updated);
    await logAudit(
      params.tripId,
      'member',
      m.id,
      'update',
      params.actorUserId,
      `Renamed/updated member "${m.fullName}" -> "${updated.fullName}" (${updated.role})`
    );
    await enqueueSync('trip_members', m.id, 'upsert', { ...updated }, params.tripId);
  },

  async setMemberRole(tripId: string, memberId: string, role: MemberRole, actorUserId: string): Promise<void> {
    const db = await getDb();
    const m = await db.get('trip_members', memberId);
    if (!m || m.isDeleted) return;
    const updated: TripMember = {
      ...m,
      role,
      syncStatus: 'sync_pending',
      updatedAt: nowMs(),
    };
    await db.put('trip_members', updated);
    await logAudit(tripId, 'member', memberId, 'update', actorUserId, `Changed ${m.fullName} role to ${role}`);
    await enqueueSync('trip_members', memberId, 'upsert', { ...updated }, tripId);
  },

  /// Removes legacy auto-created "Local Traveler" placeholder from older trips,
  /// re-balances affected equal splits among real members, and promotes the first
  /// member (e.g. Dhanu) to Owner if no active Owner exists.
  async cleanupLegacyLocalTraveler(): Promise<void> {
    const db = await getDb();
    const trips = await db.getAll('trips');
    for (const trip of trips) {
      if (trip.isDeleted) continue;
      const allMembers = await db.getAllFromIndex('trip_members', 'by-trip', trip.id);
      const legacy = allMembers.find(
        (m) => !m.isDeleted && m.fullName.trim().toLowerCase() === 'local traveler'
      );
      const realMembers = allMembers.filter(
        (m) => !m.isDeleted && m.fullName.trim().toLowerCase() !== 'local traveler'
      );

      if (legacy && realMembers.length > 0) {
        const now = nowMs();
        await db.put('trip_members', {
          ...legacy,
          isActive: false,
          isDeleted: true,
          updatedAt: now,
        });

        // Re-split any expenses that included the legacy placeholder
        const splits = await db.getAllFromIndex('expense_splits', 'by-trip', trip.id);
        const expenses = await db.getAllFromIndex('expenses', 'by-trip', trip.id);
        const legacyExpenseIds = new Set(
          splits.filter((s) => !s.isDeleted && s.memberId === legacy.id).map((s) => s.expenseId)
        );

        for (const expId of legacyExpenseIds) {
          const exp = expenses.find((e) => !e.isDeleted && e.id === expId);
          if (!exp) continue;
          const expSplits = splits.filter((s) => !s.isDeleted && s.expenseId === expId);
          const remainingIds = expSplits
            .map((s) => s.memberId)
            .filter((id) => id !== legacy.id);

          for (const s of expSplits) {
            await db.put('expense_splits', { ...s, isDeleted: true, updatedAt: now });
          }

          if (remainingIds.length > 0) {
            const newAlloc = equalSplit(exp.amountPaise, remainingIds);
            for (const a of newAlloc) {
              await db.put('expense_splits', {
                id: uuidv4(),
                expenseId: exp.id,
                tripId: trip.id,
                memberId: a.memberId,
                sharePaise: a.sharePaise,
                isDeleted: false,
                syncStatus: 'sync_pending',
                createdAt: now,
                updatedAt: now,
              });
            }
          }
        }
      }

      // Ensure first real member (e.g. Dhanu) is Owner if no active owner exists
      const updatedMembers = (await db.getAllFromIndex('trip_members', 'by-trip', trip.id))
        .filter((m) => !m.isDeleted && m.isActive)
        .sort((a, b) => a.createdAt - b.createdAt);
      const hasOwner = updatedMembers.some((m) => m.role === 'owner');
      if (!hasOwner && updatedMembers.length > 0) {
        const first = updatedMembers[0];
        await db.put('trip_members', {
          ...first,
          role: 'owner',
          updatedAt: nowMs(),
        });
      }
    }
  },

  async addContribution(params: {
    tripId: string;
    memberId: string;
    amountPaise: number;
    paymentMethod: PaymentMethod;
    isInitial?: boolean;
    description?: string;
    notes?: string;
    contributedAt?: number;
    actorUserId: string;
  }): Promise<string> {
    if (params.amountPaise <= 0) throw new Error('Contribution must be greater than zero.');
    const db = await getDb();
    const trip = await db.get('trips', params.tripId);
    if (!trip) throw new Error('Trip not found.');
    if (trip.isLocked) throw new Error('Trip is locked.');

    const accounts = await db.getAllFromIndex('accounts', 'by-trip', params.tripId);
    const destType = params.paymentMethod === 'cash' ? 'common_cash' : 'common_online';
    const destAccount = accounts.find((a) => !a.isDeleted && a.accountType === destType);
    if (!destAccount) throw new Error('Common group account missing.');

    const now = nowMs();
    const occurredAt = params.contributedAt ?? now;
    const contribId = uuidv4();

    const contrib: Contribution = {
      id: contribId,
      tripId: params.tripId,
      memberId: params.memberId,
      destinationAccountId: destAccount.id,
      amountPaise: params.amountPaise,
      paymentMethod: params.paymentMethod,
      isInitial: params.isInitial ?? false,
      description: (params.description ?? 'Contribution').trim(),
      notes: params.notes?.trim(),
      contributedAt: occurredAt,
      isDeleted: false,
      syncStatus: 'sync_pending',
      createdAt: now,
      updatedAt: now,
    };

    const tx: AccountTransaction = {
      id: uuidv4(),
      tripId: params.tripId,
      transactionType: 'contribution',
      destinationAccountId: destAccount.id,
      memberId: params.memberId,
      referenceId: contribId,
      amountPaise: params.amountPaise,
      paymentMethod: params.paymentMethod,
      description: contrib.description,
      occurredAt,
      isDeleted: false,
      syncStatus: 'sync_pending',
      createdAt: now,
      updatedAt: now,
    };

    const updatedAccount: Account = {
      ...destAccount,
      balancePaise: destAccount.balancePaise + params.amountPaise,
      syncStatus: 'sync_pending',
      updatedAt: now,
    };

    await db.put('contributions', contrib);
    await db.put('account_transactions', tx);
    await db.put('accounts', updatedAccount);

    await logAudit(
      params.tripId,
      'contribution',
      contribId,
      'create',
      params.actorUserId,
      `Recorded contribution of ${formatCurrency(params.amountPaise, trip.currency)} via ${params.paymentMethod}`
    );
    await enqueueSync('contributions', contribId, 'upsert', { ...contrib }, params.tripId);
    await enqueueSync('account_transactions', tx.id, 'upsert', { ...tx }, params.tripId);
    await enqueueSync('accounts', updatedAccount.id, 'upsert', { ...updatedAccount }, params.tripId);

    return contribId;
  },

  async updateContribution(params: {
    tripId: string;
    contributionId: string;
    memberId: string;
    amountPaise: number;
    paymentMethod: PaymentMethod;
    description: string;
    actorUserId: string;
  }): Promise<void> {
    if (params.amountPaise <= 0) throw new Error('Contribution must be greater than zero.');
    const db = await getDb();
    const oldContrib = await db.get('contributions', params.contributionId);
    if (!oldContrib || oldContrib.isDeleted) throw new Error('Contribution not found.');

    const accounts = await db.getAllFromIndex('accounts', 'by-trip', params.tripId);
    const destType = params.paymentMethod === 'cash' ? 'common_cash' : 'common_online';
    const newAcct = accounts.find((a) => !a.isDeleted && a.accountType === destType);
    if (!newAcct) throw new Error('Destination account not found.');

    const now = nowMs();

    // Reverse old account balance
    const oldAcct = await db.get('accounts', oldContrib.destinationAccountId);
    if (oldAcct) {
      const rev: Account = {
        ...oldAcct,
        balancePaise: oldAcct.balancePaise - oldContrib.amountPaise,
        syncStatus: 'sync_pending',
        updatedAt: now,
      };
      await db.put('accounts', rev);
      await enqueueSync('accounts', rev.id, 'upsert', { ...rev }, params.tripId);
    }

    const freshNew = (await db.get('accounts', newAcct.id)) ?? newAcct;
    const updNew: Account = {
      ...freshNew,
      balancePaise: freshNew.balancePaise + params.amountPaise,
      syncStatus: 'sync_pending',
      updatedAt: now,
    };
    await db.put('accounts', updNew);
    await enqueueSync('accounts', updNew.id, 'upsert', { ...updNew }, params.tripId);

    const updated: Contribution = {
      ...oldContrib,
      memberId: params.memberId,
      destinationAccountId: updNew.id,
      amountPaise: params.amountPaise,
      paymentMethod: params.paymentMethod,
      description: params.description.trim() || 'Contribution',
      syncStatus: 'sync_pending',
      updatedAt: now,
    };
    await db.put('contributions', updated);
    await enqueueSync('contributions', updated.id, 'upsert', { ...updated }, params.tripId);

    const txs = await db.getAllFromIndex('account_transactions', 'by-trip', params.tripId);
    for (const tx of txs) {
      if (tx.referenceId === oldContrib.id && !tx.isDeleted) {
        const updTx: AccountTransaction = {
          ...tx,
          destinationAccountId: updNew.id,
          memberId: params.memberId,
          amountPaise: params.amountPaise,
          paymentMethod: params.paymentMethod,
          description: updated.description,
          syncStatus: 'sync_pending',
          updatedAt: now,
        };
        await db.put('account_transactions', updTx);
        await enqueueSync('account_transactions', updTx.id, 'upsert', { ...updTx }, params.tripId);
      }
    }

    await logAudit(
      params.tripId,
      'contribution',
      updated.id,
      'update',
      params.actorUserId,
      `Edited contribution (${formatCurrency(oldContrib.amountPaise)} -> ${formatCurrency(updated.amountPaise)})`
    );
  },

  async softDeleteContribution(
    tripId: string,
    contributionId: string,
    actorUserId: string
  ): Promise<void> {
    const db = await getDb();
    const contrib = await db.get('contributions', contributionId);
    if (!contrib || contrib.isDeleted) return;
    const now = nowMs();

    const delContrib: Contribution = {
      ...contrib,
      isDeleted: true,
      syncStatus: 'sync_pending',
      updatedAt: now,
    };
    await db.put('contributions', delContrib);
    await enqueueSync('contributions', delContrib.id, 'upsert', { ...delContrib }, tripId);

    const acct = await db.get('accounts', contrib.destinationAccountId);
    if (acct) {
      const updAcct: Account = {
        ...acct,
        balancePaise: acct.balancePaise - contrib.amountPaise,
        syncStatus: 'sync_pending',
        updatedAt: now,
      };
      await db.put('accounts', updAcct);
      await enqueueSync('accounts', updAcct.id, 'upsert', { ...updAcct }, tripId);
    }

    const txs = await db.getAllFromIndex('account_transactions', 'by-trip', tripId);
    for (const tx of txs) {
      if (tx.referenceId === contrib.id && !tx.isDeleted) {
        const delTx: AccountTransaction = {
          ...tx,
          isDeleted: true,
          syncStatus: 'sync_pending',
          updatedAt: now,
        };
        await db.put('account_transactions', delTx);
        await enqueueSync('account_transactions', delTx.id, 'upsert', { ...delTx }, tripId);
      }
    }

    await logAudit(
      tripId,
      'contribution',
      contrib.id,
      'soft_delete',
      actorUserId,
      `Deleted contribution "${contrib.description}" (${formatCurrency(contrib.amountPaise)})`
    );
  },

  async transferBetweenCommonAccounts(params: {
    tripId: string;
    cashToOnline: boolean;
    amountPaise: number;
    description: string;
    actorUserId: string;
  }): Promise<void> {
    if (params.amountPaise <= 0) throw new Error('Transfer amount must be positive.');
    const db = await getDb();
    const accounts = await db.getAllFromIndex('accounts', 'by-trip', params.tripId);
    const cashAcct = accounts.find((a) => !a.isDeleted && a.accountType === 'common_cash');
    const onlineAcct = accounts.find((a) => !a.isDeleted && a.accountType === 'common_online');
    if (!cashAcct || !onlineAcct) throw new Error('Common accounts not found.');

    const source = params.cashToOnline ? cashAcct : onlineAcct;
    const dest = params.cashToOnline ? onlineAcct : cashAcct;
    if (source.balancePaise < params.amountPaise) {
      throw new Error('Insufficient balance in source account for transfer.');
    }

    const now = nowMs();
    const tx: AccountTransaction = {
      id: uuidv4(),
      tripId: params.tripId,
      transactionType: 'internal_transfer',
      sourceAccountId: source.id,
      destinationAccountId: dest.id,
      amountPaise: params.amountPaise,
      paymentMethod: params.cashToOnline ? 'bank_transfer' : 'cash',
      description:
        params.description.trim() ||
        (params.cashToOnline ? 'Cash to Online Deposit' : 'Online to Cash Withdrawal'),
      occurredAt: now,
      isDeleted: false,
      syncStatus: 'sync_pending',
      createdAt: now,
      updatedAt: now,
    };

    const updSource: Account = {
      ...source,
      balancePaise: source.balancePaise - params.amountPaise,
      syncStatus: 'sync_pending',
      updatedAt: now,
    };
    const updDest: Account = {
      ...dest,
      balancePaise: dest.balancePaise + params.amountPaise,
      syncStatus: 'sync_pending',
      updatedAt: now,
    };

    await db.put('accounts', updSource);
    await db.put('accounts', updDest);
    await db.put('account_transactions', tx);
    await logAudit(
      params.tripId,
      'transfer',
      tx.id,
      'transfer',
      params.actorUserId,
      `Internal transfer ${formatCurrency(params.amountPaise)} (${source.name} -> ${dest.name})`
    );
    await enqueueSync('account_transactions', tx.id, 'upsert', { ...tx }, params.tripId);
    await enqueueSync('accounts', updSource.id, 'upsert', { ...updSource }, params.tripId);
    await enqueueSync('accounts', updDest.id, 'upsert', { ...updDest }, params.tripId);
  },

  async hasPotentialDuplicateExpense(
    tripId: string,
    title: string,
    amountPaise: number,
    expenseDate: number
  ): Promise<boolean> {
    const db = await getDb();
    const existing = await db.getAllFromIndex('expenses', 'by-trip', tripId);
    const windowMs = 15 * 60 * 1000;
    return existing.some(
      (e) =>
        !e.isDeleted &&
        e.title.toLowerCase() === title.trim().toLowerCase() &&
        e.amountPaise === amountPaise &&
        Math.abs(e.expenseDate - expenseDate) <= windowMs
    );
  },

  async addExpense(params: {
    tripId: string;
    title: string;
    category: ExpenseCategory;
    amountPaise: number;
    paymentMethod: PaymentMethod;
    paymentSource: PaymentSource;
    paidByMemberId?: string;
    splitMethod: SplitMethod;
    splits: SplitAllocation[];
    expenseDate?: number;
    description?: string;
    notes?: string;
    receiptFile?: { fileName: string; mimeType: string; dataBlob: Blob; dataUrl: string };
    actorUserId: string;
  }): Promise<string> {
    if (!params.title.trim()) throw new Error('Expense title is required.');
    if (params.amountPaise <= 0) throw new Error('Expense amount must be greater than zero.');
    const splitSum = params.splits.reduce((s, e) => s + e.sharePaise, 0);
    if (splitSum !== params.amountPaise) {
      throw new Error(`Split total (${splitSum}) does not match expense (${params.amountPaise}).`);
    }
    if (params.paymentSource === 'personal_member' && !params.paidByMemberId) {
      throw new Error('Select the member who paid for a personal payment.');
    }

    const db = await getDb();
    const trip = await db.get('trips', params.tripId);
    if (!trip) throw new Error('Trip not found.');
    if (trip.isLocked) throw new Error('Trip is locked.');

    const accounts = await db.getAllFromIndex('accounts', 'by-trip', params.tripId);
    let sourceAcct: Account | undefined;
    if (params.paymentSource === 'common_fund') {
      const type = params.paymentMethod === 'cash' ? 'common_cash' : 'common_online';
      sourceAcct = accounts.find((a) => !a.isDeleted && a.accountType === type);
    } else {
      const type = params.paymentMethod === 'cash' ? 'member_cash' : 'member_online';
      sourceAcct = accounts.find(
        (a) => !a.isDeleted && a.accountType === type && a.memberId === params.paidByMemberId
      );
    }
    if (!sourceAcct) throw new Error('Source account not found.');

    const now = nowMs();
    const dateMs = params.expenseDate ?? now;
    const expenseId = uuidv4();

    let receiptId: string | undefined;
    if (params.receiptFile) {
      receiptId = uuidv4();
      const rec: ReceiptRecord = {
        id: receiptId,
        tripId: params.tripId,
        fileName: params.receiptFile.fileName,
        mimeType: params.receiptFile.mimeType,
        dataBlob: params.receiptFile.dataBlob,
        dataUrl: params.receiptFile.dataUrl,
        uploadStatus: 'local_only',
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      };
      await db.put('receipts', rec);
      await enqueueSync(
        'receipts',
        rec.id,
        'upsert',
        {
          id: rec.id,
          tripId: rec.tripId,
          fileName: rec.fileName,
          mimeType: rec.mimeType,
          dataUrl: rec.dataUrl,
          uploadStatus: 'uploaded',
          isDeleted: false,
          createdAt: rec.createdAt,
          updatedAt: rec.updatedAt,
        },
        params.tripId
      );
    }

    const expense: Expense = {
      id: expenseId,
      tripId: params.tripId,
      title: params.title.trim(),
      category: params.category,
      amountPaise: params.amountPaise,
      paidByMemberId: params.paidByMemberId,
      paymentMethod: params.paymentMethod,
      paymentSource: params.paymentSource,
      sourceAccountId: sourceAcct.id,
      splitMethod: params.splitMethod,
      description: params.description?.trim(),
      notes: params.notes?.trim(),
      receiptId,
      expenseDate: dateMs,
      isDeleted: false,
      syncStatus: 'sync_pending',
      createdAt: now,
      updatedAt: now,
    };

    const splitRecords: ExpenseSplit[] = params.splits.map((s) => ({
      id: uuidv4(),
      expenseId,
      tripId: params.tripId,
      memberId: s.memberId,
      sharePaise: s.sharePaise,
      percentageBps: s.percentageBps,
      weight: s.weight,
      isDeleted: false,
      syncStatus: 'sync_pending',
      createdAt: now,
      updatedAt: now,
    }));

    const tx: AccountTransaction = {
      id: uuidv4(),
      tripId: params.tripId,
      transactionType: 'expense',
      sourceAccountId: sourceAcct.id,
      memberId: params.paidByMemberId,
      referenceId: expenseId,
      amountPaise: params.amountPaise,
      paymentMethod: params.paymentMethod,
      description: expense.title,
      occurredAt: dateMs,
      isDeleted: false,
      syncStatus: 'sync_pending',
      createdAt: now,
      updatedAt: now,
    };

    const updAcct: Account = {
      ...sourceAcct,
      balancePaise: sourceAcct.balancePaise - params.amountPaise,
      syncStatus: 'sync_pending',
      updatedAt: now,
    };

    await db.put('expenses', expense);
    for (const sr of splitRecords) {
      await db.put('expense_splits', sr);
      await enqueueSync('expense_splits', sr.id, 'upsert', { ...sr }, params.tripId);
    }
    await db.put('account_transactions', tx);
    await db.put('accounts', updAcct);

    await logAudit(
      params.tripId,
      'expense',
      expenseId,
      'create',
      params.actorUserId,
      `Added expense "${expense.title}" (${formatCurrency(params.amountPaise, trip.currency)}, ${params.splitMethod})`
    );
    await enqueueSync('expenses', expenseId, 'upsert', { ...expense }, params.tripId);
    await enqueueSync('account_transactions', tx.id, 'upsert', { ...tx }, params.tripId);
    await enqueueSync('accounts', updAcct.id, 'upsert', { ...updAcct }, params.tripId);

    return expenseId;
  },

  async softDeleteExpense(tripId: string, expenseId: string, actorUserId: string): Promise<void> {
    const db = await getDb();
    const exp = await db.get('expenses', expenseId);
    if (!exp || exp.isDeleted) return;
    const now = nowMs();

    await db.put('expenses', {
      ...exp,
      isDeleted: true,
      deletedAt: now,
      syncStatus: 'sync_pending',
      updatedAt: now,
    });

    const splits = await db.getAllFromIndex('expense_splits', 'by-expense', expenseId);
    for (const s of splits) {
      await db.put('expense_splits', { ...s, isDeleted: true, updatedAt: now });
    }

    const acct = await db.get('accounts', exp.sourceAccountId);
    if (acct) {
      await db.put('accounts', {
        ...acct,
        balancePaise: acct.balancePaise + exp.amountPaise,
        updatedAt: now,
      });
    }

    const txs = await db.getAllFromIndex('account_transactions', 'by-trip', tripId);
    for (const tx of txs) {
      if (tx.referenceId === expenseId) {
        await db.put('account_transactions', { ...tx, isDeleted: true, updatedAt: now });
      }
    }

    await logAudit(
      tripId,
      'expense',
      expenseId,
      'soft_delete',
      actorUserId,
      `Soft-deleted expense "${exp.title}"`
    );
    await enqueueSync('expenses', expenseId, 'upsert', { ...exp, isDeleted: true, deletedAt: now }, tripId);
  },

  async restoreExpense(tripId: string, expenseId: string, actorUserId: string): Promise<void> {
    const db = await getDb();
    const exp = await db.get('expenses', expenseId);
    if (!exp || !exp.isDeleted) return;
    const now = nowMs();

    await db.put('expenses', {
      ...exp,
      isDeleted: false,
      deletedAt: undefined,
      syncStatus: 'sync_pending',
      updatedAt: now,
    });

    const splits = await db.getAllFromIndex('expense_splits', 'by-expense', expenseId);
    for (const s of splits) {
      await db.put('expense_splits', { ...s, isDeleted: false, updatedAt: now });
    }

    const acct = await db.get('accounts', exp.sourceAccountId);
    if (acct) {
      await db.put('accounts', {
        ...acct,
        balancePaise: acct.balancePaise - exp.amountPaise,
        updatedAt: now,
      });
    }

    const txs = await db.getAllFromIndex('account_transactions', 'by-trip', tripId);
    for (const tx of txs) {
      if (tx.referenceId === expenseId) {
        await db.put('account_transactions', { ...tx, isDeleted: false, updatedAt: now });
      }
    }

    await logAudit(
      tripId,
      'expense',
      expenseId,
      'restore',
      actorUserId,
      `Restored expense "${exp.title}"`
    );
  },

  async updateExpense(params: {
    tripId: string;
    expenseId: string;
    title: string;
    category: ExpenseCategory;
    amountPaise: number;
    paymentMethod: PaymentMethod;
    paymentSource: PaymentSource;
    paidByMemberId?: string;
    splitMethod: SplitMethod;
    splits: SplitAllocation[];
    expenseDate?: number;
    actorUserId: string;
  }): Promise<void> {
    if (!params.title.trim()) throw new Error('Expense title is required.');
    if (params.amountPaise <= 0) throw new Error('Expense amount must be greater than zero.');
    const splitSum = params.splits.reduce((s, e) => s + e.sharePaise, 0);
    if (splitSum !== params.amountPaise) {
      throw new Error(`Split total (${splitSum}) does not match expense (${params.amountPaise}).`);
    }

    const db = await getDb();
    const oldExp = await db.get('expenses', params.expenseId);
    if (!oldExp || oldExp.isDeleted) throw new Error('Expense not found.');

    const accounts = await db.getAllFromIndex('accounts', 'by-trip', params.tripId);
    let newAcct: Account | undefined;
    if (params.paymentSource === 'common_fund') {
      const type = params.paymentMethod === 'cash' ? 'common_cash' : 'common_online';
      newAcct = accounts.find((a) => !a.isDeleted && a.accountType === type);
    } else {
      const type = params.paymentMethod === 'cash' ? 'member_cash' : 'member_online';
      newAcct = accounts.find(
        (a) => !a.isDeleted && a.accountType === type && a.memberId === params.paidByMemberId
      );
    }
    if (!newAcct) throw new Error('Target account not found.');

    const now = nowMs();

    const oldAcct = await db.get('accounts', oldExp.sourceAccountId);
    if (oldAcct) {
      const reversed: Account = {
        ...oldAcct,
        balancePaise: oldAcct.balancePaise + oldExp.amountPaise,
        syncStatus: 'sync_pending',
        updatedAt: now,
      };
      await db.put('accounts', reversed);
      await enqueueSync('accounts', reversed.id, 'upsert', { ...reversed }, params.tripId);
    }

    const freshNewAcct = (await db.get('accounts', newAcct.id)) ?? newAcct;
    const updNewAcct: Account = {
      ...freshNewAcct,
      balancePaise: freshNewAcct.balancePaise - params.amountPaise,
      syncStatus: 'sync_pending',
      updatedAt: now,
    };
    await db.put('accounts', updNewAcct);
    await enqueueSync('accounts', updNewAcct.id, 'upsert', { ...updNewAcct }, params.tripId);

    const oldSplits = await db.getAllFromIndex('expense_splits', 'by-expense', oldExp.id);
    for (const s of oldSplits) {
      const delSplit: ExpenseSplit = { ...s, isDeleted: true, syncStatus: 'sync_pending', updatedAt: now };
      await db.put('expense_splits', delSplit);
      await enqueueSync('expense_splits', delSplit.id, 'upsert', { ...delSplit }, params.tripId);
    }

    for (const sp of params.splits) {
      const sr: ExpenseSplit = {
        id: uuidv4(),
        expenseId: oldExp.id,
        tripId: params.tripId,
        memberId: sp.memberId,
        sharePaise: sp.sharePaise,
        percentageBps: sp.percentageBps,
        weight: sp.weight,
        isDeleted: false,
        syncStatus: 'sync_pending',
        createdAt: now,
        updatedAt: now,
      };
      await db.put('expense_splits', sr);
      await enqueueSync('expense_splits', sr.id, 'upsert', { ...sr }, params.tripId);
    }

    const txs = await db.getAllFromIndex('account_transactions', 'by-trip', params.tripId);
    for (const tx of txs) {
      if (tx.referenceId === oldExp.id && !tx.isDeleted) {
        const updTx: AccountTransaction = {
          ...tx,
          sourceAccountId: updNewAcct.id,
          memberId: params.paidByMemberId,
          amountPaise: params.amountPaise,
          paymentMethod: params.paymentMethod,
          description: params.title.trim(),
          occurredAt: params.expenseDate ?? tx.occurredAt,
          syncStatus: 'sync_pending',
          updatedAt: now,
        };
        await db.put('account_transactions', updTx);
        await enqueueSync('account_transactions', updTx.id, 'upsert', { ...updTx }, params.tripId);
      }
    }

    const updatedExp: Expense = {
      ...oldExp,
      title: params.title.trim(),
      category: params.category,
      amountPaise: params.amountPaise,
      paidByMemberId: params.paidByMemberId,
      paymentMethod: params.paymentMethod,
      paymentSource: params.paymentSource,
      sourceAccountId: updNewAcct.id,
      splitMethod: params.splitMethod,
      expenseDate: params.expenseDate ?? oldExp.expenseDate,
      syncStatus: 'sync_pending',
      updatedAt: now,
    };
    await db.put('expenses', updatedExp);
    await enqueueSync('expenses', updatedExp.id, 'upsert', { ...updatedExp }, params.tripId);

    await logAudit(
      params.tripId,
      'expense',
      updatedExp.id,
      'update',
      params.actorUserId,
      `Edited expense "${oldExp.title}" (${formatCurrency(oldExp.amountPaise)}) -> "${updatedExp.title}" (${formatCurrency(updatedExp.amountPaise)})`
    );
  },

  async recordSettlement(params: {
    tripId: string;
    fromMemberId: string;
    toMemberId: string;
    amountPaise: number;
    paymentMethod: PaymentMethod;
    isManualAdjustment?: boolean;
    notes?: string;
    actorUserId: string;
  }): Promise<string> {
    if (params.amountPaise <= 0) throw new Error('Settlement amount must be positive.');
    if (params.fromMemberId === params.toMemberId) {
      throw new Error('Payer and receiver cannot be the same member.');
    }

    const db = await getDb();
    const now = nowMs();
    const id = uuidv4();
    const settlement: Settlement = {
      id,
      tripId: params.tripId,
      fromMemberId: params.fromMemberId,
      toMemberId: params.toMemberId,
      amountPaise: params.amountPaise,
      paymentMethod: params.paymentMethod,
      status: 'settled',
      isManualAdjustment: params.isManualAdjustment ?? false,
      notes: params.notes?.trim(),
      settledAt: now,
      isDeleted: false,
      syncStatus: 'sync_pending',
      createdAt: now,
      updatedAt: now,
    };

    await db.put('settlements', settlement);
    await logAudit(
      params.tripId,
      'settlement',
      id,
      'settle',
      params.actorUserId,
      `Recorded settlement of ${formatCurrency(params.amountPaise)} via ${params.paymentMethod}`
    );
    await enqueueSync('settlements', id, 'upsert', { ...settlement }, params.tripId);
    return id;
  },

  async exportAllJson(): Promise<string> {
    const db = await getDb();
    const [trips, members, accounts, contributions, transactions, expenses, splits, settlements, auditLogs] =
      await Promise.all([
        db.getAll('trips'),
        db.getAll('trip_members'),
        db.getAll('accounts'),
        db.getAll('contributions'),
        db.getAll('account_transactions'),
        db.getAll('expenses'),
        db.getAll('expense_splits'),
        db.getAll('settlements'),
        db.getAll('audit_logs'),
      ]);
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        trips,
        members,
        accounts,
        contributions,
        transactions,
        expenses,
        splits,
        settlements,
        auditLogs,
      },
      null,
      2
    );
  },

  async importAllJson(jsonText: string): Promise<number> {
    const parsed = JSON.parse(jsonText) as Record<string, unknown[]>;
    const db = await getDb();
    let count = 0;

    const storeMap: [string, string][] = [
      ['trips', 'trips'],
      ['members', 'trip_members'],
      ['accounts', 'accounts'],
      ['contributions', 'contributions'],
      ['transactions', 'account_transactions'],
      ['expenses', 'expenses'],
      ['splits', 'expense_splits'],
      ['settlements', 'settlements'],
      ['auditLogs', 'audit_logs'],
    ];

    for (const [jsonKey, storeName] of storeMap) {
      const items = parsed[jsonKey];
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as { id?: string; tripId?: string };
        if (!rec.id) continue;
        await db.put(storeName as 'trips', item as Trip);
        await enqueueSync(
          storeName,
          rec.id,
          'upsert',
          item as Record<string, unknown>,
          rec.tripId ?? (storeName === 'trips' ? rec.id : undefined)
        );
        count++;
      }
    }
    return count;
  },

  async getBudgetPlans(): Promise<BudgetPlan[]> {
    const db = await getDb();
    const all = await db.getAll('budget_plans');
    return all.filter((p) => !p.isDeleted).sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async saveBudgetPlan(plan: BudgetPlan): Promise<void> {
    const db = await getDb();
    const updated: BudgetPlan = {
      ...plan,
      syncStatus: 'sync_pending',
      updatedAt: nowMs(),
    };
    await db.put('budget_plans', updated);
    await enqueueSync('budget_plans', updated.id, 'upsert', { ...updated });
  },

  async deleteBudgetPlan(id: string): Promise<void> {
    const db = await getDb();
    const existing = await db.get('budget_plans', id);
    if (!existing) return;
    const deleted: BudgetPlan = {
      ...existing,
      isDeleted: true,
      syncStatus: 'sync_pending',
      updatedAt: nowMs(),
    };
    await db.put('budget_plans', deleted);
    await enqueueSync('budget_plans', deleted.id, 'upsert', { ...deleted });
  },

  async getPendingSyncCount(): Promise<number> {
    const db = await getDb();
    const all = await db.getAll('sync_queue');
    return all.filter((q) => q.status === 'pending' || q.status === 'failed' || q.status === 'syncing').length;
  },
};

export type { TripStatus };
