import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  Account,
  AccountTransaction,
  AppSettings,
  AppUser,
  AuditLog,
  BudgetPlan,
  Contribution,
  Expense,
  ExpenseSplit,
  ReceiptRecord,
  Settlement,
  SyncQueueItem,
  Trip,
  TripMember,
} from '../types/models';

export interface TripXpenseSchema extends DBSchema {
  users: { key: string; value: AppUser };
  trips: { key: string; value: Trip; indexes: { 'by-status': string } };
  trip_members: { key: string; value: TripMember; indexes: { 'by-trip': string } };
  accounts: { key: string; value: Account; indexes: { 'by-trip': string } };
  contributions: { key: string; value: Contribution; indexes: { 'by-trip': string } };
  account_transactions: { key: string; value: AccountTransaction; indexes: { 'by-trip': string } };
  expenses: { key: string; value: Expense; indexes: { 'by-trip': string } };
  expense_splits: {
    key: string;
    value: ExpenseSplit;
    indexes: { 'by-trip': string; 'by-expense': string };
  };
  settlements: { key: string; value: Settlement; indexes: { 'by-trip': string } };
  receipts: { key: string; value: ReceiptRecord; indexes: { 'by-trip': string } };
  audit_logs: { key: string; value: AuditLog; indexes: { 'by-trip': string } };
  sync_queue: { key: string; value: SyncQueueItem; indexes: { 'by-status': string } };
  settings: { key: string; value: AppSettings };
  budget_plans: { key: string; value: BudgetPlan };
}

const DB_NAME = 'trip_xpense_db';
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<TripXpenseSchema>> | null = null;

export function getDb(): Promise<IDBPDatabase<TripXpenseSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<TripXpenseSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('users')) {
          db.createObjectStore('users', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('trips')) {
          const s = db.createObjectStore('trips', { keyPath: 'id' });
          s.createIndex('by-status', 'status');
        }
        if (!db.objectStoreNames.contains('trip_members')) {
          const s = db.createObjectStore('trip_members', { keyPath: 'id' });
          s.createIndex('by-trip', 'tripId');
        }
        if (!db.objectStoreNames.contains('accounts')) {
          const s = db.createObjectStore('accounts', { keyPath: 'id' });
          s.createIndex('by-trip', 'tripId');
        }
        if (!db.objectStoreNames.contains('contributions')) {
          const s = db.createObjectStore('contributions', { keyPath: 'id' });
          s.createIndex('by-trip', 'tripId');
        }
        if (!db.objectStoreNames.contains('account_transactions')) {
          const s = db.createObjectStore('account_transactions', { keyPath: 'id' });
          s.createIndex('by-trip', 'tripId');
        }
        if (!db.objectStoreNames.contains('expenses')) {
          const s = db.createObjectStore('expenses', { keyPath: 'id' });
          s.createIndex('by-trip', 'tripId');
        }
        if (!db.objectStoreNames.contains('expense_splits')) {
          const s = db.createObjectStore('expense_splits', { keyPath: 'id' });
          s.createIndex('by-trip', 'tripId');
          s.createIndex('by-expense', 'expenseId');
        }
        if (!db.objectStoreNames.contains('settlements')) {
          const s = db.createObjectStore('settlements', { keyPath: 'id' });
          s.createIndex('by-trip', 'tripId');
        }
        if (!db.objectStoreNames.contains('receipts')) {
          const s = db.createObjectStore('receipts', { keyPath: 'id' });
          s.createIndex('by-trip', 'tripId');
        }
        if (!db.objectStoreNames.contains('audit_logs')) {
          const s = db.createObjectStore('audit_logs', { keyPath: 'id' });
          s.createIndex('by-trip', 'tripId');
        }
        if (!db.objectStoreNames.contains('sync_queue')) {
          const s = db.createObjectStore('sync_queue', { keyPath: 'id' });
          s.createIndex('by-status', 'status');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('budget_plans')) {
          db.createObjectStore('budget_plans', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export function resetDbCacheForTests(): void {
  dbPromise = null;
}
