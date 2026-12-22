import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getDb, type TripXpenseSchema } from '../db/indexedDb';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as string | undefined;

let client: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseAnonKey);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!client) {
    client = createClient(supabaseUrl!, supabaseAnonKey!);
  }
  return client;
}

type SyncableStore =
  | 'trips'
  | 'trip_members'
  | 'accounts'
  | 'contributions'
  | 'account_transactions'
  | 'expenses'
  | 'expense_splits'
  | 'settlements'
  | 'receipts'
  | 'audit_logs'
  | 'settings'
  | 'budget_plans';

const SYNCABLE_STORES = new Set<SyncableStore>([
  'trips',
  'trip_members',
  'accounts',
  'contributions',
  'account_transactions',
  'expenses',
  'expense_splits',
  'settlements',
  'receipts',
  'audit_logs',
  'settings',
  'budget_plans',
]);

export interface SupabaseSyncResult {
  status: 'saved_locally' | 'sync_pending' | 'synced' | 'sync_failed';
  pushedCount: number;
  pulledCount: number;
  failedCount: number;
  pendingCount: number;
  message: string;
}

export async function syncWithSupabase(isOnline: boolean): Promise<SupabaseSyncResult> {
  const idb = await getDb();
  const queue = await idb.getAll('sync_queue');
  const pending = queue.filter((q) => q.status === 'pending' || q.status === 'failed');

  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      status: 'saved_locally',
      pushedCount: 0,
      pulledCount: 0,
      failedCount: 0,
      pendingCount: pending.length,
      message: 'Saved locally in IndexedDB. Add Supabase keys to enable live sync.',
    };
  }

  if (!isOnline) {
    return {
      status: 'sync_pending',
      pushedCount: 0,
      pulledCount: 0,
      failedCount: 0,
      pendingCount: pending.length,
      message: `Offline. ${pending.length} changes queued in IndexedDB.`,
    };
  }

  let pushed = 0;
  let failed = 0;

  // 1. Batch-push all pending local mutations in a single fast request
  const eligible = pending.filter((item) => item.retryCount < 5);
  failed += pending.length - eligible.length;

  if (eligible.length > 0) {
    try {
      const rows = eligible.map((item) => {
        const payload = item.payload as Record<string, unknown>;
        const updatedAt =
          typeof payload.updatedAt === 'number' ? payload.updatedAt : Date.now();
        return {
          id: item.id,
          trip_id: item.tripId ?? null,
          entity_type: item.entityType,
          entity_id: item.entityId,
          payload,
          is_deleted: Boolean(payload.isDeleted),
          updated_at: updatedAt,
        };
      });

      const { error } = await supabase
        .from('trip_records')
        .upsert(rows, { onConflict: 'id' });
      if (error) throw error;

      const now = Date.now();
      await Promise.all(
        eligible.map((item) =>
          idb.put('sync_queue', {
            ...item,
            status: 'synced',
            lastError: undefined,
            updatedAt: now,
          })
        )
      );
      pushed = eligible.length;
    } catch (err) {
      failed += eligible.length;
      const errMsg =
        err instanceof Error
          ? err.message
          : (err as { message?: string })?.message || String(err);
      const now = Date.now();
      await Promise.all(
        eligible.map((item) =>
          idb.put('sync_queue', {
            ...item,
            status: 'failed',
            retryCount: item.retryCount + 1,
            lastError: errMsg,
            updatedAt: now,
          })
        )
      );
    }
  }

  // 2. Pull ALL shared records from Supabase into IndexedDB (paginated past PostgREST 1,000-row limit)
  let pulled = 0;
  const PAGE_SIZE = 1000;
  try {
    let from = 0;
    while (true) {
      const { data, error } = await supabase
        .from('trip_records')
        .select('entity_type, entity_id, payload, updated_at')
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error) throw error;
      if (!data || data.length === 0) break;

      for (const row of data) {
        const store = row.entity_type as SyncableStore;
        if (!SYNCABLE_STORES.has(store)) continue;

        const remotePayload = row.payload as TripXpenseSchema[SyncableStore]['value'];
        const existing = await idb.get(store, row.entity_id);
        const remoteUpdatedAt =
          typeof (remotePayload as { updatedAt?: number }).updatedAt === 'number'
            ? (remotePayload as { updatedAt: number }).updatedAt
            : Number(row.updated_at) || 0;
        const localUpdatedAt = existing
          ? (existing as { updatedAt?: number }).updatedAt ?? 0
          : -1;

        if (!existing || remoteUpdatedAt > localUpdatedAt) {
          // Never let remote settings overwrite the device-local admin lock state
          const mergedPayload =
            store === 'settings'
              ? {
                  ...remotePayload,
                  isAdminUnlocked:
                    existing && 'isAdminUnlocked' in existing
                      ? Boolean(existing.isAdminUnlocked)
                      : false,
                }
              : remotePayload;
          await idb.put(store, {
            ...mergedPayload,
            syncStatus: 'synced',
          });
          pulled++;
        }
      }

      if (data.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }
  } catch (err) {
    const remaining = (await idb.getAll('sync_queue')).filter(
      (q) => q.status === 'pending' || q.status === 'failed'
    ).length;
    const msg =
      err instanceof Error
        ? err.message
        : (err as { message?: string })?.message || 'Supabase pull failed.';
    return {
      status: 'sync_failed',
      pushedCount: pushed,
      pulledCount: pulled,
      failedCount: failed + 1,
      pendingCount: remaining,
      message: msg,
    };
  }

  const remaining = (await idb.getAll('sync_queue')).filter(
    (q) => q.status === 'pending' || q.status === 'failed'
  ).length;

  return {
    status: failed > 0 ? 'sync_failed' : 'synced',
    pushedCount: pushed,
    pulledCount: pulled,
    failedCount: failed,
    pendingCount: remaining,
    message:
      failed > 0
        ? `Pushed ${pushed}, pulled ${pulled}, ${failed} failed.`
        : `Synced! Pushed ${pushed}, pulled ${pulled} updates.`,
  };
}
