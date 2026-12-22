import type { RoutePlanSummary } from '../services/routePlanner';

export type TripStatus = 'upcoming' | 'ongoing' | 'completed' | 'settled';
export type MemberRole = 'owner' | 'admin' | 'member' | 'viewer';
export type ExpenseCategory = string;

export type PaymentMethod =
  | 'cash'
  | 'gpay'
  | 'phonepe'
  | 'paytm'
  | 'bank_transfer'
  | 'card'
  | 'other';

export type PaymentSource = 'common_fund' | 'personal_member';
export type AccountType = 'common_cash' | 'common_online' | 'member_cash' | 'member_online';
export type SplitMethod = 'equal' | 'selected_members' | 'custom' | 'percentage' | 'unequal';
export type TransactionType = 'contribution' | 'expense' | 'internal_transfer' | 'settlement' | 'refund' | 'adjustment';
export type SyncStatus = 'saved_locally' | 'sync_pending' | 'syncing' | 'synced' | 'sync_failed';

export interface AppUser {
  id: string;
  email: string;
  displayName: string;
  photoUrl?: string;
  defaultCurrency: string;
  isFirebaseBacked: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PlannedBudgetItem {
  id: string;
  title: string;
  amountPaise: number;
  isPerPerson?: boolean;
}

export interface BudgetPlan {
  id: string;
  tripName: string;
  currency: string;
  memberNames: string[];
  items: PlannedBudgetItem[];
  routePlan?: RoutePlanSummary;
  isDeleted: boolean;
  syncStatus: SyncStatus;
  createdAt: number;
  updatedAt: number;
}

export interface TripNoteItem {
  id: string;
  title: string;
  amountPaise?: number;
  paidBy?: string;
  note?: string;
  isDone: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Trip {
  id: string;
  name: string;
  destination: string;
  startDate: number;
  endDate: number;
  description: string;
  currency: string;
  status: TripStatus;
  budgetPaise?: number;
  manualCashPaise?: number;
  manualOnlinePaise?: number;
  manualCashOnlineSetAt?: number;
  plannedBudgetItems?: PlannedBudgetItem[];
  plannedRoutePlan?: RoutePlanSummary;
  notepadItems?: TripNoteItem[];
  isArchived: boolean;
  isLocked: boolean;
  isDeleted: boolean;
  deletedAt?: number;
  createdBy: string;
  syncStatus: SyncStatus;
  createdAt: number;
  updatedAt: number;
}

export interface TripMember {
  id: string;
  tripId: string;
  userId?: string;
  fullName: string;
  phone?: string;
  email?: string;
  role: MemberRole;
  isActive: boolean;
  isDeleted: boolean;
  syncStatus: SyncStatus;
  createdAt: number;
  updatedAt: number;
}

export interface Account {
  id: string;
  tripId: string;
  memberId?: string;
  name: string;
  accountType: AccountType;
  balancePaise: number;
  isDeleted: boolean;
  syncStatus: SyncStatus;
  createdAt: number;
  updatedAt: number;
}

export interface Contribution {
  id: string;
  tripId: string;
  memberId: string;
  destinationAccountId: string;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  isInitial: boolean;
  description: string;
  notes?: string;
  receiptId?: string;
  contributedAt: number;
  isDeleted: boolean;
  syncStatus: SyncStatus;
  createdAt: number;
  updatedAt: number;
}

export interface AccountTransaction {
  id: string;
  tripId: string;
  transactionType: TransactionType;
  sourceAccountId?: string;
  destinationAccountId?: string;
  memberId?: string;
  referenceId?: string;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  description: string;
  occurredAt: number;
  isDeleted: boolean;
  syncStatus: SyncStatus;
  createdAt: number;
  updatedAt: number;
}

export interface Expense {
  id: string;
  tripId: string;
  title: string;
  category: ExpenseCategory;
  amountPaise: number;
  paidByMemberId?: string;
  paymentMethod: PaymentMethod;
  paymentSource: PaymentSource;
  sourceAccountId: string;
  splitMethod: SplitMethod;
  description?: string;
  notes?: string;
  receiptId?: string;
  expenseDate: number;
  isDeleted: boolean;
  deletedAt?: number;
  syncStatus: SyncStatus;
  createdAt: number;
  updatedAt: number;
}

export interface ExpenseSplit {
  id: string;
  expenseId: string;
  tripId: string;
  memberId: string;
  sharePaise: number;
  percentageBps?: number;
  weight?: number;
  isDeleted: boolean;
  syncStatus: SyncStatus;
  createdAt: number;
  updatedAt: number;
}

export interface Settlement {
  id: string;
  tripId: string;
  fromMemberId: string;
  toMemberId: string;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  status: 'pending' | 'partial' | 'settled';
  isManualAdjustment: boolean;
  notes?: string;
  settledAt?: number;
  isDeleted: boolean;
  syncStatus: SyncStatus;
  createdAt: number;
  updatedAt: number;
}

export interface ReceiptRecord {
  id: string;
  tripId: string;
  fileName: string;
  mimeType: string;
  dataBlob?: Blob;
  dataUrl?: string;
  remoteUrl?: string;
  uploadStatus: 'local_only' | 'uploading' | 'uploaded' | 'failed';
  isDeleted: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AuditLog {
  id: string;
  tripId: string;
  entityType: string;
  entityId: string;
  action: string;
  actorUserId: string;
  summary: string;
  createdAt: number;
}

export interface SyncQueueItem {
  id: string;
  tripId?: string;
  entityType: string;
  entityId: string;
  operation: 'upsert' | 'delete';
  payload: Record<string, unknown>;
  status: 'pending' | 'syncing' | 'synced' | 'failed';
  retryCount: number;
  lastError?: string;
  createdAt: number;
  updatedAt: number;
}

export interface AppSettings {
  id: 'app_settings';
  theme: 'light' | 'dark' | 'system';
  defaultCurrency: string;
  isAdminUnlocked?: boolean;
  adminId?: string;
  adminPassword?: string;
  homeNotepadItems?: TripNoteItem[];
  updatedAt: number;
}
